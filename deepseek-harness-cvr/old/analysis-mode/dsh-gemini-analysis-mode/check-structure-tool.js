/**
 * 综合分析 mode: `check_structure` tool.
 *
 * Mounted inside the analysis preset's plugin list, so the definition is
 * registered in that preset's scope and only its agents see it. It runs the
 * workspace-owned `tools/check_structure.py` through the same shell executor
 * (and sandbox policy) as the bash tool. No arguments: the target is always
 * the session working directory.
 */

/** Cordis plugin name. */
const name = 'tool-check-structure'

/** The tool registry this preset-scoped row registers into. */
const inject = ['tools']

/**
 * Register `check_structure` in the preset scope.
 * @param ctx - the preset composition context.
 */
function apply(ctx) {
  const definition = {
    name: 'check_structure',
    description:
      'Run the workspace structure validator `tools/check_structure.py` (Python 3) '
      + 'from the session working directory and return its PASS/FAIL report. '
      + 'No arguments. Use it when a task has changed more than 400 lines, or when '
      + 'you suspect a Markdown structure problem, and fix the reported errors before finishing. '
      + 'It fails with an explanation when the workspace has no tools/check_structure.py.',
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(_args, exec) {
      const agent = exec.agent
      if (agent === undefined) throw new Error('check_structure requires an agent session')
      const workingDirectory = ctx.get('workingDirectory')
      const shell = ctx.get('shell')
      if (!workingDirectory || !shell) throw new Error('check_structure: workingDirectory/shell service unavailable')

      const cwd = await workingDirectory.ensure(agent, exec.signal)
      const { stat } = await import('node:fs/promises')
      const { join } = await import('node:path')
      const script = join(cwd, 'tools', 'check_structure.py')
      let isFile = false
      try {
        isFile = (await stat(script)).isFile()
      } catch {
        isFile = false
      }
      if (!isFile) {
        throw new Error(`check_structure: ${script} not found (this workspace has no tools/check_structure.py)`)
      }

      const sandboxPolicy = ctx.get('sandboxPolicy')?.resolve?.({ session: agent.session })
      const spec = shell.resolve({ command: 'python3 tools/check_structure.py', workdir: cwd, timeoutMs: 120000 })
      const execution = await shell.execute({ ...spec, sandboxPolicy, signal: exec.signal })
      const result = await execution.result()

      const out = (result.stdout && typeof result.stdout.text === 'string' ? result.stdout.text : '').trimEnd()
      const err = (result.stderr && typeof result.stderr.text === 'string' ? result.stderr.text : '').trimEnd()
      const exit = result.exitCode === null ? 'null' : String(result.exitCode)
      const state = result.timedOut
        ? `TIMED OUT after ${result.timeoutMs} ms`
        : result.exitCode === 0 ? 'PASS (exit 0)' : `FAIL (exit ${exit}${result.signal ? `, signal ${result.signal}` : ''})`
      const parts = [state]
      if (out) parts.push(out)
      if (err) parts.push(`--- stderr ---\n${err}`)
      if (!out && !err) parts.push('(no output)')
      return parts.join('\n')
    },
  }

  // ctx.tools belongs to this preset scope; disposal of the plugin removes it.
  ctx.tools.register(definition)
}

export { apply, inject, name }
