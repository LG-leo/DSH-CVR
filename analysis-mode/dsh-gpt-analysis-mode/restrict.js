/**
 * 综合分析 mode: keep every Agent composed under the analysis preset on an
 * explicit tool allow-list.
 *
 * Mounted as an ordinary host row by the same bundle that declares the preset,
 * so the module path is anchored beside the bundle patch. It covers both ways
 * an Agent acquires the preset:
 *
 * - `agent/created` for Agents composed with the preset from the start;
 * - `agent-preset/selected` for a blank Session recomposed onto the preset
 *   (the Web mode picker applies a choice to an existing blank Session).
 *
 * The restriction is registered on each Agent's own context, which is where
 * `ctx.tools.restrict()` must run: a restriction filters only the tools a
 * scope INHERITS (host globals plus ancestor compositions) and never the
 * scope's own registrations. Registering it from the preset's mount scope
 * instead would also hide the preset's own web/subagent tools from its
 * agents.
 */

/** Cordis plugin name. */
const name = 'analysis-mode-tool-restrict'

/** The Host tool registry this row narrows per Agent. */
const inject = ['tools']

/**
 * Restrict Agents joined to the configured preset.
 * @param ctx - the Host composition context.
 * @param config - `{ preset, allow }` from the declaration row.
 */
function apply(ctx, config) {
  const presetId = config && typeof config.preset === 'string' ? config.preset : 'analysis'
  const allow = config && Array.isArray(config.allow)
    ? config.allow.filter((tool) => typeof tool === 'string' && tool.length > 0)
    : []
  if (allow.length === 0) {
    throw new Error('analysis-mode-tool-restrict: config.allow must list at least one tool name')
  }

  /** Live restrictions, keyed by Agent session id. */
  const restricted = new Map()

  const warn = (message) => {
    try {
      const logger = ctx.get('logger')
      if (logger && typeof logger.warn === 'function') logger.warn(message)
    } catch {
      /* logging is best-effort */
    }
  }

  const agentTools = (agent) => {
    try {
      const tools = agent.ctx.get('tools')
      if (tools) return tools
    } catch {
      /* fall through to the property form */
    }
    try {
      return agent.ctx.tools
    } catch {
      return undefined
    }
  }

  const restrict = (agent) => {
    if (!agent || restricted.has(agent.id)) return
    try {
      const tools = agentTools(agent)
      if (!tools || typeof tools.restrict !== 'function') return
      restricted.set(agent.id, tools.restrict({ allow }))
    } catch (error) {
      const reason = error && error.message ? error.message : String(error)
      warn(`analysis-mode-tool-restrict: agent ${agent.id} kept its inherited tools: ${reason}`)
    }
  }

  const lift = (sessionId) => {
    const dispose = restricted.get(sessionId)
    if (dispose === undefined) return
    restricted.delete(sessionId)
    try {
      dispose()
    } catch {
      /* the owning agent context may already be unwound */
    }
  }

  const composedPresetOf = (agent) => {
    try {
      return ctx.get('agentPresets')?.composedPreset(agent.ctx)
    } catch {
      return undefined
    }
  }

  const liveAgent = (sessionId) => {
    try {
      return ctx.get('agents')?.get(sessionId)
    } catch {
      return undefined
    }
  }

  ctx.on('agent/created', ({ agent }) => {
    if (composedPresetOf(agent) === presetId) restrict(agent)
  })

  ctx.on('agent-preset/selected', (sessionId, agentPreset) => {
    if (agentPreset === presetId) {
      restrict(liveAgent(sessionId))
      return
    }
    lift(sessionId)
  })

  ctx.on('agent/disposed', ({ agent }) => {
    restricted.delete(agent.id)
  })

  // Leave no stale restriction behind if this plugin row is ever unloaded.
  ctx.effect(() => () => {
    for (const dispose of restricted.values()) {
      try {
        dispose()
      } catch {
        /* ignore unwound agent contexts */
      }
    }
    restricted.clear()
  }, 'analysis-mode-tool-restrict.lift()')
}

export { apply, inject, name }
