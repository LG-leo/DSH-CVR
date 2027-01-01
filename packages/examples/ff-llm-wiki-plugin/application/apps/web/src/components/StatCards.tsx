import type { ComponentType, SVGProps } from 'react'
import type { DocumentsStats, GraphCounts, WikiStats } from '@llmwiki/contracts'

export interface StatCardConfig {
  key: string
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  iconClass: string
  valueClass?: string
}

type StatsLike = Record<string, number> | DocumentsStats | GraphCounts | WikiStats

interface StatCardsProps {
  cards: StatCardConfig[]
  stats: StatsLike | null | undefined
  gridClass?: string
  cardPadding?: string
}

export function StatCards({
  cards,
  stats,
  gridClass = 'grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5',
  cardPadding = 'p-3',
}: StatCardsProps) {
  return (
    <section className={gridClass}>
      {cards.map((card, index) => {
        const Icon = card.icon
        const value = (stats as Record<string, number> | null | undefined)?.[card.key] ?? 0
        return (
          <div
            key={card.key}
            className={`panel-highlight animate-fade-in-up rounded-2xl border border-white/10 bg-white/[0.04] ${cardPadding} backdrop-blur-md transition-colors hover:border-indigo-400/40 hover:bg-white/[0.06]`}
            style={{ animationDelay: `${index * 50}ms` }}
          >
            <div className="flex items-center gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br ${card.iconClass}`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div
                  className={`text-2xl font-semibold tabular-nums tracking-tight ${card.valueClass ?? 'text-white'}`}
                >
                  {value.toLocaleString('zh-CN')}
                </div>
                <div className="text-[13px] text-slate-400">{card.label}</div>
              </div>
            </div>
          </div>
        )
      })}
    </section>
  )
}
