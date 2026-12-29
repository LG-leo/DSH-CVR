import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildIsolatedMihomoConfig, stripLockedProfileSections } from '../src/config-generator.ts'
import {
  cvrProxyConfigFilePath,
  mergeCvrProxyConfig,
  readPersistedCvrProxyConfig,
  savePersistedCvrProxyConfig,
} from '../src/config-store.ts'
import { CvrEgressGateway } from '../src/gateway.ts'
import { CvrKernelManager, resolveKernelBinary, sanitizeProcessName } from '../src/kernel.ts'
import { evaluateDestination, isLoopbackHostname, isSelfLoopTarget, matchesHostPattern } from '../src/policy-rules.ts'
import { CvrProxyService } from '../src/service.ts'
import { DEFAULT_CVR_PROXY_CONFIG } from '../src/types.ts'
import { resolveChromiumProxyArgs, resolveElectronProxyConfig } from '../../http-proxy/src/policy.ts'

test('sanitizeProcessName prevents colliding with Clash Verge Rev names', () => {
  assert.equal(sanitizeProcessName('clash-verge'), 'dsh-cvr-mihomo')
  assert.equal(sanitizeProcessName('verge-mihomo'), 'dsh-cvr-mihomo')
  assert.equal(sanitizeProcessName('mihomo'), 'dsh-cvr-mihomo')
  assert.equal(sanitizeProcessName('custom-dsh-core'), 'custom-dsh-core')
  assert.equal(sanitizeProcessName('../escape'), 'escape')
})

test('buildIsolatedMihomoConfig locks loopback, disables TUN/LAN/DNS, and strips unsafe profile keys', () => {
  const unsafeProfile = [
    'mixed-port: 7897',
    'allow-lan: true',
    'bind-address: 0.0.0.0',
    'external-controller: 0.0.0.0:9090',
    'secret: weak',
    'tun:',
    '  enable: true',
    '  stack: system',
    'dns:',
    '  enable: true',
    'proxies:',
    '  - name: node-a',
    '    type: http',
    '    server: 198.51.100.1',
    '    port: 8080',
    'rules:',
    '  - MATCH,node-a',
  ].join('\n')

  const stripped = stripLockedProfileSections(unsafeProfile)
  assert.equal(stripped.includes('allow-lan'), false)
  assert.equal(stripped.includes('0.0.0.0'), false)
  assert.equal(stripped.includes('stack: system'), false)
  assert.equal(stripped.includes('node-a'), true)

  const config = buildIsolatedMihomoConfig({
    mixedPort: 17890,
    controllerPort: 19097,
    secret: 'test-secret-token',
    profileYaml: unsafeProfile,
  })
  assert.match(config, /^mixed-port: 17890$/m)
  assert.match(config, /^bind-address: 127\.0\.0\.1$/m)
  assert.match(config, /^allow-lan: false$/m)
  assert.match(config, /^external-controller: 127\.0\.0\.1:19097$/m)
  assert.match(config, /^secret: "test-secret-token"$/m)
  assert.match(config, /tun:\n  enable: false/m)
  assert.match(config, /dns:\n  enable: false/m)
  assert.match(config, /name: node-a/m)
})

test('evaluateDestination enforces blockedHosts over allowedHosts and self-loop protection', () => {
  assert.equal(matchesHostPattern('api.openai.com', '*.openai.com'), true)
  assert.equal(matchesHostPattern('openai.com', '.openai.com'), true)
  assert.equal(matchesHostPattern('evil.com', 'openai.com'), false)

  assert.equal(evaluateDestination('api.openai.com', ['openai.com'], []).allowed, true)
  assert.equal(evaluateDestination('evil.com', ['openai.com'], []).allowed, false)
  assert.equal(evaluateDestination('sub.openai.com', ['openai.com'], ['sub.openai.com']).allowed, false)

  assert.equal(isLoopbackHostname('127.0.0.1'), true)
  assert.equal(isLoopbackHostname('127.0.0.53'), true)
  assert.equal(isLoopbackHostname('localhost'), true)
  assert.equal(isLoopbackHostname('::1'), true)
  assert.equal(isLoopbackHostname('example.com'), false)
  assert.equal(isSelfLoopTarget('127.0.0.1', 17889, new Set([17889, 19097])), true)
  assert.equal(isSelfLoopTarget('example.com', 17889, new Set([17889, 19097])), false)
})

