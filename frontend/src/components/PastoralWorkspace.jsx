import { useCallback, useEffect, useRef, useState } from 'react'

import { UserCog } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

import { api, fetchProtectedImage } from '../services/api'
import { formatDate, formatDateTime } from '../utils/formatters'

import { brotherPermissionOptions } from '../access'

import { BrothersManager } from './BrothersManager'
import { CommunityCalendar } from './calendar/CommunityCalendar'
import { OrganizationExplorer } from './OrganizationExplorer'
import { PrayerGroupsManager, ServicesManager } from './CommunityAdministration'
import { ModuleNavigation } from './brothers/ModuleNavigation'
import { hasBrotherPermission as perm } from './brothers/access'



const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())



function OrgChart({ tree, people, user, refresh }) {
  const navigate=useNavigate()

  const [role, setRole] = useState({ brother_id: '', role: 'pastor', started_on: today() })

  const [assignment, setAssignment] = useState({ sheep_brother_id: '', pastor_brother_id: '', started_on: today() })

  const [message, setMessage] = useState('')

  const manage = perm(user, 'brothers:pastoral:manage')

  async function assignRole(event) { event.preventDefault(); setMessage(''); try { await api.pastoralAssignRole(role); setMessage('Papel pastoral atualizado.'); refresh() } catch (error) { setMessage(error.message) } }

  async function assignSheep(event) { event.preventDefault(); setMessage(''); try { await api.pastoralAssignSheep(assignment); setMessage('Vínculo pastoral atualizado.'); refresh() } catch (error) { setMessage(error.message) } }

  async function endCoordinatorLink(id){try{await api.pastoralEndCoordinatorLink(id,today());setMessage('Vínculo com a coordenação encerrado.');refresh()}catch(error){setMessage(error.message)}}

  const peopleOptions = people.map((item) => <option key={item.id} value={item.id}>{item.preferred_name || item.full_name}</option>)

  return <div className="grid gap-5">

    {message && <p role="status" className="mission-muted text-sm">{message}</p>}

    {tree?.coordinator && <section className="rounded-2xl border border-line p-4 dark:border-shalom-gold/20"><h3 className="font-display text-lg font-semibold">Coordenador dos Pastores</h3><Person person={tree.coordinator} onClick={perm(user,'brothers:read')?()=>navigate(`/gestao-irmaos/${tree.coordinator.id}`):undefined} /></section>}

    {tree?.self && <section className="rounded-2xl border border-line p-4 dark:border-shalom-gold/20"><h3 className="font-display text-lg font-semibold">Meu cadastro</h3><Person person={tree.self} /><p className="mt-2 text-sm">Pastor responsável: {tree.self_pastor?.preferred_name || tree.self_pastor?.full_name || 'Sem vínculo ativo'}</p></section>}

    <div className="grid gap-3 md:grid-cols-2">{(tree?.pastors || []).map((pastor) => <details key={pastor.id} open className="rounded-2xl border border-line p-4 dark:border-shalom-gold/20"><summary className="cursor-pointer list-none"><Person person={pastor} onClick={perm(user,'brothers:read')?()=>navigate(`/gestao-irmaos/${pastor.id}`):undefined} /><span className="mission-muted mt-2 block text-sm">{pastor.sheep_count} ovelhas vinculadas</span></summary><div className="mt-4 grid gap-2 border-t border-line pt-3 dark:border-shalom-gold/20">{pastor.sheep?.map((sheep) => perm(user,'brothers:read')?<button key={sheep.id} type="button" onClick={()=>navigate(`/gestao-irmaos/${sheep.id}`)} className="rounded-xl bg-black/5 px-3 py-2 text-left text-sm dark:bg-white/5">{sheep.preferred_name || sheep.full_name}</button>:<div key={sheep.id} className="rounded-xl bg-black/5 px-3 py-2 text-sm dark:bg-white/5">{sheep.preferred_name || sheep.full_name}</div>)}{pastor.sheep?.length === 0 && <p className="mission-muted text-sm">Lista restrita pelas permissões deste perfil.</p>}{manage&&pastor.coordinator_assignment_id&&<button type="button" className="mission-btn mt-2 min-h-10 justify-self-start px-3" onClick={()=>endCoordinatorLink(pastor.coordinator_assignment_id)}>Encerrar vínculo com coordenação</button>}</div></details>)}</div>

    {manage && <details className="mt-3 border-t border-line pt-3 dark:border-shalom-gold/20"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-shalom-blue dark:text-shalom-gold">Gerenciar estrutura pastoral</summary><div className="mt-3 grid gap-5 lg:grid-cols-2">

      <form onSubmit={assignRole} className="grid gap-3"><h3 className="font-display text-lg font-semibold">Definir papel pastoral</h3><select required className="mission-input h-11 px-3" value={role.brother_id} onChange={(event) => setRole({ ...role, brother_id: event.target.value })}><option value="">Selecionar irmão</option>{peopleOptions}</select><select className="mission-input h-11 px-3" value={role.role} onChange={(event) => setRole({ ...role, role: event.target.value })}><option value="coordinator">Coordenador</option><option value="pastor">Pastor</option><option value="sheep">Ovelha</option></select><input type="date" className="mission-input h-11 px-3" value={role.started_on} onChange={(event) => setRole({ ...role, started_on: event.target.value })} /><button className="mission-btn mission-btn-primary min-h-11 px-4">Salvar papel</button></form>

      <form onSubmit={assignSheep} className="grid gap-3"><h3 className="font-display text-lg font-semibold">Vincular ovelha a pastor</h3><select required className="mission-input h-11 px-3" value={assignment.sheep_brother_id} onChange={(event) => setAssignment({ ...assignment, sheep_brother_id: event.target.value })}><option value="">Selecionar ovelha</option>{peopleOptions}</select><select required className="mission-input h-11 px-3" value={assignment.pastor_brother_id} onChange={(event) => setAssignment({ ...assignment, pastor_brother_id: event.target.value })}><option value="">Selecionar pastor</option>{peopleOptions}</select><input type="date" className="mission-input h-11 px-3" value={assignment.started_on} onChange={(event) => setAssignment({ ...assignment, started_on: event.target.value })} /><button className="mission-btn mission-btn-primary min-h-11 px-4">Salvar vínculo</button></form>

    </div></details>}

  </div>

}



