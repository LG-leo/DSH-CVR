/**
 * State helpers shared by the plugin-center catalog pages: entry
 * deduplication, the catalog loader and retry action, the installed-plugin
 * list loader with its catalog-row index, the operation observer, and the
 * install preflight check.
 */

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type {
  CatalogListQuery,
  CatalogListResult,
  CatalogSummary,
  CompatibilityDecision,
  InstalledPluginListResult,
  InstalledPluginProjection,
  PluginOperationSnapshot,
} from '@deepseek-ai/dsh-plugin-center-contracts'
import type { InstalledViewState } from './InstalledPluginsPanel.tsx'

/** Async catalog list state mirrored by the plugin-center pages. */
export type CatalogViewState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly result: CatalogListResult }

/**
 * Deduplicates the catalog entries of one list result by plugin id and version.
 * @param result - the catalog list result to flatten.
 * @returns the unique entries in first-seen order.
 */
export function uniqueEntries(result: CatalogListResult): readonly CatalogSummary[] {
  const entries = new Map<string, CatalogSummary>()
  for (const section of Object.values(result.sections)) {
    for (const entry of section) entries.set(`${entry.pluginId}@${entry.version}`, entry)
  }
  return [...entries.values()]
}

/**
 * Builds the catalog retry action: refresh, then mirror the outcome into the
 * view state.
 * @param options - the refresh callback, current query criteria, and view setter.
 * @returns the retry action to bind to a refresh or retry control.
 */
export function catalogRetry(options: {
  readonly refresh: (query: CatalogListQuery) => Promise<CatalogListResult>
  readonly criteria: CatalogListQuery
  readonly setView: (view: CatalogViewState) => void
}): () => void {
  const { refresh, criteria, setView } = options
  return (): void => {
    setView({ status: 'loading' })
    void Promise.resolve().then(() => refresh(criteria)).then(
      (result) => { setView({ status: 'ready', result }) },
      () => { setView({ status: 'error' }) },
    )
  }
}

/**
 * Loads the catalog list, runs the one-time background refresh when the first
 * unfiltered read looks thin, and mirrors refresh outcomes; `retry` re-runs the
 * refresh on demand. Pages keep their own reload posture, refresh-skip guard,
 * and refresh-completion policy through the options.
 * @param options - availability, list/refresh callbacks, criteria, revision,
 *   and the page policies for reload posture, refresh skipping, and refresh completion.
 * @returns the catalog view state and the retry action.
 */
export function useCatalogLoader(options: {
  readonly available: boolean
  readonly list: (query: CatalogListQuery) => Promise<CatalogListResult>
  readonly refresh: (query: CatalogListQuery) => Promise<CatalogListResult>
  readonly criteria: CatalogListQuery
  readonly revision: number
  /** Whether a reload resets the view to loading before the read lands. */
  readonly resetToLoading: boolean
  /** Whether the background refresh is skipped for these criteria. */
  readonly skipBackgroundRefresh: (criteria: CatalogListQuery) => boolean
  /** Refresh completion policy; absent adopts the fresh result into the view. */
  readonly onRefreshed?: (result: CatalogListResult) => void
}): {
  readonly view: CatalogViewState
  readonly retry: () => void
} {
  const { available, list, refresh, criteria, revision, resetToLoading, skipBackgroundRefresh, onRefreshed } = options
  const [view, setView] = useState<CatalogViewState>({ status: 'loading' })
  const initialRefreshStarted = useRef(false)
  useEffect(() => {
    if (!available) return
    let current = true
    if (resetToLoading) setView({ status: 'loading' })
    void Promise.resolve().then(() => list(criteria)).then(
      (result) => {
        if (!current) return
        setView({ status: 'ready', result })
        if (skipBackgroundRefresh(criteria) || initialRefreshStarted.current) return
        initialRefreshStarted.current = true
        if (result.source === 'network' && result.freshness === 'fresh'
          && uniqueEntries(result).length >= criteria.limit) return
        void Promise.resolve().then(() => refresh(criteria)).then(
          (next) => {
            if (!current) return
            if (onRefreshed === undefined) setView({ status: 'ready', result: next })
            else onRefreshed(next)
          },
          () => {},
        )
      },
      () => { if (current) setView({ status: 'error' }) },
    )
    return () => { current = false }
  }, [available, list, refresh, criteria, revision, resetToLoading, skipBackgroundRefresh, onRefreshed])
  const retry = catalogRetry({ refresh, criteria, setView })
  return { view, retry }
}

