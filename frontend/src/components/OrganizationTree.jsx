import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Maximize2, Minimize2, Search } from 'lucide-react'
import { fetchProtectedImage } from '../services/api'

const childrenOf = (node) => [...(node.children || []), ...(node.ministries || [])]
const normalizeName = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim()

function flatten(nodes, result = []) {
  for (const node of nodes) {
    result.push(node)
    flatten(childrenOf(node), result)
  }
  return result
}

function diagramRoots(diagrams) {
  return diagrams.flatMap((diagram) => diagram.generic ? [diagram.generic] : [diagram.community, diagram.mission, diagram.diffusion])
}

function initialsFor(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? `${parts[0][0]}${parts.at(-1)[0]}` : parts[0]?.slice(0, 2) || '?').toLocaleUpperCase('pt-BR')
}

function colorFor(name) {
  let hash = 0
  for (const character of normalizeName(name)) hash = (hash * 31 + character.charCodeAt(0)) | 0
  return ['#9a3412', '#9f1239', '#7c2d12', '#854d0e', '#115e59', '#3730a3'][Math.abs(hash) % 6]
}

function PersonAvatar({ person, size = 'normal' }) {
  const name = person.full_name || person.name || person.preferred_name || '?'
  const [source, setSource] = useState('')
  const sizeClass = size === 'small' ? 'h-9 w-9 text-xs' : 'h-12 w-12 text-sm'
  useEffect(() => {
    let active = true
    let objectUrl = ''
    setSource('')
    if (person.photo_url && person.brother_id) {
      fetchProtectedImage(`/brothers/${person.brother_id}/photo`).then((url) => {
        objectUrl = url
        if (active) setSource(url)
        else URL.revokeObjectURL(url)
      }).catch(() => {})
    }
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [person.brother_id, person.photo_url])
  return <span className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full ${sizeClass}`} style={{ backgroundColor: colorFor(name), color: '#fff' }} aria-hidden="true">
    {source
      ? <img src={source} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" onError={(event) => { URL.revokeObjectURL(event.currentTarget.src); setSource('') }} />
      : <span className="font-semibold tracking-wide">{initialsFor(name)}</span>}
  </span>
}

function ResponsibilityList({ node, canReadBrothers }) {
  const people = node.responsibles || (node.responsible ? [{
    brother_id: node.responsible.brother_id,
    full_name: node.responsible.name,
    photo_url: node.responsible.photo_url,
    function_title: 'Responsável'
  }] : [])
  if (!people.length) return <p className="mt-2 text-xs text-slate-500">Sem responsável definido</p>
  return <div className="mt-2 grid min-w-0 gap-2">
    {people.slice(0, 2).map((person) => <div key={`${person.brother_id}-${person.function_title || ''}`} className="flex min-w-0 items-center gap-2">
      <PersonAvatar person={person} size="small" />
      <div className="min-w-0 flex-1">
        {canReadBrothers && person.brother_id
          ? <a className="block min-h-6 truncate text-sm font-semibold text-shalom-wine hover:underline" href={`/gestao-irmaos/${person.brother_id}`}>{person.preferred_name || person.full_name || person.name}</a>
          : <span className="block truncate text-sm font-semibold">{person.preferred_name || person.full_name || person.name}</span>}
        <span className="block truncate text-xs text-slate-500">{person.function_title || 'Responsável'}</span>
      </div>
    </div>)}
    {people.length > 2 && <span className="text-xs text-slate-500">+{people.length - 2} responsáveis</span>}
  </div>
}

function OrganizationCard({ node, selectedId, onSelect, canReadBrothers, expandedIds, onToggle }) {
  const children = childrenOf(node)
  const isSelected = selectedId === node.id
  const isPerson = node.type === 'person' || node.type === 'pastoral_person'
  const isExpanded = expandedIds.has(node.id)
  const label = node.preferred_name || node.name
  return <article className={`org-chart-card min-w-0 max-w-full rounded-xl border bg-white p-3 transition-colors sm:p-4 ${isSelected ? 'border-shalom-orange ring-2 ring-shalom-orange/15' : 'border-slate-200'}`}>
    <div className="flex min-w-0 items-center gap-3">
      {isPerson && <PersonAvatar person={node} />}
      <div className="min-w-0 flex-1">
        <button type="button" aria-pressed={isSelected} title={label} className={`block min-h-11 min-w-0 max-w-full text-left font-display font-semibold text-slate-900 hover:text-shalom-wine ${isPerson ? 'w-full truncate text-base' : 'break-words text-base'}`} onClick={() => onSelect(node)}>{label}</button>
        {isPerson
          ? <span className="mt-0.5 inline-flex max-w-full rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-900"><span className="truncate">{node.function_title || 'Irmão'}</span></span>
          : <>
            {node.unit_type && <p className="text-xs text-slate-500">{node.unit_type}</p>}
            {(node.responsibles?.length || node.responsible) && <ResponsibilityList node={node} canReadBrothers={canReadBrothers} />}
          </>}
      </div>
      {children.length > 0 && <button type="button" className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-orange-50 hover:text-shalom-wine" aria-label={`${isExpanded ? 'Recolher' : 'Expandir'} ${label}`} aria-expanded={isExpanded} onClick={() => onToggle(node.id)}>
        {isExpanded ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronRight size={20} aria-hidden="true" />}
      </button>}
    </div>
    {isPerson && canReadBrothers && node.brother_id && <a className="mt-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-shalom-wine hover:bg-orange-50" href={`/gestao-irmaos/${node.brother_id}`}>Abrir perfil</a>}
    {children.length > 0 && isExpanded && <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 border-t border-slate-200 pt-3">
      {children.map((child) => <OrganizationCard key={child.id} node={child} selectedId={selectedId} onSelect={onSelect} canReadBrothers={canReadBrothers} expandedIds={expandedIds} onToggle={onToggle} />)}
    </div>}
  </article>
}

function OrganizationDiagram({ diagram, selectedId, onSelect, canReadBrothers, expandedIds, onToggle }) {
  if (diagram.generic) return <div className="mx-auto w-full min-w-0 max-w-5xl"><OrganizationCard node={diagram.generic} selectedId={selectedId} onSelect={onSelect} canReadBrothers={canReadBrothers} expandedIds={expandedIds} onToggle={onToggle} /></div>
  return <div className="mx-auto w-full min-w-0 max-w-5xl">
    <header className="rounded-2xl bg-slate-900 px-4 py-4 text-center text-white shadow-sm sm:px-5 sm:py-5">
      <button type="button" aria-pressed={selectedId === diagram.community.id} className="block min-h-11 w-full break-words font-display text-xl font-semibold hover:text-emerald-200 sm:text-2xl" onClick={() => onSelect(diagram.community)}>{diagram.community.name}</button>
      <div className="mx-auto my-2 h-px w-14 bg-white/25" />
      <button type="button" aria-pressed={selectedId === diagram.mission.id} className="min-h-11 w-full break-words text-sm text-slate-200 hover:text-white sm:text-base" onClick={() => onSelect(diagram.mission)}>{diagram.mission.name}</button>
    </header>
    <div className="mx-auto h-5 w-px bg-slate-300 sm:h-7" aria-hidden="true" />
    <OrganizationCard node={{ ...diagram.diffusion, children: [], ministries: [] }} selectedId={selectedId} onSelect={onSelect} canReadBrothers={canReadBrothers} expandedIds={expandedIds} onToggle={onToggle} />
    <div className="mx-auto h-5 w-px bg-slate-300 sm:h-7" aria-hidden="true" />
    {diagram.sectors.length
      ? <div className="grid min-w-0 grid-cols-1 gap-3 pt-2 lg:grid-cols-2">
        {diagram.sectors.map((sector) => <OrganizationCard key={sector.id} node={sector} selectedId={selectedId} onSelect={onSelect} canReadBrothers={canReadBrothers} expandedIds={expandedIds} onToggle={onToggle} />)}
      </div>
      : <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">Nenhum setor corresponde aos filtros.</p>}
  </div>
}

export function OrganizationTree({ diagrams, pastoralRoots, otherRoots, selectedId, onSelect, canReadBrothers,
  query, onQueryChange, filter, onFilterChange, sectors, sectorFocus, onSectorFocusChange }) {
  const initialRoots = useMemo(() => [...diagramRoots(diagrams), ...pastoralRoots, ...otherRoots], [diagrams, pastoralRoots, otherRoots])
  const nodes = useMemo(() => flatten(initialRoots), [initialRoots])
  const [expandedIds, setExpandedIds] = useState(() => new Set())
  const initialized = useRef(false)

  useEffect(() => {
    if (initialized.current || !nodes.length) return
    initialized.current = true
    const firstSector = diagrams.find((diagram) => diagram.sectors?.length)?.sectors[0]
    if (firstSector) setExpandedIds(new Set([firstSector.id]))
  }, [diagrams, nodes.length])

  const visibleExpandedIds = useMemo(() => {
    if (!query.trim()) return expandedIds
    const next = new Set(expandedIds)
    for (const node of nodes) if (childrenOf(node).length) next.add(node.id)
    return next
  }, [expandedIds, nodes, query])
  const toggle = (id) => setExpandedIds((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const expandAll = () => setExpandedIds(new Set(nodes.filter((node) => childrenOf(node).length).map((node) => node.id)))

  return <section className="grid min-w-0 max-w-full gap-4 overflow-x-hidden" aria-label="Organograma institucional">
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <label className="relative min-w-0 sm:col-span-2 xl:col-span-1"><span className="sr-only">Buscar no organograma</span><Search size={17} className="mission-muted absolute left-3 top-1/2 -translate-y-1/2" /><input className="mission-input min-h-11 w-full min-w-0 px-3 pl-10" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Buscar nome, unidade ou serviço" /></label>
      <label className="flex min-w-0 items-center gap-2 text-sm">Tipo<select className="mission-input min-h-11 min-w-0 flex-1 px-3" value={filter} onChange={(event) => onFilterChange(event.target.value)}><option value="all">Todos</option><option value="unit">Unidades</option><option value="service">Serviços</option><option value="person">Pessoas</option><option value="prayer_group">Grupos de oração</option><option value="pastoral">Pastoreio</option></select></label>
      <label className="flex min-w-0 items-center gap-2 text-sm">Setor<select className="mission-input min-h-11 min-w-0 flex-1 px-3" value={sectorFocus} onChange={(event) => onSectorFocusChange(event.target.value)}><option value="all">Todos os setores</option>{sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}</select></label>
    </div>
    <div className="flex min-w-0 flex-wrap gap-2">
      <button type="button" className="mission-btn min-h-11 px-3 text-sm" onClick={expandAll}><Maximize2 size={16} aria-hidden="true" /> Expandir tudo</button>
      <button type="button" className="mission-btn min-h-11 px-3 text-sm" onClick={() => setExpandedIds(new Set())}><Minimize2 size={16} aria-hidden="true" /> Recolher tudo</button>
    </div>
    <div className="grid min-w-0 gap-6">
      {diagrams.length
        ? diagrams.map((diagram, index) => <OrganizationDiagram key={diagram.diffusion?.id || diagram.generic?.id || index} diagram={diagram} selectedId={selectedId} onSelect={onSelect} canReadBrothers={canReadBrothers} expandedIds={visibleExpandedIds} onToggle={toggle} />)
        : <div className="grid min-h-40 content-center justify-items-center gap-3 rounded-xl border border-dashed border-line p-5 text-center dark:border-shalom-gold/20"><p className="mission-muted">Nenhuma unidade corresponde aos filtros.</p></div>}
      {pastoralRoots.length > 0 && <section className="mx-auto grid w-full min-w-0 max-w-5xl gap-3 border-t border-slate-200 pt-5"><div><h3 className="font-display text-lg font-semibold text-slate-900">Relações pastorais</h3><p className="text-sm text-slate-500">Estrutura pastoral cadastrada separadamente dos setores organizacionais.</p></div><div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">{pastoralRoots.map((node) => <OrganizationCard key={node.id} node={node} selectedId={selectedId} onSelect={onSelect} canReadBrothers={canReadBrothers} expandedIds={visibleExpandedIds} onToggle={toggle} />)}</div></section>}
      {otherRoots.length > 0 && <section className="mx-auto grid w-full min-w-0 max-w-5xl gap-3 border-t border-slate-200 pt-5"><h3 className="font-display text-lg font-semibold text-slate-900">Grupos e outras estruturas</h3><div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">{otherRoots.map((node) => <OrganizationCard key={node.id} node={node} selectedId={selectedId} onSelect={onSelect} canReadBrothers={canReadBrothers} expandedIds={visibleExpandedIds} onToggle={toggle} />)}</div></section>}
    </div>
  </section>
}
