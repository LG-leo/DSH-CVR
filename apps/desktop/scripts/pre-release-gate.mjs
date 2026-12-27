#!/usr/bin/env node
/**
 * Pre-release and post-package automated verification gate for DSH-CVR Desktop releases.
 *
 * Pre phase (before packaging):
 *   node scripts/pre-release-gate.mjs --phase pre [--tag v0.4.0] [--mode slim|with-kernel] [--target linux-x64] [--kernel-dir <dir>]
 *
 * Post phase (after packaging, before GitHub Release upload):
 *   node scripts/pre-release-gate.mjs --phase post --target linux-x64 --mode slim|with-kernel --artifacts-dir <dir> [--unpacked-dir <dir>] [--min-bytes 1048576] [--write-checksums]
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const APP_ROOT = resolve(import.meta.dirname, '..')
const REPO_ROOT = resolve(APP_ROOT, '..', '..')

const TARGET_ARTIFACTS = {
  'mac-arm64': { ext: ['.dmg', '.zip'], arch: 'arm64', binary: 'verge-mihomo' },
  'mac-x64': { ext: ['.dmg', '.zip'], arch: 'amd64', binary: 'verge-mihomo' },
  'win-x64': { ext: ['.exe'], arch: 'amd64', binary: 'verge-mihomo.exe' },
  'linux-x64': { ext: ['.AppImage'], arch: 'amd64', binary: 'verge-mihomo' },
}

const REQUIRED_LOCKFILE_PACKAGES = [
  '@deepseek-ai/dsh-cvr-proxy',
  '@deepseek-ai/dsh-client-ui-settings-cvr-proxy',
]

function fail(message) {
  console.error(`pre-release-gate FAILED: ${message}`)
  process.exit(1)
}

async function sha256File(filePath) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk)
  }
  return hash.digest('hex')
}

function readVersion(filePath, label) {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
  if (typeof parsed.version !== 'string' || parsed.version.trim() === '') {
    fail(`${label} has no valid version field (${filePath})`)
  }
  return parsed.version.trim()
}

function checkVersionAndTag(tag) {
  const rootVersion = readVersion(join(REPO_ROOT, 'package.json'), 'root package.json')
  const desktopVersion = readVersion(join(APP_ROOT, 'package.json'), 'apps/desktop/package.json')
  if (rootVersion !== desktopVersion) {
    fail(`version mismatch: root=${rootVersion} desktop=${desktopVersion}`)
  }
  if (tag !== undefined && tag.trim() !== '') {
    const normalized = tag.trim().replace(/^v/, '')
    if (normalized !== desktopVersion) {
      fail(`tag "${tag}" (${normalized}) does not match package version "${desktopVersion}"`)
    }
  }
  console.log(`OK version parity: ${desktopVersion}${tag ? ` (tag ${tag})` : ''}`)
}

function checkLockfile(lockfilePath) {
  if (!existsSync(lockfilePath)) {
    fail(`missing pnpm-lock.yaml at ${lockfilePath}`)
  }
  const content = readFileSync(lockfilePath, 'utf8')
  const missing = REQUIRED_LOCKFILE_PACKAGES.filter(pkg => !content.includes(pkg))
  if (missing.length > 0) {
    fail(`pnpm-lock.yaml is missing workspace packages: ${missing.join(', ')}. Run "pnpm install --no-frozen-lockfile" and commit the updated lockfile.`)
  }
  console.log(`OK lockfile includes: ${REQUIRED_LOCKFILE_PACKAGES.join(', ')}`)
}

function findKernelBinary(kernelDir, spec) {
  const candidates = [
    join(kernelDir, spec.arch, spec.binary),
    join(kernelDir, spec.binary),
  ]
  return candidates.find(candidate => existsSync(candidate))
}

async function verifyKernelDir(kernelDir, spec, label) {
  const binaryPath = findKernelBinary(kernelDir, spec)
  if (!binaryPath) {
    fail(`${label}: missing kernel binary (${spec.binary}) under ${kernelDir}`)
  }
  const info = statSync(binaryPath)
  if (!info.isFile() || info.size === 0) {
    fail(`${label}: kernel binary is empty or not a file: ${binaryPath}`)
  }
  if (!spec.binary.endsWith('.exe') && process.platform !== 'win32') {
    try {
      accessSync(binaryPath, constants.X_OK)
    } catch (_error) {
      fail(`${label}: kernel binary is not executable (+x): ${binaryPath}`)
    }
  }
  const sumsPath = join(kernelDir, 'SHA256SUMS.txt')
  if (existsSync(sumsPath)) {
    const lines = readFileSync(sumsPath, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    const relCandidates = new Set([`${spec.arch}/${spec.binary}`, spec.binary])
    const expectedLine = lines.find((line) => {
      const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line)
      return match && relCandidates.has(match[2].replaceAll('\\', '/'))
    })
    if (expectedLine) {
      const expected = expectedLine.slice(0, 64).toLowerCase()
      const actual = await sha256File(binaryPath)
      if (actual !== expected) {
        fail(`${label}: SHA-256 mismatch for ${binaryPath}: expected ${expected}, got ${actual}`)
      }
      console.log(`OK ${label} kernel SHA-256: ${actual}`)
    }
  }
  console.log(`OK ${label} kernel binary: ${binaryPath} (${String(info.size)} bytes)`)
}

function runUnitTests() {
  const testFile = join(REPO_ROOT, 'packages/util/cvr-proxy/tests/cvr-proxy.spec.mjs')
  if (!existsSync(testFile)) {
    fail(`missing unit test file: ${testFile}`)
  }
  execFileSync(process.execPath, ['--experimental-strip-types', '--test', testFile], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  })
  console.log('OK cvr-proxy unit tests passed')
}

async function runPrePhase(values) {
  checkVersionAndTag(values.tag)
  if (!values['skip-lockfile']) {
    checkLockfile(resolve(values.lockfile ?? join(REPO_ROOT, 'pnpm-lock.yaml')))
  }
  if (!values['skip-tests']) {
    runUnitTests()
  }
  if (values.mode === 'with-kernel') {
    if (!values.target || !Object.hasOwn(TARGET_ARTIFACTS, values.target)) {
      fail(`--target is required for --mode with-kernel (${Object.keys(TARGET_ARTIFACTS).join(', ')})`)
    }
    if (!values['kernel-dir']) {
      fail('--kernel-dir is required for --phase pre --mode with-kernel')
    }
    await verifyKernelDir(resolve(values['kernel-dir']), TARGET_ARTIFACTS[values.target], 'pre')
  }
}

async function runPostPhase(values) {
  if (!values.target || !Object.hasOwn(TARGET_ARTIFACTS, values.target)) {
    fail(`--target must be one of ${Object.keys(TARGET_ARTIFACTS).join(', ')}`)
  }
  if (values.mode !== 'with-kernel' && values.mode !== 'slim') {
    fail('--mode must be with-kernel or slim')
  }
  if (!values['artifacts-dir']) {
    fail('--artifacts-dir is required for --phase post')
  }
  const spec = TARGET_ARTIFACTS[values.target]
  const artifactsDir = resolve(values['artifacts-dir'])
  if (!existsSync(artifactsDir)) {
    fail(`artifacts directory does not exist: ${artifactsDir}`)
  }
  const minBytes = Number.parseInt(values['min-bytes'], 10)
  if (!Number.isFinite(minBytes) || minBytes < 0) {
    fail(`invalid --min-bytes: ${values['min-bytes']}`)
  }
  const artifacts = readdirSync(artifactsDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && spec.ext.some(ext => entry.name.endsWith(ext)))
    .map(entry => entry.name)
    .sort()

  if (artifacts.length === 0) {
    fail(`no artifacts (${spec.ext.join(', ')}) found in ${artifactsDir}`)
  }

  const checksumLines = []
  for (const name of artifacts) {
    const fullPath = join(artifactsDir, name)
    const size = statSync(fullPath).size
    if (size < minBytes) {
      fail(`artifact too small (${String(size)} < ${String(minBytes)} bytes): ${name}`)
    }
    const digest = await sha256File(fullPath)
    checksumLines.push(`${digest}  ${name}`)
    console.log(`OK artifact: ${name} (${String(size)} bytes, sha256=${digest})`)
  }

  if (values['unpacked-dir']) {
    const unpackedDir = resolve(values['unpacked-dir'])
    const resourceKernelDirs = [
      join(unpackedDir, 'resources', 'cvr-kernel'),
      join(unpackedDir, 'Resources', 'cvr-kernel'),
      join(unpackedDir, 'Contents', 'Resources', 'cvr-kernel'),
      join(unpackedDir, 'cvr-kernel'),
    ]
    const existingKernelDir = resourceKernelDirs.find(dir => existsSync(dir))
    if (values.mode === 'with-kernel') {
      if (!existingKernelDir) {
        fail(`with-kernel bundle is missing cvr-kernel directory inside ${unpackedDir}`)
      }
      await verifyKernelDir(existingKernelDir, spec, 'post')
    } else if (existingKernelDir) {
      fail(`slim bundle must NOT contain cvr-kernel directory: ${existingKernelDir}`)
    } else {
      console.log('OK slim bundle excludes cvr-kernel')
    }
  }

  if (values['write-checksums']) {
    const outPath = join(artifactsDir, 'SHA256SUMS.txt')
    writeFileSync(outPath, `${checksumLines.join('\n')}\n`, 'utf8')
    console.log(`OK wrote ${outPath}`)
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      phase: { type: 'string', default: 'pre' },
      mode: { type: 'string', default: 'slim' },
      target: { type: 'string' },
      tag: { type: 'string' },
      lockfile: { type: 'string' },
      'kernel-dir': { type: 'string' },
      'artifacts-dir': { type: 'string' },
      'unpacked-dir': { type: 'string' },
      'min-bytes': { type: 'string', default: '1048576' },
      'skip-lockfile': { type: 'boolean', default: false },
      'skip-tests': { type: 'boolean', default: false },
      'write-checksums': { type: 'boolean', default: false },
    },
  })

  if (values.phase === 'pre') {
    await runPrePhase(values)
    return
  }
  if (values.phase === 'post') {
    await runPostPhase(values)
    return
  }
  fail(`unknown --phase "${values.phase}" (expected "pre" or "post")`)
}

await main()
