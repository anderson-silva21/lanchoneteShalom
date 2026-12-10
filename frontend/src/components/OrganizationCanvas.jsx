import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  Handle,
  Position,
  MarkerType,
  getNodesBounds,
  getViewportForBounds,
  useEdgesState,
  useNodesState,
  useReactFlow
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { toPng } from 'html-to-image'
import { Download, FileImage, Link2, Square, Trash2, UserRound, BriefcaseBusiness, LayoutGrid } from 'lucide-react'
import { api, fetchProtectedImage } from '../services/api'
import { downloadDataUrl, downloadPdfFromPng, formatExportError } from '../utils/orgExport'

const FIELD = 'mission-input min-h-11 w-full px-3'
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

function normalizeName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim()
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

function PersonAvatar({ person, size = 'md' }) {
  const name = person?.person_name || person?.title || person?.full_name || person?.name || '?'
  const [source, setSource] = useState('')
  const sizeClass = size === 'sm' ? 'h-10 w-10 text-xs' : 'h-14 w-14 text-sm'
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
    <span className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white shadow ${sizeClass}`} style={{ backgroundColor: colorFor(name), color: '#fff' }} aria-hidden="true">
      {source
        ? <img src={source} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" onError={(event) => { URL.revokeObjectURL(event.currentTarget.src); setSource('') }} />
        : <span className="font-semibold tracking-wide">{initialsFor(name)}</span>}
    </span>
  )
}

function BalloonNode({ data, selected }) {
  const showPhoto = Boolean(data.photo_url || data.person_name || data.kind === 'person' || data.kind === 'unit')
  return (
    <article
      data-testid={`org-chart-node-${data.chartId}`}
      title={`${data.title || ''}${data.subtitle ? ` — ${data.subtitle}` : ''}`}
      className={`relative w-[240px] rounded-xl border bg-white px-3 pb-3 pt-10 text-center shadow-md transition ${selected ? 'border-sky-500 ring-2 ring-sky-200' : 'border-slate-300'}`}
    >
      {showPhoto && (
        <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2">
          <PersonAvatar person={data} />
        </div>
      )}
      <Handle type="target" position={Position.Top} className="!h-2.5 !w-2.5 !border-2 !border-white !bg-slate-500" />
      <Handle type="source" position={Position.Bottom} className="!h-2.5 !w-2.5 !border-2 !border-white !bg-slate-500" />
      <h3 className="break-words font-display text-sm font-semibold leading-snug text-slate-900">{data.title || 'Sem título'}</h3>
      <p className="mt-1 break-words text-xs leading-snug text-slate-500">{data.person_name ? `${data.person_name}${data.subtitle ? ` · ${data.subtitle}` : ''}` : (data.subtitle || (data.kind === 'unit' ? 'Unidade' : data.kind === 'service' ? 'Serviço' : 'Balão'))}</p>
    </article>
  )
}

const nodeTypes = { balloon: BalloonNode }

function toFlowNodes(chartNodes, selectedId) {
  return (chartNodes || []).map((node) => ({
    id: String(node.id),
    type: 'balloon',
    position: { x: Number(node.pos_x) || 0, y: Number(node.pos_y) || 0 },
    selected: String(node.id) === String(selectedId),
    data: {
      ...node,
      chartId: node.id,
      label: node.title
    },
    style: { width: 240, height: 'auto' }
  }))
}

function toFlowEdges(chartEdges) {
  return (chartEdges || []).map((edge) => {
    const hierarchical = edge.kind === 'hierarchy'
    return {
      id: String(edge.id),
      source: String(edge.source_node_id),
      target: String(edge.target_node_id),
      type: 'smoothstep',
      animated: false,
      label: undefined,
      pathOptions: { offset: 28, border: 24 },
      style: hierarchical
        ? { stroke: '#94a3b8', strokeWidth: 1.5 }
        : { stroke: '#dc2626', strokeWidth: 1.5, strokeDasharray: '7 5' },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: hierarchical ? '#94a3b8' : '#dc2626' },
      data: { kind: edge.kind, chartId: edge.id },
      interactionWidth: 28
    }
  })
}

function CanvasInner({ people, canEdit, onMessage }) {
  const [chart, setChart] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [connectorKind, setConnectorKind] = useState('hierarchy')
  const [assignDraft, setAssignDraft] = useState({ brother_id: '', unit_id: '', ministry_id: '', subtitle: '', title: '' })
  const [busy, setBusy] = useState(false)
  const saveTimer = useRef(null)
  const canvasWrapRef = useRef(null)
  const { fitView, getNodes } = useReactFlow()
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])
  const [exporting, setExporting] = useState(false)

  const selected = useMemo(() => (chart?.nodes || []).find((node) => String(node.id) === String(selectedId)) || null, [chart, selectedId])
  const unitOptions = useMemo(() => (chart?.nodes || []).filter((node) => node.kind === 'unit' && node.unit_id), [chart])

  const applyChart = useCallback((next) => {
    setChart(next)
    setNodes(toFlowNodes(next.nodes, selectedId))
    setEdges(toFlowEdges(next.edges))
    requestAnimationFrame(() => fitView({ padding: 0.22, duration: 350, maxZoom: 0.9, minZoom: 0.2 }))
  }, [fitView, selectedId, setEdges, setNodes])

  const load = useCallback(async () => {
    const next = await api.organizationChart()
    applyChart(next)
    return next
  }, [applyChart])

  useEffect(() => {
    load().catch((error) => onMessage(error.message))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!chart) return
    setNodes(toFlowNodes(chart.nodes, selectedId))
    setEdges(toFlowEdges(chart.edges))
  }, [chart, selectedId, setEdges, setNodes])

  async function rebuildLayout() {
    if (!canEdit) return
    setBusy(true)
    try {
      const next = await api.rebuildOrganizationChart()
      applyChart(next)
      onMessage('Layout reorganizado com espaçamento automático.')
    } catch (error) {
      onMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  const persistPositions = useCallback((nextNodes) => {
    if (!canEdit) return
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      try {
        const saved = await api.saveOrganizationChartPositions({
          nodes: nextNodes.map((node) => ({
            id: Number(node.id),
            pos_x: node.position.x,
            pos_y: node.position.y,
            width: node.width || 240,
            height: 140
          }))
        })
        setChart(saved)
      } catch (error) {
        onMessage(error.message)
      }
    }, 450)
  }, [canEdit, onMessage])

  const onNodeDragStop = useCallback((_event, _node, nextNodes) => {
    persistPositions(nextNodes)
  }, [persistPositions])

  const onConnect = useCallback(async (connection) => {
    if (!canEdit || !connection.source || !connection.target) return
    setBusy(true)
    try {
      await api.createOrganizationChartEdge({
        kind: connectorKind,
        source_node_id: Number(connection.source),
        target_node_id: Number(connection.target)
      })
      await load()
      onMessage(connectorKind === 'hierarchy' ? 'Vínculo hierárquico aplicado à estrutura real.' : 'Vínculo funcional adicionado.')
    } catch (error) {
      onMessage(error.message)
    } finally {
      setBusy(false)
    }
  }, [canEdit, connectorKind, load, onMessage])

  async function addBalloon(kind) {
    if (!canEdit) return
    setBusy(true)
    try {
      const created = await api.createOrganizationChartNode({
        kind,
        title: kind === 'unit' ? 'Nova unidade' : kind === 'service' ? 'Novo serviço' : kind === 'person' ? 'Pessoa' : 'Rótulo',
        subtitle: kind === 'unit' ? 'Unidade' : kind === 'service' ? 'Serviço' : kind === 'person' ? 'Irmão' : '',
        unit_type: kind === 'unit' ? 'Unidade' : undefined,
        pos_x: 120 + Math.random() * 160,
        pos_y: 80 + Math.random() * 120
      })
      await load()
      setSelectedId(String(created.id))
      onMessage('Balão adicionado ao organograma.')
    } catch (error) {
      onMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function assignSelection(event) {
    event.preventDefault()
    if (!selected || !canEdit) return
    setBusy(true)
    try {
      const payload = {
        title: assignDraft.title || undefined,
        subtitle: assignDraft.subtitle || undefined,
        is_primary: true,
        started_on: today()
      }
      if (selected.kind === 'service') {
        payload.brother_id = assignDraft.brother_id ? Number(assignDraft.brother_id) : null
        payload.unit_id = assignDraft.unit_id ? Number(assignDraft.unit_id) : null
      } else {
        if (assignDraft.brother_id) payload.brother_id = Number(assignDraft.brother_id)
        if (assignDraft.unit_id) payload.unit_id = Number(assignDraft.unit_id)
        if (assignDraft.ministry_id) payload.ministry_id = Number(assignDraft.ministry_id)
      }
      await api.updateOrganizationChartNode(selected.id, payload)
      await load()
      onMessage(selected.kind === 'service' ? 'Coordenador do serviço atualizado.' : 'Balão atualizado.')
    } catch (error) {
      onMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveServiceCoordinator(brotherId, unitId = assignDraft.unit_id) {
    if (!selected || selected.kind !== 'service' || !canEdit) return
    setBusy(true)
    try {
      await api.updateOrganizationChartNode(selected.id, {
        brother_id: brotherId ? Number(brotherId) : null,
        unit_id: unitId ? Number(unitId) : null,
        title: assignDraft.title || selected.title,
        started_on: today()
      })
      setAssignDraft((current) => ({ ...current, brother_id: brotherId || '', unit_id: unitId || '' }))
      await load()
      onMessage(brotherId ? 'Coordenador definido.' : 'Coordenador removido.')
    } catch (error) {
      onMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeSelected() {
    if (!selected || !canEdit) return
    if (!window.confirm('Remover este balão do organograma? A hierarquia real só muda se você apagar uma ligação hierárquica.')) return
    setBusy(true)
    try {
      await api.deleteOrganizationChartNode(selected.id)
      setSelectedId('')
      await load()
      onMessage('Balão removido do canvas.')
    } catch (error) {
      onMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeEdge(edgeId) {
    if (!canEdit) return
    setBusy(true)
    try {
      await api.deleteOrganizationChartEdge(edgeId)
      await load()
      onMessage('Ligação removida.')
    } catch (error) {
      onMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!selected) return
    setAssignDraft({
      brother_id: selected.brother_id || '',
      unit_id: selected.unit_id || selected.organizational_unit_id || '',
      ministry_id: selected.ministry_id || '',
      title: selected.title || '',
      subtitle: selected.subtitle || ''
    })
  }, [selected])

  async function captureCanvasImage() {
    const currentNodes = getNodes()
    if (!currentNodes.length) throw new Error('Não há balões no organograma para baixar.')
    const wrap = canvasWrapRef.current
    const viewportEl = wrap?.querySelector('.react-flow__viewport')
    const flowEl = wrap?.querySelector('.react-flow')
    if (!viewportEl || !flowEl) throw new Error('Canvas do organograma ainda não carregou.')

    setExporting(true)
    setSelectedId('')
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await new Promise((resolve) => setTimeout(resolve, 150))

    const transparentPixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const exportFilter = (node) => {
      if (!(node instanceof Element)) return true
      if (node.classList?.contains('react-flow__controls')) return false
      if (node.classList?.contains('react-flow__minimap')) return false
      if (node.classList?.contains('react-flow__panel')) return false
      if (node.classList?.contains('react-flow__attribution')) return false
      if (node.classList?.contains('react-flow__background')) return false
      return true
    }

    const originalGetPropertyValue = CSSStyleDeclaration.prototype.getPropertyValue
    CSSStyleDeclaration.prototype.getPropertyValue = function patchedGetPropertyValue(prop) {
      return originalGetPropertyValue.call(this, prop) ?? ''
    }

    try {
      const bounds = getNodesBounds(currentNodes)
      const width = Math.min(Math.ceil(Math.max(bounds.width + 160, 900)), 3600)
      const height = Math.min(Math.ceil(Math.max(bounds.height + 160, 600)), 3600)
      const viewport = getViewportForBounds(bounds, width, height, 0.35, 1.2, 0.1)

      const runCapture = (element, options) => toPng(element, {
        cacheBust: true,
        pixelRatio: 1.5,
        backgroundColor: '#f7f9fb',
        skipFonts: true,
        imagePlaceholder: transparentPixel,
        filter: exportFilter,
        ...options
      })

      let dataUrl = ''
      try {
        dataUrl = await runCapture(viewportEl, {
          width,
          height,
          style: {
            width: `${width}px`,
            height: `${height}px`,
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
            transformOrigin: '0 0'
          }
        })
      } catch (primaryError) {
        fitView({ padding: 0.2, duration: 0, maxZoom: 0.85 })
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await new Promise((resolve) => setTimeout(resolve, 120))
        try {
          dataUrl = await runCapture(flowEl, {
            width: flowEl.clientWidth || 1200,
            height: flowEl.clientHeight || 800
          })
        } catch (fallbackError) {
          throw new Error(
            `${formatExportError(primaryError)} | fallback: ${formatExportError(fallbackError)}`,
            { cause: fallbackError }
          )
        }
      }

      if (!dataUrl || dataUrl === 'data:,') throw new Error('A exportação retornou uma imagem vazia.')
      return dataUrl
    } catch (error) {
      throw new Error(`Não foi possível gerar a imagem do canvas: ${formatExportError(error)}`, { cause: error })
    } finally {
      CSSStyleDeclaration.prototype.getPropertyValue = originalGetPropertyValue
      setExporting(false)
    }
  }

  async function downloadPng() {
    setBusy(true)
    try {
      const dataUrl = await captureCanvasImage()
      downloadDataUrl(`organograma-edicao-livre-${today()}.png`, dataUrl)
      onMessage('PNG da edição livre baixado.')
    } catch (error) {
      onMessage(formatExportError(error) || 'Não foi possível gerar o PNG.')
    } finally {
      setBusy(false)
    }
  }

  async function downloadPdf() {
    setBusy(true)
    try {
      const dataUrl = await captureCanvasImage()
      await downloadPdfFromPng(`organograma-edicao-livre-${today()}.pdf`, dataUrl)
      onMessage('PDF da edição livre baixado.')
    } catch (error) {
      onMessage(formatExportError(error) || 'Não foi possível gerar o PDF.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-w-0 max-w-full gap-3 overflow-x-hidden lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-4">
      <div className="grid min-w-0 gap-2 rounded-xl border border-slate-200 bg-white p-3 lg:col-span-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" data-testid="org-canvas-download-png" disabled={busy || !nodes.length} className="mission-btn inline-flex min-h-11 items-center gap-2 px-3 text-sm" onClick={downloadPng}>
            <FileImage size={16} aria-hidden="true" /> Baixar PNG
          </button>
          <button type="button" data-testid="org-canvas-download-pdf" disabled={busy || !nodes.length} className="mission-btn inline-flex min-h-11 items-center gap-2 px-3 text-sm" onClick={downloadPdf}>
            <Download size={16} aria-hidden="true" /> Baixar PDF
          </button>
          {canEdit && (
            <button type="button" disabled={busy} className="mission-btn inline-flex min-h-11 items-center gap-2 px-3 text-sm" onClick={rebuildLayout}>
              <LayoutGrid size={16} aria-hidden="true" /> Reorganizar
            </button>
          )}
        </div>
        {canEdit && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" disabled={busy} className="mission-btn flex min-h-11 flex-col items-center justify-center gap-1 px-2 text-xs sm:flex-row sm:gap-2 sm:text-sm" onClick={() => addBalloon('unit')}>
                <Square size={16} aria-hidden="true" /> Unidade
              </button>
              <button type="button" disabled={busy} className="mission-btn flex min-h-11 flex-col items-center justify-center gap-1 px-2 text-xs sm:flex-row sm:gap-2 sm:text-sm" onClick={() => addBalloon('person')}>
                <UserRound size={16} aria-hidden="true" /> Pessoa
              </button>
              <button type="button" disabled={busy} className="mission-btn flex min-h-11 flex-col items-center justify-center gap-1 px-2 text-xs sm:flex-row sm:gap-2 sm:text-sm" onClick={() => addBalloon('service')}>
                <BriefcaseBusiness size={16} aria-hidden="true" /> Serviço
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de ligação">
              <button
                type="button"
                className={`mission-btn flex min-h-11 items-center justify-center gap-2 px-3 text-sm ${connectorKind === 'hierarchy' ? 'mission-btn-primary' : ''}`}
                onClick={() => setConnectorKind('hierarchy')}
                aria-pressed={connectorKind === 'hierarchy'}
              >
                <Link2 size={16} aria-hidden="true" /> Contínua
              </button>
              <button
                type="button"
                className={`mission-btn flex min-h-11 items-center justify-center gap-2 px-3 text-sm ${connectorKind === 'functional' ? 'mission-btn-primary' : ''}`}
                onClick={() => setConnectorKind('functional')}
                aria-pressed={connectorKind === 'functional'}
              >
                <Link2 size={16} aria-hidden="true" /> Pontilhada
              </button>
            </div>
            <p className="text-xs text-slate-500">Contínua: serviço→pessoa define o coordenador; serviço→unidade posiciona no setor. Pontilhada é só vínculo funcional. Use Reorganizar se os balões estiverem amontoados.</p>
          </>
        )}
      </div>

      <div
        ref={canvasWrapRef}
        className={`org-chart-canvas relative h-[min(78vh,780px)] min-h-[420px] min-w-0 overflow-hidden rounded-2xl border border-slate-200 sm:h-[min(82vh,860px)] lg:h-[820px] ${exporting ? 'org-chart-exporting' : ''}`}
      >
        <ReactFlow
          className="org-chart-flow light"
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={canEdit ? onNodesChange : undefined}
          onEdgesChange={canEdit ? onEdgesChange : undefined}
          onConnect={canEdit ? onConnect : undefined}
          onNodeDragStop={onNodeDragStop}
          onNodeClick={(_event, node) => setSelectedId(node.id)}
          onPaneClick={() => setSelectedId('')}
          onEdgeClick={(_event, edge) => {
            if (!canEdit) return
            if (window.confirm('Remover esta ligação?')) removeEdge(Number(edge.id))
          }}
          fitView
          fitViewOptions={{ padding: 0.22, maxZoom: 0.9 }}
          nodesDraggable={canEdit}
          nodesConnectable={canEdit}
          elementsSelectable
          minZoom={0.15}
          maxZoom={1.75}
          defaultEdgeOptions={{ type: 'smoothstep', label: undefined }}
          connectionLineStyle={connectorKind === 'hierarchy' ? { stroke: '#475569', strokeWidth: 2 } : { stroke: '#dc2626', strokeWidth: 2, strokeDasharray: '6 4' }}
          proOptions={{ hideAttribution: true }}
          style={{ background: '#f7f9fb' }}
        >
          <Background id="org-grid" gap={20} size={1.2} color="#c5ccd6" bgColor="#f7f9fb" />
          {!exporting && <Controls showInteractive={false} position="bottom-right" className="!m-2 !border-slate-200 !bg-white !shadow-sm" />}
          {!exporting && <MiniMap pannable zoomable className="!hidden !border-slate-200 !bg-white md:!block" maskColor="rgba(247, 249, 251, 0.7)" />}
        </ReactFlow>
      </div>

      <aside className="grid min-w-0 content-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        {selected ? (
          <>
            <div className="flex items-start gap-3">
              <PersonAvatar person={selected} />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-slate-500">{selected.kind}</p>
                <h3 className="break-words font-display text-lg font-semibold">{selected.title}</h3>
                <p className="break-words text-sm text-slate-500">{selected.subtitle}</p>
              </div>
            </div>
            {selected.brother_id && (
              <a className="mission-btn min-h-11 px-3 text-sm" href={`/gestao-irmaos/${selected.brother_id}`}>Abrir cadastro</a>
            )}
            {canEdit && selected.kind === 'service' && (
              <div className="grid gap-2 border-t border-slate-200 pt-3">
                <h4 className="text-sm font-semibold">Coordenador do serviço</h4>
                <p className="text-xs text-slate-500">Escolha quem coordena este serviço. Também dá para arrastar uma ligação contínua do serviço até o balão da pessoa.</p>
                <label className="text-sm">Coordenador
                  <select
                    className={FIELD}
                    value={assignDraft.brother_id}
                    disabled={busy}
                    onChange={(event) => {
                      const nextBrother = event.target.value
                      setAssignDraft({ ...assignDraft, brother_id: nextBrother })
                      saveServiceCoordinator(nextBrother, assignDraft.unit_id)
                    }}
                  >
                    <option value="">Sem coordenador</option>
                    {people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}
                  </select>
                </label>
                <label className="text-sm">Setor / unidade
                  <select
                    className={FIELD}
                    value={assignDraft.unit_id}
                    disabled={busy}
                    onChange={(event) => {
                      const nextUnit = event.target.value
                      setAssignDraft({ ...assignDraft, unit_id: nextUnit })
                      saveServiceCoordinator(assignDraft.brother_id, nextUnit)
                    }}
                  >
                    <option value="">Sem unidade</option>
                    {unitOptions.map((unit) => <option key={unit.id} value={unit.unit_id}>{unit.title}</option>)}
                  </select>
                </label>
                <button type="button" disabled={busy} className="mission-btn min-h-11 gap-2 px-3 text-shalom-wine" onClick={removeSelected}><Trash2 size={16} /> Remover balão</button>
              </div>
            )}
            {canEdit && selected.kind !== 'service' && (
              <form className="grid gap-2 border-t border-slate-200 pt-3" onSubmit={assignSelection}>
                <h4 className="text-sm font-semibold">Atribuir conteúdo</h4>
                <label className="text-sm">Título<input className={FIELD} value={assignDraft.title} onChange={(event) => setAssignDraft({ ...assignDraft, title: event.target.value })} /></label>
                <label className="text-sm">Função / subtítulo<input className={FIELD} value={assignDraft.subtitle} onChange={(event) => setAssignDraft({ ...assignDraft, subtitle: event.target.value })} /></label>
                {(selected.kind === 'person' || selected.kind === 'unit') && (
                  <label className="text-sm">Irmão
                    <select className={FIELD} value={assignDraft.brother_id} onChange={(event) => setAssignDraft({ ...assignDraft, brother_id: event.target.value })}>
                      <option value="">Selecionar irmão</option>
                      {people.map((person) => <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>)}
                    </select>
                  </label>
                )}
                {selected.kind === 'person' && (
                  <label className="text-sm">Unidade (responsabilidade)
                    <select className={FIELD} value={assignDraft.unit_id} onChange={(event) => setAssignDraft({ ...assignDraft, unit_id: event.target.value })}>
                      <option value="">Sem unidade</option>
                      {unitOptions.map((unit) => <option key={unit.id} value={unit.unit_id}>{unit.title}</option>)}
                    </select>
                  </label>
                )}
                <button disabled={busy} className="mission-btn mission-btn-primary min-h-11 px-3">Salvar atribuição</button>
                <button type="button" disabled={busy} className="mission-btn min-h-11 gap-2 px-3 text-shalom-wine" onClick={removeSelected}><Trash2 size={16} /> Remover balão</button>
              </form>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-500">Toque em um balão para ver detalhes e atribuir pessoa ou cargo.</p>
        )}
      </aside>
    </div>
  )
}

export function OrganizationCanvas({ user, people, onMessage }) {
  const canEdit = Boolean(user?.role === 'admin' || user?.roles?.includes('admin') || user?.brother_permissions?.includes('brothers:pastoral:manage'))
  return (
    <ReactFlowProvider>
      <CanvasInner people={people || []} canEdit={canEdit} onMessage={onMessage} />
    </ReactFlowProvider>
  )
}
