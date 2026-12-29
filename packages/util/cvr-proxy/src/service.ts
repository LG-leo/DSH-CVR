/**
 * Unified coordinator for DSH-CVR egress routing: owns the loopback gateway, the isolated
 * MetaCubeX/Mihomo sidecar, and the process-wide `dsh-http-proxy` managed installation.
 *
 * @module @deepseek-ai/dsh-cvr-proxy/service
 */

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  LOOPBACK_NO_PROXY,
  installProxyPolicy,
  resolveChromiumProxyArgs,
  resolveElectronProxyConfig,
  type ProxyPolicy,
} from '@deepseek-ai/dsh-http-proxy'
import { CvrEgressGateway } from './gateway.ts'
import { mergeCvrProxyConfig } from './config-store.ts'
export {
  CVR_PROXY_CONFIG_FILENAME,
  cvrProxyConfigFilePath,
  mergeCvrProxyConfig,
  readPersistedCvrProxyConfig,
  savePersistedCvrProxyConfig,
} from './config-store.ts'
import { CvrKernelManager, type KernelPathsOptions } from './kernel.ts'
import {
  DEFAULT_CVR_PROXY_CONFIG,
  type CvrDelayResult,
  type CvrProxyConfig,
  type CvrProxyConfigPatch,
  type CvrProxyGroup,
  type CvrProxyStatus,
} from './types.ts'

