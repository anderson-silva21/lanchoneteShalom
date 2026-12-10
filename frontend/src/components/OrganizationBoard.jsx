import { forwardRef, useEffect, useMemo, useState } from 'react'
import {
  BookOpen, Church, Cross, Flame, Handshake, HeartHandshake, Landmark, Music2, Star, Users
} from 'lucide-react'
import { fetchProtectedImage } from '../services/api'

export const BOARD_ICON_OPTIONS = [
  { key: 'music', Icon: Music2, label: 'Música' },
  { key: 'users', Icon: Users, label: 'Pessoas' },
  { key: 'church', Icon: Church, label: 'Igreja' },
  { key: 'heart', Icon: HeartHandshake, label: 'Pastoral' },
  { key: 'book', Icon: BookOpen, label: 'Livro' },
  { key: 'cross', Icon: Cross, label: 'Cruz' },
  { key: 'star', Icon: Star, label: 'Estrela' },
  { key: 'flame', Icon: Flame, label: 'Chama' },
  { key: 'handshake', Icon: Handshake, label: 'Parceria' },
  { key: 'landmark', Icon: Landmark, label: 'Instituição' }
]

export const BOARD_COLOR_SWATCHES = [
  '#5b9bd5', '#e67e22', '#27ae60', '#f1c40f', '#8e44ad',
  '#0b3a6e', '#c0392b', '#16a085', '#d35400', '#2c3e50'
]

const ICON_MAP = Object.fromEntries(BOARD_ICON_OPTIONS.map((item) => [item.key, item.Icon]))

const FALLBACK_THEMES = [
  { accent: '#5b9bd5', soft: '#d6e8f7', icon: 'music' },
  { accent: '#e67e22', soft: '#fde6d2', icon: 'heart' },
  { accent: '#27ae60', soft: '#d5f0e1', icon: 'users' },
  { accent: '#f1c40f', soft: '#fbf3c7', icon: 'book' },
  { accent: '#8e44ad', soft: '#ecd9f5', icon: 'church' },
  { accent: '#0b3a6e', soft: '#d6e2f0', icon: 'landmark' }
]

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
}

function themeFor(node, index = 0) {
  const fallback = FALLBACK_THEMES[index % FALLBACK_THEMES.length]
  return {
    accent: node?.board_accent || fallback.accent,
    soft: node?.board_soft || fallback.soft,
    icon: node?.board_icon || fallback.icon
  }
}

function initialsFor(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? `${parts[0][0]}${parts.at(-1)[0]}` : parts[0]?.slice(0, 2) || '?').toLocaleUpperCase('pt-BR')
}

function colorFor(name) {
  let hash = 0
  for (const character of normalize(name)) hash = (hash * 31 + character.charCodeAt(0)) | 0
  return ['#0b3a6e', '#9a3412', '#115e59', '#7c2d12', '#3730a3', '#854d0e'][Math.abs(hash) % 6]
}

