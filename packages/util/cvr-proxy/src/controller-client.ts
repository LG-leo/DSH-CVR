/**
 * Loopback-only HTTP client for the isolated MetaCubeX/Mihomo External Controller REST API.
 * Never sends the bearer token to any non-loopback origin.
 *
 * @module @deepseek-ai/dsh-cvr-proxy/controller-client
 */

import { isLoopbackHostname } from './policy-rules.ts'
import type { CvrDelayResult, CvrProxyGroup } from './types.ts'

/** Connection target for the isolated sidecar controller API. */
export interface ControllerTarget {
  readonly baseUrl: string
  readonly secret: string
}

/** Validate and normalize a loopback-only controller origin. */
function validatedBaseUrl(baseUrl: string): URL {
  const url = new URL(baseUrl)
  if (url.protocol !== 'http:' || !isLoopbackHostname(url.hostname)) {
    throw new Error('cvr-proxy: controller API must use http:// on a loopback address')
  }
  return url
}

/** Perform one authenticated JSON request against the loopback controller. */
async function controllerFetch(
  target: ControllerTarget,
  pathname: string,
  init: RequestInit = {},
  timeoutMs = 5_000,
): Promise<Response> {
  const origin = validatedBaseUrl(target.baseUrl)
  const url = new URL(pathname, origin)
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${target.secret}`)
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  return await fetch(url, {
    ...init,
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  })
}

/** Read the running Mihomo version string. */
export async function fetchKernelVersion(target: ControllerTarget): Promise<string> {
  const response = await controllerFetch(target, '/version', { method: 'GET' }, 3_000)
  if (!response.ok) {
    throw new Error(`controller /version returned HTTP ${String(response.status)}`)
  }
  const body = await response.json() as { version?: unknown }
  return typeof body.version === 'string' && body.version.trim() !== '' ? body.version.trim() : 'unknown'
}

/** Selector/group types that expose an editable `all` list in Mihomo. */
const GROUP_TYPES = new Set(['Selector', 'URLTest', 'Fallback', 'LoadBalance', 'Relay'])

/** List all proxy groups exposed by the isolated Mihomo controller. */
export async function fetchProxyGroups(target: ControllerTarget): Promise<readonly CvrProxyGroup[]> {
  const response = await controllerFetch(target, '/proxies', { method: 'GET' }, 5_000)
  if (!response.ok) {
    throw new Error(`controller /proxies returned HTTP ${String(response.status)}`)
  }
  const body = await response.json() as { proxies?: Record<string, { type?: string; now?: string; all?: string[] }> }
  const entries = body.proxies ?? {}
  const groups: CvrProxyGroup[] = []
  for (const [name, info] of Object.entries(entries)) {
    const type = typeof info.type === 'string' ? info.type : ''
    if (!GROUP_TYPES.has(type)) continue
    const all = Array.isArray(info.all) ? info.all.filter(item => typeof item === 'string') : []
    groups.push({
      name,
      type,
      now: typeof info.now === 'string' ? info.now : undefined,
      all,
    })
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name))
}

/** Select one node inside a Mihomo `Selector` group. */
export async function selectProxyNode(target: ControllerTarget, group: string, node: string): Promise<void> {
  const response = await controllerFetch(
    target,
    `/proxies/${encodeURIComponent(group)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ name: node }),
    },
    5_000,
  )
  if (!response.ok) {
    throw new Error(`controller select "${group}" -> "${node}" returned HTTP ${String(response.status)}`)
  }
}

/** Measure latency for one proxy node through the isolated Mihomo controller. */
export async function probeProxyDelay(
  target: ControllerTarget,
  name: string,
  testUrl = 'http://www.gstatic.com/generate_204',
  timeoutMs = 5_000,
): Promise<CvrDelayResult> {
  const query = new URLSearchParams({
    url: testUrl,
    timeout: String(timeoutMs),
  })
  try {
    const response = await controllerFetch(
      target,
      `/proxies/${encodeURIComponent(name)}/delay?${query.toString()}`,
      { method: 'GET' },
      timeoutMs + 2_000,
    )
    if (!response.ok) {
      return { name, ok: false, delayMs: undefined, error: `HTTP ${String(response.status)}` }
    }
    const body = await response.json() as { delay?: unknown; message?: unknown }
    if (typeof body.delay === 'number' && Number.isFinite(body.delay)) {
      return { name, ok: true, delayMs: Math.round(body.delay), error: undefined }
    }
    return {
      name,
      ok: false,
      delayMs: undefined,
      error: typeof body.message === 'string' ? body.message : 'no delay reported',
    }
  } catch (error) {
    return {
      name,
      ok: false,
      delayMs: undefined,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

/** Trigger Mihomo config reload from disk after the isolated YAML file changes. */
export async function reloadKernelConfig(target: ControllerTarget, configPath: string): Promise<void> {
  const response = await controllerFetch(
    target,
    '/configs?force=true',
    {
      method: 'PUT',
      body: JSON.stringify({ path: configPath }),
    },
    8_000,
  )
  if (!response.ok) {
    throw new Error(`controller /configs reload returned HTTP ${String(response.status)}`)
  }
}
