import { useEffect, useMemo, useState } from 'react'
import { Copy, Download, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react'
import { api } from '../services/api'
import { formatDateTime } from '../utils/formatters'

const fieldClass = 'mission-input min-h-11 w-full px-3'

export function CalendarSyncPanel() {
  const [preferences, setPreferences] = useState(null)
  const [categories, setCategories] = useState({})
  const [feedUrl, setFeedUrl] = useState('')
  const [period, setPeriod] = useState('30d')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    api.calendarFeedPreferences()
      .then((value) => {
        if (!active) return
        const normalized = { ...value, categories: value.categories || {}, available_categories: value.available_categories || [] }
        setPreferences(normalized)
        setCategories(normalized.categories)
      })
      .catch((error) => { if (active) setMessage(error.message) })
    return () => { active = false }
  }, [])

  const selectedCategories = useMemo(
    () => Object.entries(categories).filter(([, selected]) => selected).map(([id]) => id),
    [categories]
  )

  async function saveSelection() {
    setBusy(true)
    setMessage('')
    try {
      const result = await api.saveCalendarFeedPreferences(categories)
      setPreferences(result)
      if (result.feed_url) setFeedUrl(result.feed_url)
      setMessage(result.feed_url ? 'Feed criado. Copie o endereço para assinar no seu aplicativo.' : 'Categorias atualizadas.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function rotateAddress() {
    setBusy(true)
    setMessage('')
    try {
      const result = await api.rotateCalendarFeedToken()
      setPreferences(result)
      setCategories(result.categories)
      setFeedUrl(result.feed_url)
      setMessage('Novo endereço gerado. O endereço anterior foi revogado.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function revokeAddress() {
    setBusy(true)
    setMessage('')
    try {
      await api.revokeCalendarFeed()
      setFeedUrl('')
      setPreferences((current) => ({ ...current, active: false, revoked: true }))
      setMessage('Assinatura revogada. O endereço antigo não permite mais acesso.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(feedUrl)
      setMessage('Endereço copiado.')
    } catch {
      setMessage('Não foi possível copiar automaticamente. Selecione e copie o endereço exibido.')
    }
  }

  async function downloadExport() {
    setBusy(true)
    setMessage('')
    try {
      await api.downloadCalendarExport(period, selectedCategories)
      setMessage('Arquivo ICS baixado. Está exportação é pontual e não sincroniza alterações futuras.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <details className="border-b border-line/80 pb-4 dark:border-shalom-gold/10">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold">
      <RefreshCw size={17} aria-hidden="true" /> Sincronizar calendário
    </summary>
    <div className="grid gap-4 pt-2">
      <p className="mission-muted text-sm">Assine um calendário que acompanha as alterações ou baixe um arquivo ICS. O aplicativo externo define a frequência de atualização.</p>

      {preferences ? <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">Categorias incluídas</legend>
        {preferences.available_categories.filter((item) => item.available).map((item) => (
          <label key={item.id} className="flex min-h-10 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-shalom-blue"
              checked={Boolean(categories[item.id])}
              onChange={(event) => setCategories((current) => ({ ...current, [item.id]: event.target.checked }))}
            />
            {item.label}
          </label>
        ))}
      </fieldset> : <p className="mission-muted text-sm">Carregando categorias disponíveis…</p>}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="mission-btn mission-btn-primary min-h-11 px-4" disabled={!preferences || busy} onClick={saveSelection}>
          {preferences?.active ? 'Salvar categorias' : preferences?.configured ? 'Salvar categorias' : 'Salvar e gerar endereço'}
        </button>
        {preferences?.active ? <button type="button" className="mission-btn min-h-11 px-4" disabled={busy} onClick={rotateAddress}>Renovar endereço</button> : preferences?.configured ? <button type="button" className="mission-btn min-h-11 px-4" disabled={busy} onClick={rotateAddress}>Gerar novo endereço</button> : null}
        {preferences?.active ? <button type="button" className="mission-btn min-h-11 px-4 text-shalom-wine dark:text-rose-200" disabled={busy} onClick={revokeAddress}>Revogar</button> : null}
      </div>

      {preferences?.active ? <p className="mission-muted text-xs">Feed ativo{preferences.last_accessed_at ? ` · consultado em ${formatDateTime(preferences.last_accessed_at)}` : ''}. O endereço completo é exibido somente ao gerar ou renovar, pois funciona como uma credencial.</p> : null}

      {feedUrl ? <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor="calendar-feed-url">Endereço HTTPS do calendário</label>
        <div className="flex min-w-0 gap-2">
          <input id="calendar-feed-url" className={fieldClass} value={feedUrl} readOnly onFocus={(event) => event.target.select()} />
          <button type="button" className="mission-btn min-h-11 shrink-0 px-3" onClick={copyAddress} aria-label="Copiar endereço do calendário"><Copy size={17} /></button>
        </div>
        <p className="flex items-start gap-2 text-xs text-shalom-wine dark:text-rose-200"><ShieldCheck size={16} className="shrink-0" /> Trate este endereço como uma senha. Qualquer pessoa que o receber poderá consultar os eventos selecionados.</p>
      </div> : null}

      <div className="grid gap-3 border-t border-line/70 pt-3 dark:border-shalom-gold/10 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <h3 className="text-sm font-semibold">Assinar no Google Agenda</h3>
          <p className="mission-muted text-xs">No computador, abra o <a className="font-semibold text-shalom-blue underline dark:text-shalom-gold" href="https://calendar.google.com" target="_blank" rel="noreferrer">Google Agenda</a>, clique em “+” ao lado de “Outras agendas” e escolha “Do URL”. Cole o endereço HTTPS. Depois, a agenda também poderá aparecer no aplicativo móvel. A atualização pode demorar.</p>
          <h3 className="mt-2 text-sm font-semibold">Assinar no Apple Calendar</h3>
          <p className="mission-muted text-xs">No iPhone, abra Calendário → Calendários → Adicionar Calendário → Adicionar Calendário Assinado. Cole o endereço HTTPS e confirme. <a className="font-semibold text-shalom-blue underline dark:text-shalom-gold" href="https://support.apple.com/guide/iphone/use-multiple-calendars-iph3d1110d4" target="_blank" rel="noreferrer">Ver instruções da Apple <ExternalLink className="inline" size={12} /></a></p>
        </div>
        <div className="grid content-start gap-2">
          <h3 className="text-sm font-semibold">Outros aplicativos</h3>
          <p className="mission-muted text-xs">Use o mesmo endereço em qualquer aplicativo compatível com iCalendar (ICS). Se ele pedir uma assinatura, escolha a opção de calendário por URL.</p>
          <label className="mt-2 text-sm font-semibold" htmlFor="calendar-export-period">Exportação pontual</label>
          <div className="flex gap-2">
            <select id="calendar-export-period" className={fieldClass} value={period} onChange={(event) => setPeriod(event.target.value)}>
              <option value="30d">Próximos 30 dias</option>
              <option value="90d">Próximos 90 dias</option>
              <option value="12m">Próximos 12 meses</option>
              <option value="all">Todos os eventos disponíveis</option>
            </select>
            <button type="button" className="mission-btn min-h-11 shrink-0 px-3" disabled={busy || !preferences} onClick={downloadExport} aria-label="Baixar arquivo ICS"><Download size={17} /></button>
          </div>
          <p className="mission-muted text-xs">O arquivo baixado é uma cópia deste momento. Para receber alterações futuras, assine o endereço do feed.</p>
        </div>
      </div>
      {message ? <p role="status" className="border-l-2 border-shalom-orange px-3 py-2 text-sm">{message}</p> : null}
      {feedUrl ? <p className="sr-only"><ExternalLink aria-hidden="true" /> Endereço pronto para compartilhar com o aplicativo de calendário.</p> : null}
    </div>
  </details>
}
