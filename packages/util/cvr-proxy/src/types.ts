/**
 * Browser-safe types for the DSH-CVR egress gateway and isolated Clash Verge Rev (MetaCubeX/Mihomo)
 * sidecar manager.
 *
 * @module @deepseek-ai/dsh-cvr-proxy/types
 */

/** Active outbound routing mode for the DSH-CVR egress gateway. */
export type CvrProxyMode = 'off' | 'gateway-direct' | 'cvr-sidecar' | 'external-proxy'

/** Lifecycle state of the isolated external MetaCubeX/Mihomo sidecar process. */
export type CvrKernelState = 'stopped' | 'starting' | 'running' | 'error'

/** How the external kernel binary path was located. */
export type CvrKernelSource = 'explicit' | 'env' | 'data-dir' | 'app-sibling' | 'dev-repo' | 'missing'

/** Settings namespace registered with `ctx.settings`. */
export const CVR_PROXY_SETTINGS_NAMESPACE = 'cvr-proxy'

/** Default isolated executable basename (avoids colliding with `clash-verge` / `verge-mihomo` / `mihomo`). */
export const DEFAULT_CVR_PROCESS_NAME = 'dsh-cvr-mihomo'

/** Default loopback-only DSH-CVR egress gateway port. */
export const DEFAULT_CVR_GATEWAY_PORT = 17889

/** Default loopback-only sidecar mixed HTTP/SOCKS port (distinct from Clash Verge Rev 7890/7897). */
export const DEFAULT_CVR_MIXED_PORT = 17890

/** Default loopback-only sidecar controller API port (distinct from Clash Verge Rev 9090/9097). */
export const DEFAULT_CVR_CONTROLLER_PORT = 19097

/** Default HTTP header appended on plain HTTP egress requests forwarded through the DSH-CVR gateway. */
export const DEFAULT_REQUEST_TAG_HEADER = 'X-DSH-CVR-Route'

/** Persisted configuration for DSH-CVR proxy routing and the isolated sidecar. */
export interface CvrProxyConfig {
  /** Routing mode for DSH-CVR outbound traffic. */
  readonly mode: CvrProxyMode
  /** Loopback port for the DSH-CVR local egress gateway (0 picks an ephemeral port). */
  readonly gatewayPort: number
  /** Loopback port for the isolated MetaCubeX/Mihomo mixed listener. */
  readonly cvrMixedPort: number
  /** Loopback port for the isolated MetaCubeX/Mihomo external controller API. */
  readonly cvrControllerPort: number
  /** External HTTP proxy URL used when `mode` is `external-proxy`. */
  readonly externalProxyUrl: string
  /** Optional explicit filesystem path to the external MetaCubeX/Mihomo binary. */
  readonly kernelPath: string
  /** Optional path to a user YAML profile providing `proxies`, `proxy-groups`, and `rules`. */
  readonly profilePath: string
  /** When true, block outbound requests with 502 if the configured upstream proxy is unavailable. */
  readonly failClosed: boolean
  /** When true, fall back to externalProxyUrl if cvr-sidecar is selected but the kernel is unavailable. */
  readonly fallbackToExternalProxy: boolean
  /** When true, allow profile YAML dns section (or emit safe DoH defaults) instead of locking dns.enable: false. */
  readonly enableDns: boolean
  /** When true, install `source: 'managed'` into `dsh-http-proxy` so subprocesses and LLM clients obey the gateway. */
  readonly enforceSubprocessProxy: boolean
  /** Optional destination host allowlist (empty permits every host not listed in `blockedHosts`). */
  readonly allowedHosts: readonly string[]
  /** Optional destination host denylist enforced before forwarding. */
  readonly blockedHosts: readonly string[]
  /** Optional HTTP route tag header stamped on plain HTTP gateway requests (empty disables). */
  readonly requestTagHeader: string
  /** Distinct executable basename used when staging the isolated kernel binary. */
  readonly processName: string
}

/** Default configuration applied before user overrides. */
export const DEFAULT_CVR_PROXY_CONFIG: CvrProxyConfig = {
  mode: 'off',
  gatewayPort: DEFAULT_CVR_GATEWAY_PORT,
  cvrMixedPort: DEFAULT_CVR_MIXED_PORT,
  cvrControllerPort: DEFAULT_CVR_CONTROLLER_PORT,
  externalProxyUrl: 'http://127.0.0.1:7897',
  kernelPath: '',
  profilePath: '',
  failClosed: true,
  fallbackToExternalProxy: false,
  enableDns: false,
  enforceSubprocessProxy: true,
  allowedHosts: [],
  blockedHosts: [],
  requestTagHeader: DEFAULT_REQUEST_TAG_HEADER,
  processName: DEFAULT_CVR_PROCESS_NAME,
}

/** Live counters observed by the DSH-CVR local egress gateway. */
export interface CvrTrafficStats {
  readonly totalRequests: number
  readonly proxiedRequests: number
  readonly directRequests: number
  readonly blockedRequests: number
  readonly failedRequests: number
  readonly activeTunnels: number
  readonly lastHost: string | undefined
  readonly lastUpstream: string | undefined
  readonly lastError: string | undefined
}

/** One resolved kernel binary lookup result. */
export interface CvrKernelResolution {
  readonly found: boolean
  readonly source: CvrKernelSource
  readonly path: string | undefined
  readonly stagedPath: string | undefined
  readonly processName: string
}

/** One selectable proxy node or group returned by the Mihomo controller. */
export interface CvrProxyGroup {
  readonly name: string
  readonly type: string
  readonly now: string | undefined
  readonly all: readonly string[]
}

/** Latency probe result for one proxy node. */
export interface CvrDelayResult {
  readonly name: string
  readonly ok: boolean
  readonly delayMs: number | undefined
  readonly error: string | undefined
}

/** Complete status snapshot projected to the Settings UI and Electron main process. */
export interface CvrProxyStatus {
  readonly config: CvrProxyConfig
  readonly gatewayRunning: boolean
  readonly gatewayUrl: string | undefined
  readonly upstreamKind: 'none' | 'direct' | 'cvr-sidecar' | 'external-proxy'
  readonly upstreamUrl: string | undefined
  readonly fallbackActive: boolean
  readonly kernelState: CvrKernelState
  readonly kernelPid: number | undefined
  readonly kernelVersion: string | undefined
  readonly kernelError: string | undefined
  readonly kernel: CvrKernelResolution
  readonly controllerUrl: string | undefined
  readonly systemProxyUntouched: true
  readonly tunDisabled: true
  readonly loopbackOnly: true
  readonly hasCvrLlmFolder: boolean
  readonly subprocessProxyEnv: Readonly<Record<string, string>>
  readonly chromiumArgs: readonly string[]
  readonly stats: CvrTrafficStats
  readonly logs: readonly string[]
}

/** Input accepted when applying partial configuration updates. */
export type CvrProxyConfigPatch = Partial<{
  mode: CvrProxyMode
  gatewayPort: number
  cvrMixedPort: number
  cvrControllerPort: number
  externalProxyUrl: string
  kernelPath: string
  profilePath: string
  failClosed: boolean
  fallbackToExternalProxy: boolean
  enableDns: boolean
  enforceSubprocessProxy: boolean
  allowedHosts: string[]
  blockedHosts: string[]
  requestTagHeader: string
  processName: string
}>
