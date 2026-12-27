/**
 * Shared bridge contract exposed on `window.dshDesktop.cvrProxy` by the Electron preload script.
 * Keeps Electron's main-process session proxy and hidden sidecar lifecycle synchronized with the
 * Settings UI without bundling the MetaCubeX/Mihomo binary inside the application archive.
 */

import type {
  CvrDelayResult,
  CvrProxyConfigPatch,
  CvrProxyGroup,
  CvrProxyStatus,
} from '@deepseek-ai/dsh-cvr-proxy/types'

export type {
  CvrDelayResult,
  CvrKernelResolution,
  CvrKernelSource,
  CvrKernelState,
  CvrProxyConfig,
  CvrProxyConfigPatch,
  CvrProxyGroup,
  CvrProxyMode,
  CvrProxyStatus,
  CvrTrafficStats,
} from '@deepseek-ai/dsh-cvr-proxy/types'

/** Desktop IPC surface used by the Clash Verge Rev proxy settings page when running in Electron. */
export interface DesktopCvrProxyBridge {
  /** Read the current gateway, isolated sidecar, and policy status snapshot. */
  status(): Promise<CvrProxyStatus>
  /** Apply a partial configuration update and sync Electron session proxy rules. */
  apply(patch: CvrProxyConfigPatch): Promise<CvrProxyStatus>
  /** Explicitly start the external isolated MetaCubeX/Mihomo sidecar process. */
  startKernel(): Promise<CvrProxyStatus>
  /** Explicitly stop the external isolated MetaCubeX/Mihomo sidecar process. */
  stopKernel(): Promise<CvrProxyStatus>
  /** List proxy groups from the running isolated sidecar controller. */
  listProxies(): Promise<readonly CvrProxyGroup[]>
  /** Switch the selected node inside one Mihomo group. */
  selectNode(group: string, node: string): Promise<void>
  /** Measure latency for one proxy node. */
  probeDelay(name: string, testUrl?: string): Promise<CvrDelayResult>
}