test('resolveKernelBinary locates external binary outside app archive', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-cvr-kernel-test-'))
  try {
    const kernelDir = join(dir, 'kernel')
    const { mkdir } = await import('node:fs/promises')
    await mkdir(kernelDir, { recursive: true })
    const fakeBin = join(kernelDir, process.platform === 'win32' ? 'verge-mihomo.exe' : 'verge-mihomo')
    await writeFile(fakeBin, 'fake-kernel')
    const res = resolveKernelBinary(
      { kernelPath: '', processName: 'clash-verge' },
      { dataDir: dir },
    )
    assert.equal(res.found, true)
    assert.equal(res.source, 'data-dir')
    assert.equal(res.processName, 'dsh-cvr-mihomo')
    assert.equal(res.path, fakeBin)

    // Verify extraResources location (`<resourcesPath>/cvr-kernel`) for --with-kernel bundles.
    const resourcesDir = join(dir, 'App.app', 'Contents', 'Resources')
    const bundledKernelDir = join(resourcesDir, 'cvr-kernel')
    await mkdir(bundledKernelDir, { recursive: true })
    const bundledBin = join(bundledKernelDir, process.platform === 'win32' ? 'verge-mihomo.exe' : 'verge-mihomo')
    await writeFile(bundledBin, 'bundled-kernel')
    const bundledRes = resolveKernelBinary(
      { kernelPath: '', processName: 'dsh-cvr-mihomo' },
      { dataDir: join(dir, 'empty-data'), resourcesPath: resourcesDir },
    )
    assert.equal(bundledRes.found, true)
    assert.equal(bundledRes.source, 'app-sibling')
    assert.equal(bundledRes.path, bundledBin)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('CvrEgressGateway enforces fail-closed, allow/deny policy, and route header forwarding', async () => {
  let receivedTag = ''
  const upstream = http.createServer((req, res) => {
    receivedTag = String(req.headers['x-dsh-cvr-route'] ?? '')
    res.writeHead(200, { 'Content-Type': 'text/plain' })
    res.end('ok-from-upstream')
  })
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve))
  const upstreamPort = upstream.address().port

  const gateway = new CvrEgressGateway()
  try {
    const gatewayUrl = await gateway.start(0)
    const gwPort = new URL(gatewayUrl).port

    // 1. Fail-closed blocks when upstream is unavailable.
    gateway.updateRouting({
      upstreamKind: 'cvr-sidecar',
      upstreamUrl: undefined,
      failClosed: true,
      allowedHosts: [],
      blockedHosts: [],
      requestTagHeader: 'X-DSH-CVR-Route',
      reservedPorts: new Set([Number(gwPort)]),
    })
    const closedStatus = await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: Number(gwPort),
        method: 'GET',
        path: 'http://example.com/hello',
      }, (res) => {
        res.resume()
        res.on('end', () => resolve(res.statusCode))
      })
      req.on('error', reject)
      req.end()
    })
    assert.equal(closedStatus, 502)

    // 2. Denylist blocks before forwarding.
    gateway.updateRouting({
      upstreamKind: 'cvr-sidecar',
      upstreamUrl: `http://127.0.0.1:${String(upstreamPort)}`,
      failClosed: true,
      allowedHosts: [],
      blockedHosts: ['blocked.example'],
      requestTagHeader: 'X-DSH-CVR-Route',
      reservedPorts: new Set([Number(gwPort)]),
    })
    const blockedStatus = await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: Number(gwPort),
        method: 'GET',
        path: 'http://blocked.example/secret',
      }, (res) => {
        res.resume()
        res.on('end', () => resolve(res.statusCode))
      })
      req.on('error', reject)
      req.end()
    })
    assert.equal(blockedStatus, 403)

    // 3. Allowed request forwards through upstream proxy with route tag header.
    const okResult = await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: Number(gwPort),
        method: 'GET',
        path: 'http://allowed.example/ping',
      }, (res) => {
        let body = ''
        res.on('data', chunk => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode, body }))
      })
      req.on('error', reject)
      req.end()
    })
    assert.equal(okResult.status, 200)
    assert.equal(okResult.body, 'ok-from-upstream')
    assert.equal(receivedTag, 'cvr-sidecar')
    assert.equal(gateway.getStats().proxiedRequests, 1)
    assert.equal(gateway.getStats().blockedRequests, 2)
  } finally {
    await gateway.stop()
    await new Promise(resolve => upstream.close(resolve))
  }
})