function PersonPhoto({ person, size = 'md' }) {
  const name = person?.preferred_name || person?.full_name || person?.name || '?'
  const [source, setSource] = useState('')
  const sizeClass = size === 'lg' ? 'h-16 w-16 text-base' : size === 'sm' ? 'h-9 w-9 text-[10px]' : 'h-12 w-12 text-xs'
  useEffect(() => {
    let active = true
    let objectUrl = ''
    setSource('')
    if (person?.photo_url) {
      fetchProtectedImage(person.photo_url).then((url) => {
        objectUrl = url
        if (active) setSource(url)
        else URL.revokeObjectURL(url)
      }).catch(() => {})
    }
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [person?.photo_url])

  return (
    <span
      className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white shadow ${sizeClass}`}
      style={{ backgroundColor: colorFor(name), color: '#fff' }}
      aria-hidden="true"
    >
      {source
        ? <img src={source} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" onError={(event) => { URL.revokeObjectURL(event.currentTarget.src); setSource('') }} />
        : <span className="font-semibold tracking-wide">{initialsFor(name)}</span>}
    </span>
  )
}

function peopleFrom(node) {
  if (!node) return []
  if (Array.isArray(node.responsibles) && node.responsibles.length) {
    return node.responsibles.map((person) => ({
      ...person,
      label: person.function_title || 'Responsável',
      display: person.preferred_name || person.full_name
    }))
  }
  const fromMembers = (node.children || [])
    .filter((child) => child.type === 'person' || child.type === 'pastoral_person')
    .map((person) => ({
      ...person,
      brother_id: person.brother_id,
      label: person.function_title || 'Integrante',
      display: person.preferred_name || person.name || person.full_name,
      photo_url: person.photo_url
    }))
  if (fromMembers.length) return fromMembers
  if (node.responsible) {
    return [{
      ...node.responsible,
      brother_id: node.responsible.brother_id,
      label: node.responsible.function_title || 'Responsável',
      display: node.responsible.name || node.responsible.preferred_name || node.responsible.full_name,
      photo_url: node.responsible.photo_url
    }]
  }
  return []
}

function childrenOf(node) {
  return [...(node?.children || []), ...(node?.ministries || [])]
}

function isPastoralUnit(node) {
  const type = normalize(node?.unit_type)
  const name = normalize(node?.name)
  return type.includes('pastor') || name.includes('pastor')
}

function pickCoordinationRoot(roots) {
  if (!roots?.length) return null
  let best = roots[0]
  let bestScore = -1
  const visit = (node, depth) => {
    const unitChildren = (node.children || []).filter((child) => child.type === 'unit')
    const score = unitChildren.length * 10 + depth
    if (score > bestScore) {
      best = node
      bestScore = score
    }
    unitChildren.forEach((child) => visit(child, depth + 1))
  }
  roots.forEach((root) => visit(root, 0))
  return best
}

function RoleCard({ title, people, accent, selected, onSelect, openSlot = false }) {
  const list = people?.length ? people : (openSlot ? [{ display: 'Em aberto', label: 'Vaga', open: true }] : [])
  return (
    <button
      type="button"
      data-testid="org-board-card"
      aria-pressed={selected}
      onClick={onSelect}
      className={`w-full rounded-xl border bg-white px-3 py-2.5 text-left shadow-sm transition ${selected ? 'border-sky-300 ring-2 ring-sky-200' : 'border-white/40'}`}
      style={{ borderTopWidth: 4, borderTopColor: accent }}
    >
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-700">{title}</p>
      <div className="mt-2 grid gap-2">
        {list.map((person, index) => (
          <div key={`${person.brother_id || person.display}-${index}`} className="flex min-w-0 items-center gap-2">
            {person.open ? (
              <span className="grid h-9 w-9 place-items-center rounded-full border border-dashed border-slate-300 text-[10px] text-slate-400">?</span>
            ) : (
              <PersonPhoto person={person} size="sm" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">{person.display}</p>
              <p className="truncate text-[11px] text-slate-500">{person.label}</p>
            </div>
          </div>
        ))}
      </div>
    </button>
  )
}

function SectorColumn({ sector, selectedId, onSelect, prayerGroups, index }) {
  const theme = themeFor(sector, index)
  const Icon = ICON_MAP[theme.icon] || Users
  const people = peopleFrom(sector)
  const items = childrenOf(sector).filter((item) => item.type === 'unit' || item.type === 'service' || item.type === 'service_node')
  const showGroups = isPastoralUnit(sector)
  const groups = showGroups ? (prayerGroups || []) : []

  const selected = selectedId === sector.id

  return (
    <section className={`min-w-[240px] flex-1 rounded-2xl border bg-white/5 p-3 backdrop-blur-sm ${selected ? 'border-sky-300 ring-2 ring-sky-200/80' : 'border-white/10'}`}>
      <button
        type="button"
        data-testid="org-board-sector-header"
        aria-pressed={selected}
        onClick={() => onSelect(sector)}
        className="mb-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white transition hover:brightness-110"
        style={{ background: theme.accent }}
        title="Clique para editar cor e ícone deste setor"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-white/95 text-slate-800">
          <Icon size={16} aria-hidden="true" />
        </span>
        <h3 className="font-display text-sm font-bold uppercase tracking-wide">{sector.name}</h3>
      </button>

      {people.length > 0 && (
        <div className="mb-3">
          <RoleCard
            title={sector.unit_type || 'Coordenação'}
            people={people}
            accent={theme.accent}
            selected={selected}
            onSelect={() => onSelect(sector)}
          />
        </div>
      )}

      {showGroups && groups.length > 0 && (
        <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-white/70">Grupos de oração</p>
      )}

      <div className={`grid gap-2 ${showGroups ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        {items.map((item) => (
          <RoleCard
            key={item.id}
            title={item.name}
            people={peopleFrom(item)}
            accent={theme.accent}
            selected={selectedId === item.id}
            onSelect={() => onSelect(item)}
            openSlot={!peopleFrom(item).length}
          />
        ))}
        {groups.map((group) => {
          const pastors = (group.children || []).filter((child) => child.relation_type === 'group_pastor')
          const peopleList = pastors.length
            ? pastors.map((person) => ({ ...person, display: person.preferred_name || person.name || person.full_name, label: 'Pastor do grupo' }))
            : (group.responsible ? [{ ...group.responsible, display: group.responsible.name, label: 'Responsável', photo_url: group.responsible.photo_url }] : [])
          return (
            <RoleCard
              key={group.id}
              title={group.name}
              people={peopleList}
              accent={theme.accent}
              selected={selectedId === group.id}
              onSelect={() => onSelect(group)}
              openSlot={!peopleList.length}
            />
          )
        })}
      </div>
    </section>
  )
}

export const OrganizationBoard = forwardRef(function OrganizationBoard({ tree, selectedId, onSelect, exporting = false }, ref) {
  const model = useMemo(() => {
    const roots = (tree?.units || []).filter((unit) => unit.active !== false)
    const coordination = pickCoordinationRoot(roots)
    const sectors = ((coordination?.children || []).filter((node) => node.type === 'unit'))
    const pastoralSector = sectors.find(isPastoralUnit)
    const prayerGroups = tree?.prayer_groups || []
    return {
      roots,
      coordination,
      sectors,
      prayerGroups,
      showGroupsFallback: Boolean(prayerGroups.length) && !pastoralSector,
      unassigned: tree?.unassigned_ministries || [],
      settings: tree?.board_settings || {}
    }
  }, [tree])

  if (!tree) {
    return <p className="rounded-2xl bg-slate-900/80 px-4 py-10 text-center text-sm text-white/70">Carregando organograma...</p>
  }

  if (!model.coordination && !model.sectors.length) {
    return (
      <div className="rounded-2xl border border-dashed border-white/20 bg-slate-900/50 px-4 py-10 text-center text-sm text-white/80">
        Nenhuma unidade cadastrada ainda. Crie a estrutura institucional para montar o organograma.
      </div>
    )
  }

  const year = new Date().getFullYear()
  const eyebrow = model.settings.title_eyebrow || 'Organograma institucional'
  const title = model.settings.title_override
    || model.coordination?.name
    || model.roots[0]?.name
    || 'Organograma'
  const footer = model.settings.footer_text || `${eyebrow} · ${year}`
  const topPeople = peopleFrom(model.coordination)
  const topTheme = themeFor(model.coordination, 0)

  return (
    <div ref={ref} className={`org-board overflow-hidden rounded-2xl border border-white/10 ${exporting ? 'org-board-exporting' : ''}`} data-testid="org-board">
      <div className="org-board-surface px-3 py-5 sm:px-5 sm:py-7">
        <header className="mb-5 text-center text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-200/90">{eyebrow}</p>
          <h2 className="mt-2 font-display text-lg font-semibold sm:text-2xl">{title}</h2>
          <p className="mt-1 text-sm text-sky-100/80">Organograma {year}</p>
        </header>

        {model.coordination && (
          <div className="mx-auto mb-4 flex max-w-4xl flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:justify-center">
            <div className="mx-auto w-full max-w-sm">
              <RoleCard
                title={model.coordination.unit_type || 'Coordenação'}
                people={topPeople}
                accent={topTheme.accent}
                selected={selectedId === model.coordination.id}
                onSelect={() => onSelect(model.coordination)}
                openSlot={!topPeople.length}
              />
            </div>
          </div>
        )}

        <div className="mx-auto mb-2 hidden h-6 w-px bg-sky-300/50 sm:block" aria-hidden="true" />
        <div className="mx-auto mb-4 hidden h-px max-w-5xl bg-sky-300/40 sm:block" aria-hidden="true" />

        <div
          data-org-board-sectors
          className="flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-4 lg:overflow-visible"
          style={exporting ? { gridTemplateColumns: `repeat(${Math.max(model.sectors.length, 1)}, minmax(240px, 260px))` } : undefined}
        >
          {model.sectors.map((sector, index) => (
            <SectorColumn
              key={sector.id}
              sector={sector}
              index={index}
              selectedId={selectedId}
              onSelect={onSelect}
              prayerGroups={isPastoralUnit(sector) ? model.prayerGroups : []}
            />
          ))}
        </div>

        {model.showGroupsFallback && (
          <section className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3">
            <h3 className="mb-2 text-sm font-semibold text-white/90">Grupos de oração</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {model.prayerGroups.map((group) => {
                const pastors = (group.children || []).filter((child) => child.relation_type === 'group_pastor')
                const peopleList = pastors.length
                  ? pastors.map((person) => ({ ...person, display: person.preferred_name || person.name || person.full_name, label: 'Pastor do grupo' }))
                  : (group.responsible ? [{ ...group.responsible, display: group.responsible.name, label: 'Responsável', photo_url: group.responsible.photo_url }] : [])
                return (
                  <RoleCard
                    key={group.id}
                    title={group.name}
                    people={peopleList}
                    accent="#94a3b8"
                    selected={selectedId === group.id}
                    onSelect={() => onSelect(group)}
                    openSlot={!peopleList.length}
                  />
                )
              })}
            </div>
          </section>
        )}

        {model.unassigned.length > 0 && (
          <section className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3">
            <h3 className="mb-2 text-sm font-semibold text-white/90">Serviços sem unidade</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {model.unassigned.map((service) => (
                <RoleCard
                  key={service.id}
                  title={service.name}
                  people={peopleFrom(service)}
                  accent="#94a3b8"
                  selected={selectedId === service.id}
                  onSelect={() => onSelect(service)}
                  openSlot={!peopleFrom(service).length}
                />
              ))}
            </div>
          </section>
        )}

        <p className="mt-5 text-center text-xs text-sky-100/70">{footer}</p>
      </div>
    </div>
  )
})
