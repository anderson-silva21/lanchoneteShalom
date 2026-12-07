import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '../../services/api'
import { formatDate } from '../../utils/formatters'
import { CalendarSyncPanel } from '../CalendarSyncPanel'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const shift = (value, days) => { const date = new Date(`${value}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10) }
const labels = { work: 'Evento da obra', pastoral_meeting: 'Reunião pastoral', other: 'Outro compromisso', prayer_group: 'Grupo de oração', pastoral_appointment: 'Acompanhamento pastoral' }
const eventStyles = { work: 'bg-sky-500/15 text-sky-900 dark:text-sky-200', pastoral_meeting: 'bg-violet-500/15 text-violet-900 dark:text-violet-200', other: 'bg-orange-500/15 text-orange-900 dark:text-orange-200', prayer_group: 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200', pastoral_appointment: 'bg-shalom-gold/15 text-shalom-deep dark:text-shalom-gold' }

function CalendarPeriodControls({ cursor, mode, setMode, range, shiftCursor }) {
  const periodLabel = mode === 'month'
    ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${cursor}T12:00:00Z`))
    : `${formatDate(range[0])}${range[1] !== range[0] ? ` - ${formatDate(range[1])}` : ''}`
  const options = [['month', 'Mês'], ['week', 'Semana'], ['day', 'Dia'], ['upcoming', 'Próximos']]

  return <div className="brothers-calendar-period">
    <button className="mission-btn grid h-11 w-11 shrink-0 place-items-center" onClick={() => shiftCursor(-1)} aria-label="Período anterior"><ChevronLeft size={18}/></button>
    <strong className="min-w-0 text-center text-sm">{periodLabel}</strong>
    <button className="mission-btn grid h-11 w-11 shrink-0 place-items-center" onClick={() => shiftCursor(1)} aria-label="Próximo período"><ChevronRight size={18}/></button>
    <div className="hidden items-center gap-1 md:flex">{options.map(([id,label]) => <button key={id} type="button" className={`mission-btn min-h-11 px-3 text-sm ${mode===id?'mission-btn-primary':''}`} onClick={() => setMode(id)}>{label}</button>)}</div>
    <label className="sr-only" htmlFor="calendar-period-mode">Exibição do calendário</label>
    <select id="calendar-period-mode" className="mission-input h-11 px-2 text-sm md:hidden" value={mode} onChange={(event) => setMode(event.target.value)}>{options.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select>
  </div>
}

