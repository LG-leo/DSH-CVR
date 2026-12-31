import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const workflow = readFileSync(resolve(repositoryRoot, '.github/workflows/ci.yml'), 'utf8')

describe('desktop GitHub Release workflow', () => {
  it('binds release assets to one exact Desktop tag and all native builds', () => {
    expect(workflow).toContain('desktop-v${version}')
    expect(workflow).toContain('needs: [desktop-prepare, desktop-macos, desktop-windows, desktop-linux]')
    expect(workflow).toContain('run dist:mac -- --arm64')
    expect(workflow).toContain("$env:DSH_DESKTOP_TARGET_PLATFORM = 'win32'")
    expect(workflow).toContain("$env:DSH_DESKTOP_TARGET_ARCH = 'x64'")
    expect(workflow).toContain('DSH_DESKTOP_TARGET_PLATFORM=linux DSH_DESKTOP_TARGET_ARCH=x64')
    expect(workflow).toContain('--linux AppImage tar.gz --x64 --publish never')
  })

  it('validates signatures when present and publishes complete draft releases with checksums', () => {
    expect(workflow).toContain('spctl --assess --type execute')
    expect(workflow).toContain('xcrun stapler validate')
    expect(workflow).toContain('Get-AuthenticodeSignature')
    expect(workflow).toContain('release-assets/SHA256SUMS')
    expect(workflow).toContain('--draft')
    expect(workflow.indexOf('gh release create')).toBeLessThan(workflow.indexOf('gh release edit'))
    expect(workflow).toContain('gh release edit "$RELEASE_TAG" --repo "$GITHUB_REPOSITORY" --draft=false')
  })
})
