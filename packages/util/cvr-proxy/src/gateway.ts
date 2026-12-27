/**
 * Loopback-only DSH-CVR HTTP forward + HTTPS CONNECT egress gateway.
 *
 * Every DSH HTTP request, managed subprocess (`HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`), and embedded
 * browser points at this single controlled local endpoint:
 *   AI / Subprocess / Browser -> DSH-CVR Gateway (127.0.0.1:<port>) -> Upstream (CVR / External / Direct) -> Destination
 *
 * Switching nodes, restarting the isolated sidecar, or enforcing allow/deny and fail-closed rules
 * happens here without changing the port handed to child processes or browsers.
 *
 * @module @deepseek-ai/dsh-cvr-proxy/gateway
 */

import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import type { Duplex } from 'node:stream'
import { evaluateDestination, isSelfLoopTarget } from './policy-rules.ts'
import type { CvrTrafficStats } from './types.ts'

/** Dynamic routing policy consulted per request by {@link CvrEgressGateway}. */
export interface GatewayRoutingState {
  readonly upstreamKind: 'none' | 'direct' | 'cvr-sidecar' | 'external-proxy'
  readonly upstreamUrl: string | undefined
  readonly failClosed: boolean
  readonly allowedHosts: readonly string[]
  readonly blockedHosts: readonly string[]
  readonly requestTagHeader: string
  readonly reservedPorts: ReadonlySet<number>
}

interface ParsedConnectTarget {
  readonly host: string
  readonly port: number
}

function parseConnectTarget(raw: string): ParsedConnectTarget | undefined {
  const trimmed = raw.trim()
  if (trimmed === '') return undefined
  if (trimmed.startsWith('[')) {
    const close = trimmed.indexOf(']')
    if (close === -1) return undefined
    const host = trimmed.slice(1, close)
    const portText = trimmed.slice(close + 1).replace(/^:/, '')
    const port = Number.parseInt(portText, 10)
    if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined
    return { host, port }
  }
  const colon = trimmed.lastIndexOf(':')
  if (colon <= 0) return undefined
  const host = trimmed.slice(0, colon)
  const port = Number.parseInt(trimmed.slice(colon + 1), 10)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined
  return { host, port }
}

function sendConnectStatus(socket: Duplex, statusCode: number, reason: string, message?: string): void {
  if (socket.destroyed || !socket.writable) return
  const body = message ? `${message}\n` : ''
  const headers = [
    `HTTP/1.1 ${String(statusCode)} ${reason}`,
    'Connection: close',
    ...(body === '' ? [] : ['Content-Type: text/plain; charset=utf-8', `Content-Length: ${String(Buffer.byteLength(body))}`]),
    '',
    body,
  ]
  socket.write(headers.join('\r\n'))
  socket.destroy()
}

function sendHttpError(res: http.ServerResponse, statusCode: number, message: string): void {
  if (res.headersSent) {
    res.destroy()
    return
  }
  res.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end(`${message}\n`)
}

function parseHeaderSafe(name: string): string | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  return /^[A-Za-z0-9-]+$/.test(trimmed) ? trimmed : undefined
}

function safeDecodeComponent(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch (_error) {
    // Fall back to the literal component when percent-encoding is malformed.
    return value
  }
}

function buildProxyAuthHeader(url: URL): string | undefined {
  if (url.username === '' && url.password === '') return undefined
  const username = safeDecodeComponent(url.username)
  const password = safeDecodeComponent(url.password)
  return `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`
}

function unbracketHost(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '')
}

/** Single-port loopback HTTP/CONNECT proxy gateway controlled by DSH-CVR. */
export class CvrEgressGateway {
  private server: http.Server | undefined
  private boundPort: number | undefined
  private routing: GatewayRoutingState = {
    upstreamKind: 'none',
    upstreamUrl: undefined,
    failClosed: true,
    allowedHosts: [],
    blockedHosts: [],
    requestTagHeader: '',
    reservedPorts: new Set(),
  }

  private totalRequests = 0
  private proxiedRequests = 0
  private directRequests = 0
  private blockedRequests = 0
  private failedRequests = 0
  private activeTunnels = 0
  private readonly activeSockets = new Set<Duplex>()
  private lastHost: string | undefined
  private lastUpstream: string | undefined
  private lastError: string | undefined

  private trackSocket(socket: Duplex): void {
    this.activeSockets.add(socket)
    socket.once('close', () => {
      this.activeSockets.delete(socket)
    })
  }

  /** Whether the loopback listener is currently bound. */
  get isRunning(): boolean {
    return this.server !== undefined && this.boundPort !== undefined
  }

  /** Loopback URL (`http://127.0.0.1:<port>`) when running. */
  get url(): string | undefined {
    return this.boundPort === undefined ? undefined : `http://127.0.0.1:${String(this.boundPort)}`
  }

