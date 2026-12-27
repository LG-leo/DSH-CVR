#!/usr/bin/env node
/**
 * Download and SHA-256 verify a single target's MetaCubeX/mihomo kernel binary
 * for `--with-kernel` Desktop packaging or local slim-mode installation.
 *
 * Usage:
 *   node scripts/fetch-target-kernel.mjs --target mac-arm64 --out .desktop-build/cvr-kernel/mac-arm64 [--version v1.19.36]
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const TARGET_SPECS = {
  'mac-arm64': { platform: 'darwin', arch: 'arm64', assetPrefix: 'mihomo-darwin-arm64-', ext: '.gz', binary: 'verge-mihomo' },
  'mac-x64': { platform: 'darwin', arch: 'amd64', assetPrefix: 'mihomo-darwin-amd64-', ext: '.gz', binary: 'verge-mihomo' },
  'win-x64': { platform: 'win32', arch: 'amd64', assetPrefix: 'mihomo-windows-amd64-', ext: '.zip', binary: 'verge-mihomo.exe' },
  'linux-x64': { platform: 'linux', arch: 'amd64', assetPrefix: 'mihomo-linux-amd64-', ext: '.gz', binary: 'verge-mihomo' },
}

async function sha256File(filePath) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk)
  }
  return hash.digest('hex')
}

async function fetchJson(url, token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dsh-cvr-fetch-kernel',
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
  if (!response.ok) {
    throw new Error(`fetch-target-kernel: GitHub API returned HTTP ${String(response.status)} for ${url}`)
  }
  return await response.json()
}

async function downloadFile(url, destination) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'dsh-cvr-fetch-kernel' },
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) {
    throw new Error(`fetch-target-kernel: download failed with HTTP ${String(response.status)} for ${url}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  writeFileSync(destination, buffer)
}

function extractArchive(archivePath, spec, destBinary, workDir) {
  if (spec.ext === '.gz') {
    const out = execFileSync('gzip', ['-dc', archivePath], { maxBuffer: 200 * 1024 * 1024 })
    writeFileSync(destBinary, out)
    chmodSync(destBinary, 0o755)
    return
  }
  const unpackDir = join(workDir, 'unpacked')
  mkdirSync(unpackDir, { recursive: true })
  if (process.platform === 'win32') {
    execFileSync('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-Command',
      'Expand-Archive -LiteralPath $env:DSH_ARCHIVE_PATH -DestinationPath $env:DSH_UNPACK_DIR -Force',
    ], {
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, DSH_ARCHIVE_PATH: archivePath, DSH_UNPACK_DIR: unpackDir },
    })
  } else {
    execFileSync('unzip', ['-q', '-o', archivePath, '-d', unpackDir], { stdio: 'inherit' })
  }
  const findExe = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        const nested = findExe(full)
        if (nested) return nested
      } else if (entry.name.toLowerCase().endsWith('.exe')) {
        return full
      }
    }
    return undefined
  }
  const exe = findExe(unpackDir)
  if (!exe) {
    throw new Error(`fetch-target-kernel: no .exe found inside ${archivePath}`)
  }
  copyFileSync(exe, destBinary)
  rmSync(exe, { force: true })
}

async function main() {
  const { values } = parseArgs({
    options: {
      target: { type: 'string' },
      out: { type: 'string' },
      version: { type: 'string', default: 'v1.19.36' },
      'allow-unsigned-digest': { type: 'boolean', default: false },
    },
  })
  const target = values.target
  if (!target || !Object.hasOwn(TARGET_SPECS, target)) {
    throw new Error(`fetch-target-kernel: --target must be one of ${Object.keys(TARGET_SPECS).join(', ')}`)
  }
  if (!values.out || values.out.trim() === '') {
    throw new Error('fetch-target-kernel: --out directory is required')
  }
  const spec = TARGET_SPECS[target]
  const outRoot = resolve(values.out)
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? ''
  const requested = values.version.trim()
  const releaseUrl = requested === 'latest'
    ? 'https://api.github.com/repos/MetaCubeX/mihomo/releases/latest'
    : `https://api.github.com/repos/MetaCubeX/mihomo/releases/tags/${encodeURIComponent(requested)}`

  const release = await fetchJson(releaseUrl, token)
  const tag = typeof release.tag_name === 'string' ? release.tag_name : requested
  const assetName = `${spec.assetPrefix}${tag}${spec.ext}`
  const asset = (release.assets ?? []).find(item => item.name === assetName)
  if (!asset || typeof asset.browser_download_url !== 'string') {
    throw new Error(`fetch-target-kernel: asset "${assetName}" not found in MetaCubeX/mihomo release "${tag}"`)
  }

  const workDir = mkdtempSync(join(tmpdir(), 'dsh-cvr-fetch-kernel-'))
  try {
    const archivePath = join(workDir, assetName)
    console.log(`Downloading ${assetName} from MetaCubeX/mihomo@${tag} ...`)
    await downloadFile(asset.browser_download_url, archivePath)

    const digest = typeof asset.digest === 'string' ? asset.digest : ''
    if (digest.startsWith('sha256:')) {
      const expected = digest.slice('sha256:'.length).toLowerCase()
      const actual = await sha256File(archivePath)
      if (actual !== expected) {
        throw new Error(`fetch-target-kernel: SHA-256 mismatch for ${assetName}: expected ${expected}, got ${actual}`)
      }
      console.log(`Archive SHA-256 verified: ${actual}`)
    } else if (!values['allow-unsigned-digest']) {
      throw new Error(`fetch-target-kernel: release asset "${assetName}" has no SHA-256 digest; refusing unverified download`)
    }

    const archDir = join(outRoot, spec.arch)
    mkdirSync(archDir, { recursive: true })
    const destBinary = join(archDir, spec.binary)
    extractArchive(archivePath, spec, destBinary, workDir)

    const info = statSync(destBinary)
    if (info.size === 0) {
      throw new Error(`fetch-target-kernel: extracted binary is empty: ${destBinary}`)
    }
    const binaryHash = await sha256File(destBinary)
    const checksumLine = `${binaryHash}  ${spec.arch}/${spec.binary}\n`
    writeFileSync(join(outRoot, 'SHA256SUMS.txt'), checksumLine, 'utf8')
    console.log(`Ready: ${destBinary} (${String(info.size)} bytes, sha256=${binaryHash})`)
    if (!existsSync(destBinary)) {
      throw new Error(`fetch-target-kernel: missing output binary ${destBinary}`)
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

await main()
