/**
 * Clash Verge Rev / DSH-CVR egress proxy settings page registered inside the main Settings panel
 * alongside Models (API Key).
 */

import { type ReactNode, useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CvrDelayResult, CvrProxyGroup, CvrProxyMode, CvrProxyStatus } from '../types.ts'
import {
  applyCvrProxyConfig,
  listCvrProxyGroups,
  probeCvrProxyDelay,
  readCvrProxyStatus,
  selectCvrProxyNode,
  startCvrKernel,
  stopCvrKernel,
} from './api.ts'
import css from './CvrProxySection.module.css'

/** Props bound by the Settings slot renderer. */
export type CvrProxySectionProps = PropsRuntime<'settings.section'> & PropsLocale<'settings.cvrProxy'>

interface DraftState {
  mode: CvrProxyMode
  gatewayPort: string
  cvrMixedPort: string
  cvrControllerPort: string
  externalProxyUrl: string
  kernelPath: string
  profilePath: string
  processName: string
  requestTagHeader: string
  failClosed: boolean
  fallbackToExternalProxy: boolean
  enableDns: boolean
  enforceSubprocessProxy: boolean
  allowedHosts: string
  blockedHosts: string
}

function toDraft(status: CvrProxyStatus): DraftState {
  const c = status.config
  return {
    mode: c.mode,
    gatewayPort: String(c.gatewayPort),
    cvrMixedPort: String(c.cvrMixedPort),
    cvrControllerPort: String(c.cvrControllerPort),
    externalProxyUrl: c.externalProxyUrl,
    kernelPath: c.kernelPath,
    profilePath: c.profilePath,
    processName: c.processName,
    requestTagHeader: c.requestTagHeader,
    failClosed: c.failClosed,
    fallbackToExternalProxy: c.fallbackToExternalProxy,
    enableDns: c.enableDns,
    enforceSubprocessProxy: c.enforceSubprocessProxy,
    allowedHosts: c.allowedHosts.join('\n'),
    blockedHosts: c.blockedHosts.join('\n'),
  }
}

function parseLines(raw: string): string[] {
  return raw.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '')
}

function parsePort(raw: string, fallback: number): number {
  const n = Number.parseInt(raw.trim(), 10)
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : fallback
}

/**
 * Render the DSH-CVR egress proxy & isolated MetaCubeX/Mihomo settings page.
 * @param props - runtime and locale props injected by the Settings shell.
 */