test('Chromium and Electron proxy helpers keep loopback bypassed', () => {
  const managed = {
    httpProxy: 'http://127.0.0.1:17889',
    httpsProxy: 'http://127.0.0.1:17889',
    noProxy: 'localhost,127.0.0.1',
    source: 'managed',
  }
  const args = resolveChromiumProxyArgs(managed)
  assert.equal(args[0], '--proxy-server=http://127.0.0.1:17889')
  const chromiumBypass = (args[1] ?? '').replace(/^--proxy-bypass-list=/, '').split(';')
  assert.deepEqual(chromiumBypass, ['<-loopback>', 'localhost', '127.0.0.1', '::1'])

  const electronCfg = resolveElectronProxyConfig(managed)
  assert.equal(electronCfg.mode, 'fixed_servers')
  assert.equal(electronCfg.proxyRules, 'http://127.0.0.1:17889')
  const electronBypass = (electronCfg.proxyBypassRules ?? '').split(',')
  assert.deepEqual(electronBypass, chromiumBypass)
  assert.equal(electronBypass.includes('<local>'), false)
})

test('config-store persists and validates settings with owner-only permissions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-cvr-config-test-'))
  try {
    assert.deepEqual(readPersistedCvrProxyConfig(dir), {})

    const saved = mergeCvrProxyConfig(DEFAULT_CVR_PROXY_CONFIG, {
      mode: 'external-proxy',
      gatewayPort: 18001,
      externalProxyUrl: 'https://alice:s3cr3t@127.0.0.1:8443',
      allowedHosts: ['api.example.com', '  '],
      blockedHosts: ['ads.example.com'],
      processName: 'clash-verge',
    })
    await savePersistedCvrProxyConfig(dir, saved)

    const loaded = readPersistedCvrProxyConfig(dir)
    assert.equal(loaded.mode, 'external-proxy')
    assert.equal(loaded.gatewayPort, 18001)
    assert.equal(loaded.externalProxyUrl, 'https://alice:s3cr3t@127.0.0.1:8443')
    assert.deepEqual(loaded.allowedHosts, ['api.example.com'])
    assert.deepEqual(loaded.blockedHosts, ['ads.example.com'])
    assert.equal(loaded.processName, 'dsh-cvr-mihomo')

    if (process.platform !== 'win32') {
      const info = await stat(cvrProxyConfigFilePath(dir))
      assert.equal(info.mode & 0o777, 0o600)
    }

    await writeFile(cvrProxyConfigFilePath(dir), '{not-valid-json', 'utf8')
    assert.deepEqual(readPersistedCvrProxyConfig(dir), {})

    await writeFile(cvrProxyConfigFilePath(dir), JSON.stringify({
      mode: 'invalid-mode',
      gatewayPort: 99999,
      cvrMixedPort: 0,
      failClosed: false,
    }), 'utf8')
    assert.deepEqual(readPersistedCvrProxyConfig(dir), { failClosed: false })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('CvrKernelManager transitions to error instead of staying stuck in starting when profilePath is missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-cvr-start-err-test-'))
  try {
    const fakeBin = join(dir, process.platform === 'win32' ? 'fake-mihomo.exe' : 'fake-mihomo')
    await writeFile(fakeBin, 'fake-binary', { mode: 0o755 })
    const manager = new CvrKernelManager({ dataDir: dir })
    const config = mergeCvrProxyConfig(DEFAULT_CVR_PROXY_CONFIG, {
      kernelPath: fakeBin,
      profilePath: join(dir, 'does-not-exist.yaml'),
    })
    await assert.rejects(() => manager.start(config))
    assert.equal(manager.currentState, 'error')
    assert.ok(manager.error !== undefined && manager.error.length > 0)
    assert.equal(manager.apiUrl, undefined)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('CvrKernelManager.stop escalates to SIGKILL when a child ignores SIGTERM', { skip: process.platform === 'win32' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-cvr-kill-test-'))
  try {
    const manager = new CvrKernelManager({ dataDir: dir })
    const stubborn = spawn(process.execPath, [
      '-e',
      'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000); console.log("READY");',
    ], { stdio: ['ignore', 'pipe', 'pipe'] })

    await new Promise((resolve, reject) => {
      stubborn.stdout.once('data', resolve)
      stubborn.once('error', reject)
    })

    // Attach the real stubborn child to the manager internals to verify stop() escalation.
    manager.child = stubborn
    manager.state = 'running'

    const startedAt = Date.now()
    await manager.stop(150)
    const elapsedMs = Date.now() - startedAt

    assert.equal(manager.currentState, 'stopped')
    assert.equal(manager.pid, undefined)
    assert.ok(stubborn.exitCode !== null || stubborn.signalCode === 'SIGKILL')
    assert.ok(elapsedMs < 2_000, `expected stop() to escalate promptly, took ${String(elapsedMs)}ms`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('CvrEgressGateway forwards Proxy-Authorization and strips client proxy-authorization headers', async () => {
  const seenAuth = []
  const upstream = http.createServer((req, res) => {
    seenAuth.push(req.headers['proxy-authorization'] ?? null)
    res.writeHead(200, { 'Content-Type': 'text/plain' })
    res.end('ok')
  })
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve))
  const upstreamPort = upstream.address().port

  const gateway = new CvrEgressGateway()
  try {
    const gatewayUrl = await gateway.start(0)
    const gwPort = Number(new URL(gatewayUrl).port)

    const doRequest = () => new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: gwPort,
        method: 'GET',
        path: 'http://example.com/auth-check',
        headers: { 'Proxy-Authorization': 'Basic Y2xpZW50OmxlYWs=' },
      }, (res) => {
        res.resume()
        res.on('end', () => resolve(res.statusCode))
      })
      req.on('error', reject)
      req.end()
    })

    // 1. Upstream with credentials sends its own Basic auth, replacing any client header.
    gateway.updateRouting({
      upstreamKind: 'external-proxy',
      upstreamUrl: `http://alice:p%40ss@127.0.0.1:${String(upstreamPort)}`,
      failClosed: true,
      allowedHosts: [],
      blockedHosts: [],
      requestTagHeader: '',
      reservedPorts: new Set([gwPort]),
    })
    assert.equal(await doRequest(), 200)
    assert.equal(seenAuth[0], `Basic ${Buffer.from('alice:p@ss').toString('base64')}`)

    // 2. Upstream without credentials strips client Proxy-Authorization.
    gateway.updateRouting({
      upstreamKind: 'external-proxy',
      upstreamUrl: `http://127.0.0.1:${String(upstreamPort)}`,
      failClosed: true,
      allowedHosts: [],
      blockedHosts: [],
      requestTagHeader: '',
      reservedPorts: new Set([gwPort]),
    })
    assert.equal(await doRequest(), 200)
    assert.equal(seenAuth[1], null)
  } finally {
    await gateway.stop()
    await new Promise(resolve => upstream.close(resolve))
  }
})

