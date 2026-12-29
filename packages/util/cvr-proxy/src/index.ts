/**
 * Cordis plugin entry for `@deepseek-ai/dsh-cvr-proxy`.
 *
 * Registers `ctx.cvrProxy`, declares the `cvr-proxy` settings namespace, and mounts loopback
 * owner-authorized HTTP endpoints at `/api/cvr-proxy/*` when `ctx.webserver` is present.
 *
 * @module @deepseek-ai/dsh-cvr-proxy
 */

import { existsSync, readFileSync, watch } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { LOOPBACK_NO_PROXY, installProxyPolicy } from '@deepseek-ai/dsh-http-proxy'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-settings'
import { defaultDshHome } from '@deepseek-ai/dsh-home-paths'
import z from '@deepseek-ai/schemastery'
import {
  readPersistedCvrProxyConfig,
  savePersistedCvrProxyConfig,
} from './config-store.ts'
import { CvrProxyService } from './service.ts'
import {
  CVR_PROXY_SETTINGS_NAMESPACE,
  DEFAULT_CVR_CONTROLLER_PORT,
  DEFAULT_CVR_GATEWAY_PORT,
  DEFAULT_CVR_MIXED_PORT,
  DEFAULT_CVR_PROCESS_NAME,
  DEFAULT_REQUEST_TAG_HEADER,
  type CvrProxyConfigPatch,
} from './types.ts'

export { buildIsolatedMihomoConfig, stripLockedProfileSections } from './config-generator.ts'
export {
  CVR_PROXY_CONFIG_FILENAME,
  cvrProxyConfigFilePath,
  mergeCvrProxyConfig,
  readPersistedCvrProxyConfig,
  savePersistedCvrProxyConfig,
} from './config-store.ts'
export { CvrEgressGateway } from './gateway.ts'
export { CvrKernelManager, resolveKernelBinary, sanitizeProcessName, stageIsolatedBinary } from './kernel.ts'
export { evaluateDestination, isLoopbackHostname, isSelfLoopTarget, matchesHostPattern } from './policy-rules.ts'
export { CvrProxyService } from './service.ts'
export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** DSH-CVR local egress gateway and isolated MetaCubeX/Mihomo sidecar service. */
    cvrProxy: CvrProxyService
  }
}

/** Validated configuration schema for `cvr-proxy`. */
export const Config: z<Config> = z.object({
  mode: z.union(['off', 'gateway-direct', 'cvr-sidecar', 'external-proxy'] as const).default('off'),
  gatewayPort: z.number().default(DEFAULT_CVR_GATEWAY_PORT),
  cvrMixedPort: z.number().default(DEFAULT_CVR_MIXED_PORT),
  cvrControllerPort: z.number().default(DEFAULT_CVR_CONTROLLER_PORT),
  externalProxyUrl: z.string().default('http://127.0.0.1:7897'),
  kernelPath: z.string().default(''),
  profilePath: z.string().default(''),
  failClosed: z.boolean().default(true),
  fallbackToExternalProxy: z.boolean().default(false),
  enableDns: z.boolean().default(false),
  enforceSubprocessProxy: z.boolean().default(true),
  allowedHosts: z.array(z.string()).default([]),
  blockedHosts: z.array(z.string()).default([]),
  requestTagHeader: z.string().default(DEFAULT_REQUEST_TAG_HEADER),
  processName: z.string().default(DEFAULT_CVR_PROCESS_NAME),
})

/** Runtime configuration type matching {@link Config}. */
export type Config = CvrProxyConfigPatch

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > 64 * 1024) throw new Error('request body too large')
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return {}
  const parsed: unknown = JSON.parse(text)
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON object expected')
  }
  return parsed as Record<string, unknown>
}

function handleApiRequest(service: CvrProxyService, dataDir: string) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const sub = url.pathname.replace(/^\/api\/cvr-proxy\/?/, '')
    try {
      if (req.method === 'GET' && sub === 'status') {
        sendJson(res, 200, service.getStatus())
        return
      }
      if (req.method === 'GET' && sub === 'proxies') {
        const groups = await service.listProxyGroups()
        sendJson(res, 200, { groups })
        return
      }
      if (req.method === 'POST' && sub === 'apply') {
        const body = await readJsonBody(req)
        const status = await service.applyConfig(body as CvrProxyConfigPatch)
        await savePersistedCvrProxyConfig(dataDir, status.config)
        sendJson(res, 200, status)
        return
      }
      if (req.method === 'POST' && sub === 'kernel/start') {
        const status = await service.startKernel()
        sendJson(res, 200, status)
        return
      }
      if (req.method === 'POST' && sub === 'kernel/stop') {
        const status = await service.stopKernel()
        sendJson(res, 200, status)
        return
      }
      if (req.method === 'POST' && sub === 'select') {
        const body = await readJsonBody(req)
        const group = typeof body.group === 'string' ? body.group : ''
        const node = typeof body.node === 'string' ? body.node : ''
        if (group === '' || node === '') {
          sendJson(res, 400, { error: 'group and node are required' })
          return
        }
        await service.selectNode(group, node)
        sendJson(res, 200, { ok: true, group, node })
        return
      }
      if (req.method === 'POST' && sub === 'delay') {
        const body = await readJsonBody(req)
        const name = typeof body.name === 'string' ? body.name : ''
        const testUrl = typeof body.testUrl === 'string' ? body.testUrl : undefined
        if (name === '') {
          sendJson(res, 400, { error: 'name is required' })
          return
        }
        const result = await service.probeDelay(name, testUrl)
        sendJson(res, 200, result)
        return
      }
      sendJson(res, 404, { error: `Unknown cvr-proxy endpoint: ${sub}` })
    } catch (error) {
      sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) })
    }
  }
}

