/**
 * Persistent JSON configuration store and sanitization helpers for DSH-CVR proxy settings.
 *
 * Keeps proxy settings in `<dataDir>/config.json` with owner-only permissions (`0o600`)
 * because `externalProxyUrl` may contain upstream authentication credentials.
 *
 * @module @deepseek-ai/dsh-cvr-proxy/config-store
 */

import { readFileSync } from 'node:fs'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import {
  DEFAULT_CVR_PROXY_CONFIG,
  type CvrProxyConfig,
  type CvrProxyConfigPatch,
} from './types.ts'

/** Filename stored inside the private DSH-CVR data directory. */
export const CVR_PROXY_CONFIG_FILENAME = 'config.json'

function sanitizeProcessNameValue(raw: string): string {
  const cleaned = raw.trim().replace(/\.\.+/g, '').replace(/[^A-Za-z0-9._-]/g, '').replace(/^\.+/, '')
  if (cleaned === '') return DEFAULT_CVR_PROXY_CONFIG.processName
  const lower = cleaned.toLowerCase()
  if (lower === 'clash-verge' || lower === 'verge-mihomo' || lower === 'verge-mihomo-alpha' || lower === 'mihomo') {
    return DEFAULT_CVR_PROXY_CONFIG.processName
  }
  return cleaned
}

function clampPort(value: number | undefined, fallback: number, allowZero = false): number {
  if (value === undefined || !Number.isInteger(value)) return fallback
  if (allowZero && value === 0) return 0
  return value >= 1 && value <= 65535 ? value : fallback
}

function cleanStringList(value: readonly string[] | undefined, fallback: readonly string[]): readonly string[] {
  if (!Array.isArray(value)) return fallback
  return value.map(item => String(item).trim()).filter(item => item !== '')
}

/** Sanitize and merge a partial config update over the current config. */
export function mergeCvrProxyConfig(base: CvrProxyConfig, patch: CvrProxyConfigPatch): CvrProxyConfig {
  const mode = patch.mode === 'off' || patch.mode === 'gateway-direct' || patch.mode === 'cvr-sidecar' || patch.mode === 'external-proxy'
    ? patch.mode
    : base.mode
  return {
    mode,
    gatewayPort: clampPort(patch.gatewayPort, base.gatewayPort, true),
    cvrMixedPort: clampPort(patch.cvrMixedPort, base.cvrMixedPort),
    cvrControllerPort: clampPort(patch.cvrControllerPort, base.cvrControllerPort),
    externalProxyUrl: typeof patch.externalProxyUrl === 'string' ? patch.externalProxyUrl.trim() : base.externalProxyUrl,
    kernelPath: typeof patch.kernelPath === 'string' ? patch.kernelPath.trim() : base.kernelPath,
    profilePath: typeof patch.profilePath === 'string' ? patch.profilePath.trim() : base.profilePath,
    failClosed: typeof patch.failClosed === 'boolean' ? patch.failClosed : base.failClosed,
    fallbackToExternalProxy: typeof patch.fallbackToExternalProxy === 'boolean' ? patch.fallbackToExternalProxy : base.fallbackToExternalProxy,
    enableDns: typeof patch.enableDns === 'boolean' ? patch.enableDns : base.enableDns,
    enforceSubprocessProxy: typeof patch.enforceSubprocessProxy === 'boolean' ? patch.enforceSubprocessProxy : base.enforceSubprocessProxy,
    allowedHosts: cleanStringList(patch.allowedHosts, base.allowedHosts),
    blockedHosts: cleanStringList(patch.blockedHosts, base.blockedHosts),
    requestTagHeader: typeof patch.requestTagHeader === 'string' ? patch.requestTagHeader.trim() : base.requestTagHeader,
    processName: typeof patch.processName === 'string' ? sanitizeProcessNameValue(patch.processName) : base.processName,
  }
}

/** Resolve the config JSON file path for a DSH-CVR data directory. */
export function cvrProxyConfigFilePath(dataDir: string): string {
  return join(dataDir, CVR_PROXY_CONFIG_FILENAME)
}

