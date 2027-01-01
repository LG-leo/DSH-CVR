import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '..')

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function loadWorkflow(relativePath: string): Record<string, unknown> {
  const parsed: unknown = yaml.load(readFileSync(resolve(ROOT, relativePath), 'utf8'))
  if (!isRecord(parsed)) throw new TypeError(`${relativePath} must be a YAML object`)
  return parsed
}

describe('Unified CI, pack & desktop workflow', () => {
  it('consolidates CI, release pack, and desktop builds into ci.yml without private runners', () => {
    const raw = readFileSync(resolve(ROOT, '.github/workflows/ci.yml'), 'utf8')
    const workflow = loadWorkflow('.github/workflows/ci.yml')
    if (!isRecord(workflow.jobs)) throw new TypeError('ci.yml must define jobs')

    expect(Object.keys(workflow.jobs)).toEqual([
      'ci',
      'release-pack',
      'desktop-prepare',
      'desktop-macos',
      'desktop-windows',
      'desktop-linux',
      'desktop-release',
    ])
    expect(raw).not.toContain('dsh-ubuntu-24-04-16core')
    expect(raw).not.toContain('dsh-windows-2025-16core')
    expect(raw).not.toContain('build-exe-for-python-sdk.yml')
  })

  it('orders desktop preparation after selected CI and pack jobs', () => {
    const workflow = loadWorkflow('.github/workflows/ci.yml')
    if (!isRecord(workflow.jobs)) throw new TypeError('ci.yml must define jobs')
    const prepare = workflow.jobs['desktop-prepare']
    if (!isRecord(prepare)) throw new TypeError('desktop-prepare must define a job')

    expect(prepare.needs).toEqual(['ci', 'release-pack'])
    const condition = prepare['if']
    if (typeof condition !== 'string') throw new TypeError('desktop-prepare must have a condition')
    expect(condition).toContain('always()')
    expect(condition).toContain(
      "github.event_name == 'push' && !startsWith(github.ref, 'refs/tags/')",
    )
    expect(condition).not.toContain("github.event_name == 'pull_request'")
    expect(condition).toContain("needs.ci.result == 'success' || needs.ci.result == 'skipped'")
    expect(condition).toContain(
      "needs.release-pack.result == 'success' || needs.release-pack.result == 'skipped'",
    )
  })
})

describe('Git hooks', () => {
  it('leaves frozen Agent Note sidecars to the archive verifier', () => {
    const lefthook = loadWorkflow('lefthook.yml')

    for (const hookName of ['pre-commit', 'pre-merge-commit']) {
      const hook = lefthook[hookName]
      if (!isRecord(hook) || !Array.isArray(hook.jobs)) {
        throw new TypeError(`lefthook must define ${hookName} jobs`)
      }
      const pairing: unknown = hook.jobs.find(
        (job: unknown) => isRecord(job) && job.name === 'translation pairing (staged records)',
      )

      expect(pairing).toMatchObject({ exclude: ['.agents/notes/archived/**'] })
    }
  })
})