/** Coordinates the DSH-CVR loopback gateway, isolated sidecar, and global proxy installation. */
export class CvrProxyService {
  readonly gateway: CvrEgressGateway = new CvrEgressGateway()
  readonly kernel: CvrKernelManager
  private config: CvrProxyConfig
  private disposeGlobalProxy: (() => Promise<void>) | undefined
  private activePolicy: ProxyPolicy | undefined
  private readonly hasCvrLlm: boolean
  private operationChain: Promise<void> = Promise.resolve()

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.operationChain.then(operation, operation)
    this.operationChain = next.then(() => undefined, () => undefined)
    return next
  }

  constructor(
    initialConfig: CvrProxyConfigPatch,
    paths: KernelPathsOptions,
  ) {
    this.config = mergeCvrProxyConfig(DEFAULT_CVR_PROXY_CONFIG, initialConfig)
    this.kernel = new CvrKernelManager(paths)
    this.hasCvrLlm = paths.devRepoRoot !== undefined && existsSync(join(paths.devRepoRoot, 'cvr-llm'))
  }

  /** Current effective configuration. */
  getConfig(): CvrProxyConfig {
    return this.config
  }

  /** Compute the active Electron `session.setProxy` configuration derived from the gateway policy. */
  getElectronProxyConfig(): {
    readonly mode: 'direct' | 'fixed_servers'
    readonly proxyRules?: string
    readonly proxyBypassRules?: string
  } {
    if (this.activePolicy === undefined) return { mode: 'direct' as const }
    return resolveElectronProxyConfig(this.activePolicy)
  }

  private resolveUpstream(): { kind: 'none' | 'direct' | 'cvr-sidecar' | 'external-proxy'; url: string | undefined; fallbackActive: boolean } {
    switch (this.config.mode) {
      case 'off':
        return { kind: 'none', url: undefined, fallbackActive: false }
      case 'gateway-direct':
        return { kind: 'direct', url: undefined, fallbackActive: false }
      case 'cvr-sidecar': {
        if (this.kernel.currentState === 'running') {
          return {
            kind: 'cvr-sidecar',
            url: `http://127.0.0.1:${String(this.config.cvrMixedPort)}`,
            fallbackActive: false,
          }
        }
        const fallbackUrl = this.config.externalProxyUrl.trim()
        if (this.config.fallbackToExternalProxy && fallbackUrl !== '') {
          return {
            kind: 'external-proxy',
            url: fallbackUrl,
            fallbackActive: true,
          }
        }
        return { kind: 'cvr-sidecar', url: undefined, fallbackActive: false }
      }
      case 'external-proxy':
        return {
          kind: 'external-proxy',
          url: this.config.externalProxyUrl.trim() !== '' ? this.config.externalProxyUrl.trim() : undefined,
          fallbackActive: false,
        }
    }
  }

  private reservedPorts(): ReadonlySet<number> {
    const ports = new Set<number>([this.config.cvrControllerPort, this.config.cvrMixedPort])
    if (this.gateway.port !== undefined) ports.add(this.gateway.port)
    return ports
  }

  /** Sync gateway routing rules and process-wide `dsh-http-proxy` installation with current state. */
  async syncRouting(): Promise<void> {
    const upstream = this.resolveUpstream()
    if (this.config.mode === 'off') {
      await this.releaseGlobalProxy()
      await this.gateway.stop()
      return
    }

    const gatewayUrl = await this.gateway.start(this.config.gatewayPort)
    this.gateway.updateRouting({
      upstreamKind: upstream.kind,
      upstreamUrl: upstream.url,
      failClosed: this.config.failClosed,
      allowedHosts: this.config.allowedHosts,
      blockedHosts: this.config.blockedHosts,
      requestTagHeader: this.config.requestTagHeader,
      reservedPorts: this.reservedPorts(),
    })

    if (this.config.enforceSubprocessProxy) {
      await this.releaseGlobalProxy()
      const policy: ProxyPolicy = {
        httpProxy: gatewayUrl,
        httpsProxy: gatewayUrl,
        noProxy: LOOPBACK_NO_PROXY.join(','),
        source: 'managed',
      }
      this.disposeGlobalProxy = await installProxyPolicy(policy, { allowH2: false })
      this.activePolicy = policy
    } else {
      await this.releaseGlobalProxy()
    }
  }

  private async releaseGlobalProxy(): Promise<void> {
    const dispose = this.disposeGlobalProxy
    this.disposeGlobalProxy = undefined
    this.activePolicy = undefined
    if (dispose !== undefined) await dispose()
  }

  /** Apply a partial config update and bring gateway/sidecar/global proxy in sync. */
  async applyConfig(patch: CvrProxyConfigPatch): Promise<CvrProxyStatus> {
    return await this.enqueue(async () => {
      const previous = this.config
      this.config = mergeCvrProxyConfig(previous, patch)

      const sidecarNeeded = this.config.mode === 'cvr-sidecar'
      const sidecarChanged = previous.cvrMixedPort !== this.config.cvrMixedPort
        || previous.cvrControllerPort !== this.config.cvrControllerPort
        || previous.kernelPath !== this.config.kernelPath
        || previous.processName !== this.config.processName
        || previous.profilePath !== this.config.profilePath
        || previous.enableDns !== this.config.enableDns

      if (!sidecarNeeded && this.kernel.currentState !== 'stopped') {
        await this.kernel.stop()
      } else if (sidecarNeeded && sidecarChanged && this.kernel.currentState === 'running') {
        await this.kernel.stop()
      }

      if (previous.gatewayPort !== this.config.gatewayPort && this.gateway.isRunning) {
        await this.releaseGlobalProxy()
        await this.gateway.stop()
      }

      if (sidecarNeeded && this.kernel.currentState !== 'running') {
        try {
          await this.kernel.start(this.config)
        } catch (_error) {
          // Keep the gateway running so fail-closed policy blocks leaks instead of bypassing.
        }
      }

      await this.syncRouting()
      return this.getStatus()
    })
  }

  /** Explicitly start the isolated MetaCubeX/Mihomo sidecar process. */
  async startKernel(): Promise<CvrProxyStatus> {
    return await this.enqueue(async () => {
      await this.kernel.start(this.config)
      await this.syncRouting()
      return this.getStatus()
    })
  }

  /** Explicitly stop the isolated MetaCubeX/Mihomo sidecar process. */
  async stopKernel(): Promise<CvrProxyStatus> {
    return await this.enqueue(async () => {
      await this.kernel.stop()
      await this.syncRouting()
      return this.getStatus()
    })
  }

  /** List selectable proxy groups from the running isolated sidecar. */
  async listProxyGroups(): Promise<readonly CvrProxyGroup[]> {
    return await this.kernel.listGroups()
  }

  /** Select a node in one proxy group. */
  async selectNode(group: string, node: string): Promise<void> {
    await this.kernel.selectNode(group, node)
  }

  /** Measure latency for one proxy node. */
  async probeDelay(name: string, testUrl?: string): Promise<CvrDelayResult> {
    return await this.kernel.probeDelay(name, testUrl)
  }

  /** Snapshot complete runtime status for UI and Desktop IPC callers. */
  getStatus(): CvrProxyStatus {
    const upstream = this.resolveUpstream()
    const gatewayUrl = this.gateway.url
    const subprocessProxyEnv: Record<string, string> = gatewayUrl !== undefined && this.config.enforceSubprocessProxy
      ? {
          HTTP_PROXY: gatewayUrl,
          HTTPS_PROXY: gatewayUrl,
          ALL_PROXY: gatewayUrl,
          http_proxy: gatewayUrl,
          https_proxy: gatewayUrl,
          all_proxy: gatewayUrl,
          NO_PROXY: LOOPBACK_NO_PROXY.join(','),
          NODE_USE_ENV_PROXY: '1',
        }
      : {}
    const chromiumArgs = this.activePolicy === undefined ? [] : resolveChromiumProxyArgs(this.activePolicy)
    return {
      config: this.config,
      gatewayRunning: this.gateway.isRunning,
      gatewayUrl,
      upstreamKind: upstream.kind,
      upstreamUrl: upstream.url,
      fallbackActive: upstream.fallbackActive,
      kernelState: this.kernel.currentState,
      kernelPid: this.kernel.pid,
      kernelVersion: this.kernel.kernelVersion,
      kernelError: this.kernel.error,
      kernel: this.kernel.resolveBinary(this.config),
      controllerUrl: this.kernel.apiUrl,
      systemProxyUntouched: true,
      tunDisabled: true,
      loopbackOnly: true,
      hasCvrLlmFolder: this.hasCvrLlm,
      subprocessProxyEnv,
      chromiumArgs,
      stats: this.gateway.getStats(),
      logs: this.kernel.logs,
    }
  }

  /** Tear down global proxy hooks, the gateway listener, and the isolated sidecar process. */
  async dispose(): Promise<void> {
    await this.enqueue(async () => {
      await this.releaseGlobalProxy()
      await this.gateway.stop()
      await this.kernel.stop()
    })
  }
}
