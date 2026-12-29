/**
 * External MetaCubeX/Mihomo kernel resolver, isolated binary stager, and hidden sidecar manager.
 *
 * The binary stays outside the Electron application bundle so it can be packaged and updated
 * independently. Before launch it is staged under a dedicated basename (`dsh-cvr-mihomo` by
 * default) in DSH-CVR's private runtime directory so its OS process name never collides with a
 * standalone Clash Verge Rev installation.
 *
 * @module @deepseek-ai/dsh-cvr-proxy/kernel
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chmod, copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { buildIsolatedMihomoConfig } from './config-generator.ts'
import {
  fetchKernelVersion,
  fetchProxyGroups,
  probeProxyDelay,
  reloadKernelConfig,
  selectProxyNode,
  type ControllerTarget,
} from './controller-client.ts'
import {
  DEFAULT_CVR_PROCESS_NAME,
  type CvrDelayResult,
  type CvrKernelResolution,
  type CvrKernelSource,
  type CvrKernelState,
  type CvrProxyConfig,
  type CvrProxyGroup,
} from './types.ts'

const MAX_LOG_LINES = 80

/** Sanitize a configured executable basename to prevent path traversal or accidental collisions. */
export function sanitizeProcessName(raw: string): string {
  const cleaned = raw.trim().replace(/\.\.+/g, '').replace(/[^A-Za-z0-9._-]/g, '').replace(/^\.+/, '')
  if (cleaned === '') return DEFAULT_CVR_PROCESS_NAME
  const lower = cleaned.toLowerCase()
  if (lower === 'clash-verge' || lower === 'verge-mihomo' || lower === 'verge-mihomo-alpha' || lower === 'mihomo') {
    return DEFAULT_CVR_PROCESS_NAME
  }
  return cleaned
}

function platformBinaryNames(): readonly string[] {
  return process.platform === 'win32'
    ? ['verge-mihomo.exe', 'mihomo.exe', 'verge-mihomo-alpha.exe']
    : ['verge-mihomo', 'mihomo', 'verge-mihomo-alpha']
}

function archSubdir(): string {
  if (process.arch === 'arm64') return 'arm64'
  return 'amd64'
}

function devRepoCandidateDirs(repoRoot: string): readonly string[] {
  const arch = archSubdir()
  if (process.platform === 'darwin') {
    return [
      join(repoRoot, 'clash-verge-内核- macOS', arch),
      join(repoRoot, 'clash-verge-内核- MAC OS', arch),
      join(repoRoot, 'clash-verge-内核- macOS'),
      join(repoRoot, 'clash-verge-内核- MAC OS'),
    ]
  }
  if (process.platform === 'win32') {
    return [join(repoRoot, 'clash-verge-内核- Windows', arch), join(repoRoot, 'clash-verge-内核- Windows')]
  }
  return [join(repoRoot, 'clash-verge-内核- Linux', arch), join(repoRoot, 'clash-verge-内核- Linux')]
}

function firstExistingBinary(dirs: readonly string[]): string | undefined {
  const names = platformBinaryNames()
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = join(dir, name)
      if (existsSync(candidate)) return candidate
    }
  }
  return undefined
}

/** Options controlling external kernel lookup and staging directories. */
export interface KernelPathsOptions {
  /** Private DSH-CVR data root (for example `~/.dsh/cvr-proxy`). */
  readonly dataDir: string
  /** Optional explicit repository root checked only as the final development fallback. */
  readonly devRepoRoot?: string
  /** Optional packaged Electron `process.resourcesPath` whose sibling `cvr-kernel/` is checked. */
  readonly resourcesPath?: string
}

/**
 * Locate the external MetaCubeX/Mihomo binary without bundling it inside Electron's app archive.
 */
