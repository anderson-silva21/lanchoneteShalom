import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileImage, Plus } from 'lucide-react'
import { OrganizationBoard } from './OrganizationBoard'
import { BOARD_COLOR_SWATCHES, BOARD_ICON_OPTIONS } from './organizationBoardTheme'
import { OrganizationCanvas } from './OrganizationCanvas'
import { api } from '../services/api'
import { hasBrotherPermission } from './brothers/access'
import { captureElementPng, downloadDataUrl, downloadPdfFromPng, formatExportError } from '../utils/orgExport'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const fieldClass = 'mission-input min-h-11 w-full px-3'

function flattenUnits(nodes, acc = []) {
  for (const node of nodes || []) {
    if (node.type === 'unit') {
      acc.push(node)
      flattenUnits(node.children, acc)
    }
  }
  return acc
}

export function OrganizationExplorer({ user, people }) {
  const [tree, setTree] = useState(null)
  const [selected, setSelected] = useState(null)
  const [mode, setMode] = useState('board')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const boardRef = useRef(null)
  const [responsibleDraft, setResponsibleDraft] = useState({ brother_id: '', function_title: 'Coordenador', started_on: today(), is_primary: true })
  const [unitDraft, setUnitDraft] = useState({
    name: '', unit_type: 'Setor', parent_unit_id: '', board_accent: '#5b9bd5', board_icon: 'users', board_order: '', active: true
  })
  const [serviceDraft, setServiceDraft] = useState({
    name: '', organizational_unit_id: '', responsible_brother_id: '', active: true
  })
  const [settingsDraft, setSettingsDraft] = useState({ title_eyebrow: '', title_override: '', footer_text: '' })
  const canManageUnits = hasBrotherPermission(user, 'brothers:pastoral:manage')
  const canReadBrothers = hasBrotherPermission(user, 'brothers:read') || user?.role === 'admin' || user?.roles?.includes('admin')

  const load = useCallback(async () => {
    try {
      const next = await api.organizationTree()
      setTree(next)
      setSettingsDraft({
        title_eyebrow: next.board_settings?.title_eyebrow || '',
        title_override: next.board_settings?.title_override || '',
        footer_text: next.board_settings?.footer_text || ''
      })
      setSelected((current) => {
        if (!current) return null
        const units = flattenUnits(next.units || [])
        const foundUnit = units.find((unit) => unit.id === current.id)
        if (foundUnit) return foundUnit
        const services = [
          ...units.flatMap((unit) => unit.ministries || []),
          ...(next.unassigned_ministries || [])
        ]
        return services.find((service) => service.id === current.id) || null
      })
    } catch (error) {
      setMessage(error.message)
    }
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (mode === 'board') load()
  }, [mode, load])

  useEffect(() => {
    if (!selected) return
    if (selected.type === 'unit') {
      setUnitDraft({
        name: selected.name || '',
        unit_type: selected.unit_type || 'Setor',
        parent_unit_id: selected.parent_unit_id || '',
        board_accent: selected.board_accent || '#5b9bd5',
        board_icon: selected.board_icon || 'users',
        board_order: selected.board_order == null ? '' : String(selected.board_order),
        active: selected.active !== false
      })
    }
    if (selected.type === 'service') {
      setServiceDraft({
        name: selected.name || '',
        organizational_unit_id: selected.organizational_unit_id || '',
        responsible_brother_id: selected.responsible?.brother_id || '',
        active: selected.active !== false
      })
    }
  }, [selected])

  const unitOptions = useMemo(() => flattenUnits(tree?.units || []), [tree])
  const selectedPeople = useMemo(() => {
    if (!selected) return []
    if (selected.responsibles?.length) return selected.responsibles
    if (selected.responsible) return [selected.responsible]
    return []
  }, [selected])
  const coordinationParentId = useMemo(() => {
    if (!unitOptions.length) return ''
    const withChildren = unitOptions
      .map((unit) => ({ unit, childCount: (unit.children || []).filter((child) => child.type === 'unit').length }))
      .sort((left, right) => right.childCount - left.childCount || String(left.unit.name).localeCompare(String(right.unit.name), 'pt-BR'))
    return withChildren[0]?.unit.source_id || unitOptions[0].source_id
  }, [unitOptions])

  async function addResponsible(event) {
    event.preventDefault()
    if (!selected?.source_id || selected.type !== 'unit') return
    setBusy(true)
    setMessage('')
    try {
      await api.assignOrganizationResponsible(selected.source_id, {
        brother_id: Number(responsibleDraft.brother_id),
        function_title: responsibleDraft.function_title,
        started_on: responsibleDraft.started_on,
        is_primary: Boolean(responsibleDraft.is_primary)
      })
      setResponsibleDraft({ brother_id: '', function_title: 'Coordenador', started_on: today(), is_primary: true })
      await load()
      setMessage('Responsável associado à unidade.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function endResponsible(assignmentId) {
    const ended_on = window.prompt('Data de encerramento (AAAA-MM-DD)', today())
    if (!ended_on) return
    setBusy(true)
    try {
      await api.endOrganizationResponsible(assignmentId, ended_on)
      await load()
      setMessage('Responsabilidade encerrada.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function patchSelectedUnit(overrides = {}, successMessage = 'Unidade atualizada.') {
    if (!selected?.source_id || selected.type !== 'unit') return
    const nextDraft = { ...unitDraft, ...overrides }
    setUnitDraft(nextDraft)
    setBusy(true)
    setMessage('')
    try {
      await api.updateOrganizationUnit(selected.source_id, {
        name: nextDraft.name,
        unit_type: nextDraft.unit_type,
        parent_unit_id: nextDraft.parent_unit_id === '' ? null : Number(nextDraft.parent_unit_id),
        board_accent: nextDraft.board_accent || null,
        board_icon: nextDraft.board_icon || null,
        board_order: nextDraft.board_order === '' ? null : Number(nextDraft.board_order),
        active: Boolean(nextDraft.active),
        started_on: selected.started_on || today()
      })
      await load()
      setMessage(successMessage)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveSelectedUnit(event) {
    event.preventDefault()
    await patchSelectedUnit()
  }

  async function saveSelectedService(event) {
    event.preventDefault()
    if (!selected?.source_id || selected.type !== 'service') return
    setBusy(true)
    setMessage('')
    try {
      await api.updateOrganizationService(selected.source_id, {
        name: serviceDraft.name,
        organizational_unit_id: serviceDraft.organizational_unit_id ? Number(serviceDraft.organizational_unit_id) : null,
        responsible_brother_id: serviceDraft.responsible_brother_id ? Number(serviceDraft.responsible_brother_id) : null,
        active: Boolean(serviceDraft.active),
        responsibility_started_on: today()
      })
      await load()
      setMessage('Serviço atualizado.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function createSector() {
    if (!canManageUnits) return
    const name = window.prompt('Nome do novo setor')
    if (!name?.trim()) return
    setBusy(true)
    try {
      await api.createOrganizationUnit({
        name: name.trim(),
        unit_type: 'Setor',
        parent_unit_id: coordinationParentId || null,
        started_on: today(),
        active: true,
        board_accent: BOARD_COLOR_SWATCHES[unitOptions.length % BOARD_COLOR_SWATCHES.length],
        board_icon: BOARD_ICON_OPTIONS[unitOptions.length % BOARD_ICON_OPTIONS.length].key,
        board_order: unitOptions.length
      })
      await load()
      setMessage('Setor criado.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function createService() {
    if (!canManageUnits) return
    const parentId = selected?.type === 'unit'
      ? selected.source_id
      : (selected?.organizational_unit_id || coordinationParentId)
    const name = window.prompt('Nome do novo serviço')
    if (!name?.trim()) return
    setBusy(true)
    try {
      await api.createOrganizationService({
        name: name.trim(),
        organizational_unit_id: parentId ? Number(parentId) : null,
        responsibility_started_on: today(),
        active: true
      })
      await load()
      setMessage('Serviço criado.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function deactivateSelected() {
    if (!canManageUnits || !selected) return
    if (selected.type === 'unit') {
      if (!window.confirm(`Desativar a unidade "${selected.name}"?`)) return
      setBusy(true)
      try {
        await api.updateOrganizationUnit(selected.source_id, { active: false, name: selected.name, unit_type: selected.unit_type || 'Unidade', started_on: selected.started_on || today() })
        setSelected(null)
        await load()
        setMessage('Unidade desativada.')
      } catch (error) {
        setMessage(error.message)
      } finally {
        setBusy(false)
      }
      return
    }
    if (selected.type === 'service') {
      if (!window.confirm(`Desativar o serviço "${selected.name}"?`)) return
      setBusy(true)
      try {
        await api.updateOrganizationService(selected.source_id, { active: false, name: selected.name })
        setSelected(null)
        await load()
        setMessage('Serviço desativado.')
      } catch (error) {
        setMessage(error.message)
      } finally {
        setBusy(false)
      }
    }
  }

  async function saveSettings(event) {
    event.preventDefault()
    if (!canManageUnits) return
    setBusy(true)
    try {
      await api.saveOrganizationBoardSettings({
        title_eyebrow: settingsDraft.title_eyebrow || null,
        title_override: settingsDraft.title_override || null,
        footer_text: settingsDraft.footer_text || null
      })
      await load()
      setMessage('Aparência do organograma salva.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function captureBoardImage() {
    if (!boardRef.current) throw new Error('Organograma ainda não carregou.')
    setExporting(true)
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await new Promise((resolve) => setTimeout(resolve, 120))
    try {
      const node = boardRef.current
      const sectors = node.querySelector('[data-org-board-sectors]')
      const width = Math.max(node.scrollWidth, sectors?.scrollWidth || 0, node.offsetWidth || 0)
      const height = Math.max(node.scrollHeight, node.offsetHeight || 0)
      return await captureElementPng(node, {
        backgroundColor: '#0b2747',
        width,
        height,
        pixelRatio: 1.5
      })
    } catch (error) {
      throw new Error(`Não foi possível gerar a imagem: ${formatExportError(error)}`, { cause: error })
    } finally {
      setExporting(false)
    }
  }

  async function downloadPng() {
    setBusy(true)
    setMessage('')
    try {
      const dataUrl = await captureBoardImage()
      downloadDataUrl(`organograma-${today()}.png`, dataUrl)
      setMessage('PNG baixado.')
    } catch (error) {
      setMessage(formatExportError(error) || 'Não foi possível gerar o PNG.')
    } finally {
      setBusy(false)
    }
  }

  async function downloadPdf() {
    setBusy(true)
    setMessage('')
    try {
      const dataUrl = await captureBoardImage()
      await downloadPdfFromPng(`organograma-${today()}.pdf`, dataUrl)
      setMessage('PDF baixado.')
    } catch (error) {
      setMessage(formatExportError(error) || 'Não foi possível gerar o PDF.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="grid w-full min-w-0 max-w-full gap-3 overflow-x-hidden sm:gap-4" aria-label="Organograma institucional">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="mission-muted text-xs font-semibold uppercase tracking-wider">Gestão da Obra</p>
          <h2 className="font-display text-xl font-semibold sm:text-2xl">Organograma</h2>
          <p className="mission-muted text-sm">Edite estrutura e aparência na Visão Obra. Use a Edição livre para o canvas de ligações.</p>
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Modo do organograma">
          <button type="button" className={`mission-btn min-h-11 px-3 text-sm ${mode === 'board' ? 'mission-btn-primary' : ''}`} aria-pressed={mode === 'board'} onClick={() => setMode('board')}>
            Visão Obra
          </button>
          <button type="button" className={`mission-btn min-h-11 px-3 text-sm ${mode === 'canvas' ? 'mission-btn-primary' : ''}`} aria-pressed={mode === 'canvas'} onClick={() => setMode('canvas')}>
            Edição livre
          </button>
        </div>
      </header>

      {message && <p role="status" className="border-l-2 border-shalom-orange px-3 py-2 text-sm">{message}</p>}

      {mode === 'board' ? (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="grid min-w-0 gap-3">
            <div className="flex flex-wrap gap-2">
              <button type="button" data-testid="org-board-download-png" disabled={busy || !tree} className="mission-btn inline-flex min-h-11 items-center gap-2 px-3 text-sm" onClick={downloadPng}>
                <FileImage size={16} aria-hidden="true" /> Baixar PNG
              </button>
              <button type="button" data-testid="org-board-download-pdf" disabled={busy || !tree} className="mission-btn inline-flex min-h-11 items-center gap-2 px-3 text-sm" onClick={downloadPdf}>
                <Download size={16} aria-hidden="true" /> Baixar PDF
              </button>
              {canManageUnits && (
                <>
                  <button type="button" disabled={busy} className="mission-btn inline-flex min-h-11 items-center gap-2 px-3 text-sm" onClick={createSector}>
                    <Plus size={16} aria-hidden="true" /> Novo setor
                  </button>
                  <button type="button" disabled={busy} className="mission-btn inline-flex min-h-11 items-center gap-2 px-3 text-sm" onClick={createService}>
                    <Plus size={16} aria-hidden="true" /> Novo serviço
                  </button>
                </>
              )}
            </div>
            <OrganizationBoard ref={boardRef} tree={tree} selectedId={selected?.id || ''} onSelect={setSelected} exporting={exporting} />
          </div>

          <aside className="grid min-w-0 content-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            {canManageUnits && (
              <form className="grid gap-2 border-b border-slate-200 pb-3" onSubmit={saveSettings}>
                <h4 className="text-sm font-semibold">Aparência do organograma</h4>
                <label className="text-sm">Linha superior
                  <input className={fieldClass} value={settingsDraft.title_eyebrow} onChange={(event) => setSettingsDraft({ ...settingsDraft, title_eyebrow: event.target.value })} placeholder="Ex.: Comunidade Católica Shalom" />
                </label>
                <label className="text-sm">Título
                  <input className={fieldClass} value={settingsDraft.title_override} onChange={(event) => setSettingsDraft({ ...settingsDraft, title_override: event.target.value })} placeholder="Ex.: Difusão São José dos Campos" />
                </label>
                <label className="text-sm">Rodapé
                  <input className={fieldClass} value={settingsDraft.footer_text} onChange={(event) => setSettingsDraft({ ...settingsDraft, footer_text: event.target.value })} placeholder="Texto do rodapé" />
                </label>
                <button disabled={busy} className="mission-btn mission-btn-primary min-h-11 px-3">Salvar aparência</button>
              </form>
            )}

            {selected ? (
              <>
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">{selected.unit_type || selected.type}</p>
                  <h3 className="font-display text-lg font-semibold">{selected.name}</h3>
                  <p className="mt-1 text-sm text-slate-500">{selected.description || 'Sem descrição.'}</p>
                </div>

                {selectedPeople.length > 0 && (
                  <ul className="grid gap-2">
                    {selectedPeople.map((person) => (
                      <li key={person.id || person.brother_id} className="text-sm">
                        <strong>{person.preferred_name || person.full_name || person.name}</strong>
                        <span className="mission-muted block">{person.function_title || 'Responsável'}</span>
                        {canReadBrothers && person.brother_id && (
                          <a className="text-shalom-wine underline-offset-2 hover:underline" href={`/gestao-irmaos/${person.brother_id}`}>Abrir cadastro</a>
                        )}
                        {canManageUnits && person.id && selected.type === 'unit' && (
                          <button type="button" className="ml-2 text-xs text-shalom-wine" onClick={() => endResponsible(person.id)}>Encerrar</button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {canManageUnits && selected.type === 'unit' && (
                  <form className="grid gap-2 border-t border-slate-200 pt-3" onSubmit={saveSelectedUnit}>
                    <h4 className="text-sm font-semibold">Editar unidade / setor</h4>
                    <p className="text-xs text-slate-500">Toque no cabeçalho colorido do setor (ex.: Providência) para selecioná-lo. Cor e ícone salvam ao clicar.</p>
                    <label className="text-sm">Nome<input required className={fieldClass} value={unitDraft.name} onChange={(event) => setUnitDraft({ ...unitDraft, name: event.target.value })} /></label>
                    <label className="text-sm">Tipo<input required className={fieldClass} value={unitDraft.unit_type} onChange={(event) => setUnitDraft({ ...unitDraft, unit_type: event.target.value })} /></label>
                    <label className="text-sm">Unidade superior
                      <select className={fieldClass} value={unitDraft.parent_unit_id} onChange={(event) => setUnitDraft({ ...unitDraft, parent_unit_id: event.target.value })}>
                        <option value="">Raiz</option>
                        {unitOptions.filter((unit) => unit.source_id !== selected.source_id).map((unit) => (
                          <option key={unit.id} value={unit.source_id}>{unit.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">Ordem na Visão Obra
                      <input type="number" min="0" max="9999" className={fieldClass} value={unitDraft.board_order} onChange={(event) => setUnitDraft({ ...unitDraft, board_order: event.target.value })} />
                    </label>
                    <div>
                      <p className="mb-1 text-sm font-medium">Cor do setor</p>
                      <div className="flex flex-wrap gap-2">
                        {BOARD_COLOR_SWATCHES.map((color) => (
                          <button
                            key={color}
                            type="button"
                            disabled={busy}
                            aria-label={`Cor ${color}`}
                            className={`h-8 w-8 rounded-full border-2 ${unitDraft.board_accent === color ? 'border-slate-900' : 'border-slate-200'}`}
                            style={{ backgroundColor: color }}
                            onClick={() => patchSelectedUnit({ board_accent: color }, 'Cor do setor atualizada.')}
                          />
                        ))}
                      </div>
                      <input
                        className={`${fieldClass} mt-2`}
                        value={unitDraft.board_accent}
                        onChange={(event) => setUnitDraft({ ...unitDraft, board_accent: event.target.value })}
                        onBlur={() => {
                          if (/^#[0-9A-Fa-f]{6}$/.test(unitDraft.board_accent || '')) {
                            patchSelectedUnit({ board_accent: unitDraft.board_accent }, 'Cor do setor atualizada.')
                          }
                        }}
                        placeholder="#5b9bd5"
                      />
                    </div>
                    <div>
                      <p className="mb-1 text-sm font-medium">Ícone do setor</p>
                      <div className="grid grid-cols-5 gap-2">
                        {BOARD_ICON_OPTIONS.map(({ key, Icon, label }) => (
                          <button
                            key={key}
                            type="button"
                            disabled={busy}
                            title={label}
                            aria-label={label}
                            className={`grid h-10 place-items-center rounded-lg border ${unitDraft.board_icon === key ? 'border-sky-500 bg-sky-50' : 'border-slate-200'}`}
                            onClick={() => patchSelectedUnit({ board_icon: key }, 'Ícone do setor atualizado.')}
                          >
                            <Icon size={16} aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                    <button disabled={busy} className="mission-btn mission-btn-primary min-h-11 px-3">Salvar unidade</button>
                    <button type="button" disabled={busy} className="mission-btn min-h-11 px-3 text-shalom-wine" onClick={deactivateSelected}>Desativar unidade</button>
                  </form>
                )}

                {canManageUnits && selected.type === 'service' && (
                  <form className="grid gap-2 border-t border-slate-200 pt-3" onSubmit={saveSelectedService}>
                    <h4 className="text-sm font-semibold">Editar serviço</h4>
                    <label className="text-sm">Nome<input required className={fieldClass} value={serviceDraft.name} onChange={(event) => setServiceDraft({ ...serviceDraft, name: event.target.value })} /></label>
                    <label className="text-sm">Setor / unidade
                      <select className={fieldClass} value={serviceDraft.organizational_unit_id} onChange={(event) => setServiceDraft({ ...serviceDraft, organizational_unit_id: event.target.value })}>
                        <option value="">Sem unidade</option>
                        {unitOptions.map((unit) => <option key={unit.id} value={unit.source_id}>{unit.name}</option>)}
                      </select>
                    </label>
                    <label className="text-sm">Coordenador
                      <select className={fieldClass} value={serviceDraft.responsible_brother_id} onChange={(event) => setServiceDraft({ ...serviceDraft, responsible_brother_id: event.target.value })}>
                        <option value="">Sem coordenador</option>
                        {(people || []).map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}
                      </select>
                    </label>
                    <button disabled={busy} className="mission-btn mission-btn-primary min-h-11 px-3">Salvar serviço</button>
                    <button type="button" disabled={busy} className="mission-btn min-h-11 px-3 text-shalom-wine" onClick={deactivateSelected}>Desativar serviço</button>
                  </form>
                )}

                {canManageUnits && selected.type === 'unit' && selected.source_id && (
                  <form className="grid gap-2 border-t border-slate-200 pt-3" onSubmit={addResponsible}>
                    <h4 className="text-sm font-semibold">Associar responsável</h4>
                    <select required className={fieldClass} value={responsibleDraft.brother_id} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, brother_id: event.target.value })}>
                      <option value="">Selecionar irmão</option>
                      {(people || []).map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}
                    </select>
                    <input required className={fieldClass} value={responsibleDraft.function_title} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, function_title: event.target.value })} placeholder="Função" />
                    <input required type="date" className={fieldClass} value={responsibleDraft.started_on} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, started_on: event.target.value })} />
                    <label className="flex min-h-9 items-center gap-2 text-sm">
                      <input type="checkbox" checked={responsibleDraft.is_primary} onChange={(event) => setResponsibleDraft({ ...responsibleDraft, is_primary: event.target.checked })} />
                      Responsabilidade principal
                    </label>
                    <button disabled={busy} className="mission-btn mission-btn-primary min-h-11 px-3">Associar</button>
                  </form>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">Toque no cabeçalho colorido de um setor (ex.: Providência) para mudar cor e ícone. Toque em um cartão para editar serviço ou responsáveis.</p>
            )}
          </aside>
        </div>
      ) : (
        <OrganizationCanvas user={user} people={people} onMessage={setMessage} />
      )}
    </section>
  )
}