/**
 * Loads the installed-plugin list and indexes its catalog-sourced rows by
 * `catalogKind:pluginId`; `reload` re-reads the list on demand.
 * @param options - availability, the list callback, and the revision that retriggers the load.
 * @returns the list state, the catalog-row index, and the reload action.
 */
export function useInstalledPlugins(options: {
  readonly available: boolean
  readonly listInstalled: () => Promise<InstalledPluginListResult>
  readonly revision: number
}): {
  readonly state: InstalledViewState
  readonly items: ReadonlyMap<string, InstalledPluginProjection>
  readonly reload: () => void
} {
  const { available, listInstalled, revision } = options
  const [state, setState] = useState<InstalledViewState>({ status: 'loading' })
  useEffect(() => {
    if (!available) return
    let current = true
    void listInstalled().then(
      (result) => { if (current) setState({ status: 'ready', result }) },
      () => { if (current) setState({ status: 'error' }) },
    )
    return () => { current = false }
  }, [available, listInstalled, revision])
  const items = useMemo(() => {
    const indexed = new Map<string, InstalledPluginProjection>()
    if (state.status !== 'ready') return indexed
    for (const item of state.result.items) {
      if (item.source !== 'catalog' || item.pluginId === null || item.catalogKind === null) continue
      indexed.set(`${item.catalogKind}:${item.pluginId}`, item)
    }
    return indexed
  }, [state])
  const reload = (): void => {
    setState({ status: 'loading' })
    void listInstalled().then(
      (result) => { setState({ status: 'ready', result }) },
      () => { setState({ status: 'error' }) },
    )
  }
  return { state, items, reload }
}

/**
 * Observes the current plugin operation, opening the progress dialog while the
 * page's trusted operation runs and reporting request failures.
 * @param options - availability, operation callbacks, and the dialog predicate.
 * @returns the operation state, dialog visibility, failure flag, and their setters.
 */
export function useOperationObserver(options: {
  readonly available: boolean
  readonly getOperation: () => Promise<PluginOperationSnapshot | null>
  readonly onOperationState: (listener: (operation: PluginOperationSnapshot) => void) => () => void
  readonly opensDialog: (operation: PluginOperationSnapshot) => boolean
}): {
  readonly operation: PluginOperationSnapshot | null
  readonly setOperation: Dispatch<SetStateAction<PluginOperationSnapshot | null>>
  readonly operationDialogOpen: boolean
  readonly setOperationDialogOpen: Dispatch<SetStateAction<boolean>>
  readonly operationRequestFailed: boolean
  readonly setOperationRequestFailed: Dispatch<SetStateAction<boolean>>
} {
  const { available, getOperation, onOperationState, opensDialog } = options
  const [operation, setOperation] = useState<PluginOperationSnapshot | null>(null)
  const [operationDialogOpen, setOperationDialogOpen] = useState(false)
  const [operationRequestFailed, setOperationRequestFailed] = useState(false)
  useEffect(() => {
    if (!available) return
    let current = true
    const observe = (next: PluginOperationSnapshot | null): void => {
      if (!current) return
      setOperation(next)
      if (next !== null && opensDialog(next)) {
        setOperationDialogOpen(true)
      }
    }
    const stop = onOperationState(observe)
    void getOperation().then(
      observe,
      () => { if (current) setOperationRequestFailed(true) },
    )
    return () => {
      current = false
      stop()
    }
  }, [available, getOperation, onOperationState, opensDialog])
  return {
    operation, setOperation, operationDialogOpen, setOperationDialogOpen,
    operationRequestFailed, setOperationRequestFailed,
  }
}

/**
 * Runs the install-action compatibility preflight for one catalog entry,
 * dropping late results unless `isCurrent` still holds.
 * @param options - the check callback, entry identity, currency guard, and result handlers.
 */
export function preflightInstallCompatibility(options: {
  readonly checkCompatibility: (request: {
    readonly pluginId: string
    readonly version: string
    readonly action: 'install'
  }) => Promise<CompatibilityDecision>
  readonly entry: CatalogSummary
  readonly isCurrent: () => boolean
  readonly onDecision: (decision: CompatibilityDecision) => void
  readonly onError: () => void
}): void {
  const { checkCompatibility, entry, isCurrent, onDecision, onError } = options
  void Promise.resolve().then(() => checkCompatibility({
    pluginId: entry.pluginId,
    version: entry.version,
    action: 'install',
  })).then(
    (result) => { if (isCurrent()) onDecision(result) },
    () => { if (isCurrent()) onError() },
  )
}
