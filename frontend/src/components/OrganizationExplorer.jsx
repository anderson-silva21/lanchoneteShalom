import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { api } from '../services/api'
import { OrganizationTree } from './OrganizationTree'
import { hasBrotherPermission } from './brothers/access'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const fieldClass = 'mission-input min-h-11 w-full px-3'

function pastoralBranch(data) {
  if (!data) return null
  const children = []
  if (data.coordinator) children.push({ id: `pastoral-coordinator-${data.coordinator.id}`, type: 'person', name: data.coordinator.preferred_name || data.coordinator.full_name, full_name: data.coordinator.full_name,
    function_title: 'Coordenador dos Pastores', brother_id: data.coordinator.id, photo_url: data.coordinator.photo_url, active: true, relation_type: 'pastoral' })
  if (data.self) children.push({ id: `pastoral-self-${data.self.id}`, type: 'person', name: data.self.preferred_name || data.self.full_name, full_name: data.self.full_name,
    function_title: 'Meu cadastro', brother_id: data.self.id, photo_url: data.self.photo_url, active: true, relation_type: 'pastoral' })
  for (const pastor of data.pastors || []) children.push({ id: `pastor-${pastor.id}`, type: 'pastoral_person', name: pastor.preferred_name || pastor.full_name, full_name: pastor.full_name,
    function_title: 'Pastor', brother_id: pastor.id, photo_url: pastor.photo_url, active: true, responsible: null,
    children: (pastor.sheep || []).map((sheep) => ({ id: `sheep-${sheep.id}`, type: 'person', name: sheep.preferred_name || sheep.full_name, full_name: sheep.full_name,
      brother_id: sheep.id, photo_url: sheep.photo_url, function_title: 'Ovelha', active: true, relation_type: 'pastoral' })) })
  if (children.length === 0) return null
  return { id: 'pastoral-branch', type: 'pastoral', name: 'Pastoreio', unit_type: 'Relações pastorais', active: true, children }
}

function withVirtualBranches(tree) {
  const roots = [...(tree?.units || []), ...(tree?.unassigned_ministries || [])]
  if (tree?.prayer_groups?.length) roots.push({ id: 'prayer-groups', type: 'collection', unit_type: 'Comunidades independentes', name: 'Grupos de oração', active: true, children: tree.prayer_groups })
  const pastoral = pastoralBranch(tree?.pastoral)
  if (pastoral) roots.push(pastoral)
  return roots
}

function flatten(nodes, output = []) {
  for (const node of nodes) {
    output.push(node)
    flatten([...(node.children || []), ...(node.ministries || [])], output)
  }
  return output
}

function matchingTree(nodes, query, filter) {
  return nodes.flatMap((node) => {
    const children = matchingTree([...(node.children || []), ...(node.ministries || [])], query, filter)
    const responsibleNames = (node.responsibles || []).map((person) => person.preferred_name || person.full_name).join(' ')
    const typeMatches = filter === 'all'
      || (filter === 'person' && ['person', 'pastoral_person'].includes(node.type))
      || (filter === 'pastoral' && (['pastoral', 'pastoral_person'].includes(node.type) || /pastoreio|pastor/i.test(String(node.function_title || ''))))
      || node.type === filter
    const matches = (!query || `${node.name} ${node.full_name || ''} ${node.unit_type || ''} ${node.function_title || ''} ${node.responsible?.name || ''} ${responsibleNames}`.toLocaleLowerCase('pt-BR').includes(query))
      && typeMatches
    return matches || children.length ? [{ ...node, children, ministries: [] }] : []
  })
}

function pathTo(nodes, targetId, path = []) {
  for (const node of nodes) {
    const current = [...path, node]
    if (node.id === targetId) return current
    const found = pathTo([...(node.children || []), ...(node.ministries || [])], targetId, current)
    if (found) return found
  }
  return null
}

function serviceFor(nodes, targetId, parentService = null) {
  for (const node of nodes) {
    const currentService = node.type === 'service' ? node : parentService
    if (node.id === targetId) return currentService
    const found = serviceFor([...(node.children || []), ...(node.ministries || [])], targetId, currentService)
    if (found) return found
  }
  return null
}

function chartChildren(node) {
  return [...(node.children || []), ...(node.ministries || [])]
}

function normalizedType(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
}