function Person({ person, onClick }) {
  const [imageUrl, setImageUrl] = useState('')
  useEffect(() => {
    let active = true
    let objectUrl = ''
    const imageRequest = person.photo_url ? fetchProtectedImage(person.photo_url) : Promise.resolve('')
    imageRequest.then((url) => { if (!active) { URL.revokeObjectURL(url); return }; objectUrl = url; setImageUrl(url) }).catch(() => { if (active) setImageUrl('') })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [person.photo_url])
  const initials = String(person.preferred_name || person.full_name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const content = <><span className="grid h-12 w-12 place-items-center overflow-hidden rounded-full bg-shalom-gold/15">{imageUrl ? <img className="h-full w-full object-cover" src={imageUrl} alt="" /> : <span className="text-sm font-semibold">{initials}</span>}</span><strong>{person.preferred_name || person.full_name}</strong></>
  return onClick ? <button type="button" className="mt-3 flex items-center gap-3 text-left" onClick={(event) => { event.stopPropagation(); onClick() }}>{content}</button> : <span className="mt-3 flex items-center gap-3">{content}</span>
}


function ModuleUserAccess({ user, onSave }) {

  const [selected,setSelected]=useState(user.permissions || [])

  useEffect(()=>setSelected(user.permissions || []),[user.id,user.permissions])

  return <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold">Editar permissões</summary><fieldset className="mt-2 grid gap-2">{brotherPermissionOptions.map((option)=><label key={option.value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(option.value)} onChange={(event)=>setSelected(event.target.checked?[...selected,option.value]:selected.filter((permission)=>permission!==option.value))}/>{option.label}</label>)}</fieldset><button type="button" className="mission-btn mt-2 min-h-10 px-3" onClick={()=>onSave(user.id,selected,Boolean(user.active))}>Salvar permissões</button></details>

}





function CommunityOverview({ overview, setSection, onOpenCalendar }) {
  const metrics = [
    ['Irm\u00e3os cadastrados', overview?.totals?.brothers],
    ['Pastores', overview?.totals?.pastors],
    ['Servi\u00e7os e minist\u00e9rios', overview?.totals?.services],
    ['Grupos de ora\u00e7\u00e3o', overview?.totals?.groups],
    ['Integrantes em grupos', overview?.totals?.group_members]
  ].filter(([, value]) => value !== null && value !== undefined)
  const upcoming = overview?.upcoming || []
  const recent = overview?.recent_activities || []
  const shortcuts = [
    ['Servi\u00e7os e minist\u00e9rios', 'ministries', overview?.services || []],
    ['Grupos de ora\u00e7\u00e3o', 'groups', overview?.groups || []]
  ]

  return <div className="grid gap-7">
    <header className="border-b border-line pb-4 dark:border-shalom-gold/10">
      <p className="mission-muted text-xs font-semibold uppercase tracking-[0.12em]">Comunidade Shalom</p>
      <h2 className="mt-1 font-display text-2xl font-semibold">{'Vis\u00e3o da Obra'}</h2>
      <p className="mission-muted mt-1 text-sm">{'Pessoas, servi\u00e7os e encontros da comunidade.'}</p>
    </header>
    <dl className="brothers-overview-metrics border-y border-line/70 dark:border-shalom-gold/10">
      {metrics.map(([label, value]) => <div key={label} className="brothers-overview-metric"><dd className="font-display text-xl font-semibold leading-tight text-shalom-deep dark:text-white">{value}</dd><dt className="mission-muted mt-1 text-xs leading-snug">{label}</dt></div>)}
    </dl>
    <div className="grid gap-7 md:grid-cols-2">
      <section>
        <div className="mb-1 flex items-center justify-between border-b border-line pb-2 dark:border-shalom-gold/10"><h3 className="font-semibold">{'Pr\u00f3ximos eventos'}</h3><button type="button" className="min-h-9 text-xs font-semibold text-shalom-blue dark:text-shalom-gold" onClick={onOpenCalendar}>{'Abrir calend\u00e1rio'}</button></div>
        {upcoming.slice(0, 6).map((item) => <div key={`${item.id}-${item.occurrence_date}`} className="flex min-h-14 items-center gap-3 border-b border-line/60 py-2 dark:border-shalom-gold/10"><time className="w-20 shrink-0 text-xs font-semibold text-shalom-blue dark:text-shalom-gold">{formatDate(item.occurrence_date)}</time><span className="min-w-0 flex-1"><strong className="block truncate text-sm font-medium">{item.title}</strong><span className="mission-muted text-xs">{item.start_time || 'Hor\u00e1rio a definir'}{item.location ? ` \u00b7 ${item.location}` : ''}</span></span></div>)}
        {!upcoming.length && <p className="mission-muted py-3 text-sm">{'Nenhum evento pr\u00f3ximo.'}</p>}
      </section>
      <section>
        <h3 className="mb-1 border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Atividades recentes</h3>
        {recent.slice(0, 6).map((item, index) => <div key={`${item.action}-${index}`} className="flex min-h-14 items-center justify-between gap-3 border-b border-line/60 py-2 dark:border-shalom-gold/10"><span className="min-w-0 text-sm">{item.summary}</span><time className="mission-muted shrink-0 text-[11px]">{formatDateTime(item.created_at)}</time></div>)}
        {!recent.length && <p className="mission-muted py-3 text-sm">Nenhuma atividade recente.</p>}
      </section>
    </div>
    <div className="grid gap-6 md:grid-cols-2">
      {shortcuts.map(([title, target, items]) => items.length > 0 && <section key={target}><button type="button" className="mb-1 flex min-h-10 w-full items-center justify-between border-b border-line pb-2 text-left font-semibold dark:border-shalom-gold/10" onClick={() => setSection(target)}>{title}<span className="text-xs font-medium text-shalom-blue dark:text-shalom-gold">Ver todos</span></button>{items.slice(0, 4).map((item) => <button key={item.id} type="button" className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-line/60 text-left text-sm dark:border-shalom-gold/10" onClick={() => setSection(target)}><span className="truncate">{item.name}</span><span className="mission-muted shrink-0 text-xs">{item.member_count} integrantes</span></button>)}</section>)}
    </div>
  </div>
}

export function PastoralWorkspace({ user }) {
  const location=useLocation()
  const navigate=useNavigate()
  const [section, setSection] = useState(()=>location.pathname.match(/^\/gestao-irmaos\/(\d+|novo)$/)?'people':'overview')

  const [tree, setTree] = useState(null)

  const [people, setPeople] = useState([])

  const [groups, setGroups] = useState([])

  const [ministries, setMinistries] = useState([])

  const [overview, setOverview] = useState(null)

  const [pastoralHome, setPastoralHome] = useState(null)

  const [sheepProfile, setSheepProfile] = useState(null)

  const [self, setSelf] = useState(null)

  const [users, setUsers] = useState([])

  const [sheep, setSheep] = useState([])

  const [appointment, setAppointment] = useState({ brother_id: '', occurred_on: today(), start_time: '19:00', end_time: '20:00', location: '', category: 'pastoral', notes: '' })

  const [appointments, setAppointments] = useState([])

  const [appointmentId, setAppointmentId] = useState(null)

  const [newUser, setNewUser] = useState({ name: '', username: '', brother_id: '', permissions: ['brothers:calendar:read','brothers:self:access'] })

  const [temporaryPassword, setTemporaryPassword] = useState('')

  const [message, setMessage] = useState('')

  const sectionNavRef = useRef(null)

  const canRead=perm(user,'brothers:read'), canCreate=perm(user,'brothers:create'), groupManage=perm(user,'brothers:groups:manage')

  const canCalendar=perm(user,'brothers:calendar:read')||perm(user,'brothers:calendar:manage')||perm(user,'brothers:followups:read')||perm(user,'brothers:followups:create')||perm(user,'brothers:self:access')

  const canStructure=perm(user,'brothers:pastoral:coordinate')||perm(user,'brothers:pastoral:manage')||canRead||perm(user,'brothers:self:access')||perm(user,'brothers:ministries:manage')||groupManage

  const canReadPastoralTree=canRead||perm(user,'brothers:pastoral:coordinate')||perm(user,'brothers:pastoral:manage')||perm(user,'brothers:calendar:read')||perm(user,'brothers:self:access')

  const canReadAppointments=perm(user,'brothers:followups:read'), canCreateAppointments=perm(user,'brothers:followups:create'), canUpdateAppointments=perm(user,'brothers:followups:update')

  const canReadGroups=canRead||groupManage
  const canManageServices=perm(user,'brothers:ministries:manage')
  const canReadServices=canRead||canManageServices
  const isPastor=pastoralHome?.role==='pastor'
  const sections=[['overview',isPastor?'Início':'Visão geral',true],['sheep','Minhas ovelhas',isPastor],['people','Irmãos',canRead||canCreate],['ministries','Serviços',canReadServices],['groups','Grupos',canReadGroups],['org','Organograma',canStructure],['calendar',isPastor?'Agenda':'Calendário',canCalendar],['appointments','Acompanhamentos',canReadAppointments||canCreateAppointments||canUpdateAppointments],['users','Acessos',perm(user,'brothers:users:manage')],['import','Importar planilha',perm(user,'brothers:users:manage')]].filter(([, , visible])=>visible)

  function openCalendarFromOverview() {
    setSection('calendar')
    requestAnimationFrame(() => {
      const nav = sectionNavRef.current
      nav?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      requestAnimationFrame(() => nav?.querySelector('.brothers-mobile-tabs [aria-selected="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }))
    })
  }
  useEffect(()=>{if(location.pathname.match(/^\/gestao-irmaos\/(\d+|novo)$/))setSection('people')},[location.pathname])
  useEffect(()=>{if(section!=='people'&&location.pathname==='/gestao-irmaos/novo')navigate('/gestao-irmaos',{replace:true})},[section,location.pathname,navigate])

  const reloadTree=useCallback(async()=>{try{setTree(await api.pastoralOrgchart())}catch(error){setMessage(error.message)}},[])

  useEffect(()=>{if(canReadPastoralTree)reloadTree(); if(canRead||canCreate||groupManage||canManageServices||perm(user,'brothers:pastoral:manage')||perm(user,'brothers:users:manage')){api.brotherPeople().then((items)=>setPeople(Array.isArray(items)?items:[])).catch(()=>{})} if(canReadGroups){api.brotherGroups().then((items)=>setGroups(Array.isArray(items)?items:[])).catch(()=>{})} if(canReadServices){api.brotherMinistries().then((items)=>setMinistries(Array.isArray(items)?items:[])).catch(()=>{})} if(perm(user,'brothers:self:access'))api.pastoralMe().then(setSelf).catch(()=>{})},[reloadTree,user,canRead,canCreate,canStructure,canReadPastoralTree,groupManage,canReadGroups,canReadServices,canManageServices])

  useEffect(()=>{api.pastoralOverview().then(setOverview).catch((error)=>setMessage(error.message));api.pastoralHome().then(setPastoralHome).catch(()=>{})},[user])

  useEffect(()=>{if(perm(user,'brothers:followups:create'))api.pastoralSheep().then((items)=>setSheep(Array.isArray(items)?items:[])).catch((error)=>setMessage(error.message))},[user])

  useEffect(()=>{if(canReadAppointments&&section==='appointments')api.pastoralAppointments().then(setAppointments).catch((error)=>setMessage(error.message))},[section,user.id,canReadAppointments])

  useEffect(()=>{if(perm(user,'brothers:users:manage')&&section==='users')api.pastoralUsers().then((items)=>setUsers(Array.isArray(items)?items:[])).catch((error)=>setMessage(error.message))},[section,user])

  async function createUser(event){event.preventDefault();setMessage('');try{const result=await api.createPastoralUser({...newUser,brother_id:Number(newUser.brother_id)});setTemporaryPassword(result.temporary_password);setMessage(`Usuário ${result.user.username} criado. Informe a senha temporária ao usuário.`);setUsers(await api.pastoralUsers())}catch(error){setMessage(error.message)}}

  async function updateUserAccess(id,permissions,active){try{await api.updatePastoralUser(id,{permissions,active});setUsers(await api.pastoralUsers());setMessage('Acesso atualizado.')}catch(error){setMessage(error.message)}}

  async function resetPassword(id){try{const result=await api.resetPastoralUserPassword(id);setTemporaryPassword(result.temporary_password);setMessage('Senha temporária redefinida.')}catch(error){setMessage(error.message)}}

  async function createAppointment(event){event.preventDefault();try{if(appointmentId)await api.updatePastoralAppointment(appointmentId,{...appointment,brother_id:undefined,status:appointment.status||'scheduled'});else await api.createPastoralAppointment({...appointment,brother_id:Number(appointment.brother_id)});setMessage(appointmentId?'Acompanhamento atualizado; alterações de horário foram preservadas no histórico.':'Acompanhamento agendado com conteúdo reservado.');setAppointmentId(null);setAppointment({...appointment,notes:'',status:'scheduled'});if(canReadAppointments)setAppointments(await api.pastoralAppointments())}catch(error){setMessage(error.message)}}

  async function openSheep(id){try{const profile=await api.pastoralSheepProfile(id);setSheepProfile(profile)}catch(error){setMessage(error.message)}}

  function scheduleSheepFollowup(person){setAppointment({...appointment,brother_id:String(person.id),occurred_on:today(),notes:''});setAppointmentId(null);setSection('appointments')}

  return <div className="brothers-workspace mx-auto grid w-full min-w-0 max-w-6xl gap-4 pb-6"><header><h1 className="font-display text-2xl font-semibold">Gestão de Irmãos</h1></header><div ref={sectionNavRef} className="min-w-0 max-w-full scroll-mt-4"><ModuleNavigation sections={sections} activeSection={section} onSelect={setSection}/></div>{message&&<p role="status" className="border-l-2 border-shalom-orange px-3 py-2 text-sm">{message}{temporaryPassword&&<strong className="ml-2 select-all">Senha temporária: {temporaryPassword}</strong>}</p>}

    {section==='overview'&&pastoralHome?.role==='pastor'&&<div className="grid gap-5"><section><p className="mission-muted text-sm">Bem-vindo, {pastoralHome.profile?.preferred_name||pastoralHome.profile?.full_name}</p><h3 className="mt-1 font-display text-2xl font-semibold">Sua missão pastoral</h3></section><section><div className="flex items-center justify-between border-b border-line pb-2 dark:border-shalom-gold/10"><h3 className="font-semibold">Próximos acompanhamentos</h3><button className="min-h-10 px-2 text-sm font-semibold text-shalom-blue dark:text-shalom-gold" onClick={()=>setSection('appointments')}>Ver todos</button></div>{(pastoralHome.upcoming_appointments||[]).map(item=><button key={item.id} className="flex min-h-14 w-full items-center gap-3 border-b border-line/70 py-2 text-left dark:border-shalom-gold/10" onClick={()=>openSheep(item.brother_id)}><span className="min-w-0 flex-1"><strong className="block">{item.preferred_name||item.full_name}</strong><span className="mission-muted text-xs">{formatDate(item.occurred_on)} · {item.start_time||'Horário a definir'}</span></span><span className="text-xs text-shalom-blue dark:text-shalom-gold">Ver perfil</span></button>)}{!(pastoralHome.upcoming_appointments||[]).length&&<p className="mission-muted py-4 text-sm">Nenhum acompanhamento agendado.</p>}</section><section><h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Minhas ovelhas · {(pastoralHome.sheep||[]).length}</h3>{(pastoralHome.sheep||[]).map(person=><div key={person.id} className="flex min-h-14 items-center gap-3 border-b border-line/70 py-2 dark:border-shalom-gold/10"><button className="min-w-0 flex-1 text-left font-medium" onClick={()=>openSheep(person.id)}>{person.preferred_name||person.full_name}</button><button className="mission-btn min-h-10 px-3 text-xs" onClick={()=>scheduleSheepFollowup(person)}>Agendar</button></div>)}</section>{sheepProfile&&<section className="border-l-2 border-shalom-gold pl-3"><h3 className="font-semibold">{sheepProfile.preferred_name||sheepProfile.full_name}</h3><p className="mission-muted mt-1 text-sm">{sheepProfile.community_status||'Situação comunitária não informada'}{sheepProfile.community_joined_on?` · Desde ${sheepProfile.community_joined_on}`:''}</p>{sheepProfile.groups?.length>0&&<p className="mt-2 text-sm">Grupos: {sheepProfile.groups.map(group=>group.name).join(', ')}</p>}<button className="mission-btn mt-2 min-h-10 px-3" onClick={()=>scheduleSheepFollowup(sheepProfile)}>Registrar acompanhamento</button></section>}<section><h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Acompanhamentos realizados</h3>{(pastoralHome.completed_followups||[]).map(item=><p key={item.id} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">{formatDate(item.occurred_on)} · {item.preferred_name||item.full_name}</p>)}{!(pastoralHome.completed_followups||[]).length&&<p className="mission-muted py-3 text-sm">Nenhum acompanhamento realizado.</p>}</section><section><h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Compromissos pessoais</h3>{(pastoralHome.personal_events||[]).slice(0,6).map(item=><p key={`${item.id}-${item.occurrence_date}`} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">{formatDate(item.occurrence_date)} · {item.title}{item.start_time?` · ${item.start_time}`:''}</p>)}<button className="min-h-10 px-1 text-sm font-semibold text-shalom-blue dark:text-shalom-gold" onClick={()=>setSection('calendar')}>Organizar agenda</button></section><section><h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Grupos ligados à minha atuação</h3>{(pastoralHome.groups||[]).map(group=><p key={group.id} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">{group.name}{group.habitual_start_time?` · ${group.habitual_start_time}`:''}{group.location?` · ${group.location}`:''}</p>)}{!(pastoralHome.groups||[]).length&&<p className="mission-muted py-3 text-sm">Nenhum grupo vinculado.</p>}</section><section><h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Eventos da Obra</h3>{(pastoralHome.community_events||[]).slice(0,6).map(item=><p key={`${item.id}-${item.occurrence_date}`} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10"><strong>{formatDate(item.occurrence_date)}</strong> · {item.title}</p>)}</section></div>}

    {section==='overview'&&pastoralHome?.role==='sheep'&&<div className="grid gap-5"><section><p className="mission-muted text-sm">Olá, {pastoralHome.profile?.preferred_name||pastoralHome.profile?.full_name}</p><h3 className="mt-1 font-display text-2xl font-semibold">Sua comunidade</h3><p className="mt-2 text-sm">Pastor responsável: {self?.pastor?.pastor_preferred_name||self?.pastor?.pastor_name||'Sem vínculo ativo'}</p></section><section><h3 className="border-b border-line pb-2 font-semibold dark:border-shalom-gold/10">Seus próximos compromissos</h3>{[...pastoralHome.own_appointments,...pastoralHome.personal_events,...pastoralHome.community_events].sort((a,b)=>(a.occurred_on||a.occurrence_date||'').localeCompare(b.occurred_on||b.occurrence_date||'')).slice(0,8).map(item=><p key={item.id} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10"><strong>{formatDate(item.occurred_on||item.occurrence_date)}</strong> · {item.title||'Acompanhamento pastoral'}{item.start_time?` · ${item.start_time}`:''}</p>)}</section></div>}

    {section==='overview'&&(!pastoralHome?.role||pastoralHome.role==='coordinator')&&<CommunityOverview overview={overview} onOpenCalendar={openCalendarFromOverview}/> }

    {section==='sheep'&&isPastor&&<section><h3 className="font-display text-xl font-semibold">Minhas ovelhas</h3><div className="mt-2 divide-y divide-line/70 dark:divide-shalom-gold/10">{pastoralHome.sheep.map(person=><div key={person.id} className="flex min-h-14 items-center gap-3 py-2"><button className="min-w-0 flex-1 text-left font-medium" onClick={()=>openSheep(person.id)}>{person.preferred_name||person.full_name}</button><button className="mission-btn min-h-10 px-3 text-xs" onClick={()=>scheduleSheepFollowup(person)}>Agendar acompanhamento</button></div>)}</div>{sheepProfile&&<div className="mt-4 border-l-2 border-shalom-gold pl-3"><h4 className="font-semibold">{sheepProfile.preferred_name||sheepProfile.full_name}</h4><p className="mission-muted mt-1 text-sm">{sheepProfile.community_status||'Situação comunitária não informada'}</p><p className="mt-2 text-sm">Grupos: {sheepProfile.groups.map(group=>group.name).join(', ')||'Nenhum grupo ativo'}</p><button className="mission-btn mt-2 min-h-10 px-3" onClick={()=>scheduleSheepFollowup(sheepProfile)}>Registrar acompanhamento</button></div>}</section>}

    {section==='people'&&<BrothersManager key="people" user={user} hideSectionNavigation/>}

    {section==='import'&&perm(user,'brothers:users:manage')&&<BrothersManager key="import" user={user} hideSectionNavigation initialSection="import"/>}

    {section==='ministries'&&<ServicesManager user={user} people={people}/>}

    {section==='groups'&&<PrayerGroupsManager user={user} people={people}/>}

    {section==='org'&&<OrganizationExplorer user={user} people={people} pastoralManager={<details className="border-t border-line pt-3 dark:border-shalom-gold/10"><summary className="min-h-10 cursor-pointer font-semibold">Gerenciar relações pastorais</summary><div className="pt-3"><OrgChart tree={tree} people={people} user={user} refresh={reloadTree}/></div></details>}/>}

    {section==='calendar'&&<CommunityCalendar user={user} groups={groups} ministries={ministries} people={people} canManage={perm(user,'brothers:calendar:manage')} groupManage={perm(user,'brothers:groups:manage')} canCreatePersonal={perm(user,'brothers:followups:create')}/>}

    {section==='appointments'&&<div className="grid gap-4">{canReadAppointments&&<section className="grid gap-2"><h3 className="font-display text-lg font-semibold">Acompanhamentos autorizados</h3>{appointments.map((item)=><article key={item.id} className="grid gap-2 rounded-xl border border-line p-3 dark:border-shalom-gold/20"><strong>{item.full_name} · {formatDate(item.occurred_on)} {item.start_time||''}</strong><span className="text-sm">{item.notes}</span><span className="mission-muted text-xs">{item.status} · {item.location||''}</span>{canUpdateAppointments&&<button className="mission-btn min-h-10 justify-self-start px-3" onClick={()=>{setAppointmentId(item.id);setAppointment({brother_id:String(item.brother_id),occurred_on:item.occurred_on,start_time:item.start_time||'',end_time:item.end_time||'',location:item.location||'',category:item.category,notes:item.notes,status:item.status})}}>Editar / reagendar</button>}</article>)}{appointments.length===0&&<p className="mission-muted text-sm">Nenhum registro disponível.</p>}</section>}{canCreateAppointments&&<form onSubmit={createAppointment} className="grid gap-3 rounded-2xl border border-line p-4 dark:border-shalom-gold/20 sm:grid-cols-2"><h3 className="font-display text-lg font-semibold sm:col-span-2">{appointmentId?'Editar ou reagendar acompanhamento':'Agendar acompanhamento pastoral privado'}</h3><label className="text-sm">Ovelha<select required disabled={Boolean(appointmentId)} className="mission-input mt-1 h-11 w-full px-3" value={appointment.brother_id} onChange={(e)=>setAppointment({...appointment,brother_id:e.target.value})}><option value="">Selecionar ovelha vinculada</option>{sheep.map((person)=><option key={person.id} value={person.id}>{person.preferred_name||person.full_name}</option>)}</select></label><label className="text-sm">Data<input required type="date" className="mission-input mt-1 h-11 w-full px-3" value={appointment.occurred_on} onChange={(e)=>setAppointment({...appointment,occurred_on:e.target.value})}/></label><label className="text-sm">Início<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={appointment.start_time} onChange={(e)=>setAppointment({...appointment,start_time:e.target.value})}/></label><label className="text-sm">Termino<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={appointment.end_time} onChange={(e)=>setAppointment({...appointment,end_time:e.target.value})}/></label><label className="text-sm">Local<input className="mission-input mt-1 h-11 w-full px-3" value={appointment.location} onChange={(e)=>setAppointment({...appointment,location:e.target.value})}/></label>{appointmentId&&<label className="text-sm">Situação<select className="mission-input mt-1 h-11 w-full px-3" value={appointment.status} onChange={(e)=>setAppointment({...appointment,status:e.target.value})}><option value="scheduled">Agendado</option><option value="completed">Realizado</option><option value="cancelled">Cancelado</option></select></label>}<label className="text-sm sm:col-span-2">Notas privadas<textarea required maxLength="10000" className="mission-input mt-1 min-h-28 w-full px-3 py-2" value={appointment.notes} onChange={(e)=>setAppointment({...appointment,notes:e.target.value})}/></label><p className="mission-muted text-xs sm:col-span-2">As notas so são retornadas a usuários autorizados e nunca aparecem no calendário comunitário.</p><div className="flex gap-2"><button className="mission-btn mission-btn-primary min-h-11 px-4">{appointmentId?'Salvar alterações':'Agendar'}</button>{appointmentId&&<button type="button" className="mission-btn min-h-11 px-4" onClick={()=>{setAppointmentId(null);setAppointment({...appointment,notes:'',status:'scheduled'})}}>Cancelar edição</button>}</div></form>}</div>}

    {section==='users'&&perm(user,'brothers:users:manage')&&<div className="grid gap-6"><form onSubmit={createUser} className="grid gap-3 rounded-2xl border border-line p-4 dark:border-shalom-gold/20 sm:grid-cols-2"><h3 className="font-display text-lg font-semibold sm:col-span-2"><UserCog size={19} className="mr-2 inline"/>Criar usuário exclusivo da Gestão de Irmãos</h3><label className="text-sm">Nome de acesso<input required minLength="2" className="mission-input mt-1 h-11 w-full px-3" value={newUser.name} onChange={(e)=>setNewUser({...newUser,name:e.target.value})}/></label><label className="text-sm">Usuário<input required pattern="[a-z0-9._-]{3,40}" className="mission-input mt-1 h-11 w-full px-3" value={newUser.username} onChange={(e)=>setNewUser({...newUser,username:e.target.value.toLowerCase()})}/></label><label className="text-sm sm:col-span-2">Vincular ao cadastro<select required className="mission-input mt-1 h-11 w-full px-3" value={newUser.brother_id} onChange={(e)=>setNewUser({...newUser,brother_id:e.target.value})}><option value="">Selecionar irmão</option>{people.map((p)=><option key={p.id} value={p.id}>{p.preferred_name||p.full_name}</option>)}</select></label><fieldset className="grid gap-2 sm:col-span-2"><legend className="mb-1 text-sm font-semibold">Permissões do usuário</legend>{brotherPermissionOptions.map((option)=><label key={option.value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newUser.permissions.includes(option.value)} onChange={(e)=>setNewUser({...newUser,permissions:e.target.checked?[...newUser.permissions,option.value]:newUser.permissions.filter((p)=>p!==option.value)})}/>{option.label}</label>)}</fieldset><button className="mission-btn mission-btn-primary min-h-11 px-4">Criar usuário</button></form><section className="grid gap-3"><h3 className="font-display text-lg font-semibold">Usuários exclusivos da Gestão de Irmãos</h3>{users.map((item)=><article key={item.id} className="grid gap-2 rounded-xl border border-line p-3 dark:border-shalom-gold/20"><strong>{item.name} <span className="mission-muted font-normal">@{item.username}</span>{!item.active&&<span className="ml-2 text-xs text-shalom-orange">Inativo</span>}</strong><span className="mission-muted text-sm">Cadastro vinculado: {item.preferred_name||item.full_name||`#${item.brother_id}`}</span><ModuleUserAccess user={item} onSave={updateUserAccess}/><div className="flex flex-wrap gap-2"><button disabled={!item.active} className="mission-btn min-h-10 px-3 disabled:opacity-50" onClick={()=>resetPassword(item.id)}>Redefinir senha</button><button className="mission-btn min-h-10 px-3" onClick={()=>updateUserAccess(item.id,item.permissions,!item.active)}>{item.active?'Desativar acesso':'Reativar acesso'}</button></div></article>)}</section></div>}

  </div>

}

