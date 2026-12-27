/**
 * Browser entry for `@deepseek-ai/dsh-client-ui-settings-cvr-proxy`.
 * Registers a dedicated `CVR Proxy` section inside the Settings modal right next to Models (API Key).
 */

import { createElement } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { IconGlobeOutlineMedium } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { CvrProxySection } from './CvrProxySection.tsx'
import { de, en, es, fr, ja, pt, ru, zh, type CvrProxyLocaleKey } from './locales.ts'

export type { CvrProxySectionProps } from './CvrProxySection.tsx'
export type { CvrProxyLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Copy for the DSH-CVR egress proxy settings page. */
    'settings.cvrProxy': CvrProxyLocaleKey
  }
}

const NS = 'settings.cvrProxy'

/** Required client services. */
export const inject = ['slots', 'locale'] as const

function CvrProxyNavIcon({ size }: PropsRuntime<'settings.section.icon'>) {
  return createElement(IconGlobeOutlineMedium, { size })
}

/**
 * Register the `cvr-proxy` Settings section and its navigation icon.
 * @param ctx - browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-settings-cvr-proxy: dictionaries')
  const t = ctx.locale.bind(NS)

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'cvr-proxy',
    order: 15,
    label: () => t('nav'),
    locale: NS,
  }, CvrProxySection))

  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: 'cvr-proxy',
    label: () => t('nav'),
  }, CvrProxyNavIcon))
}
