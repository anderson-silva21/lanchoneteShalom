import { formatDate } from '../../utils/formatters'
import { SheepList, SheepProfileCard } from './SheepProfileCard'

export function PastorOverview({ pastoralHome, sheepProfile, onOpenSheep, onSchedule, onOpenSection }) {
  return (
    <div className="grid gap-5">
      <section>
        <p className="mission-muted text-sm">
          Bem-vindo, {pastoralHome.profile?.preferred_name || pastoralHome.profile?.full_name}
        </p>
        <h3 className="mt-1 font-display text-2xl font-semibold">Sua missão pastoral</h3>
      </section>

      <section>
        <div className="flex items-center justify-between border-b border-line pb-2 dark:border-shalom-gold/10">
          <h3 className="font-semibold">Próximos acompanhamentos</h3>
          <button type="button" className="min-h-10 px-2 text-sm font-semibold text-shalom-blue dark:text-shalom-gold" onClick={() => onOpenSection('appointments')}>
            Ver todos
          </button>
        </div>
        {(pastoralHome.upcoming_appointments || []).map((item) => (
          <button
            key={item.id}
            type="button"
            className="flex min-h-14 w-full items-center gap-3 border-b border-line/70 py-2 text-left dark:border-shalom-gold/10"
            onClick={() => onOpenSheep(item.brother_id)}
          >
            <span className="min-w-0 flex-1">
              <strong className="block">{item.preferred_name || item.full_name}</strong>
              <span className="mission-muted text-xs">
                {formatDate(item.occurred_on)} · {item.start_time || 'Horário a definir'}
              </span>
            </span>
            <span className="text-xs text-shalom-blue dark:text-shalom-gold">Ver perfil</span>
          </button>
        ))}
        {!(pastoralHome.upcoming_appointments || []).length && (
          <p className="mission-muted py-4 text-sm">Nenhum acompanhamento agendado.</p>
        )}
      </section>

      <section>
        <h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">
          Minhas ovelhas · {(pastoralHome.sheep || []).length}
        </h3>
        <SheepList sheep={pastoralHome.sheep} onOpen={onOpenSheep} onSchedule={onSchedule} />
      </section>

      <SheepProfileCard profile={sheepProfile} onSchedule={onSchedule} asSection />

      <section>
        <h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Acompanhamentos realizados</h3>
        {(pastoralHome.completed_followups || []).map((item) => (
          <p key={item.id} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">
            {formatDate(item.occurred_on)} · {item.preferred_name || item.full_name}
          </p>
        ))}
        {!(pastoralHome.completed_followups || []).length && (
          <p className="mission-muted py-3 text-sm">Nenhum acompanhamento realizado.</p>
        )}
      </section>

      <section>
        <h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Compromissos pessoais</h3>
        {(pastoralHome.personal_events || []).slice(0, 6).map((item) => (
          <p key={`${item.id}-${item.occurrence_date}`} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">
            {formatDate(item.occurrence_date)} · {item.title}{item.start_time ? ` · ${item.start_time}` : ''}
          </p>
        ))}
        <button type="button" className="min-h-10 px-1 text-sm font-semibold text-shalom-blue dark:text-shalom-gold" onClick={() => onOpenSection('calendar')}>
          Organizar agenda
        </button>
      </section>

      <section>
        <h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Grupos ligados à minha atuação</h3>
        {(pastoralHome.groups || []).map((group) => (
          <p key={group.id} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">
            {group.name}
            {group.habitual_start_time ? ` · ${group.habitual_start_time}` : ''}
            {group.location ? ` · ${group.location}` : ''}
          </p>
        ))}
        {!(pastoralHome.groups || []).length && (
          <p className="mission-muted py-3 text-sm">Nenhum grupo vinculado.</p>
        )}
      </section>

      <section>
        <h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Eventos da Obra</h3>
        {(pastoralHome.community_events || []).slice(0, 6).map((item) => (
          <p key={`${item.id}-${item.occurrence_date}`} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">
            <strong>{formatDate(item.occurrence_date)}</strong> · {item.title}
          </p>
        ))}
      </section>
    </div>
  )
}

export function SheepOverview({ pastoralHome, self }) {
  const items = [
    ...(pastoralHome.own_appointments || []),
    ...(pastoralHome.personal_events || []),
    ...(pastoralHome.community_events || [])
  ]
    .sort((a, b) => (a.occurred_on || a.occurrence_date || '').localeCompare(b.occurred_on || b.occurrence_date || ''))
    .slice(0, 8)

  return (
    <div className="grid gap-5">
      <section>
        <p className="mission-muted text-sm">
          Olá, {pastoralHome.profile?.preferred_name || pastoralHome.profile?.full_name}
        </p>
        <h3 className="mt-1 font-display text-2xl font-semibold">Sua comunidade</h3>
        <p className="mt-2 text-sm">
          Pastor{(self?.pastors?.length || 0) === 1 ? '' : 'es'} responsável{(self?.pastors?.length || 0) === 1 ? '' : 'eis'}:{' '}
          {(self?.pastors || []).length
            ? (self.pastors.map((item) => item.pastor_preferred_name || item.pastor_name).join(', '))
            : (self?.pastor?.pastor_preferred_name || self?.pastor?.pastor_name || 'Sem vínculo ativo')}
        </p>
      </section>
      <section>
        <h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Seus próximos compromissos</h3>
        {items.map((item) => (
          <p key={item.id} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">
            <strong>{formatDate(item.occurred_on || item.occurrence_date)}</strong>
            {' '}· {item.title || 'Acompanhamento pastoral'}
            {item.start_time ? ` · ${item.start_time}` : ''}
          </p>
        ))}
      </section>
    </div>
  )
}

export function SheepSection({ pastoralHome, sheepProfile, onOpenSheep, onSchedule }) {
  return (
    <section>
      <h3 className="font-display text-xl font-semibold">Minhas ovelhas</h3>
      <div className="mt-2 divide-y divide-line/70 dark:divide-shalom-gold/10">
        <SheepList
          sheep={pastoralHome.sheep}
          onOpen={onOpenSheep}
          onSchedule={onSchedule}
          scheduleLabel="Agendar acompanhamento"
          itemClassName="flex min-h-14 items-center gap-3 py-2"
        />
      </div>
      <SheepProfileCard profile={sheepProfile} onSchedule={onSchedule} />
    </section>
  )
}
