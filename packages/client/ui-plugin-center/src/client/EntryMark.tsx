import type { CatalogSummary } from '@deepseek-ai/dsh-plugin-center-contracts'

/**
 * Brand-letter and icon mark shared by the catalog entry mark variants. The
 * caller composes the class name; `lazy` and the featured/compact flags keep
 * each variant's rendering posture.
 * @param props - the catalog entry, composed class name, and variant flags.
 * @returns the mark element.
 */
export function EntryMark({ entry, className, lazy = true, featured = false, compact = false }: {
  readonly entry: CatalogSummary
  readonly className: string
  readonly lazy?: boolean
  readonly featured?: boolean
  readonly compact?: boolean
}) {
  return (
    <span
      className={className}
      style={{ background: entry.brandColor ?? undefined }}
      data-featured={featured || undefined}
      data-compact={compact || undefined}
      aria-hidden="true"
    >
      {entry.displayName.slice(0, 1).toLocaleUpperCase()}
      {entry.icon === null ? null : (
        <img
          key={entry.icon.url}
          src={entry.icon.url}
          alt=""
          width={entry.icon.width}
          height={entry.icon.height}
          loading={lazy ? 'lazy' : undefined}
          referrerPolicy="no-referrer"
          onError={(event) => { event.currentTarget.hidden = true }}
        />
      )}
    </span>
  )
}
