/**
 * Electron main-process bridge for the DSH-CVR egress gateway and external isolated
 * MetaCubeX/Mihomo sidecar.
 *
 * The kernel binary lives outside the Electron archive so packaging and updates remain decoupled.
 * When the gateway is active, Electron's `session.defaultSession` is bound to the same loopback
 * gateway port while bypassing loopback entries identically to Chromium flags. On app exit, the bridge disposes the
 * gateway and terminates any hidden sidecar child process so nothing is left orphaned.
 */

import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IpcMain, IpcMainInvokeEvent, Session } from 'electron'
import {
  CvrProxyService,
  readPersistedCvrProxyConfig,
  savePersistedCvrProxyConfig,
  type CvrProxyConfigPatch,
  type CvrProxyStatus,
} from '@deepseek-ai/dsh-cvr-proxy'
import { DESKTOP_IPC } from './ipc.ts'

/** Handle returned by {@link installDesktopCvrProxyBridge}. */
export interface DesktopCvrProxyHandle {
  readonly service: CvrProxyService
  dispose(): Promise<void>
}

async function applyElectronProxy(targetSession: Session, service: CvrProxyService): Promise<void> {
  const cfg = service.getElectronProxyConfig()
  if (cfg.mode === 'direct') {
    await targetSession.setProxy({ mode: 'direct' })
    return
  }
  await targetSession.setProxy({
    mode: 'fixed_servers',
    ...(cfg.proxyRules === undefined ? {} : { proxyRules: cfg.proxyRules }),
    ...(cfg.proxyBypassRules === undefined ? {} : { proxyBypassRules: cfg.proxyBypassRules }),
  })
}

/**
 * Install IPC handlers and lifecycle management for DSH-CVR proxy inside Electron main.
 * @param options - IPC router, session to scope, private data root, and sender validator.
 * @returns handle whose `dispose()` stops the gateway and sidecar cleanly.
 */
export function installDesktopCvrProxyBridge(options: {
  readonly ipcMain: IpcMain
  readonly targetSession: Session
  readonly dataDir: string
  readonly resourcesPath?: string
  readonly devRepoRoot?: string
  readonly assertSender: (event: IpcMainInvokeEvent) => void
}): DesktopCvrProxyHandle {
  const cvrDataDir = join(options.dataDir, 'cvr-proxy')
  const persisted = readPersistedCvrProxyConfig(cvrDataDir)
  const service = new CvrProxyService(persisted, {
    dataDir: cvrDataDir,
    ...(options.resourcesPath === undefined ? {} : { resourcesPath: options.resourcesPath }),
    ...(options.devRepoRoot === undefined ? {} : { devRepoRoot: options.devRepoRoot }),
  })
  const gatewayUrlFile = join(cvrDataDir, 'gateway-url')
  const publishGatewayUrl = async (): Promise<void> => {
    const current = service.getStatus()
    const activeUrl = current.config.mode !== 'off' && current.config.enforceSubprocessProxy
      ? current.gatewayUrl
      : undefined
    if (activeUrl !== undefined) {
      await mkdir(cvrDataDir, { recursive: true })
      await writeFile(gatewayUrlFile, `${activeUrl}\n`, { encoding: 'utf8', mode: 0o600 })
      return
    }
    await unlink(gatewayUrlFile).catch((error: NodeJS.ErrnoException) => {
      // File is already absent when proxy routing is off.
      if (error.code !== 'ENOENT') throw error
    })
  }

  const syncAndReturn = async (status: CvrProxyStatus): Promise<CvrProxyStatus> => {
    await applyElectronProxy(options.targetSession, service)
    await publishGatewayUrl()
    return status
  }

  let startupPromise: Promise<void> | undefined
  if (persisted.mode !== undefined && persisted.mode !== 'off') {
    startupPromise = service.applyConfig(persisted)
      .then(async () => { await applyElectronProxy(options.targetSession, service); await publishGatewayUrl() })
      .catch((error: unknown) => {
        console.warn('dsh desktop: failed to restore cvr-proxy routing:', error instanceof Error ? error.message : String(error))
      })
  }

  options.ipcMain.handle(DESKTOP_IPC.cvrProxyStatus, (event) => {
    options.assertSender(event)
    return service.getStatus()
  })
  options.ipcMain.handle(DESKTOP_IPC.cvrProxyApply, async (event, patch: unknown) => {
    options.assertSender(event)
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('dsh desktop: invalid cvr-proxy config patch')
    }
    const status = await service.applyConfig(patch as CvrProxyConfigPatch)
    await savePersistedCvrProxyConfig(cvrDataDir, status.config)
    return await syncAndReturn(status)
  })
  options.ipcMain.handle(DESKTOP_IPC.cvrProxyStart, async (event) => {
    options.assertSender(event)
    const status = await service.startKernel()
    return await syncAndReturn(status)
  })
  options.ipcMain.handle(DESKTOP_IPC.cvrProxyStop, async (event) => {
    options.assertSender(event)
    const status = await service.stopKernel()
    return await syncAndReturn(status)
  })
  options.ipcMain.handle(DESKTOP_IPC.cvrProxyProxies, async (event) => {
    options.assertSender(event)
    return await service.listProxyGroups()
  })
  options.ipcMain.handle(DESKTOP_IPC.cvrProxySelect, async (event, group: unknown, node: unknown) => {
    options.assertSender(event)
    if (typeof group !== 'string' || typeof node !== 'string' || group === '' || node === '') {
      throw new Error('dsh desktop: group and node strings are required')
    }
    await service.selectNode(group, node)
  })
  options.ipcMain.handle(DESKTOP_IPC.cvrProxyDelay, async (event, name: unknown, testUrl: unknown) => {
    options.assertSender(event)
    if (typeof name !== 'string' || name === '') {
      throw new Error('dsh desktop: node name is required')
    }
    return await service.probeDelay(name, typeof testUrl === 'string' ? testUrl : undefined)
  })

  return {
    service,
    async dispose() {
      await startupPromise
      await options.targetSession.setProxy({ mode: 'direct' }).catch(() => {
        // Session may already be tearing down during quit.
      })
      await service.dispose()
    },
  }
}