test('CvrEgressGateway connects to HTTPS upstream proxy with TLS and Proxy-Authorization for HTTP and CONNECT', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-cvr-tls-proxy-test-'))
  try {
    const caKeyPath = join(dir, 'ca.key')
    const caCertPath = join(dir, 'ca.crt')
    const keyPath = join(dir, 'server.key')
    const csrPath = join(dir, 'server.csr')
    const certPath = join(dir, 'server.crt')
    const extPath = join(dir, 'openssl.cnf')
    await writeFile(extPath, [
      '[req]',
      'distinguished_name = dn',
      'prompt = no',
      '',
      '[dn]',
      'CN = localhost',
      '',
      '[v3_ca]',
      'basicConstraints = critical,CA:TRUE',
      'keyUsage = critical,keyCertSign,cRLSign',
      'subjectKeyIdentifier = hash',
      '',
      '[v3_leaf]',
      'basicConstraints = critical,CA:FALSE',
      'keyUsage = critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage = serverAuth',
      'subjectKeyIdentifier = hash',
      'authorityKeyIdentifier = keyid,issuer',
      'subjectAltName = DNS:localhost,IP:127.0.0.1',
      '',
    ].join('\n'), 'utf8')
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', caKeyPath, '-out', caCertPath, '-days', '1',
      '-config', extPath, '-extensions', 'v3_ca',
      '-subj', '/CN=DSH-CVR Test CA',
    ], { stdio: 'pipe' })
    execFileSync('openssl', [
      'req', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', keyPath, '-out', csrPath,
      '-config', extPath,
      '-subj', '/CN=localhost',
    ], { stdio: 'pipe' })
    execFileSync('openssl', [
      'x509', '-req', '-in', csrPath,
      '-CA', caCertPath, '-CAkey', caKeyPath, '-CAcreateserial',
      '-out', certPath, '-days', '1',
      '-extfile', extPath, '-extensions', 'v3_leaf',
    ], { stdio: 'pipe' })

    const script = `
import assert from 'node:assert/strict'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { readFileSync } from 'node:fs'
import { CvrEgressGateway } from ${JSON.stringify(new URL('../src/gateway.ts', import.meta.url).href)}

const key = readFileSync(${JSON.stringify(keyPath)})
const cert = readFileSync(${JSON.stringify(certPath)})
const expectedAuth = 'Basic ' + Buffer.from('bob:secret!').toString('base64')
let httpAuth = ''
let connectAuth = ''

const tlsProxy = https.createServer({ key, cert }, (req, res) => {
  httpAuth = String(req.headers['proxy-authorization'] ?? '')
  res.writeHead(200, { 'Content-Type': 'text/plain' })
  res.end('https-proxy-ok')
})
tlsProxy.on('connect', (req, clientSocket) => {
  connectAuth = String(req.headers['proxy-authorization'] ?? '')
  if (connectAuth !== expectedAuth) {
    clientSocket.write('HTTP/1.1 407 Proxy Authentication Required\\r\\n\\r\\n')
    clientSocket.destroy()
    return
  }
  clientSocket.write('HTTP/1.1 200 Connection Established\\r\\n\\r\\n')
  clientSocket.on('data', (chunk) => {
    clientSocket.write(chunk)
  })
})
await new Promise(resolve => tlsProxy.listen(0, '127.0.0.1', resolve))
const proxyPort = tlsProxy.address().port

const gateway = new CvrEgressGateway()
try {
  const gatewayUrl = await gateway.start(0)
  const gwPort = Number(new URL(gatewayUrl).port)
  gateway.updateRouting({
    upstreamKind: 'external-proxy',
    upstreamUrl: 'https://bob:secret%21@127.0.0.1:' + String(proxyPort),
    failClosed: true,
    allowedHosts: [],
    blockedHosts: [],
    requestTagHeader: '',
    reservedPorts: new Set([gwPort]),
  })

  // HTTP forward request through HTTPS upstream proxy.
  const fwd = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: gwPort,
      method: 'GET',
      path: 'http://example.com/via-tls',
    }, (res) => {
      let body = ''
      res.on('data', chunk => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode, body }))
    })
    req.on('error', reject)
    req.end()
  })
  assert.equal(fwd.status, 200, fwd.body)
  assert.equal(fwd.body, 'https-proxy-ok')
  assert.equal(httpAuth, expectedAuth)

  // CONNECT tunnel through HTTPS upstream proxy.
  const echoed = await new Promise((resolve, reject) => {
    const sock = net.connect(gwPort, '127.0.0.1', () => {
      sock.write('CONNECT example.com:443 HTTP/1.1\\r\\nHost: example.com:443\\r\\n\\r\\n')
    })
    let stage = 'headers'
    let buf = ''
    sock.on('data', (chunk) => {
      if (stage === 'headers') {
        buf += chunk.toString('utf8')
        const idx = buf.indexOf('\\r\\n\\r\\n')
        if (idx !== -1) {
          assert.match(buf.slice(0, idx), /^HTTP\\/1\\.1 200/)
          stage = 'echo'
          sock.write('ping-tunnel')
        }
      } else {
        sock.destroy()
        resolve(chunk.toString('utf8'))
      }
    })
    sock.on('error', reject)
  })
  assert.equal(echoed, 'ping-tunnel')
  assert.equal(connectAuth, expectedAuth)
} finally {
  await gateway.stop()
  await new Promise(resolve => tlsProxy.close(resolve))
}
`
    const runnerPath = join(dir, 'tls-test-runner.mjs')
    await writeFile(runnerPath, script, 'utf8')
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--experimental-strip-types', runnerPath], {
        env: { ...process.env, NODE_EXTRA_CA_CERTS: caCertPath },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stderr = ''
      child.stderr.on('data', chunk => { stderr += chunk })
      child.once('exit', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`TLS proxy subprocess failed (code=${String(code)}): ${stderr}`))
      })
      child.once('error', reject)
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('CvrEgressGateway.stop closes active CONNECT tunnels instead of hanging', async () => {
  let upstreamClosed = false
  const targetServer = net.createServer((socket) => {
    socket.on('close', () => { upstreamClosed = true })
    // Keep the tunnel socket open indefinitely until the gateway tears it down.
  })
  await new Promise(resolve => targetServer.listen(0, '127.0.0.1', resolve))
  const targetPort = targetServer.address().port

  const gateway = new CvrEgressGateway()
  let clientClosed = false
  let clientSocket
  try {
    const gatewayUrl = await gateway.start(0)
    const gwPort = Number(new URL(gatewayUrl).port)
    gateway.updateRouting({
      upstreamKind: 'direct',
      upstreamUrl: undefined,
      failClosed: true,
      allowedHosts: [],
      blockedHosts: [],
      requestTagHeader: '',
      reservedPorts: new Set([gwPort]),
    })

    await new Promise((resolve, reject) => {
      clientSocket = net.connect(gwPort, '127.0.0.1', () => {
        clientSocket.write(`CONNECT 127.0.0.1:${String(targetPort)} HTTP/1.1\r\nHost: 127.0.0.1:${String(targetPort)}\r\n\r\n`)
      })
      clientSocket.once('close', () => { clientClosed = true })
      clientSocket.once('data', (chunk) => {
        assert.match(chunk.toString('utf8'), /^HTTP\/1\.1 200 Connection Established/)
        resolve()
      })
      clientSocket.once('error', reject)
    })

    assert.equal(gateway.getStats().activeTunnels, 1)

    const startedAt = Date.now()
    await Promise.race([
      gateway.stop(),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('gateway.stop() hung with open CONNECT tunnel')), 1_000).unref()
      }),
    ])
    assert.ok(Date.now() - startedAt < 1_000)

    await new Promise(resolve => setTimeout(resolve, 25))
    assert.equal(clientClosed, true)
    assert.equal(upstreamClosed, true)
    assert.equal(gateway.getStats().activeTunnels, 0)
  } finally {
    clientSocket?.destroy()
    await gateway.stop()
    await new Promise(resolve => targetServer.close(resolve))
  }
})