export function resolveKernelBinary(
  config: Pick<CvrProxyConfig, 'kernelPath' | 'processName'>,
  options: KernelPathsOptions,
): CvrKernelResolution {
  const processName = sanitizeProcessName(config.processName)
  const exeName = process.platform === 'win32' && !processName.toLowerCase().endsWith('.exe')
    ? `${processName}.exe`
    : processName
  const stagedPath = join(options.dataDir, 'runtime', exeName)

  const check = (candidate: string | undefined, source: CvrKernelSource): CvrKernelResolution | undefined => {
    if (candidate === undefined || candidate.trim() === '') return undefined
    const absolute = resolve(candidate.trim())
    if (!existsSync(absolute)) return undefined
    return { found: true, source, path: absolute, stagedPath, processName }
  }

  const explicit = check(config.kernelPath, 'explicit')
  if (explicit) return explicit

  const fromEnv = check(process.env.DSH_CVR_KERNEL_PATH, 'env')
  if (fromEnv) return fromEnv

  const dataDirCandidate = firstExistingBinary([
    join(options.dataDir, 'kernel', archSubdir()),
    join(options.dataDir, 'kernel'),
  ])
  const fromDataDir = check(dataDirCandidate, 'data-dir')
  if (fromDataDir) return fromDataDir

  if (options.resourcesPath !== undefined && options.resourcesPath.trim() !== '') {
    const resourceDir = join(options.resourcesPath, 'cvr-kernel')
    const siblingDir = join(dirname(options.resourcesPath), 'cvr-kernel')
    const resourceCandidate = firstExistingBinary([
      join(resourceDir, archSubdir()),
      resourceDir,
      join(siblingDir, archSubdir()),
      siblingDir,
    ])
    const fromResources = check(resourceCandidate, 'app-sibling')
    if (fromResources) return fromResources
  }

  if (options.devRepoRoot !== undefined && options.devRepoRoot.trim() !== '') {
    const devCandidate = firstExistingBinary(devRepoCandidateDirs(options.devRepoRoot))
    const fromDev = check(devCandidate, 'dev-repo')
    if (fromDev) return fromDev
  }

  return { found: false, source: 'missing', path: undefined, stagedPath: undefined, processName }
}

/**
 * Copy the external kernel into `<dataDir>/runtime/<processName>` when missing or changed.
 * Ensures the running OS process carries the isolated name rather than Clash Verge Rev's name.
 */
export async function stageIsolatedBinary(resolution: CvrKernelResolution): Promise<string> {
  if (!resolution.found || resolution.path === undefined || resolution.stagedPath === undefined) {
    throw new Error('cvr-proxy: MetaCubeX/Mihomo kernel binary not found; configure kernelPath or DSH_CVR_KERNEL_PATH')
  }
  await mkdir(dirname(resolution.stagedPath), { recursive: true })
  const srcStat = await stat(resolution.path)
  let needsCopy = true
  try {
    const dstStat = await stat(resolution.stagedPath)
    if (dstStat.size === srcStat.size && dstStat.mtimeMs >= srcStat.mtimeMs) {
      needsCopy = false
    }
  } catch (error) {
    // Missing staged binary triggers the initial copy.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  if (needsCopy) {
    await copyFile(resolution.path, resolution.stagedPath)
    if (process.platform !== 'win32') {
      await chmod(resolution.stagedPath, 0o755)
    }
  }
  return resolution.stagedPath
}

function redactSecret(line: string, secret: string | undefined): string {
  if (secret === undefined || secret === '') return line
  return line.replaceAll(secret, '[REDACTED]')
}

/** Manages the isolated, hidden MetaCubeX/Mihomo sidecar child process. */
export class CvrKernelManager {
  private child: ChildProcess | undefined
  private state: CvrKernelState = 'stopped'
  private version: string | undefined
  private lastError: string | undefined
  private secret: string | undefined
  private controllerUrl: string | undefined
  private configPath: string | undefined
  private readonly logBuffer: string[] = []
  private readonly options: KernelPathsOptions
  private stopping = false
  private startGeneration = 0

