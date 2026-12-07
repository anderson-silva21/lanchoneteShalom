export function SheepProfileCard({ profile, onSchedule, asSection = false }) {
  if (!profile) return null
  const Wrapper = asSection ? 'section' : 'div'
  const Title = asSection ? 'h3' : 'h4'
  const groupsLabel = profile.groups?.map((group) => group.name).join(', ')

  return (
    <Wrapper className={asSection ? 'border-l-2 border-shalom-gold pl-3' : 'mt-4 border-l-2 border-shalom-gold pl-3'}>
      <Title className="font-semibold">{profile.preferred_name || profile.full_name}</Title>
      <p className="mission-muted mt-1 text-sm">
        {profile.community_status || 'Situação comunitária não informada'}
        {asSection && profile.community_joined_on ? ` · Desde ${profile.community_joined_on}` : ''}
      </p>
      {asSection
        ? (profile.groups?.length > 0 && <p className="mt-2 text-sm">Grupos: {groupsLabel}</p>)
        : <p className="mt-2 text-sm">Grupos: {groupsLabel || 'Nenhum grupo ativo'}</p>}
      <button type="button" className="mission-btn mt-2 min-h-10 px-3" onClick={() => onSchedule(profile)}>
        Registrar acompanhamento
      </button>
    </Wrapper>
  )
}

export function SheepList({
  sheep,
  onOpen,
  onSchedule,
  scheduleLabel = 'Agendar',
  itemClassName = 'flex min-h-14 items-center gap-3 border-b border-line/70 py-2 dark:border-shalom-gold/10'
}) {
  return (sheep || []).map((person) => (
    <div key={person.id} className={itemClassName}>
      <button type="button" className="min-w-0 flex-1 text-left font-medium" onClick={() => onOpen(person.id)}>
        {person.preferred_name || person.full_name}
      </button>
      <button type="button" className="mission-btn min-h-10 px-3 text-xs" onClick={() => onSchedule(person)}>
        {scheduleLabel}
      </button>
    </div>
  ))
}