/**
 * Mount the `cvrProxy` service, register its settings namespace, and bind `/api/cvr-proxy/*` routes.
 * @param ctx - Cordis plugin context.
 * @param config - initial configuration loaded from profile patch or settings.
 */
export function apply(ctx: Context, config: CvrProxyConfigPatch = {}): void {
  const managedByDesktop = process.env.DSH_CVR_MANAGED_BY_DESKTOP === '1'
  const envDataDir = process.env.DSH_CVR_DATA_DIR?.trim()
  const dataDir = envDataDir !== undefined && envDataDir !== ''
    ? envDataDir
    : join(process.env.DSH_HOME ?? defaultDshHome(), CVR_PROXY_SETTINGS_NAMESPACE)
  const resourcesPath = 'resourcesPath' in process && typeof process.resourcesPath === 'string'
    ? process.resourcesPath
    : undefined
  const persisted = readPersistedCvrProxyConfig(dataDir)
  const initialConfig: CvrProxyConfigPatch = { ...config, ...persisted }
  const service = new CvrProxyService(initialConfig, {
    dataDir,
    devRepoRoot: process.cwd(),
    ...(resourcesPath === undefined ? {} : { resourcesPath }),
  })
  ctx.provide('cvrProxy', service)

  if (managedByDesktop) {
    const gatewayUrlFile = join(dataDir, 'gateway-url')
    let appliedUrl: string | undefined
    let disposeManagedProxy: (() => Promise<void>) | undefined
    let syncChain: Promise<void> = Promise.resolve()
    const syncManagedProxy = (): void => {
      syncChain = syncChain.then(async () => {
        let nextUrl: string | undefined
        if (existsSync(gatewayUrlFile)) {
          try {
            const raw = readFileSync(gatewayUrlFile, 'utf8').trim()
            if (raw.startsWith('http://127.0.0.1:')) nextUrl = raw
          } catch (_error) {
            // Treat unreadable handoff file as disabled until next update.
            nextUrl = undefined
          }
        }
        if (nextUrl === appliedUrl) return
        if (disposeManagedProxy !== undefined) {
          const prev = disposeManagedProxy
          disposeManagedProxy = undefined
          appliedUrl = undefined
          await prev()
        }
        if (nextUrl !== undefined) {
          disposeManagedProxy = await installProxyPolicy({
            httpProxy: nextUrl,
            httpsProxy: nextUrl,
            noProxy: LOOPBACK_NO_PROXY.join(','),
            source: 'managed',
          }, { allowH2: false })
          appliedUrl = nextUrl
        }
      }).catch((error: unknown) => {
        console.warn('dsh-cvr-proxy: failed to sync desktop gateway policy:', error instanceof Error ? error.message : String(error))
      })
    }
    syncManagedProxy()
    let watcher: ReturnType<typeof watch> | undefined
    if (existsSync(dataDir)) {
      watcher = watch(dataDir, (_event, filename) => {
        if (filename === null || String(filename) === 'gateway-url') syncManagedProxy()
      })
    }
    const timer = setInterval(syncManagedProxy, 2_000)
    timer.unref?.()
    ctx.effect(() => () => {
      clearInterval(timer)
      watcher?.close()
      if (disposeManagedProxy !== undefined) {
        const prev = disposeManagedProxy
        disposeManagedProxy = undefined
        void prev()
      }
    }, 'dsh-cvr-proxy: desktop gateway sync teardown')
  } else if (initialConfig.mode !== undefined && initialConfig.mode !== 'off') {
    void service.applyConfig(initialConfig).catch(() => {
      // Errors are recorded on service.getStatus().kernelError without blocking Host boot.
    })
  }

  ctx.effect(() => () => {
    void service.dispose()
  }, 'dsh-cvr-proxy: teardown')

  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })

  ctx.inject(['webServer'], (child) => {
    child.effect(() => child.webServer.register({
      kind: 'prefix',
      path: '/api/cvr-proxy',
      auth: 'required',
      handler: handleApiRequest(service, dataDir),
    }), 'dsh-cvr-proxy: http api')
  })
}