  constructor(options: KernelPathsOptions) {
    this.options = options
  }

  get currentState(): CvrKernelState {
    return this.state
  }

  get pid(): number | undefined {
    return this.child?.pid
  }

  get kernelVersion(): string | undefined {
    return this.version
  }

  get error(): string | undefined {
    return this.lastError
  }

  get apiUrl(): string | undefined {
    return this.controllerUrl
  }

  get logs(): readonly string[] {
    return [...this.logBuffer]
  }

  resolveBinary(config: Pick<CvrProxyConfig, 'kernelPath' | 'processName'>): CvrKernelResolution {
    return resolveKernelBinary(config, this.options)
  }

  private pushLog(raw: string): void {
    const cleaned = redactSecret(raw.trim(), this.secret)
    if (cleaned === '') return
    this.logBuffer.push(cleaned)
    while (this.logBuffer.length > MAX_LOG_LINES) this.logBuffer.shift()
  }

  private controllerTarget(): ControllerTarget {
    if (this.controllerUrl === undefined || this.secret === undefined) {
      throw new Error('cvr-proxy: isolated kernel controller is not running')
    }
    return { baseUrl: this.controllerUrl, secret: this.secret }
  }

  /** Start the isolated sidecar process and wait until its loopback controller responds. */
  async start(config: CvrProxyConfig): Promise<void> {
    if (this.child !== undefined && this.state === 'running') return
    if (this.child !== undefined) await this.stop()

    const generation = ++this.startGeneration
    this.state = 'starting'
    this.lastError = undefined
    this.version = undefined

    let spawned: ChildProcess | undefined
    try {
      const resolution = this.resolveBinary(config)
      const stagedPath = await stageIsolatedBinary(resolution)

      const runtimeDir = join(this.options.dataDir, 'runtime')
      await mkdir(runtimeDir, { recursive: true })
      const secret = randomBytes(24).toString('base64url')
      const configPath = join(runtimeDir, 'config.yaml')

      let profileYaml: string | undefined
      if (config.profilePath.trim() !== '') {
        const profileFullPath = resolve(config.profilePath.trim())
        profileYaml = await readFile(profileFullPath, 'utf8')
      }

      const yamlText = buildIsolatedMihomoConfig({
        mixedPort: config.cvrMixedPort,
        controllerPort: config.cvrControllerPort,
        secret,
        enableDns: config.enableDns,
        ...(profileYaml !== undefined ? { profileYaml } : {}),
      })
      await writeFile(configPath, yamlText, { encoding: 'utf8', mode: 0o600 })

      this.secret = secret
      this.configPath = configPath
      this.controllerUrl = `http://127.0.0.1:${String(config.cvrControllerPort)}`
      this.stopping = false

      const child = spawn(stagedPath, ['-d', runtimeDir, '-f', configPath], {
        cwd: runtimeDir,
        windowsHide: true,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      spawned = child
      this.child = child
      this.pushLog(`Starting isolated sidecar ${resolution.processName} (pid ${String(child.pid ?? '?')})`)

      child.stdout?.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) this.pushLog(line)
      })
      child.stderr?.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) this.pushLog(line)
      })
      child.once('error', (error) => {
        if (this.child === child) this.child = undefined
        this.lastError = error.message
        this.state = 'error'
        this.pushLog(`sidecar error: ${error.message}`)
      })
      child.once('exit', (code, signal) => {
        if (this.child === child) this.child = undefined
        if (!this.stopping) {
          this.state = code === 0 ? 'stopped' : 'error'
          this.lastError = code === 0 ? undefined : `sidecar exited (code=${String(code)}, signal=${String(signal)})`
        } else {
          this.state = 'stopped'
        }
        this.pushLog(`sidecar exited (code=${String(code)}, signal=${String(signal)})`)
      })

      const ready = await this.waitForController(10_000)
      if (!ready) {
        const reason = this.lastError ?? `controller did not respond on 127.0.0.1:${String(config.cvrControllerPort)}`
        throw new Error(`cvr-proxy: ${reason}`)
      }
      this.state = 'running'
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (this.startGeneration === generation) {
        if (spawned !== undefined && this.child === spawned) {
          await this.stop()
        }
        this.state = 'error'
        this.lastError = message
        this.controllerUrl = undefined
        this.secret = undefined
        this.version = undefined
      }
      throw error
    }
  }

  private async waitForController(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (this.child === undefined) return false
      try {
        this.version = await fetchKernelVersion(this.controllerTarget())
        this.pushLog(`controller ready (mihomo ${this.version})`)
        return true
      } catch (_error) {
        // Sidecar is still initializing; retry until the deadline.
      }
      await new Promise<void>(resolve => { setTimeout(resolve, 250) })
    }
    return false
  }

  /** Gracefully stop the sidecar and wait for exit, escalating to SIGKILL after `graceMs`. */
  async stop(graceMs: number = 4_000): Promise<void> {
    const child = this.child
    this.stopping = true
    if (child === undefined) {
      this.state = 'stopped'
      this.controllerUrl = undefined
      this.secret = undefined
      this.version = undefined
      return
    }
    await new Promise<void>((resolve) => {
      let settled = false
      let exited = child.exitCode !== null || child.signalCode !== null
      let forceTimer: NodeJS.Timeout | undefined

      const finish = (): void => {
        if (settled) return
        settled = true
        clearTimeout(graceTimer)
        if (forceTimer !== undefined) clearTimeout(forceTimer)
        child.off('exit', onExit)
        resolve()
      }

      const onExit = (): void => {
        exited = true
        finish()
      }

      const sendSignal = (signal: NodeJS.Signals): void => {
        try {
          child.kill(signal)
        } catch (error) {
          // Process may have exited between our state check and kill().
          if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
            exited = true
            finish()
          }
        }
      }

      const graceTimer = setTimeout(() => {
        if (!exited) {
          this.pushLog('sidecar ignored SIGTERM; escalating to SIGKILL')
          sendSignal('SIGKILL')
          forceTimer = setTimeout(finish, 1_000)
        } else {
          finish()
        }
      }, graceMs)

      child.once('exit', onExit)
      if (exited) {
        finish()
        return
      }
      sendSignal('SIGTERM')
    })
    if (this.child === child) {
      this.child = undefined
      this.state = 'stopped'
      this.controllerUrl = undefined
      this.secret = undefined
      this.version = undefined
    }
  }

  async reload(config: CvrProxyConfig): Promise<void> {
    if (this.state !== 'running' || this.secret === undefined || this.configPath === undefined) {
      await this.start(config)
      return
    }
    let profileYaml: string | undefined
    if (config.profilePath.trim() !== '') {
      profileYaml = await readFile(resolve(config.profilePath.trim()), 'utf8')
    }
    const yamlText = buildIsolatedMihomoConfig({
      mixedPort: config.cvrMixedPort,
      controllerPort: config.cvrControllerPort,
      secret: this.secret,
      ...(profileYaml !== undefined ? { profileYaml } : {}),
    })
    await writeFile(this.configPath, yamlText, { encoding: 'utf8', mode: 0o600 })
    await reloadKernelConfig(this.controllerTarget(), this.configPath)
  }

  async listGroups(): Promise<readonly CvrProxyGroup[]> {
    if (this.state !== 'running') return []
    return await fetchProxyGroups(this.controllerTarget())
  }

  async selectNode(group: string, node: string): Promise<void> {
    await selectProxyNode(this.controllerTarget(), group, node)
  }

  async probeDelay(name: string, testUrl?: string): Promise<CvrDelayResult> {
    if (this.state !== 'running') {
      return { name, ok: false, delayMs: undefined, error: 'kernel is not running' }
    }
    return await probeProxyDelay(this.controllerTarget(), name, testUrl)
  }
}
