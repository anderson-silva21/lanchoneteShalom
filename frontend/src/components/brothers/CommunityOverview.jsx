import { formatDate, formatDateTime } from '../../utils/formatters'

export function CommunityOverview({ overview, setSection, onOpenCalendar }) {
  const metrics = [
    ['Irmãos cadastrados', overview?.totals?.brothers],
    ['Pastores', overview?.totals?.pastors],
    ['Serviços e ministérios', overview?.totals?.services],
    ['Grupos de oração', overview?.totals?.groups],
    ['Integrantes em grupos', overview?.totals?.group_members]
  ].filter(([, value]) => value !== null && value !== undefined)

  const upcoming = overview?.upcoming || []
  const recent = overview?.recent_activities || []
  const shortcuts = [
    ['Serviços e ministérios', 'ministries', overview?.services || []],
    ['Grupos de oração', 'groups', overview?.groups || []]
  ]

  return (
    <div className="grid gap-7">
      <header className="border-b border-line pb-4 dark:border-shalom-gold/10">
        <p className="mission-muted text-xs font-semibold uppercase tracking-[0.12em]">Comunidade Shalom</p>
        <h2 className="mt-1 font-display text-2xl font-semibold">Visão da Obra</h2>
        <p className="mission-muted mt-1 text-sm">Pessoas, serviços e encontros da comunidade.</p>
      </header>

      <dl className="brothers-overview-metrics border-y border-line/70 dark:border-shalom-gold/10">
        {metrics.map(([label, value]) => (
          <div key={label} className="brothers-overview-metric">
            <dd className="font-display text-xl font-semibold leading-tight text-shalom-deep dark:text-white">{value}</dd>
            <dt className="mission-muted mt-1 text-xs leading-snug">{label}</dt>
          </div>
        ))}
      </dl>

      <div className="grid gap-7 md:grid-cols-2">
        <section>
          <div className="mb-1 flex items-center justify-between border-b border-line pb-2 dark:border-shalom-gold/10">
            <h3 className="font-semibold">Próximos eventos</h3>
            <button type="button" className="min-h-9 text-xs font-semibold text-shalom-blue dark:text-shalom-gold" onClick={onOpenCalendar}>
              Abrir calendário
            </button>
          </div>
          {upcoming.slice(0, 6).map((item) => (
            <div key={`${item.id}-${item.occurrence_date}`} className="flex min-h-14 items-center gap-3 border-b border-line/60 py-2 dark:border-shalom-gold/10">
              <time className="w-20 shrink-0 text-xs font-semibold text-shalom-blue dark:text-shalom-gold">{formatDate(item.occurrence_date)}</time>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-sm font-medium">{item.title}</strong>
                <span className="mission-muted text-xs">
                  {item.start_time || 'Horário a definir'}{item.location ? ` · ${item.location}` : ''}
                </span>
              </span>
            </div>
          ))}
          {!upcoming.length && <p className="mission-muted py-3 text-sm">Nenhum evento próximo.</p>}
        </section>

        <section>
          <h3 className="mb-1 border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Atividades recentes</h3>
          {recent.slice(0, 6).map((item, index) => (
            <div key={`${item.action}-${index}`} className="flex min-h-14 items-center justify-between gap-3 border-b border-line/60 py-2 dark:border-shalom-gold/10">
              <span className="min-w-0 text-sm">{item.summary}</span>
              <time className="mission-muted shrink-0 text-[11px]">{formatDateTime(item.created_at)}</time>
            </div>
          ))}
          {!recent.length && <p className="mission-muted py-3 text-sm">Nenhuma atividade recente.</p>}
        </section>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {shortcuts.map(([title, target, items]) => items.length > 0 && (
          <section key={target}>
            <button
              type="button"
              className="mb-1 flex min-h-10 w-full items-center justify-between border-b border-line pb-2 text-left font-semibold dark:border-shalom-gold/10"
              onClick={() => setSection(target)}
            >
              {title}
              <span className="text-xs font-medium text-shalom-blue dark:text-shalom-gold">Ver todos</span>
            </button>
            {items.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-line/60 text-left text-sm dark:border-shalom-gold/10"
                onClick={() => setSection(target)}
              >
                <span className="truncate">{item.name}</span>
                <span className="mission-muted shrink-0 text-xs">{item.member_count} integrantes</span>
              </button>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