/**
 * Load persisted proxy settings synchronously from `<dataDir>/config.json`.
 * Returns `{}` when the file is missing or malformed so callers safely fall back to defaults.
 */
export function readPersistedCvrProxyConfig(dataDir: string): CvrProxyConfigPatch {
  const filePath = cvrProxyConfigFilePath(dataDir)
  let raw: string
  try {
    raw = readFileSync(filePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    console.warn('cvr-proxy: failed to read persisted config file:', error instanceof Error ? error.message : String(error))
    return {}
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (_error) {
    console.warn('cvr-proxy: persisted config file is not valid JSON; using defaults')
    return {}
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    console.warn('cvr-proxy: persisted config file must contain a JSON object; using defaults')
    return {}
  }
  const source = parsed as Record<string, unknown>
  const patch: CvrProxyConfigPatch = {}
  if (source.mode === 'off' || source.mode === 'gateway-direct' || source.mode === 'cvr-sidecar' || source.mode === 'external-proxy') {
    patch.mode = source.mode
  }
  if (typeof source.gatewayPort === 'number' && Number.isInteger(source.gatewayPort) && source.gatewayPort >= 0 && source.gatewayPort <= 65535) {
    patch.gatewayPort = source.gatewayPort
  }
  if (typeof source.cvrMixedPort === 'number' && Number.isInteger(source.cvrMixedPort) && source.cvrMixedPort >= 1 && source.cvrMixedPort <= 65535) {
    patch.cvrMixedPort = source.cvrMixedPort
  }
  if (typeof source.cvrControllerPort === 'number' && Number.isInteger(source.cvrControllerPort) && source.cvrControllerPort >= 1 && source.cvrControllerPort <= 65535) {
    patch.cvrControllerPort = source.cvrControllerPort
  }
  if (typeof source.externalProxyUrl === 'string') patch.externalProxyUrl = source.externalProxyUrl.trim()
  if (typeof source.kernelPath === 'string') patch.kernelPath = source.kernelPath.trim()
  if (typeof source.profilePath === 'string') patch.profilePath = source.profilePath.trim()
  if (typeof source.failClosed === 'boolean') patch.failClosed = source.failClosed
  if (typeof source.fallbackToExternalProxy === 'boolean') patch.fallbackToExternalProxy = source.fallbackToExternalProxy
  if (typeof source.enableDns === 'boolean') patch.enableDns = source.enableDns
  if (typeof source.enforceSubprocessProxy === 'boolean') patch.enforceSubprocessProxy = source.enforceSubprocessProxy
  if (Array.isArray(source.allowedHosts)) {
    patch.allowedHosts = source.allowedHosts.map(item => String(item).trim()).filter(item => item !== '')
  }
  if (Array.isArray(source.blockedHosts)) {
    patch.blockedHosts = source.blockedHosts.map(item => String(item).trim()).filter(item => item !== '')
  }
  if (typeof source.requestTagHeader === 'string') patch.requestTagHeader = source.requestTagHeader.trim()
  if (typeof source.processName === 'string') patch.processName = sanitizeProcessNameValue(source.processName)
  return patch
}

/**
 * Atomically persist the full DSH-CVR proxy configuration to `<dataDir>/config.json`
 * with owner-only file permissions (`0o600`).
 */
export async function savePersistedCvrProxyConfig(dataDir: string, config: CvrProxyConfig): Promise<void> {
  await mkdir(dataDir, { recursive: true })
  const target = cvrProxyConfigFilePath(dataDir)
  const tempPath = `${target}.${String(process.pid)}.${randomBytes(6).toString('hex')}.tmp`
  const payload = `${JSON.stringify(config, null, 2)}\n`
  try {
    await writeFile(tempPath, payload, { encoding: 'utf8', mode: 0o600 })
    await rename(tempPath, target)
  } catch (error) {
    await unlink(tempPath).catch(() => {
      // Best-effort cleanup of incomplete temp file.
    })
    throw error
  }
}
