import { useRef, useState } from 'react'

import { api } from '../../services/api'

export function WorkbookImportPanel({ onImported, onMessage }) {
  const inputRef = useRef(null)
  const [workbookFile, setWorkbookFile] = useState(null)
  const [importResult, setImportResult] = useState(null)
  const [busy, setBusy] = useState(false)

  async function importWorkbook(event) {
    event.preventDefault()
    if (!workbookFile) return
    setBusy(true)
    setImportResult(null)
    onMessage?.('')
    try {
      const result = await api.importBrotherWorkbook(workbookFile)
      setImportResult(result)
      setWorkbookFile(null)
      if (inputRef.current) inputRef.current.value = ''
      onMessage?.(result.message)
      await onImported?.()
    } catch (error) {
      onMessage?.(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="grid gap-4 rounded-xl border border-line/80 p-4 dark:border-shalom-gold/10">
      <div>
        <h3 className="font-display text-lg font-semibold">Importar Quadrante</h3>
        <p className="mission-muted mt-1 text-sm">
          Disponível apenas para Admin. Envie a planilha .xlsx (até 64 MB) para atualizar a aba OBRA (fotos, serviços, grupos e pastores). Se o arquivo for exatamente
          {' '}<strong>Quadrante Difusão de São José dos Campos - 2026.xlsx</strong>, o organograma institucional da Difusão também é montado automaticamente.
        </p>
      </div>
      <form onSubmit={importWorkbook} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="text-sm font-medium">
          Planilha .xlsx
          <input
            required
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="mission-input mt-1 block min-h-11 w-full px-3 py-2"
            ref={inputRef}
            onChange={(event) => setWorkbookFile(event.target.files?.[0] || null)}
          />
        </label>
        <button type="submit" disabled={!workbookFile || busy} className="mission-btn mission-btn-primary min-h-11 self-end px-4">
          Importar dados
        </button>
      </form>
      <p className="mission-muted text-sm">
        As fotos seguem a âncora da coluna B na planilha. Se alguma pessoa ficar com a foto errada no Quadrante, abra o perfil e use Trocar foto.
      </p>
      {importResult ? (
        <p className="mission-muted text-sm">
          Importação concluída: {importResult.people} pessoas ({importResult.created} novos cadastros), {importResult.photos} fotos, {importResult.serviceLinks} vínculos de serviço, {importResult.groupLinks} vínculos de grupo, {importResult.pastors} pastores
          {(importResult.createdMinistries || importResult.createdGroups)
            ? `, ${importResult.createdMinistries || 0} serviços e ${importResult.createdGroups || 0} grupos criados automaticamente`
            : ''}
          {importResult.organization_seeded ? '; organograma SJC 2026 montado na Visão Obra' : ''}
          .
        </p>
      ) : null}
    </section>
  )
}