test('buildIsolatedMihomoConfig keeps profile DNS when enableDns is true and locks mode: rule', () => {
  const profileWithDns = [
    'mode: global',
    'dns:',
    '  enable: true',
    '  enhanced-mode: fake-ip',
    '  nameserver:',
    '    - https://dns.alidns.com/dns-query',
    'proxies: []',
  ].join('\n')
  const withDns = buildIsolatedMihomoConfig({
    mixedPort: 17890,
    controllerPort: 19097,
    secret: 'tok',
    profileYaml: profileWithDns,
    enableDns: true,
  })
  assert.match(withDns, /^mode: rule$/m)
  assert.doesNotMatch(withDns, /^mode: global$/m)
  assert.match(withDns, /enhanced-mode: fake-ip/m)

  const defaultDns = buildIsolatedMihomoConfig({
    mixedPort: 17890,
    controllerPort: 19097,
    secret: 'tok',
    enableDns: true,
  })
  assert.match(defaultDns, /enhanced-mode: redir-host/m)
  assert.match(defaultDns, /https:\/\/dns\.alidns\.com\/dns-query/m)
})

test('CvrProxyService falls back to external-proxy when kernel is missing and fallbackToExternalProxy is enabled', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'dsh-cvr-fallback-'))
  const service = new CvrProxyService(
    {
      mode: 'cvr-sidecar',
      gatewayPort: 0,
      kernelPath: join(tempDir, 'nonexistent-mihomo'),
      externalProxyUrl: 'http://127.0.0.1:7897',
      failClosed: true,
      fallbackToExternalProxy: true,
      enforceSubprocessProxy: false,
    },
    { dataDir: tempDir },
  )
  try {
    const status = await service.applyConfig({})
    assert.equal(status.upstreamKind, 'external-proxy')
    assert.equal(status.upstreamUrl, 'http://127.0.0.1:7897')
    assert.equal(status.fallbackActive, true)
  } finally {
    await service.dispose()
    await rm(tempDir, { recursive: true, force: true })
  }
})