function findUnitByType(node, typePart) {
  if (node?.type === 'unit' && normalizedType(node.unit_type).includes(typePart)) return node
  for (const child of chartChildren(node || {})) {
    const match = findUnitByType(child, typePart)
    if (match) return match
  }
  return null
}

function buildDiagrams(units) {
  return units.map((root) => {
    const community = findUnitByType(root, 'comunidade')
    const mission = community ? findUnitByType(community, 'missao') : null
    const diffusion = mission ? findUnitByType(mission, 'difus') : null
    if (!community || !mission || !diffusion) return { generic: root }
    return { community, mission, diffusion, sectors: chartChildren(diffusion).sort((a, b) => Number(a.source_id) - Number(b.source_id)) }
  })
}

export function OrganizationExplorer({ user, people, pastoralManager }) {
  const [tree, setTree] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [sectorFocus, setSectorFocus] = useState('all')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [unitDraft, setUnitDraft] = useState(null)
  const [responsibleDraft, setResponsibleDraft] = useState({ brother_id: '', function_title: '', started_on: today(), is_primary: false })
  const [serviceDraft, setServiceDraft] = useState({ name: '', description: '', responsible_brother_id: '', active: true })
  const [memberDraft, setMemberDraft] = useState({ brother_id: '', function_title: '', started_on: today() })
  const [transferDraft, setTransferDraft] = useState({ ministry_id: '', function_title: '', started_on: today() })
  const [quickBrother, setQuickBrother] = useState({ full_name: '', preferred_name: '' })
  const [nodeDraft, setNodeDraft] = useState({ name: '', description: '', node_type: 'coordination', parent_node_id: '', responsible_brother_id: '', active: true })
  const [editingNode, setEditingNode] = useState(false)
  const canManageUnits = hasBrotherPermission(user, 'brothers:pastoral:manage')
  const canManageServices = hasBrotherPermission(user, 'brothers:ministries:manage')
  const canReadBrothers = hasBrotherPermission(user, 'brothers:read')
  const canCreateBrother = hasBrotherPermission(user, 'brothers:create')

  const load = useCallback(async () => {
    try { setTree(await api.organizationTree()) } catch (error) { setMessage(error.message) }
  }, [])
  useEffect(() => { load() }, [load])

  const roots = useMemo(() => withVirtualBranches(tree), [tree])
  const allNodes = useMemo(() => flatten(roots), [roots])
  const selected = allNodes.find((node) => node.id === selectedId) || null
  const visibleTree = useMemo(() => matchingTree(roots, query.trim().toLocaleLowerCase('pt-BR'), filter), [roots, query, filter])
  const sectorOptions = useMemo(() => buildDiagrams(roots.filter((node) => node.type === 'unit'))
    .flatMap((diagram) => diagram.sectors || []).filter((sector) => sector.type === 'unit'), [roots])
  const diagrams = useMemo(() => buildDiagrams(visibleTree.filter((node) => node.type === 'unit')).map((diagram) => {
    const sectors = diagram.sectors || []
    return { ...diagram, sectors: sectorFocus === 'all' ? sectors : sectors.filter((sector) => String(sector.id) === sectorFocus) }
  }), [visibleTree, sectorFocus])
  const pastoralRoots = visibleTree.filter((node) => node.type === 'pastoral')
  const otherRoots = visibleTree.filter((node) => node.type !== 'unit' && node.type !== 'pastoral')
  const selectedPath = selected ? pathTo(roots, selected.id) || [] : []
  const selectedService = selected ? serviceFor(roots, selected.id) : null

  useEffect(() => {
    if (!selected && allNodes.length) setSelectedId(allNodes[0].id)
  }, [allNodes, selected])

  function selectNode(node) {
    setSelectedId(node.id)
    setEditingNode(false)
    if (node.type === 'service_node') setNodeDraft({ name: node.name, description: node.description || '', node_type: node.unit_type,
      parent_node_id: node.parent_node_id || '', responsible_brother_id: node.responsible_brother_id || '', active: node.active })
  }

  function openUnitForm(parent = null) {
    const parentId = parent?.type === 'unit' ? parent.source_id : null
    setSelectedId(parent?.id || '')
    setUnitDraft({ id: null, name: '', unit_type: 'Unidade', description: '', started_on: today(), parent_unit_id: parentId, active: true })
  }

  async function saveUnit(event) {
    event.preventDefault(); setBusy(true); setMessage('')
    try {
      if (unitDraft.id) await api.updateOrganizationUnit(unitDraft.id, unitDraft)
      else await api.createOrganizationUnit(unitDraft)
      setUnitDraft(null); await load(); setMessage('Unidade organizacional salva.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function addResponsible(event) {
    event.preventDefault(); if (!selected) return
    setBusy(true); setMessage('')
    try {
      await api.assignOrganizationResponsible(selected.source_id, { ...responsibleDraft, brother_id: Number(responsibleDraft.brother_id) })
      setResponsibleDraft({ brother_id: '', function_title: '', started_on: today(), is_primary: false })
      await load(); setMessage('Responsável associado com histórico.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function createAndAssignResponsible(event) {
    event.preventDefault(); if (!selected) return
    setBusy(true); setMessage('')
    try {
      await api.createBrotherAndAssignOrganizationResponsible(selected.source_id, {
        brother: { full_name: quickBrother.full_name, preferred_name: quickBrother.preferred_name || null },
        ...responsibleDraft, function_title: responsibleDraft.function_title || 'Integrante'
      })
      setQuickBrother({ full_name: '', preferred_name: '' }); await load(); setMessage('Irmão cadastrado e associado à unidade.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }
  async function endResponsible(id) {
    setBusy(true); setMessage('')
    try { await api.endOrganizationResponsible(id, today()); await load(); setMessage('Responsabilidade encerrada.') }
    catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function addService(event) {
    event.preventDefault(); if (!selected) return
    setBusy(true); setMessage('')
    try {
      await api.createBrotherMinistry({ ...serviceDraft, responsible_brother_id: serviceDraft.responsible_brother_id ? Number(serviceDraft.responsible_brother_id) : null, organizational_unit_id: selected.source_id })
      setServiceDraft({ name: '', description: '', responsible_brother_id: '', active: true }); await load(); setMessage('Serviço adicionado à unidade.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function addMember(event) {
    event.preventDefault(); if (!selected) return
    const service = selectedService
    const serviceId = service?.source_id || selected.source_id
    setBusy(true); setMessage('')
    try {
      const payload = { brother_id: Number(memberDraft.brother_id), function_title: memberDraft.function_title || null, started_on: memberDraft.started_on }
      if (selected.type === 'service_node') await api.addBrotherToMinistryNode(serviceId, selected.source_id, payload)
      else await api.addBrotherMinistry(payload.brother_id, { ministry_id: serviceId, function_title: payload.function_title, started_on: payload.started_on })
      setMemberDraft({ brother_id: '', function_title: '', started_on: today() }); await load(); setMessage('Integrante adicionado ao serviço.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function createAndAddServiceMember(event) {
    event.preventDefault(); if (!selectedService) return
    setBusy(true); setMessage('')
    try {
      await api.createBrotherAndAddMinistryMember(selectedService.source_id, {
        brother: { full_name: quickBrother.full_name, preferred_name: quickBrother.preferred_name || null },
        structure_node_id: selected.type === 'service_node' ? selected.source_id : null,
        function_title: memberDraft.function_title || 'Integrante', started_on: memberDraft.started_on
      })
      setQuickBrother({ full_name: '', preferred_name: '' }); await load(); setMessage('Irmão cadastrado e associado ao serviço.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }
  async function addStructureNode(event) {
    event.preventDefault(); if (!selected) return
    setBusy(true); setMessage('')
    try {
      const service = selected.type === 'service' ? selected : selectedService
      const parentNodeId = selected.type === 'service_node' ? selected.source_id : (nodeDraft.parent_node_id ? Number(nodeDraft.parent_node_id) : null)
      await api.createMinistryNode(service.source_id, { ...nodeDraft, parent_node_id: parentNodeId,
        responsible_brother_id: nodeDraft.responsible_brother_id ? Number(nodeDraft.responsible_brother_id) : null })
      setNodeDraft({ name: '', description: '', node_type: 'coordination', parent_node_id: '', responsible_brother_id: '', active: true })
      await load(); setMessage('Equipe ou coordenação adicionada ao serviço.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function saveStructureNode(event) {
    event.preventDefault(); if (!selected || selected.type !== 'service_node' || !selectedService) return
    setBusy(true); setMessage('')
    try {
      await api.updateMinistryNode(selectedService.source_id, selected.source_id, { ...nodeDraft,
        parent_node_id: nodeDraft.parent_node_id ? Number(nodeDraft.parent_node_id) : null,
        responsible_brother_id: nodeDraft.responsible_brother_id ? Number(nodeDraft.responsible_brother_id) : null })
      setEditingNode(false); await load(); setMessage('Equipe ou coordenação atualizada.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function endServiceMembership() {
    if (!selected || !selectedService) return
    setBusy(true); setMessage('')
    try {
      await api.endBrotherMinistry(selected.brother_id, selected.membership_id, today())
      await load(); setMessage('Vínculo com o serviço encerrado; histórico preservado.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  async function transferServiceMembership(event) {
    event.preventDefault(); if (!selected || !selectedService) return
    setBusy(true); setMessage('')
    try {
      await api.transferBrotherMinistry(selectedService.source_id, selected.membership_id, {
        ministry_id: Number(transferDraft.ministry_id), function_title: transferDraft.function_title || null, started_on: transferDraft.started_on
      })
      setTransferDraft({ ministry_id: '', function_title: '', started_on: today() })
      await load(); setMessage('Integrante transferido entre serviços; os dois históricos foram atualizados.')
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  if (!tree) return <p className="mission-muted py-8 text-center">Carregando organograma...</p>

  return <section className="grid w-full min-w-0 max-w-full gap-4 overflow-x-hidden">
    <header className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <div><p className="mission-muted text-xs font-semibold uppercase tracking-wider">Gestão da Obra</p><h2 className="mt-1 font-display text-2xl font-semibold">Organograma</h2><p className="mission-muted mt-1 text-sm">Unidades, serviços e relações comunitárias cadastrados no sistema.</p></div>
      {canManageUnits && <button type="button" className="mission-btn mission-btn-primary min-h-11 justify-self-start px-4" onClick={() => openUnitForm()}><Plus size={17} /> Adicionar unidade</button>}
    </header>



    {unitDraft && !unitDraft.id && canManageUnits && <form className="grid gap-2 rounded-xl border border-line p-3 dark:border-shalom-gold/15 sm:grid-cols-2" onSubmit={saveUnit}><h3 className="font-semibold sm:col-span-2">Nova unidade organizacional</h3><input required className={fieldClass} placeholder="Nome da unidade" value={unitDraft.name} onChange={(event)=>setUnitDraft({...unitDraft,name:event.target.value})}/><input required className={fieldClass} placeholder="Tipo de unidade" value={unitDraft.unit_type} onChange={(event)=>setUnitDraft({...unitDraft,unit_type:event.target.value})}/><label className="text-sm">Data de início<input required type="date" className={fieldClass} value={unitDraft.started_on || ''} onChange={(event)=>setUnitDraft({...unitDraft,started_on:event.target.value})}/></label><select className={fieldClass} aria-label="Unidade superior" value={unitDraft.parent_unit_id || ''} onChange={(event)=>setUnitDraft({...unitDraft,parent_unit_id:event.target.value ? Number(event.target.value) : null})}><option value="">Sem unidade superior</option>{allNodes.filter((node)=>node.type==='unit').map((unit)=><option key={unit.source_id} value={unit.source_id}>{unit.name}</option>)}</select><textarea className="mission-input min-h-20 w-full px-3 py-2" placeholder="Descrição (opcional)" value={unitDraft.description || ''} onChange={(event)=>setUnitDraft({...unitDraft,description:event.target.value})}/><div className="flex gap-2"><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Salvar unidade</button><button type="button" className="mission-btn min-h-10 px-3" onClick={()=>setUnitDraft(null)}>Cancelar</button></div></form>}
    <div className="grid min-w-0 gap-8">
      <OrganizationTree diagrams={diagrams} pastoralRoots={pastoralRoots} otherRoots={otherRoots} selectedId={selectedId}
        onSelect={selectNode} canReadBrothers={canReadBrothers} query={query} onQueryChange={setQuery}
        filter={filter} onFilterChange={setFilter} sectors={sectorOptions} sectorFocus={sectorFocus} onSectorFocusChange={setSectorFocus}/>
      <aside className="mx-auto grid w-full min-w-0 max-w-5xl content-start gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        {selected ? <>
          <div><p className="mission-muted text-xs uppercase tracking-wide">{selected.unit_type || selected.type}</p><h3 className="mt-1 font-display text-xl font-semibold">{selected.name}</h3><p className="mission-muted mt-1 text-sm">{selected.description || 'Sem descrição.'}</p></div>
          {selectedPath.length > 1 && <nav aria-label="Caminho da estrutura" className="flex flex-wrap gap-1 text-xs">{selectedPath.map((item, index) => <span key={item.id} className="mission-muted">{index ? '› ' : ''}{item.name}</span>)}</nav>}
          {selected.responsible && <p className="text-sm"><strong>Responsável:</strong> {selected.responsible.name}{selected.responsible.started_on ? ` · desde ${selected.responsible.started_on}` : ''}</p>}
          {selected.type === 'unit' && <>
            {selected.responsibles?.length > 0 && <section><h4 className="text-sm font-semibold">Responsáveis e atribuições</h4><ul className="mt-2 grid gap-2">{selected.responsibles.map((person) => <li key={person.id} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0"><a className="block truncate font-semibold text-shalom-wine underline-offset-2 hover:underline" href={`/gestao-irmaos/${person.brother_id}`}>{person.preferred_name || person.full_name}</a><span className="mission-muted">{person.function_title}{person.is_primary ? ' · principal' : ''} desde {person.started_on}</span></span>{canManageUnits && <button type="button" className="min-h-9 shrink-0 px-2 text-xs text-shalom-wine" onClick={() => endResponsible(person.id)}>Encerrar</button>}</li>)}</ul></section>}
            {canManageUnits && <form className="grid gap-2 border-t border-line/70 pt-3 dark:border-shalom-gold/10" onSubmit={addResponsible}><h4 className="text-sm font-semibold">Associar responsável ou integrante</h4><select required className={fieldClass} value={responsibleDraft.brother_id} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, brother_id: event.target.value })}><option value="">Selecionar irmão cadastrado</option>{people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}</select><input required className={fieldClass} placeholder="Função configurável" value={responsibleDraft.function_title} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, function_title: event.target.value })}/><input required type="date" className={fieldClass} value={responsibleDraft.started_on} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, started_on: event.target.value })}/><label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={responsibleDraft.is_primary} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, is_primary: event.target.checked })}/> Responsabilidade principal</label><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Associar</button></form>}
            {canManageUnits && canCreateBrother && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Cadastrar irmão e associar</summary><form className="mt-2 grid gap-2" onSubmit={createAndAssignResponsible}><input required minLength={3} className={fieldClass} placeholder="Nome completo" value={quickBrother.full_name} onChange={(event) => setQuickBrother({ ...quickBrother, full_name: event.target.value })}/><input className={fieldClass} placeholder="Nome de preferência" value={quickBrother.preferred_name} onChange={(event) => setQuickBrother({ ...quickBrother, preferred_name: event.target.value })}/><input required className={fieldClass} placeholder="Função na unidade" value={responsibleDraft.function_title} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, function_title: event.target.value })}/><input required type="date" className={fieldClass} value={responsibleDraft.started_on} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, started_on: event.target.value })}/><label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={responsibleDraft.is_primary} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, is_primary: event.target.checked })}/> Responsabilidade principal</label><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Cadastrar e associar</button></form></details>}
            {canManageUnits && <button type="button" className="mission-btn min-h-10 px-3" onClick={() => openUnitForm(selected)}>Adicionar unidade subordinada</button>}
            {canManageServices && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Adicionar serviço</summary><form className="mt-2 grid gap-2" onSubmit={addService}><input required className={fieldClass} placeholder="Nome do serviço" value={serviceDraft.name} onChange={(event) => setServiceDraft({ ...serviceDraft, name: event.target.value })}/><textarea className="mission-input min-h-20 w-full px-3 py-2" placeholder="Descrição" value={serviceDraft.description} onChange={(event) => setServiceDraft({ ...serviceDraft, description: event.target.value })}/><select className={fieldClass} value={serviceDraft.responsible_brother_id} onChange={(event) => setServiceDraft({ ...serviceDraft, responsible_brother_id: event.target.value })}><option value="">Selecionar coordenador</option>{people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}</select><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Criar serviço</button></form></details>}
            {selected.history?.length > 0 && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Histórico de alterações</summary><ul className="grid gap-2 pt-2">{selected.history.map((entry) => <li key={entry.id} className="text-xs"><strong>{entry.summary}</strong><span className="mission-muted block">{entry.created_at}</span></li>)}</ul></details>}
            {unitDraft?.id === selected.source_id && <form className="grid gap-2 border-t border-line/70 pt-3 dark:border-shalom-gold/10" onSubmit={saveUnit}><h4 className="font-semibold">Editar unidade</h4><input required className={fieldClass} value={unitDraft.name} onChange={(event) => setUnitDraft({ ...unitDraft, name: event.target.value })}/><input required className={fieldClass} value={unitDraft.unit_type} onChange={(event) => setUnitDraft({ ...unitDraft, unit_type: event.target.value })}/><select className={fieldClass} aria-label="Unidade superior" value={unitDraft.parent_unit_id || ''} onChange={(event) => setUnitDraft({ ...unitDraft, parent_unit_id: event.target.value ? Number(event.target.value) : null })}><option value="">Sem unidade superior</option>{allNodes.filter((node) => node.type === 'unit' && node.source_id !== selected.source_id).map((unit) => <option key={unit.source_id} value={unit.source_id}>{unit.name}</option>)}</select><label className="text-sm">Data de início<input required type="date" className={`${fieldClass} mt-1`} value={unitDraft.started_on || ''} onChange={(event) => setUnitDraft({ ...unitDraft, started_on: event.target.value })}/></label><textarea className="mission-input min-h-20 w-full px-3 py-2" value={unitDraft.description} onChange={(event) => setUnitDraft({ ...unitDraft, description: event.target.value })}/><label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={unitDraft.active} onChange={(event) => setUnitDraft({ ...unitDraft, active: event.target.checked })}/> Unidade ativa</label><button disabled={busy} className="mission-btn min-h-10 px-3">Salvar alterações</button></form>}
            {canManageUnits && unitDraft?.id !== selected.source_id && <button type="button" className="mission-btn min-h-10 px-3" onClick={() => setUnitDraft({ id: selected.source_id, name: selected.name, unit_type: selected.unit_type, description: selected.description || '', started_on: selected.started_on || today(), parent_unit_id: selected.parent_unit_id || null, active: selected.active })}>Editar unidade</button>}
          </>}
          {selected.type === 'service' && <>
            <p className="mission-muted text-xs">{selected.children?.length || 0} coordenações, equipes ou integrantes visíveis.</p>
            {canManageServices && <form className="grid gap-2 border-t border-line/70 pt-3 dark:border-shalom-gold/10" onSubmit={async (event) => { event.preventDefault(); setBusy(true); try { await api.updateBrotherMinistry(selected.source_id, { name: selected.name, description: selected.description, responsible_brother_id: selected.responsible?.brother_id || null, organizational_unit_id: event.currentTarget.elements.unit.value ? Number(event.currentTarget.elements.unit.value) : null, active: selected.active }); await load(); setMessage('Serviço transferido para a unidade selecionada.') } catch (error) { setMessage(error.message) } finally { setBusy(false) } }}><label className="text-sm font-semibold">Transferir para unidade<select name="unit" className={`${fieldClass} mt-1`} defaultValue={selected.organizational_unit_id || ''}><option value="">Sem unidade vinculada</option>{allNodes.filter((node) => node.type === 'unit').map((unit) => <option key={unit.source_id} value={unit.source_id}>{unit.name}</option>)}</select></label><button disabled={busy} className="mission-btn min-h-10 px-3">Salvar unidade</button></form>}
            {canManageServices && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Adicionar integrante</summary><form className="mt-2 grid gap-2" onSubmit={addMember}><select required className={fieldClass} value={memberDraft.brother_id} onChange={(event) => setMemberDraft({ ...memberDraft, brother_id: event.target.value })}><option value="">Selecionar irmão</option>{people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}</select><input className={fieldClass} placeholder="Função no serviço" value={memberDraft.function_title} onChange={(event) => setMemberDraft({ ...memberDraft, function_title: event.target.value })}/><input required type="date" className={fieldClass} value={memberDraft.started_on} onChange={(event) => setMemberDraft({ ...memberDraft, started_on: event.target.value })}/><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Adicionar integrante</button></form></details>}
            {canManageServices && canCreateBrother && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Cadastrar irmão e associar</summary><form className="mt-2 grid gap-2" onSubmit={createAndAddServiceMember}><input required minLength={3} className={fieldClass} placeholder="Nome completo" value={quickBrother.full_name} onChange={(event) => setQuickBrother({ ...quickBrother, full_name: event.target.value })}/><input className={fieldClass} placeholder="Nome de preferência" value={quickBrother.preferred_name} onChange={(event) => setQuickBrother({ ...quickBrother, preferred_name: event.target.value })}/><input className={fieldClass} placeholder="Função no serviço" value={memberDraft.function_title} onChange={(event) => setMemberDraft({ ...memberDraft, function_title: event.target.value })}/><input required type="date" className={fieldClass} value={memberDraft.started_on} onChange={(event) => setMemberDraft({ ...memberDraft, started_on: event.target.value })}/><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Cadastrar e associar</button></form></details>}
            {canManageServices && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Adicionar coordenação ou equipe</summary><form className="mt-2 grid gap-2" onSubmit={addStructureNode}><input required className={fieldClass} placeholder="Nome" value={nodeDraft.name} onChange={(event) => setNodeDraft({ ...nodeDraft, name: event.target.value })}/><select className={fieldClass} value={nodeDraft.node_type} onChange={(event) => setNodeDraft({ ...nodeDraft, node_type: event.target.value })}><option value="coordination">Coordenação</option><option value="team">Equipe</option><option value="custom">Outro nível</option></select><select className={fieldClass} aria-label="Nível superior da equipe" value={nodeDraft.parent_node_id} onChange={(event) => setNodeDraft({ ...nodeDraft, parent_node_id: event.target.value })}><option value="">Diretamente no serviço</option>{allNodes.filter((node) => node.type === 'service_node').map((node) => <option key={node.source_id} value={node.source_id}>{node.name}</option>)}</select><select className={fieldClass} aria-label="Responsável pela equipe" value={nodeDraft.responsible_brother_id} onChange={(event) => setNodeDraft({ ...nodeDraft, responsible_brother_id: event.target.value })}><option value="">Sem responsável</option>{people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}</select><textarea className="mission-input min-h-16 w-full px-3 py-2" placeholder="Descrição" value={nodeDraft.description} onChange={(event) => setNodeDraft({ ...nodeDraft, description: event.target.value })}/><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Criar nível</button></form></details>}
            {selected.history?.length > 0 && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Histórico do serviço</summary><ul className="grid gap-2 pt-2">{selected.history.map((entry) => <li key={entry.id} className="text-xs"><strong>{entry.summary}</strong><span className="mission-muted block">{entry.created_at}</span></li>)}</ul></details>}
          </>}
          {selected.type === 'service_node' && selectedService && <>
            <p className="mission-muted text-xs">{selected.unit_type === 'team' ? 'Equipe' : selected.unit_type === 'coordination' ? 'Coordenação' : 'Nível configurável'} · {selected.children?.length || 0} integrantes ou níveis</p>
            {selected.responsible && <p className="text-sm"><strong>Responsável:</strong> {selected.responsible.name}</p>}
            {canManageServices && !editingNode && <button type="button" className="mission-btn min-h-10 px-3" onClick={() => setEditingNode(true)}>Editar nível</button>}
            {canManageServices && editingNode && <form className="grid gap-2" onSubmit={saveStructureNode}><input required className={fieldClass} value={nodeDraft.name} onChange={(event) => setNodeDraft({ ...nodeDraft, name: event.target.value })}/><select className={fieldClass} value={nodeDraft.node_type} onChange={(event) => setNodeDraft({ ...nodeDraft, node_type: event.target.value })}><option value="coordination">Coordenação</option><option value="team">Equipe</option><option value="custom">Outro nível</option></select><select className={fieldClass} aria-label="Nível superior" value={nodeDraft.parent_node_id} onChange={(event) => setNodeDraft({ ...nodeDraft, parent_node_id: event.target.value })}><option value="">Diretamente no serviço</option>{allNodes.filter((node) => node.type === 'service_node' && node.source_id !== selected.source_id).map((node) => <option key={node.source_id} value={node.source_id}>{node.name}</option>)}</select><select className={fieldClass} aria-label="Responsável" value={nodeDraft.responsible_brother_id} onChange={(event) => setNodeDraft({ ...nodeDraft, responsible_brother_id: event.target.value })}><option value="">Sem responsável</option>{people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}</select><textarea className="mission-input min-h-16 w-full px-3 py-2" value={nodeDraft.description} onChange={(event) => setNodeDraft({ ...nodeDraft, description: event.target.value })}/><label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={nodeDraft.active} onChange={(event) => setNodeDraft({ ...nodeDraft, active: event.target.checked })}/> Nível ativo</label><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Salvar nível</button></form>}
            {canManageServices && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Adicionar integrante à equipe</summary><form className="mt-2 grid gap-2" onSubmit={addMember}><select required className={fieldClass} value={memberDraft.brother_id} onChange={(event) => setMemberDraft({ ...memberDraft, brother_id: event.target.value })}><option value="">Selecionar irmão</option>{people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}</select><input className={fieldClass} placeholder="Função na equipe" value={memberDraft.function_title} onChange={(event) => setMemberDraft({ ...memberDraft, function_title: event.target.value })}/><input required type="date" className={fieldClass} value={memberDraft.started_on} onChange={(event) => setMemberDraft({ ...memberDraft, started_on: event.target.value })}/><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Adicionar integrante</button></form></details>}
            {canManageServices && canCreateBrother && <details className="border-t border-line/70 pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Cadastrar irmão e associar à equipe</summary><form className="mt-2 grid gap-2" onSubmit={createAndAddServiceMember}><input required minLength={3} className={fieldClass} placeholder="Nome completo" value={quickBrother.full_name} onChange={(event) => setQuickBrother({ ...quickBrother, full_name: event.target.value })}/><input className={fieldClass} placeholder="Nome de preferência" value={quickBrother.preferred_name} onChange={(event) => setQuickBrother({ ...quickBrother, preferred_name: event.target.value })}/><input className={fieldClass} placeholder="Função na equipe" value={memberDraft.function_title} onChange={(event) => setMemberDraft({ ...memberDraft, function_title: event.target.value })}/><input required type="date" className={fieldClass} value={memberDraft.started_on} onChange={(event) => setMemberDraft({ ...memberDraft, started_on: event.target.value })}/><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Cadastrar e associar</button></form></details>}
          </>}
          {selected.type === 'person' && selected.brother_id && canReadBrothers && <a className="mission-btn min-h-10 px-3" href={`/gestao-irmaos/${selected.brother_id}`}>Abrir cadastro do irmão</a>}
          {selected.type === 'person' && selected.relation_type === 'service' && selectedService && canManageServices && <section className="grid gap-2 border-t border-line/70 pt-3 dark:border-shalom-gold/10"><h4 className="text-sm font-semibold">Vínculo em {selectedService.name}</h4><button type="button" disabled={busy} className="mission-btn min-h-10 px-3" onClick={endServiceMembership}>Encerrar participação</button><form className="grid gap-2" onSubmit={transferServiceMembership}><select required className={fieldClass} value={transferDraft.ministry_id} onChange={(event) => setTransferDraft({ ...transferDraft, ministry_id: event.target.value })}><option value="">Transferir para outro serviço</option>{allNodes.filter((node) => node.type === 'service' && node.source_id !== selectedService.source_id).map((service) => <option key={service.source_id} value={service.source_id}>{service.name}</option>)}</select><input className={fieldClass} placeholder="Função no destino" value={transferDraft.function_title} onChange={(event) => setTransferDraft({ ...transferDraft, function_title: event.target.value })}/><input required type="date" className={fieldClass} value={transferDraft.started_on} onChange={(event) => setTransferDraft({ ...transferDraft, started_on: event.target.value })}/><button disabled={busy} className="mission-btn mission-btn-primary min-h-10 px-3">Confirmar transferência</button></form></section>}
          {selected.type === 'pastoral' && pastoralManager}
          {selected.type === 'prayer_group' && <p className="mission-muted text-sm">Grupo de oração é uma comunidade independente. Seus integrantes e pastores mantêm vínculos próprios, sem associação a serviços.</p>}
        </> : <p className="mission-muted text-sm">Selecione um elemento para consultar detalhes e ações.</p>}
      </aside>
    </div>
    {message && <p role="status" className="border-l-2 border-shalom-orange px-3 py-2 text-sm">{message}</p>}
  </section>
}
