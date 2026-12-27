/**
 * Client transport for the DSH-CVR egress proxy settings page.
 * Prefers Electron's `window.dshDesktop.cvrProxy` bridge when running inside Desktop so Electron's
 * own Chromium session proxy stays in sync; falls back to `/api/cvr-proxy/*` in Web mode.
 */

import type {
  CvrDelayResult,
  CvrProxyConfigPatch,
  CvrProxyGroup,
  CvrProxyStatus,
  DesktopCvrProxyBridge,
} from '../types.ts'

function desktopBridge(): DesktopCvrProxyBridge | undefined {
  const carrier = globalThis as typeof globalThis & {
    dshDesktop?: { protocolVersion?: number; cvrProxy?: DesktopCvrProxyBridge }
  }
  return carrier.dshDesktop?.protocolVersion === 1 ? carrier.dshDesktop.cvrProxy : undefined
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(url, {
    ...init,
    headers,
  })
  if (!response.ok) {
    let message = `HTTP ${String(response.status)}`
    try {
      const body = await response.json() as { error?: string }
      if (typeof body.error === 'string' && body.error.trim() !== '') message = body.error
    } catch (_error) {
      // Keep the HTTP status message when the body is not JSON.
    }
    throw new Error(message)
  }
  return await response.json() as T
}

export async function readCvrProxyStatus(): Promise<CvrProxyStatus> {
  const bridge = desktopBridge()
  if (bridge !== undefined) return await bridge.status()
  return await fetchJson<CvrProxyStatus>('/api/cvr-proxy/status')
}

export async function applyCvrProxyConfig(patch: CvrProxyConfigPatch): Promise<CvrProxyStatus> {
  const bridge = desktopBridge()
  if (bridge !== undefined) return await bridge.apply(patch)
  return await fetchJson<CvrProxyStatus>('/api/cvr-proxy/apply', {
    method: 'POST',
    body: JSON.stringify(patch),
  })
}

export async function startCvrKernel(): Promise<CvrProxyStatus> {
  const bridge = desktopBridge()
  if (bridge !== undefined) return await bridge.startKernel()
  return await fetchJson<CvrProxyStatus>('/api/cvr-proxy/kernel/start', { method: 'POST' })
}

export async function stopCvrKernel(): Promise<CvrProxyStatus> {
  const bridge = desktopBridge()
  if (bridge !== undefined) return await bridge.stopKernel()
  return await fetchJson<CvrProxyStatus>('/api/cvr-proxy/kernel/stop', { method: 'POST' })
}

export async function listCvrProxyGroups(): Promise<readonly CvrProxyGroup[]> {
  const bridge = desktopBridge()
  if (bridge !== undefined) return await bridge.listProxies()
  const body = await fetchJson<{ groups?: CvrProxyGroup[] }>('/api/cvr-proxy/proxies')
  return Array.isArray(body.groups) ? body.groups : []
}

export async function selectCvrProxyNode(group: string, node: string): Promise<void> {
  const bridge = desktopBridge()
  if (bridge !== undefined) {
    await bridge.selectNode(group, node)
    return
  }
  await fetchJson('/api/cvr-proxy/select', {
    method: 'POST',
    body: JSON.stringify({ group, node }),
  })
}

export async function probeCvrProxyDelay(name: string): Promise<CvrDelayResult> {
  const bridge = desktopBridge()
  if (bridge !== undefined) return await bridge.probeDelay(name)
  return await fetchJson<CvrDelayResult>('/api/cvr-proxy/delay', {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
}
