import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Plus } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

import { api } from '../services/api'
import { BrotherDirectory } from './brothers/BrotherDirectory'
import { BrotherForm } from './brothers/BrotherForm'
import { BrotherProfile } from './brothers/BrotherProfile'
import { WorkbookImportPanel } from './brothers/WorkbookImportPanel'
import { useBrotherAccess } from './brothers/useBrotherAccess'
import { saoPauloToday } from './brothers/saoPauloToday'

const blankBrother = {
  full_name: '', preferred_name: '', birth_date: '', phone: '', email: '', postal_code: '',
  address_street: '', address_number: '', address_complement: '', district: '', city: '', state: '',
  community_joined_on: '', status: 'active', community_status: ''
}

const blankFollowup = () => ({
  occurred_on: saoPauloToday(),
  responsible_user_id: null,
  category: '',
  notes: '',
  next_on: '',
  status: 'completed',
  start_time: '',
  end_time: '',
  location: ''
})

function valueOrNull(value) {
  return value === '' ? null : value
}

/**
 * Fluxo de cadastro de pessoas (lista / formulário / perfil / import).
 * Catálogos (groups/ministries) vêm do workspace quando disponíveis.
 */
export function BrothersManager({
  user,
  initialSection = 'people',
  catalogs,
  onCatalogsReload
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const access = useBrotherAccess(user)
  const {
    canRead,
    canCreate,
    canUpdate,
    canImportWorkbook,
    canReadFollowups,
    canCreateFollowups,
    canUpdateFollowups
  } = access

  const [section, setSection] = useState(initialSection)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ group_id: '', ministry_id: '', status: 'active', page: 1 })
  const [directory, setDirectory] = useState({ items: [], pagination: { page: 1, page_size: 25, total: 0, total_pages: 1 } })
  const [localGroups, setLocalGroups] = useState([])
  const [localMinistries, setLocalMinistries] = useState([])
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(blankBrother)
  const [photoFile, setPhotoFile] = useState(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [followups, setFollowups] = useState([])
  const [followupDraft, setFollowupDraft] = useState(blankFollowup)
  const [editingFollowupId, setEditingFollowupId] = useState(null)
  const [membershipDraft, setMembershipDraft] = useState({
    group_id: '',
    ministry_id: '',
    function_title: '',
    started_on: saoPauloToday()
  })
  const [message, setMessage] = useState('')
  const [postalCodeLookupMessage, setPostalCodeLookupMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const loadingBrotherId = useRef(null)
  const postalCodeLookupId = useRef(0)
  const lastLookedUpPostalCode = useRef('')

  const groups = catalogs?.groups ?? localGroups
  const ministries = catalogs?.ministries ?? localMinistries

  const loadDirectory = useCallback(async () => {
    if (!canRead) return
    try {
      setDirectory(await api.brothers({ ...filters, q: search }))
    } catch (error) {
      setMessage(error.message)
    }
  }, [canRead, filters, search])

  useEffect(() => {
    setSection(initialSection)
  }, [initialSection])

  useEffect(() => {
    if (catalogs) return undefined
    let cancelled = false
    ;(async () => {
      try {
        if (canRead) {
          const [nextGroups, nextMinistries] = await Promise.all([
            api.brotherGroups(),
            api.brotherMinistries({ active: 'true' })
          ])
          if (!cancelled) {
            setLocalGroups(Array.isArray(nextGroups) ? nextGroups : [])
            setLocalMinistries(Array.isArray(nextMinistries) ? nextMinistries : [])
          }
        }
      } catch (error) {
        if (!cancelled) setMessage(error.message)
      }
    })()
    return () => { cancelled = true }
  }, [canRead, catalogs])

  useEffect(() => {
    loadDirectory()
  }, [loadDirectory])

  const openBrother = useCallback(async (id) => {
    setBusy(true)
    setMessage('')
    try {
      const profile = await api.brother(id)
      navigate(`/gestao-irmaos/${id}`)
      postalCodeLookupId.current += 1
      lastLookedUpPostalCode.current = String(profile.postal_code || '').replace(/\D/g, '')
      setPostalCodeLookupMessage('')
      setSelected(profile)
      setDraft({ ...blankBrother, ...profile })
      setCreating(false)
      setEditing(false)
      setSection('people')
      if (canReadFollowups) setFollowups(await api.brotherFollowups(id))
      else setFollowups([])
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }, [canReadFollowups, navigate])

  function startCreate() {
    postalCodeLookupId.current += 1
    lastLookedUpPostalCode.current = ''
    setPostalCodeLookupMessage('')
    setSelected(null)
    setFollowups([])
    setDraft(blankBrother)
    setPhotoFile(null)
    setCreating(true)
    setEditing(true)
    setMessage('')
    setSection('people')
    navigate('/gestao-irmaos/novo')
  }

  function updatePostalCode(value) {
    postalCodeLookupId.current += 1
    lastLookedUpPostalCode.current = ''
    setPostalCodeLookupMessage('')
    setDraft((current) => ({ ...current, postal_code: value }))
  }

  async function lookupAddressByPostalCode(value) {
    const postalCode = String(value || '').replace(/\D/g, '')
    if (postalCode.length !== 8 || postalCode === lastLookedUpPostalCode.current) return

    const requestId = ++postalCodeLookupId.current
    setPostalCodeLookupMessage('Consultando CEP...')
    try {
      const address = await api.brotherAddressByPostalCode(postalCode)
      if (requestId !== postalCodeLookupId.current) return
      setDraft((current) => ({
        ...current,
        address_street: address.address_street ?? '',
        district: address.district ?? '',
        city: address.city ?? '',
        state: address.state ?? ''
      }))
      lastLookedUpPostalCode.current = postalCode
      setPostalCodeLookupMessage('Endereço preenchido pelo CEP. Confira os dados antes de salvar.')
    } catch (error) {
      if (requestId !== postalCodeLookupId.current) return
      setPostalCodeLookupMessage(error.message)
    }
  }

  const routeBrotherId = Number(location.pathname.match(/^\/gestao-irmaos\/(\d+)$/)?.[1] || 0)
  useEffect(() => {
    if (routeBrotherId && selected?.id !== routeBrotherId && loadingBrotherId.current !== routeBrotherId) {
      loadingBrotherId.current = routeBrotherId
      openBrother(routeBrotherId).finally(() => { loadingBrotherId.current = null })
    }
    if (location.pathname === '/gestao-irmaos/novo' && !creating) {
      postalCodeLookupId.current += 1
      lastLookedUpPostalCode.current = ''
      setPostalCodeLookupMessage('')
      setSelected(null)
      setDraft(blankBrother)
      setCreating(true)
      setEditing(true)
      setSection('people')
    }
    if (location.pathname === '/gestao-irmaos' && (selected?.id || creating)) {
      setSelected(null)
      setCreating(false)
      setEditing(false)
    }
  }, [creating, location.pathname, openBrother, routeBrotherId, selected?.id])

  async function changeProfilePhoto(file) {
    if (!selected?.id || !file) return
    setPhotoBusy(true)
    setMessage('')
    try {
      const photo = await api.uploadBrotherPhoto(selected.id, file)
      const photoUrl = `${photo.photo_url}${photo.photo_url.includes('?') ? '&' : '?'}v=${Date.now()}`
      const next = { ...selected, photo_url: photoUrl }
      setSelected(next)
      setDraft({ ...blankBrother, ...next })
      setMessage('Foto atualizada.')
      await loadDirectory()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setPhotoBusy(false)
    }
  }

  async function saveBrother(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    const payload = Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, valueOrNull(value)]))
    try {
      let saved = creating ? await api.createBrother(payload) : await api.updateBrother(selected.id, payload)
      if (photoFile) {
        const photo = await api.uploadBrotherPhoto(saved.id, photoFile)
        const photoUrl = `${photo.photo_url}${photo.photo_url.includes('?') ? '&' : '?'}v=${Date.now()}`
        saved = { ...saved, photo_url: photoUrl }
        setPhotoFile(null)
      }
      if (!canRead) {
        setSelected(null)
        setDraft(blankBrother)
        setCreating(false)
        setEditing(false)
        navigate('/gestao-irmaos')
        setMessage(creating ? 'Cadastro criado.' : 'Cadastro atualizado.')
        return
      }
      navigate(`/gestao-irmaos/${saved.id}`)
      setSelected(saved)
      setDraft({ ...blankBrother, ...saved })
      setCreating(false)
      setEditing(false)
      setMessage(creating ? 'Cadastro criado.' : 'Cadastro atualizado.')
      await loadDirectory()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveMembership(type) {
    if (!selected) return
    setBusy(true)
    setMessage('')
    try {
      if (type === 'group') {
        await api.addBrotherGroup(selected.id, {
          group_id: Number(membershipDraft.group_id),
          started_on: membershipDraft.started_on
        })
      } else {
        await api.addBrotherMinistry(selected.id, {
          ministry_id: Number(membershipDraft.ministry_id),
          function_title: membershipDraft.function_title,
          started_on: membershipDraft.started_on
        })
      }
      await openBrother(selected.id)
      await loadDirectory()
      setMessage('Vínculo comunitário registrado.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function endMembership(type, item) {
    const ended_on = window.prompt('Data de encerramento (AAAA-MM-DD)', saoPauloToday())
    if (!ended_on) return
    setBusy(true)
    setMessage('')
    try {
      if (type === 'group') await api.endBrotherGroup(selected.id, item.membership_id, ended_on)
      else await api.endBrotherMinistry(selected.id, item.membership_id, ended_on)
      await openBrother(selected.id)
      await loadDirectory()
      setMessage('Vínculo encerrado; o histórico foi preservado.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveFollowup(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    const payload = {
      ...followupDraft,
      next_on: valueOrNull(followupDraft.next_on),
      start_time: valueOrNull(followupDraft.start_time),
      end_time: valueOrNull(followupDraft.end_time),
      location: valueOrNull(followupDraft.location),
      responsible_user_id: followupDraft.responsible_user_id || null
    }
    try {
      if (editingFollowupId) await api.updateBrotherFollowup(selected.id, editingFollowupId, payload)
      else await api.createBrotherFollowup(selected.id, payload)
      setFollowupDraft(blankFollowup())
      setEditingFollowupId(null)
      if (canReadFollowups) setFollowups(await api.brotherFollowups(selected.id))
      setMessage(editingFollowupId ? 'Acompanhamento atualizado.' : 'Acompanhamento registrado.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  function beginEditFollowup(item) {
    setEditingFollowupId(item.id)
    setFollowupDraft({
      occurred_on: item.occurred_on,
      responsible_user_id: item.responsible_user_id,
      category: item.category,
      notes: item.notes,
      next_on: item.next_on || '',
      status: item.status
    })
  }

  async function handleImported() {
    await loadDirectory()
    await onCatalogsReload?.()
  }

  const showingImport = section === 'import' && canImportWorkbook && !selected && !creating
  const showingDirectory = section === 'people' && !selected && !creating

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-5 pb-6">
      <header className="flex flex-wrap items-center gap-3 border-b border-line/80 pb-4 dark:border-shalom-gold/10">
        {selected || creating ? (
          <button type="button" className="mission-btn inline-flex min-h-11 items-center gap-2 px-3" onClick={() => navigate('/gestao-irmaos')}>
            <ArrowLeft size={17} /> Voltar
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold">
            {selected?.preferred_name || selected?.full_name || (creating ? 'Novo irmão' : showingImport ? 'Importar planilha' : 'Irmãos da comunidade')}
          </h2>
          <p className="mission-muted mt-1 text-sm">
            {showingImport
              ? 'Atualize cadastros e fotos a partir do Quadrante.'
              : 'Encontre um irmão pelo nome ou por seus vínculos.'}
          </p>
        </div>
        {!selected && !creating && canCreate && showingDirectory ? (
          <button type="button" className="mission-btn mission-btn-primary inline-flex min-h-11 items-center gap-2 px-4 font-semibold" onClick={startCreate}>
            <Plus size={17} /> Novo irmão
          </button>
        ) : null}
      </header>

      {message ? <p role="status" className="border-l-2 border-shalom-orange px-3 py-2 text-sm">{message}</p> : null}

      {showingDirectory ? (
        <BrotherDirectory
          directory={directory}
          groups={groups}
          ministries={ministries}
          filters={filters}
          setFilters={setFilters}
          search={search}
          setSearch={setSearch}
          busy={busy}
          onOpenBrother={openBrother}
        />
      ) : null}

      {(selected || creating) && editing ? (
        <BrotherForm
          draft={draft}
          setDraft={setDraft}
          selected={selected}
          photoFile={photoFile}
          onPhotoChange={setPhotoFile}
          onSubmit={saveBrother}
          onCancel={() => {
            setEditing(false)
            if (creating) {
              setCreating(false)
              setDraft(blankBrother)
            }
          }}
          onPostalCodeChange={updatePostalCode}
          onPostalCodeBlur={lookupAddressByPostalCode}
          postalCodeMessage={postalCodeLookupMessage}
          busy={busy}
        />
      ) : null}

      {selected && !editing ? (
        <BrotherProfile
          selected={selected}
          access={{ canUpdate, canReadFollowups, canCreateFollowups, canUpdateFollowups }}
          catalogs={{ groups, ministries }}
          membership={{ draft: membershipDraft, setDraft: setMembershipDraft }}
          followupsState={{
            items: followups,
            draft: followupDraft,
            setDraft: setFollowupDraft,
            editingId: editingFollowupId
          }}
          busy={busy}
          photoBusy={photoBusy}
          onEdit={() => setEditing(true)}
          onChangePhoto={changeProfilePhoto}
          onSaveMembership={saveMembership}
          onEndMembership={endMembership}
          onSaveFollowup={saveFollowup}
          onBeginEditFollowup={beginEditFollowup}
        />
      ) : null}

      {showingImport ? (
        <WorkbookImportPanel onImported={handleImported} onMessage={setMessage} />
      ) : null}
    </div>
  )
}
