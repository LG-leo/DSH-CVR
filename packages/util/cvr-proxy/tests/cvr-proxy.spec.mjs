import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildIsolatedMihomoConfig, stripLockedProfileSections } from '../src/config-generator.ts'
import { CvrEgressGateway } from '../src/gateway.ts'
import { resolveKernelBinary, sanitizeProcessName } from '../src/kernel.ts'
import { evaluateDestination, isLoopbackHostname, isSelfLoopTarget, matchesHostPattern } from '../src/policy-rules.ts'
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
  assert.match(args[1] ?? '', /^--proxy-bypass-list=<-loopback>/)

  const electronCfg = resolveElectronProxyConfig(managed)
  assert.equal(electronCfg.mode, 'fixed_servers')
  assert.equal(electronCfg.proxyRules, 'http://127.0.0.1:17889')
  assert.match(electronCfg.proxyBypassRules ?? '', /<local>,<-loopback>/)
})