export function CvrProxySection({ t }: CvrProxySectionProps): ReactNode {
  const [status, setStatus] = useState<CvrProxyStatus | undefined>(undefined)
  const [draft, setDraft] = useState<DraftState | undefined>(undefined)
  const [groups, setGroups] = useState<readonly CvrProxyGroup[]>([])
  const [delays, setDelays] = useState<Record<string, CvrDelayResult>>({})
  const [probing, setProbing] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [unavailable, setUnavailable] = useState(false)

  const refresh = useCallback(async (syncDraft = false): Promise<void> => {
    setError(undefined)
    try {
      const next = await readCvrProxyStatus()
      setUnavailable(false)
      setStatus(next)
      if (syncDraft) setDraft(toDraft(next))
      if (next.kernelState === 'running') {
        const nextGroups = await listCvrProxyGroups()
        setGroups(nextGroups)
      } else {
        setGroups([])
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (/404|unknown|failed to fetch/i.test(message)) {
        setUnavailable(true)
      }
      setError(message || t('loadFailed'))
    }
  }, [t])

  useEffect(() => {
    void refresh(true)
  }, [refresh])

  const handleApply = async (): Promise<void> => {
    if (draft === undefined || status === undefined) return
    setBusy(true)
    setNotice(undefined)
    setError(undefined)
    try {
      const next = await applyCvrProxyConfig({
        mode: draft.mode,
        gatewayPort: parsePort(draft.gatewayPort, status.config.gatewayPort),
        cvrMixedPort: parsePort(draft.cvrMixedPort, status.config.cvrMixedPort),
        cvrControllerPort: parsePort(draft.cvrControllerPort, status.config.cvrControllerPort),
        externalProxyUrl: draft.externalProxyUrl.trim(),
        kernelPath: draft.kernelPath.trim(),
        profilePath: draft.profilePath.trim(),
        processName: draft.processName.trim(),
        requestTagHeader: draft.requestTagHeader.trim(),
        failClosed: draft.failClosed,
        fallbackToExternalProxy: draft.fallbackToExternalProxy,
        enableDns: draft.enableDns,
        enforceSubprocessProxy: draft.enforceSubprocessProxy,
        allowedHosts: parseLines(draft.allowedHosts),
        blockedHosts: parseLines(draft.blockedHosts),
      })
      setStatus(next)
      setDraft(toDraft(next))
      setNotice(t('saved'))
      if (next.kernelState === 'running') {
        setGroups(await listCvrProxyGroups())
      } else {
        setGroups([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleStart = async (): Promise<void> => {
    setBusy(true)
    setError(undefined)
    try {
      const next = await startCvrKernel()
      setStatus(next)
      setGroups(next.kernelState === 'running' ? await listCvrProxyGroups() : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleStop = async (): Promise<void> => {
    setBusy(true)
    setError(undefined)
    try {
      const next = await stopCvrKernel()
      setStatus(next)
      setGroups([])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleSelectNode = async (group: string, node: string): Promise<void> => {
    setError(undefined)
    try {
      await selectCvrProxyNode(group, node)
      setGroups(await listCvrProxyGroups())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleProbe = async (name: string): Promise<void> => {
    setProbing(name)
    try {
      const result = await probeCvrProxyDelay(name)
      setDelays(prev => ({ ...prev, [name]: result }))
    } finally {
      setProbing(undefined)
    }
  }

  const stateLabel = (state: CvrProxyStatus['kernelState']): string => {
    switch (state) {
      case 'running': return t('stateRunning')
      case 'starting': return t('stateStarting')
      case 'error': return t('stateError')
      default: return t('stateStopped')
    }
  }

  const upstreamStepLabel = (current: CvrProxyStatus | undefined): string => {
    if (current?.config.mode === 'cvr-sidecar') {
      if (current.fallbackActive) return `${t('chainStepExternal')} (${t('fallbackActiveBadge')})`
      return `${t('chainStepSidecar')} (${current.kernel.processName})`
    }
    if (current?.config.mode === 'external-proxy') return t('chainStepExternal')
    return t('chainStepDirect')
  }

  return (
    <div className={css.section}>
      <header className={css.header}>
        <div className={css.titleRow}>
          <h2 className={css.title}>{t('title')}</h2>
          <button type="button" className={css.button} disabled={busy} onClick={() => { void refresh(false) }}>
            {t('refresh')}
          </button>
        </div>
        <p className={css.intro}>{t('intro')}</p>
      </header>

      {unavailable && <p className={css.warnNotice}>{t('unavailable')}</p>}
      {status !== undefined && !status.hasCvrLlmFolder && (
        <p className={css.warnNotice}>{t('missingCvrLlmNotice')}</p>
      )}
      {notice !== undefined && <p className={css.savedNotice}>{notice}</p>}
      {error !== undefined && <p className={css.errorNotice}>{error}</p>}

      {status !== undefined && draft !== undefined && (
        <>
          <section className={css.card}>
            <div className={css.cardHead}>
              <h3 className={css.cardTitle}>{t('chainTitle')}</h3>
              <span className={css.statusLine}>
                <span
                  className={clsx(
                    css.dot,
                    status.kernelState === 'running' && css.dotRunning,
                    status.kernelState === 'error' && css.dotError,
                  )}
                />
                {stateLabel(status.kernelState)}
                {status.kernelPid !== undefined ? ` · PID ${String(status.kernelPid)}` : ''}
              </span>
            </div>
            <div className={css.chainRow}>
              <span className={css.chainNode}>{t('chainStepClient')}</span>
              <span className={css.chainArrow}>→</span>
              <span className={css.chainNode}>
                {t('chainStepGateway')}
                {status.gatewayUrl !== undefined ? ` (${status.gatewayUrl})` : ''}
              </span>
              <span className={css.chainArrow}>→</span>
              <span className={css.chainNode}>{upstreamStepLabel(status)}</span>
              <span className={css.chainArrow}>→</span>
              <span className={css.chainNode}>{t('chainStepDest')}</span>
            </div>
            <p className={css.scopeLine}>{t('scopeNote')}</p>
          </section>

          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('modeSection')}</h3>
            <div className={css.field}>
              <select
                className={css.select}
                value={draft.mode}
                onChange={(e) => { setDraft({ ...draft, mode: e.target.value as CvrProxyMode }) }}
              >
                <option value="off">{t('modeOff')}</option>
                <option value="gateway-direct">{t('modeDirect')}</option>
                <option value="cvr-sidecar">{t('modeSidecar')}</option>
                <option value="external-proxy">{t('modeExternal')}</option>
              </select>
            </div>

            {(draft.mode === 'external-proxy' || (draft.mode === 'cvr-sidecar' && draft.fallbackToExternalProxy)) && (
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-external-url">{t('externalProxyUrl')}</label>
                <input
                  id="cvr-external-url"
                  className={css.input}
                  value={draft.externalProxyUrl}
                  onChange={(e) => { setDraft({ ...draft, externalProxyUrl: e.target.value }) }}
                  placeholder="http://127.0.0.1:7897"
                />
                <p className={css.hint}>{t('externalProxyUrlHint')}</p>
              </div>
            )}

            <div className={css.fieldGrid}>
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-gw-port">{t('gatewayPort')}</label>
                <input
                  id="cvr-gw-port"
                  className={css.input}
                  inputMode="numeric"
                  value={draft.gatewayPort}
                  onChange={(e) => { setDraft({ ...draft, gatewayPort: e.target.value }) }}
                />
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-mixed-port">{t('cvrMixedPort')}</label>
                <input
                  id="cvr-mixed-port"
                  className={css.input}
                  inputMode="numeric"
                  value={draft.cvrMixedPort}
                  onChange={(e) => { setDraft({ ...draft, cvrMixedPort: e.target.value }) }}
                />
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-ctrl-port">{t('cvrControllerPort')}</label>
                <input
                  id="cvr-ctrl-port"
                  className={css.input}
                  inputMode="numeric"
                  value={draft.cvrControllerPort}
                  onChange={(e) => { setDraft({ ...draft, cvrControllerPort: e.target.value }) }}
                />
              </div>
            </div>

            <div className={css.toggleRow}>
              <div className={css.toggleText}>
                <label className={css.label} htmlFor="cvr-fail-closed">{t('failClosed')}</label>
                <p className={css.hint}>{t('failClosedHint')}</p>
              </div>
              <input
                id="cvr-fail-closed"
                type="checkbox"
                className={css.checkbox}
                checked={draft.failClosed}
                onChange={(e) => { setDraft({ ...draft, failClosed: e.target.checked }) }}
              />
            </div>

            <div className={css.toggleRow}>
              <div className={css.toggleText}>
                <label className={css.label} htmlFor="cvr-subprocess-proxy">{t('enforceSubprocessProxy')}</label>
                <p className={css.hint}>{t('enforceSubprocessProxyHint')}</p>
              </div>
              <input
                id="cvr-subprocess-proxy"
                type="checkbox"
                className={css.checkbox}
                checked={draft.enforceSubprocessProxy}
                onChange={(e) => { setDraft({ ...draft, enforceSubprocessProxy: e.target.checked }) }}
              />
            </div>

            <div className={css.toggleRow}>
              <div className={css.toggleText}>
                <label className={css.label} htmlFor="cvr-fallback-external">{t('fallbackToExternalProxy')}</label>
                <p className={css.hint}>{t('fallbackToExternalProxyHint')}</p>
              </div>
              <input
                id="cvr-fallback-external"
                type="checkbox"
                className={css.checkbox}
                checked={draft.fallbackToExternalProxy}
                onChange={(e) => { setDraft({ ...draft, fallbackToExternalProxy: e.target.checked }) }}
              />
            </div>

            <div className={css.toggleRow}>
              <div className={css.toggleText}>
                <label className={css.label} htmlFor="cvr-enable-dns">{t('enableDns')}</label>
                <p className={css.hint}>{t('enableDnsHint')}</p>
              </div>
              <input
                id="cvr-enable-dns"
                type="checkbox"
                className={css.checkbox}
                checked={draft.enableDns}
                onChange={(e) => { setDraft({ ...draft, enableDns: e.target.checked }) }}
              />
            </div>

            <div className={css.actions}>
              <button type="button" className={css.primaryButton} disabled={busy} onClick={() => { void handleApply() }}>
                {busy ? t('applying') : t('applyConfig')}
              </button>
            </div>
          </section>

          <section className={css.card}>
            <div className={css.cardHead}>
              <h3 className={css.cardTitle}>{t('kernelSection')}</h3>
              <span className={css.statusLine}>
                {status.kernel.found
                  ? t('kernelFound', { source: status.kernel.source })
                  : t('kernelMissing')}
                {status.kernelVersion !== undefined ? ` · ${status.kernelVersion}` : ''}
              </span>
            </div>

            {status.kernel.path !== undefined && (
              <p className={css.hint}>{status.kernel.path}</p>
            )}
            {!status.kernel.found && draft.mode === 'cvr-sidecar' && (
              <p className={css.warnNotice}>{t('slimKernelPrompt')}</p>
            )}
            {status.kernelError !== undefined && (
              <p className={css.errorNotice}>{status.kernelError}</p>
            )}

            <div className={css.fieldGrid}>
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-proc-name">{t('processName')}</label>
                <input
                  id="cvr-proc-name"
                  className={css.input}
                  value={draft.processName}
                  onChange={(e) => { setDraft({ ...draft, processName: e.target.value }) }}
                />
                <p className={css.hint}>{t('processNameHint')}</p>
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-tag-header">{t('requestTagHeader')}</label>
                <input
                  id="cvr-tag-header"
                  className={css.input}
                  value={draft.requestTagHeader}
                  onChange={(e) => { setDraft({ ...draft, requestTagHeader: e.target.value }) }}
                />
                <p className={css.hint}>{t('requestTagHeaderHint')}</p>
              </div>
            </div>

            <div className={css.field}>
              <label className={css.label} htmlFor="cvr-kernel-path">{t('kernelPath')}</label>
              <input
                id="cvr-kernel-path"
                className={css.input}
                value={draft.kernelPath}
                onChange={(e) => { setDraft({ ...draft, kernelPath: e.target.value }) }}
                placeholder="/path/to/verge-mihomo"
              />
              <p className={css.hint}>{t('kernelPathHint')}</p>
            </div>

            <div className={css.field}>
              <label className={css.label} htmlFor="cvr-profile-path">{t('profilePath')}</label>
              <input
                id="cvr-profile-path"
                className={css.input}
                value={draft.profilePath}
                onChange={(e) => { setDraft({ ...draft, profilePath: e.target.value }) }}
                placeholder="/path/to/profile.yaml"
              />
              <p className={css.hint}>{t('profilePathHint')}</p>
            </div>

            <div className={css.actions}>
              <button
                type="button"
                className={css.button}
                disabled={busy || status.kernelState === 'running' || !status.kernel.found}
                onClick={() => { void handleStart() }}
              >
                {t('startKernel')}
              </button>
              <button
                type="button"
                className={css.button}
                disabled={busy || status.kernelState === 'stopped'}
                onClick={() => { void handleStop() }}
              >
                {t('stopKernel')}
              </button>
            </div>
          </section>

          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('policySection')}</h3>
            <div className={css.fieldGrid}>
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-allow-hosts">{t('allowedHosts')}</label>
                <textarea
                  id="cvr-allow-hosts"
                  className={css.textarea}
                  value={draft.allowedHosts}
                  onChange={(e) => { setDraft({ ...draft, allowedHosts: e.target.value }) }}
                  placeholder="api.deepseek.com"
                />
                <p className={css.hint}>{t('allowedHostsHint')}</p>
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="cvr-block-hosts">{t('blockedHosts')}</label>
                <textarea
                  id="cvr-block-hosts"
                  className={css.textarea}
                  value={draft.blockedHosts}
                  onChange={(e) => { setDraft({ ...draft, blockedHosts: e.target.value }) }}
                  placeholder="tracking.example.com"
                />
                <p className={css.hint}>{t('blockedHostsHint')}</p>
              </div>
            </div>
          </section>

          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('statsSection')}</h3>
            <div className={css.statsGrid}>
              <div className={css.statBox}>
                <span className={css.statValue}>{String(status.stats.totalRequests)}</span>
                <span className={css.statLabel}>{t('statTotal')}</span>
              </div>
              <div className={css.statBox}>
                <span className={css.statValue}>{String(status.stats.proxiedRequests)}</span>
                <span className={css.statLabel}>{t('statProxied')}</span>
              </div>
              <div className={css.statBox}>
                <span className={css.statValue}>{String(status.stats.directRequests)}</span>
                <span className={css.statLabel}>{t('statDirect')}</span>
              </div>
              <div className={css.statBox}>
                <span className={css.statValue}>{String(status.stats.blockedRequests)}</span>
                <span className={css.statLabel}>{t('statBlocked')}</span>
              </div>
              <div className={css.statBox}>
                <span className={css.statValue}>{String(status.stats.failedRequests)}</span>
                <span className={css.statLabel}>{t('statFailed')}</span>
              </div>
              <div className={css.statBox}>
                <span className={css.statValue}>{String(status.stats.activeTunnels)}</span>
                <span className={css.statLabel}>{t('statActive')}</span>
              </div>
            </div>
          </section>

          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('nodesSection')}</h3>
            {groups.length === 0 ? (
              <p className={css.hint}>{t('nodesEmpty')}</p>
            ) : (
              <div className={css.groupList}>
                {groups.map(group => (
                  <div key={group.name} className={css.groupCard}>
                    <div className={css.cardHead}>
                      <span className={css.label}>{group.name} · {group.type}</span>
                      <span className={css.hint}>{group.now ?? ''}</span>
                    </div>
                    <div className={css.nodeRow}>
                      {group.all.map((node) => {
                        const delay = delays[node]
                        return (
                          <span key={node} className={css.actions}>
                            <button
                              type="button"
                              className={clsx(css.nodeBtn, group.now === node && css.nodeBtnActive)}
                              onClick={() => { void handleSelectNode(group.name, node) }}
                            >
                              {node}
                            </button>
                            <button
                              type="button"
                              className={css.nodeBtn}
                              disabled={probing === node}
                              onClick={() => { void handleProbe(node) }}
                            >
                              {probing === node
                                ? t('testing')
                                : delay === undefined
                                  ? t('testDelay')
                                  : delay.ok
                                    ? `${String(delay.delayMs)}ms`
                                    : 'ERR'}
                            </button>
                          </span>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('diagnosticsSection')}</h3>
            <div className={css.field}>
              <span className={css.label}>{t('envLabel')}</span>
              <pre className={css.codeBlock}>
                {Object.keys(status.subprocessProxyEnv).length === 0
                  ? '(inactive)'
                  : Object.entries(status.subprocessProxyEnv).map(([k, v]) => `${k}=${v}`).join('\n')}
              </pre>
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('chromiumLabel')}</span>
              <pre className={css.codeBlock}>
                {status.chromiumArgs.length === 0 ? '(direct)' : status.chromiumArgs.join(' ')}
              </pre>
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('logsLabel')}</span>
              <pre className={css.codeBlock}>
                {status.logs.length === 0 ? t('logsEmpty') : status.logs.join('\n')}
              </pre>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