  /** Bound port number when running. */
  get port(): number | undefined {
    return this.boundPort
  }

  /** Snapshot current traffic counters. */
  getStats(): CvrTrafficStats {
    return {
      totalRequests: this.totalRequests,
      proxiedRequests: this.proxiedRequests,
      directRequests: this.directRequests,
      blockedRequests: this.blockedRequests,
      failedRequests: this.failedRequests,
      activeTunnels: this.activeTunnels,
      lastHost: this.lastHost,
      lastUpstream: this.lastUpstream,
      lastError: this.lastError,
    }
  }

  /** Replace the routing policy atomically without restarting the listening socket. */
  updateRouting(next: GatewayRoutingState): void {
    const ports = new Set(next.reservedPorts)
    if (this.boundPort !== undefined) ports.add(this.boundPort)
    this.routing = { ...next, reservedPorts: ports }
  }

  /** Bind the loopback HTTP/CONNECT proxy listener. */
  async start(preferredPort: number): Promise<string> {
    if (this.server !== undefined && this.boundPort !== undefined) {
      return `http://127.0.0.1:${String(this.boundPort)}`
    }
    const server = http.createServer((req, res) => {
      this.handleHttpRequest(req, res)
    })
    server.on('connect', (req, clientSocket, head) => {
      this.handleConnect(req, clientSocket, head)
    })
    server.on('clientError', (_error, socket) => {
      if (!socket.destroyed) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
    })

    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error): void => {
        server.off('listening', onListening)
        reject(error)
      }
      const onListening = (): void => {
        server.off('error', onError)
        resolve()
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(preferredPort, '127.0.0.1')
    })

    const address = server.address()
    if (address === null || typeof address === 'string') {
      server.close()
      throw new Error('cvr-proxy: gateway failed to bind a TCP loopback port')
    }
    this.server = server
    this.boundPort = address.port
    const ports = new Set(this.routing.reservedPorts)
    ports.add(address.port)
    this.routing = { ...this.routing, reservedPorts: ports }
    return `http://127.0.0.1:${String(address.port)}`
  }

  /** Close the loopback listener and destroy all active CONNECT tunnel sockets cleanly. */
  async stop(): Promise<void> {
    const server = this.server
    this.server = undefined
    this.boundPort = undefined
    for (const socket of this.activeSockets) {
      socket.destroy()
    }
    this.activeSockets.clear()
    if (server === undefined) return
    await new Promise<void>((resolve) => {
      server.close(() => { resolve() })
      server.closeAllConnections?.()
    })
  }

  private resolveUpstream():
    | { readonly kind: 'direct' }
    | { readonly kind: 'proxy'; readonly url: URL }
    | { readonly kind: 'blocked'; readonly reason: string } {
    const r = this.routing
    if (r.upstreamKind === 'direct') return { kind: 'direct' }
    if (r.upstreamKind === 'none') {
      return r.failClosed
        ? { kind: 'blocked', reason: 'DSH-CVR gateway routing is disabled (fail-closed)' }
        : { kind: 'direct' }
    }
    if (r.upstreamUrl === undefined || r.upstreamUrl.trim() === '') {
      return r.failClosed
        ? { kind: 'blocked', reason: `upstream ${r.upstreamKind} is not ready (fail-closed)` }
        : { kind: 'direct' }
    }
    const parsed = URL.parse(r.upstreamUrl)
    if (parsed === null || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
      return r.failClosed
        ? { kind: 'blocked', reason: 'invalid upstream proxy URL (fail-closed)' }
        : { kind: 'direct' }
    }
    return { kind: 'proxy', url: parsed }
  }

  private handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    this.totalRequests += 1
    const rawUrl = req.url ?? ''
    const targetUrl = URL.parse(rawUrl)
    if (targetUrl === null || (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:')) {
      this.blockedRequests += 1
      this.lastError = `invalid proxy request URL: ${rawUrl}`
      sendHttpError(res, 400, 'DSH-CVR gateway accepts absolute http/https proxy URLs only')
      return
    }
    const port = targetUrl.port !== ''
      ? Number.parseInt(targetUrl.port, 10)
      : targetUrl.protocol === 'https:' ? 443 : 80
    this.lastHost = targetUrl.hostname

    if (isSelfLoopTarget(targetUrl.hostname, port, this.routing.reservedPorts)) {
      this.blockedRequests += 1
      this.lastError = `blocked self-loop to ${targetUrl.hostname}:${String(port)}`
      sendHttpError(res, 403, 'DSH-CVR gateway blocked loopback self-reference')
      return
    }

    const decision = evaluateDestination(targetUrl.hostname, this.routing.allowedHosts, this.routing.blockedHosts)
    if (!decision.allowed) {
      this.blockedRequests += 1
      this.lastError = `${targetUrl.hostname}: ${decision.reason}`
      sendHttpError(res, 403, `DSH-CVR gateway blocked ${targetUrl.hostname}: ${decision.reason}`)
      return
    }

    const upstream = this.resolveUpstream()
    if (upstream.kind === 'blocked') {
      this.blockedRequests += 1
      this.lastError = upstream.reason
      sendHttpError(res, 502, `DSH-CVR gateway: ${upstream.reason}`)
      return
    }

    const outgoingHeaders: http.OutgoingHttpHeaders = { ...req.headers }
    delete outgoingHeaders['proxy-connection']
    delete outgoingHeaders['proxy-authorization']
    const tagHeader = parseHeaderSafe(this.routing.requestTagHeader)
    if (tagHeader !== undefined) {
      outgoingHeaders[tagHeader] = upstream.kind === 'proxy' ? this.routing.upstreamKind : 'direct'
    }

    let requestOptions: http.RequestOptions | https.RequestOptions
    let useTls = false
    if (upstream.kind === 'proxy') {
      useTls = upstream.url.protocol === 'https:'
      const proxyHost = unbracketHost(upstream.url.hostname)
      const proxyPort = upstream.url.port !== ''
        ? Number.parseInt(upstream.url.port, 10)
        : useTls ? 443 : 80
      this.proxiedRequests += 1
      this.lastUpstream = `${proxyHost}:${String(proxyPort)}`
      const authHeader = buildProxyAuthHeader(upstream.url)
      if (authHeader !== undefined) {
        outgoingHeaders['proxy-authorization'] = authHeader
      }
      outgoingHeaders.host = targetUrl.host
      requestOptions = {
        hostname: proxyHost,
        port: proxyPort,
        method: req.method,
        path: targetUrl.href,
        headers: outgoingHeaders,
        ...(useTls
          ? {
              // Node derives TLS host verification from the Host header (the destination origin)
              // unless pinned to the upstream proxy's own hostname/IP here.
              servername: net.isIP(proxyHost) ? undefined : proxyHost,
              checkServerIdentity: (_host: string, cert: tls.PeerCertificate) => tls.checkServerIdentity(proxyHost, cert),
            }
          : {}),
      }
    } else {
      useTls = targetUrl.protocol === 'https:'
      this.directRequests += 1
      this.lastUpstream = 'direct'
      outgoingHeaders.host = targetUrl.host
      requestOptions = {
        hostname: targetUrl.hostname,
        port,
        method: req.method,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        headers: outgoingHeaders,
      }
    }

    const proxyReq = (useTls ? https.request : http.request)(requestOptions, (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers)
      proxyRes.pipe(res)
    })
    proxyReq.on('error', (error) => {
      this.failedRequests += 1
      this.lastError = error.message
      sendHttpError(res, 502, `DSH-CVR gateway upstream error: ${error.message}`)
    })
    req.on('aborted', () => { proxyReq.destroy() })
    res.on('close', () => {
      if (!res.writableEnded) proxyReq.destroy()
    })
    req.pipe(proxyReq)
  }

  private handleConnect(req: http.IncomingMessage, clientSocket: Duplex, head: Buffer): void {
    this.totalRequests += 1
    const target = parseConnectTarget(req.url ?? '')
    if (target === undefined) {
      this.blockedRequests += 1
      this.lastError = `invalid CONNECT target: ${req.url ?? ''}`
      sendConnectStatus(clientSocket, 400, 'Bad Request', 'Invalid CONNECT target')
      return
    }
    this.lastHost = target.host

    if (isSelfLoopTarget(target.host, target.port, this.routing.reservedPorts)) {
      this.blockedRequests += 1
      this.lastError = `blocked self-loop CONNECT to ${target.host}:${String(target.port)}`
      sendConnectStatus(clientSocket, 403, 'Forbidden', 'Loopback self-reference blocked')
      return
    }

    const decision = evaluateDestination(target.host, this.routing.allowedHosts, this.routing.blockedHosts)
    if (!decision.allowed) {
      this.blockedRequests += 1
      this.lastError = `${target.host}: ${decision.reason}`
      sendConnectStatus(clientSocket, 403, 'Forbidden', decision.reason)
      return
    }

    const upstream = this.resolveUpstream()
    if (upstream.kind === 'blocked') {
      this.blockedRequests += 1
      this.lastError = upstream.reason
      sendConnectStatus(clientSocket, 502, 'Bad Gateway', upstream.reason)
      return
    }

    this.trackSocket(clientSocket)
    this.activeTunnels += 1
    let closed = false
    const release = (): void => {
      if (closed) return
      closed = true
      this.activeTunnels = Math.max(0, this.activeTunnels - 1)
    }
    clientSocket.once('close', release)
    clientSocket.once('error', release)

    if (upstream.kind === 'direct') {
      this.directRequests += 1
      this.lastUpstream = 'direct'
      let tunnelEstablished = false
      const upstreamSocket = net.connect(target.port, target.host, () => {
        if (clientSocket.destroyed) {
          upstreamSocket.destroy()
          return
        }
        tunnelEstablished = true
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (head.length > 0) upstreamSocket.write(head)
        upstreamSocket.pipe(clientSocket)
        clientSocket.pipe(upstreamSocket)
      })
      upstreamSocket.once('close', () => {
        if (tunnelEstablished) return
        tunnelEstablished = true
        this.failedRequests += 1
        this.lastError = 'upstream closed before CONNECT established'
        release()
        sendConnectStatus(clientSocket, 502, 'Bad Gateway', 'Upstream closed before CONNECT established')
      })
      upstreamSocket.on('error', (error) => {
        this.failedRequests += 1
        this.lastError = error.message
        release()
        if (!tunnelEstablished) {
          tunnelEstablished = true
          sendConnectStatus(clientSocket, 502, 'Bad Gateway', error.message)
        } else {
          clientSocket.destroy()
        }
      })
      this.trackSocket(upstreamSocket)
      clientSocket.on('close', () => { upstreamSocket.destroy() })
      return
    }

    this.proxiedRequests += 1
    const useTls = upstream.url.protocol === 'https:'
    const proxyHost = unbracketHost(upstream.url.hostname)
    const proxyPort = upstream.url.port !== ''
      ? Number.parseInt(upstream.url.port, 10)
      : useTls ? 443 : 80
    this.lastUpstream = `${proxyHost}:${String(proxyPort)}`
    const authHeader = buildProxyAuthHeader(upstream.url)

    const onConnected = (): void => {
      const targetAuthority = target.host.includes(':') ? `[${target.host}]:${String(target.port)}` : `${target.host}:${String(target.port)}`
      const connectHeaders = [
        `CONNECT ${targetAuthority} HTTP/1.1`,
        `Host: ${targetAuthority}`,
        ...(authHeader !== undefined ? [`Proxy-Authorization: ${authHeader}`] : []),
        'Connection: keep-alive',
        '',
        '',
      ]
      proxySocket.write(connectHeaders.join('\r\n'))
    }

    const proxySocket: Duplex = useTls
      ? tls.connect({
          host: proxyHost,
          port: proxyPort,
          servername: net.isIP(proxyHost) ? undefined : proxyHost,
        }, onConnected)
      : net.connect(proxyPort, proxyHost, onConnected)
    this.trackSocket(proxySocket)

    let handshakeDone = false
    let buffered = Buffer.alloc(0)
    const onProxyData = (chunk: Buffer): void => {
      if (handshakeDone) return
      buffered = Buffer.concat([buffered, chunk])
      const headerEnd = buffered.indexOf('\r\n\r\n')
      if (headerEnd === -1) {
        if (buffered.length > 16_384) {
          handshakeDone = true
          this.failedRequests += 1
          this.lastError = 'upstream CONNECT response header too large'
          proxySocket.destroy()
          release()
          sendConnectStatus(clientSocket, 502, 'Bad Gateway', 'Upstream header overflow')
        }
        return
      }
      handshakeDone = true
      proxySocket.off('data', onProxyData)
      const statusLine = buffered.subarray(0, headerEnd).toString('latin1').split('\r\n')[0] ?? ''
      const match = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine)
      const statusCode = match?.[1] ? Number.parseInt(match[1], 10) : 502
      if (statusCode !== 200) {
        this.failedRequests += 1
        this.lastError = `upstream CONNECT rejected: ${statusLine}`
        proxySocket.destroy()
        release()
        sendConnectStatus(clientSocket, 502, 'Bad Gateway', `Upstream rejected CONNECT (${statusLine})`)
        return
      }
      if (clientSocket.destroyed) {
        proxySocket.destroy()
        return
      }
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      const remainder = buffered.subarray(headerEnd + 4)
      if (remainder.length > 0) clientSocket.write(remainder)
      if (head.length > 0) proxySocket.write(head)
      proxySocket.pipe(clientSocket)
      clientSocket.pipe(proxySocket)
    }

    proxySocket.on('data', onProxyData)
    proxySocket.once('close', () => {
      if (handshakeDone) return
      handshakeDone = true
      this.failedRequests += 1
      this.lastError = 'upstream closed before CONNECT response'
      release()
      sendConnectStatus(clientSocket, 502, 'Bad Gateway', 'Upstream closed before CONNECT response')
    })
    proxySocket.on('error', (error) => {
      this.failedRequests += 1
      this.lastError = error.message
      release()
      if (!handshakeDone) {
        handshakeDone = true
        sendConnectStatus(clientSocket, 502, 'Bad Gateway', error.message)
      } else {
        clientSocket.destroy()
      }
    })
    clientSocket.on('close', () => { proxySocket.destroy() })
  }
}