function MonthCalendar({ cursor, items, onSelect, onSelectDate, selectedDate }) {
  const value = new Date(`${cursor}T12:00:00Z`)
  const year = value.getUTCFullYear()
  const month = value.getUTCMonth()
  const first = new Date(Date.UTC(year, month, 1, 12))
  const count = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate()
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(value)
  const cells = Array.from({ length: first.getUTCDay() + count }, (_, index) => index < first.getUTCDay() ? null : index - first.getUTCDay() + 1)

  return <div role="grid" aria-label="Calendário mensal" className="calendar-month-grid">
    {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'].map((day) => <span key={day} role="columnheader" className="mission-muted py-1 text-center text-[10px] font-semibold sm:text-xs">{day}</span>)}
    {cells.map((day, index) => {
      if (day === null) return <span key={`empty-${index}`} aria-hidden="true" className="calendar-empty-day" />
      const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      const dayEvents = items.filter((item) => item.occurrence_date === date)
      return <div role="gridcell" key={date} className="calendar-month-day">
        <button type="button" className="calendar-day-button" aria-label={`${day} de ${monthName}, ${dayEvents.length} evento${dayEvents.length === 1 ? '' : 's'}`} aria-pressed={selectedDate === date} onClick={() => onSelectDate(date)}>
          <span>{day}</span>
          {dayEvents.length > 0 && <span className="calendar-day-marker" aria-hidden="true">{dayEvents.length > 3 ? '3+' : dayEvents.length}</span>}
        </button>
        <div className="hidden md:block">{dayEvents.slice(0, 2).map((item) => <button key={`${item.id}-${item.occurrence_date}`} type="button" onClick={() => onSelect(item)} className={`mt-1 block w-full truncate rounded px-1 py-0.5 text-left text-[10px] sm:text-xs ${eventStyles[item.event_type] || eventStyles.other}`}>{item.start_time ? `${item.start_time} ` : ''}{item.title}</button>)}</div>
      </div>
    })}
  </div>
}


export function CommunityCalendar({ user, groups, ministries, people, canManage, groupManage, canCreatePersonal }) {

  const [mode, setMode] = useState('month')

  const [cursor, setCursor] = useState(today())

  const [items, setItems] = useState([])

  const [message, setMessage] = useState('')

  const [draft, setDraft] = useState({ title: '', description: '', event_type: 'work', event_date: today(), start_time: '19:00', end_time: '20:00', location: '', visibility: 'community', status: 'scheduled', recurrence_interval: 0, recurrence_until: '', participant_ids: [], ministry_id: '', group_id: '' })

  const [personalDraft, setPersonalDraft] = useState({ title: '', description: '', event_type: 'other', event_date: today(), start_time: '', end_time: '', location: '', status: 'scheduled', recurrence_interval: 0, recurrence_until: '' })

  const [schedule, setSchedule] = useState({ group_id: '', day_of_week: 2, start_time: '19:30', end_time: '21:00', location: '', starts_on: today(), ends_on: '', interval_weeks: 1 })

  const [event, setEvent] = useState(null)

  const [eventDraft, setEventDraft] = useState({})

  const [view, setView] = useState('calendar')
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(null)

  const availableViews=[['calendar','Agenda'],...(canManage?[['event','Novo evento da Obra']]:[]),...(canCreatePersonal?[['personal','Meu compromisso']]:[]),...(groupManage?[['group','Recorrencia de grupo']]:[])]
  const activeViewLabel=availableViews.find(([id])=>id===view)?.[1]||'Agenda'

  const range = useMemo(() => {

    if (mode === 'day') return [cursor, cursor]

    if (mode === 'week') { const weekday = new Date(`${cursor}T12:00:00Z`).getUTCDay(); const from = shift(cursor, -weekday); return [from, shift(from, 6)] }

    if (mode === 'upcoming') return [cursor, shift(cursor, 29)]

    const date = new Date(`${cursor}T12:00:00Z`); const from = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 12)).toISOString().slice(0, 10); const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 12)).toISOString().slice(0, 10); return [from, end]

  }, [cursor, mode])

  const [rangeFrom, rangeTo] = range

  const load = useCallback(async () => { try { setItems(await api.pastoralCalendar(rangeFrom, rangeTo)); setMessage('') } catch (error) { setMessage(error.message) } }, [rangeFrom, rangeTo])

  useEffect(() => { load() }, [load])

  async function createEvent(event) { event.preventDefault(); setMessage(''); try { await api.createPastoralEvent({ ...draft, ministry_id:draft.ministry_id?Number(draft.ministry_id):null,group_id:draft.group_id?Number(draft.group_id):null,responsible_user_id: user.id, participant_ids:draft.participant_ids.map(Number), recurrence_until: draft.recurrence_interval ? draft.recurrence_until || null : null }); setMessage('Evento salvo.'); await load() } catch (error) { setMessage(error.message) } }

  async function createPersonalEvent(event) { event.preventDefault(); setMessage(''); try { await api.createPersonalPastoralEvent({ ...personalDraft, recurrence_until: personalDraft.recurrence_interval ? personalDraft.recurrence_until || null : null }); setMessage('Compromisso pessoal salvo.'); setPersonalDraft({...personalDraft,title:'',description:'',event_date:today()}); await load() } catch (error) { setMessage(error.message) } }

  async function createSchedule(event) { event.preventDefault(); setMessage(''); try { await api.createGroupSchedule(schedule.group_id, { ...schedule, group_id: undefined, ends_on: schedule.ends_on || null, active: true }); setMessage('Recorrencia semanal cadastrada.'); await load() } catch (error) { setMessage(error.message) } }

  function openEvent(item){setEvent(item);setEventDraft({title:item.title||'',description:item.description||'',start_time:item.start_time||'',end_time:item.end_time||'',location:item.location||'',status:item.status||'scheduled',moved_to_date:item.series_date&&item.series_date!==item.occurrence_date?item.occurrence_date:''})}

  async function saveOccurrence(formEvent){formEvent.preventDefault();try{const group=String(event?.id||'').match(/^group-(\d+)-(.+)$/);const payload={status:eventDraft.status||'scheduled',start_time:eventDraft.start_time||null,end_time:eventDraft.end_time||null,location:eventDraft.location||null,moved_to_date:eventDraft.moved_to_date||null};if(group)await api.updateGroupOccurrence(group[1],group[2],payload);else if(event.visibility==='private'&&Number(event.responsible_user_id)===Number(user.id)&&!canManage)await api.updatePersonalPastoralOccurrence(event.id,event.series_date||event.occurrence_date,{...payload,title:eventDraft.title,description:eventDraft.description});else await api.updatePastoralOccurrence(event.id,event.series_date||event.occurrence_date,{...payload,title:eventDraft.title,description:eventDraft.description});setEvent(null);await load()}catch(error){setMessage(error.message)}}

  async function cancelOne(item) { try { const [, id, date] = String(item.id).match(/^group-(\d+)-(.+)$/) || []; if (id) await api.updateGroupOccurrence(id, date, { status: 'cancelled' }); else if(item.visibility==='private'&&Number(item.responsible_user_id)===Number(user.id)&&!canManage) await api.updatePersonalPastoralOccurrence(item.id,item.series_date||item.occurrence_date,{status:'cancelled'}); else await api.updatePastoralOccurrence(item.id, item.series_date||item.occurrence_date, { status: 'cancelled' }); setEvent(null); await load() } catch (error) { setMessage(error.message) } }

  return <div className="grid gap-5">

    <nav className="brothers-calendar-mode-tabs" aria-label="Areas do calendário"><div className="hidden flex-wrap items-center gap-2 md:flex">{availableViews.map(([id,label])=><button key={id} type="button" className={`mission-btn min-h-11 px-3 ${view===id?'mission-btn-primary':''}`} onClick={()=>setView(id)}>{label}</button>)}</div><details className="brothers-mobile-subnav relative md:hidden"><summary><span>{activeViewLabel}</span><ChevronDown size={17}/></summary><div className="absolute left-0 right-0 top-full z-30 mt-1 grid max-h-[60dvh] overflow-y-auto border-y border-line bg-white py-1 shadow-lg dark:border-shalom-gold/15 dark:bg-shalom-night">{availableViews.map(([id,label])=><button key={id} type="button" className={view===id?'active':''} onClick={(event)=>{setView(id);event.currentTarget.closest('details')?.removeAttribute('open')}}>{label}</button>)}</div></details></nav>

    {message && <p role="status" className="mission-muted text-sm">{message}</p>}

    {view === 'event' && canManage && <form onSubmit={createEvent} className="grid gap-3 sm:grid-cols-2"><h3 className="font-display text-lg font-semibold sm:col-span-2">Novo evento da Obra</h3><label className="text-sm">Título<input required maxLength="180" className="mission-input mt-1 h-11 w-full px-3" value={draft.title} onChange={(e)=>setDraft({...draft,title:e.target.value})}/></label><label className="text-sm">Tipo<select className="mission-input mt-1 h-11 w-full px-3" value={draft.event_type} onChange={(e)=>setDraft({...draft,event_type:e.target.value})}><option value="work">Evento da Obra</option><option value="pastoral_meeting">Reunião pastoral</option><option value="other">Outro</option></select></label><label className="text-sm">Data<input type="date" required className="mission-input mt-1 h-11 w-full px-3" value={draft.event_date} onChange={(e)=>setDraft({...draft,event_date:e.target.value})}/></label><label className="text-sm">Visibilidade<select className="mission-input mt-1 h-11 w-full px-3" value={draft.visibility} onChange={(e)=>setDraft({...draft,visibility:e.target.value})}><option value="community">Toda a Obra</option><option value="pastoral">Pastoral autorizada</option><option value="private">Privado e participantes</option></select></label><label className="text-sm">Serviço relacionado<select className="mission-input mt-1 h-11 w-full px-3" value={draft.ministry_id} onChange={(e)=>setDraft({...draft,ministry_id:e.target.value})}><option value="">Evento geral</option>{ministries.map(service=><option key={service.id} value={service.id}>{service.name}</option>)}</select></label><label className="text-sm">Grupo relacionado<select className="mission-input mt-1 h-11 w-full px-3" value={draft.group_id} onChange={(e)=>setDraft({...draft,group_id:e.target.value})}><option value="">Nenhum grupo</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></label><label className="text-sm">Início<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={draft.start_time} onChange={(e)=>setDraft({...draft,start_time:e.target.value})}/></label><label className="text-sm">Término<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={draft.end_time} onChange={(e)=>setDraft({...draft,end_time:e.target.value})}/></label><label className="text-sm">Local<input maxLength="240" className="mission-input mt-1 h-11 w-full px-3" value={draft.location} onChange={(e)=>setDraft({...draft,location:e.target.value})}/></label><label className="text-sm sm:col-span-2">Descrição<textarea maxLength="4000" className="mission-input mt-1 min-h-20 w-full px-3 py-2" value={draft.description} onChange={(e)=>setDraft({...draft,description:e.target.value})}/></label><label className="text-sm sm:col-span-2">Participantes<select multiple className="mission-input mt-1 min-h-24 w-full px-3 py-2" value={draft.participant_ids} onChange={(e)=>setDraft({...draft,participant_ids:[...e.target.selectedOptions].map((option)=>option.value)})}>{people.map((person)=><option key={person.id} value={person.id}>{person.preferred_name||person.full_name}</option>)}</select></label><label className="text-sm">Repetir a cada (semanas)<input type="number" min="0" max="52" className="mission-input mt-1 h-11 w-full px-3" value={draft.recurrence_interval} onChange={(e)=>setDraft({...draft,recurrence_interval:Number(e.target.value)})}/></label>{draft.recurrence_interval>0&&<label className="text-sm">Repetir até<input type="date" className="mission-input mt-1 h-11 w-full px-3" value={draft.recurrence_until} onChange={(e)=>setDraft({...draft,recurrence_until:e.target.value})}/></label>}<button className="mission-btn mission-btn-primary min-h-11 px-4 sm:col-span-2">Salvar evento</button></form>}

    {view==='personal'&&canCreatePersonal&&<form onSubmit={createPersonalEvent} className="grid gap-3 sm:grid-cols-2"><h3 className="font-display text-lg font-semibold sm:col-span-2">Organizar compromisso pessoal</h3><label className="text-sm sm:col-span-2">Título<input required maxLength="180" className="mission-input mt-1 h-11 w-full px-3" value={personalDraft.title} onChange={event=>setPersonalDraft({...personalDraft,title:event.target.value})}/></label><label className="text-sm">Data<input required type="date" className="mission-input mt-1 h-11 w-full px-3" value={personalDraft.event_date} onChange={event=>setPersonalDraft({...personalDraft,event_date:event.target.value})}/></label><label className="text-sm">Local<input maxLength="240" className="mission-input mt-1 h-11 w-full px-3" value={personalDraft.location} onChange={event=>setPersonalDraft({...personalDraft,location:event.target.value})}/></label><label className="text-sm">Início<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={personalDraft.start_time} onChange={event=>setPersonalDraft({...personalDraft,start_time:event.target.value})}/></label><label className="text-sm">Término<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={personalDraft.end_time} onChange={event=>setPersonalDraft({...personalDraft,end_time:event.target.value})}/></label><label className="text-sm sm:col-span-2">Descrição (privada)<textarea maxLength="4000" className="mission-input mt-1 min-h-20 w-full px-3 py-2" value={personalDraft.description} onChange={event=>setPersonalDraft({...personalDraft,description:event.target.value})}/></label><label className="text-sm">Repetir a cada (semanas)<input type="number" min="0" max="52" className="mission-input mt-1 h-11 w-full px-3" value={personalDraft.recurrence_interval} onChange={event=>setPersonalDraft({...personalDraft,recurrence_interval:Number(event.target.value)})}/></label>{personalDraft.recurrence_interval>0&&<label className="text-sm">Repetir até<input type="date" className="mission-input mt-1 h-11 w-full px-3" value={personalDraft.recurrence_until} onChange={event=>setPersonalDraft({...personalDraft,recurrence_until:event.target.value})}/></label>}<button className="mission-btn mission-btn-primary min-h-11 px-4 sm:col-span-2">Salvar compromisso</button></form>}

    {view === 'group' && groupManage && <form onSubmit={createSchedule} className="grid gap-3 rounded-2xl border border-line p-4 dark:border-shalom-gold/20 sm:grid-cols-2"><h3 className="font-display text-lg font-semibold sm:col-span-2">Recorrencia de grupo de oração</h3><label className="text-sm sm:col-span-2">Grupo<select required className="mission-input mt-1 h-11 w-full px-3" value={schedule.group_id} onChange={(e)=>setSchedule({...schedule,group_id:e.target.value})}><option value="">Selecionar grupo</option>{groups.filter((g)=>g.active).map((g)=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label className="text-sm">Dia da semana<select className="mission-input mt-1 h-11 w-full px-3" value={schedule.day_of_week} onChange={(e)=>setSchedule({...schedule,day_of_week:Number(e.target.value)})}>{['Domingo','Segunda','Terca','Quarta','Quinta','Sexta','Sabado'].map((day,i)=><option key={day} value={i}>{day}</option>)}</select></label><label className="text-sm">Frequencia (semanas)<input type="number" min="1" max="52" className="mission-input mt-1 h-11 w-full px-3" value={schedule.interval_weeks} onChange={(e)=>setSchedule({...schedule,interval_weeks:Number(e.target.value)})}/></label><label className="text-sm">Início<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={schedule.start_time} onChange={(e)=>setSchedule({...schedule,start_time:e.target.value})}/></label><label className="text-sm">Termino<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={schedule.end_time} onChange={(e)=>setSchedule({...schedule,end_time:e.target.value})}/></label><label className="text-sm">Local<input className="mission-input mt-1 h-11 w-full px-3" value={schedule.location} onChange={(e)=>setSchedule({...schedule,location:e.target.value})}/></label><label className="text-sm">Data de início<input type="date" className="mission-input mt-1 h-11 w-full px-3" value={schedule.starts_on} onChange={(e)=>setSchedule({...schedule,starts_on:e.target.value})}/></label><label className="text-sm">Data de encerramento<input type="date" className="mission-input mt-1 h-11 w-full px-3" value={schedule.ends_on} onChange={(e)=>setSchedule({...schedule,ends_on:e.target.value})}/></label><button className="mission-btn mission-btn-primary min-h-11 px-4">Salvar recorrencia</button></form>}

    {view === 'calendar' && <><CalendarSyncPanel/><CalendarPeriodControls cursor={cursor} mode={mode} setMode={(nextMode)=>{setMode(nextMode);setSelectedCalendarDate(null)}} range={range} shiftCursor={(direction)=>{setSelectedCalendarDate(null);setCursor(shift(cursor,mode==='month'?direction*28:mode==='week'?direction*7:direction))}}/>{mode==='month'&&<MonthCalendar cursor={cursor} items={items} onSelect={openEvent} selectedDate={selectedCalendarDate} onSelectDate={(date)=>setSelectedCalendarDate((current)=>current===date?null:date)}/>}{selectedCalendarDate&&mode==='month'&&<div className="flex items-center justify-between gap-3 border-b border-line/70 py-2 dark:border-shalom-gold/10"><span className="mission-muted text-xs">Agenda de {formatDate(selectedCalendarDate)}</span><button type="button" className="min-h-10 text-xs font-semibold text-shalom-blue dark:text-shalom-gold" onClick={()=>setSelectedCalendarDate(null)}>Ver o mes todo</button></div>}<div className="divide-y divide-line/80 dark:divide-shalom-gold/10">{(selectedCalendarDate&&mode==='month'?items.filter((item)=>item.occurrence_date===selectedCalendarDate):items).map((item)=><button key={`${item.id}-${item.occurrence_date}`} type="button" onClick={()=>openEvent(item)} className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2 text-left"><time className="w-24 shrink-0 text-sm font-semibold">{formatDate(item.occurrence_date)}{item.start_time?` · ${item.start_time}`:''}</time><span className={`rounded-full px-2 py-1 text-xs ${eventStyles[item.event_type]||eventStyles.other}`}>{labels[item.event_type] || labels.other}</span><span className="min-w-0 flex-1 text-sm">{item.title}</span><span className="mission-muted w-full pl-24 text-xs">{item.service_name||item.group_name?`${item.service_name||item.group_name} · `:''}{item.location||''}</span></button>)}{(selectedCalendarDate&&mode==='month'?items.filter((item)=>item.occurrence_date===selectedCalendarDate):items).length===0&&<p className="mission-muted py-8 text-center text-sm">Nenhum compromisso visível neste período.</p>}</div>{event&&<div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-end bg-black/50 p-0 sm:place-items-center sm:p-4" onClick={()=>setEvent(null)}><div className="mission-panel grid max-h-[90dvh] w-full max-w-lg gap-3 overflow-y-auto rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-5" onClick={(e)=>e.stopPropagation()}><h3 className="font-display text-xl font-semibold">{event.title}</h3><p>{formatDate(event.occurrence_date)} · {labels[event.event_type]||labels.other}</p>{event.start_time&&<p>{event.start_time}{event.end_time?`–${event.end_time}`:''}</p>}{event.location&&<p>{event.location}</p>}{event.description&&<p>{event.description}</p>}{(canManage||(canCreatePersonal&&event.visibility==='private'&&Number(event.responsible_user_id)===Number(user.id)))&&event.event_type!=='pastoral_appointment'&&<form onSubmit={saveOccurrence} className="grid gap-2"><label className="text-sm">Título<input className="mission-input mt-1 h-11 w-full px-3" value={eventDraft.title||''} onChange={(e)=>setEventDraft({...eventDraft,title:e.target.value})}/></label><label className="text-sm">Início<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={eventDraft.start_time||''} onChange={(e)=>setEventDraft({...eventDraft,start_time:e.target.value})}/></label><label className="text-sm">Término<input type="time" className="mission-input mt-1 h-11 w-full px-3" value={eventDraft.end_time||''} onChange={(e)=>setEventDraft({...eventDraft,end_time:e.target.value})}/></label><label className="text-sm">Local<input className="mission-input mt-1 h-11 w-full px-3" value={eventDraft.location||''} onChange={(e)=>setEventDraft({...eventDraft,location:e.target.value})}/></label><label className="text-sm">Descrição<textarea className="mission-input mt-1 min-h-16 w-full px-3 py-2" value={eventDraft.description||''} onChange={(e)=>setEventDraft({...eventDraft,description:e.target.value})}/></label><label className="text-sm">Nova data<input type="date" className="mission-input mt-1 h-11 w-full px-3" value={eventDraft.moved_to_date||''} onChange={(e)=>setEventDraft({...eventDraft,moved_to_date:e.target.value})}/></label><label className="text-sm">Situação<select className="mission-input mt-1 h-11 w-full px-3" value={eventDraft.status||'scheduled'} onChange={(e)=>setEventDraft({...eventDraft,status:e.target.value})}><option value="scheduled">Agendado</option><option value="completed">Realizado</option><option value="cancelled">Cancelado</option></select></label><button className="mission-btn mission-btn-primary min-h-11 px-3">Salvar apenas está data</button></form>}{(canManage||(canCreatePersonal&&event.visibility==='private'&&Number(event.responsible_user_id)===Number(user.id)))&&event.event_type!=='pastoral_appointment'&&<button className="mission-btn min-h-11 px-3" onClick={()=>cancelOne(event)}>Cancelar está data</button>}<button className="mission-btn min-h-11 px-3" onClick={()=>setEvent(null)}>Fechar</button></div></div>}</>}

  </div>

}



