import type { CatalogListResult } from '@deepseek-ai/dsh-plugin-center-contracts'
import type { PluginCenterTabProps } from './PluginCenterTab.tsx'
import type { PluginCenterLocaleKey } from './locales.ts'

const NOTICE_KEYS = {
  'github-mapped': 'githubMapped',
  'github-partial': 'githubPartial',
  'github-source-only': 'githubSourceOnly',
  'github-no-dsh-bundle': 'githubNoDshBundle',
  'network-unavailable': 'catalogNetworkUnavailable',
} as const satisfies Record<NonNullable<CatalogListResult['notice']>, PluginCenterLocaleKey>

/**
 * Catalog notice strip with a retry action when the network is unavailable.
 * @param props - the composed class name, catalog notice, retry action, and copy.
 * @returns the notice element.
 */
export function CatalogNotice({ className, notice, onRetry, t }: {
  readonly className: string
  readonly notice: NonNullable<CatalogListResult['notice']>
  readonly onRetry: () => void
  readonly t: PluginCenterTabProps['t']
}) {
  return (
    <div className={className} role="status">
      <span>{t(NOTICE_KEYS[notice])}</span>
      {notice === 'network-unavailable'
        ? <button type="button" onClick={onRetry}>{t('retry')}</button>
        : null}
    </div>
  )
}
