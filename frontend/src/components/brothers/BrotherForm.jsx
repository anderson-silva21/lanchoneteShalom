import { useEffect, useState } from 'react'
import { Save, Upload } from 'lucide-react'
import { fetchProtectedImage } from '../../services/api'

function initialsFor(person) {
  return String(person?.preferred_name || person?.full_name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toLocaleUpperCase('pt-BR')
}

export function BrotherAvatar({ photoUrl, imageFile, person, className = '' }) {
  const [imageUrl, setImageUrl] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = ''

    if (imageFile) {
      objectUrl = URL.createObjectURL(imageFile)
      setImageUrl(objectUrl)
    } else if (photoUrl) {
      fetchProtectedImage(photoUrl)
        .then((url) => {
          if (!active) {
            URL.revokeObjectURL(url)
            return
          }
          objectUrl = url
          setImageUrl(url)
        })
        .catch(() => {
          if (active) setImageUrl('')
        })
    } else {
      setImageUrl('')
    }

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [imageFile, photoUrl])

  return (
    <span className={`brother-avatar ${className}`} aria-label={`Foto de ${person?.preferred_name || person?.full_name || 'irmão'}`}>
      {imageUrl ? <img src={imageUrl} alt="" /> : initialsFor(person)}
    </span>
  )
}

function Field({ label, children, className = '' }) {
  return <label className={`min-w-0 text-sm font-medium ${className}`}>{label}{children}</label>
}

function TextInput({ value, onChange, ...props }) {
  return (
    <input
      {...props}
      className="mission-input mt-1 min-h-11 w-full min-w-0 px-3"
      value={value ?? ''}
      onChange={onChange}
    />
  )
}

function FormSection({ title, children }) {
  return (
    <section className="grid min-w-0 gap-3 border-b border-line/80 pb-5 dark:border-shalom-gold/10 sm:grid-cols-2 lg:grid-cols-3">
      <h3 className="font-display text-lg font-semibold sm:col-span-2 lg:col-span-3">{title}</h3>
      {children}
    </section>
  )
}

export function BrotherForm({
  draft,
  setDraft,
  selected,
  photoFile,
  onPhotoChange,
  onSubmit,
  onCancel,
  onPostalCodeChange,
  onPostalCodeBlur,
  postalCodeMessage,
  busy
}) {
  const update = (field) => (event) => {
    const value = field === 'state' ? event.target.value.toUpperCase() : event.target.value
    setDraft((current) => ({ ...current, [field]: value }))
  }

  return (
    <form onSubmit={onSubmit} className="grid min-w-0 gap-5">
      <section className="flex min-w-0 flex-wrap items-center gap-4 border-b border-line/80 pb-5 dark:border-shalom-gold/10">
        <BrotherAvatar photoUrl={selected?.photo_url} imageFile={photoFile} person={draft} className="h-16 w-16 text-lg" />
        <label className="mission-btn inline-flex min-h-11 cursor-pointer items-center gap-2 px-4">
          <Upload size={17} /> {selected?.photo_url ? 'Trocar foto' : 'Adicionar foto'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              onPhotoChange(event.target.files?.[0] || null)
              event.currentTarget.value = ''
            }}
          />
        </label>
        <span className="mission-muted text-xs">JPEG, PNG ou WebP, até 5 MB.</span>
      </section>

      <FormSection title="Dados pessoais">
        <Field label="Nome completo"><TextInput required minLength={3} maxLength={160} value={draft.full_name} onChange={update('full_name')} /></Field>
        <Field label="Nome de preferência"><TextInput maxLength={100} value={draft.preferred_name} onChange={update('preferred_name')} /></Field>
        <Field label="Data de nascimento"><TextInput type="date" value={draft.birth_date} onChange={update('birth_date')} /></Field>
        <Field label="Telefone"><TextInput type="tel" maxLength={24} value={draft.phone} onChange={update('phone')} /></Field>
        <Field label="E-mail"><TextInput type="email" maxLength={254} value={draft.email} onChange={update('email')} /></Field>
        <Field label="Ingresso na comunidade"><TextInput type="date" value={draft.community_joined_on} onChange={update('community_joined_on')} /></Field>
      </FormSection>

      <FormSection title="Endereço">
        <Field label="CEP">
          <TextInput
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={12}
            value={draft.postal_code}
            onChange={(event) => onPostalCodeChange(event.target.value)}
            onBlur={(event) => onPostalCodeBlur(event.currentTarget.value)}
          />
          {postalCodeMessage && <span role="status" className="mission-muted mt-1 block text-xs">{postalCodeMessage}</span>}
        </Field>
        <Field label="Logradouro" className="sm:col-span-2"><TextInput maxLength={180} value={draft.address_street} onChange={update('address_street')} /></Field>
        <Field label="Número"><TextInput maxLength={30} value={draft.address_number} onChange={update('address_number')} /></Field>
        <Field label="Complemento"><TextInput maxLength={100} value={draft.address_complement} onChange={update('address_complement')} /></Field>
        <Field label="Bairro"><TextInput maxLength={100} value={draft.district} onChange={update('district')} /></Field>
        <Field label="Cidade"><TextInput maxLength={100} value={draft.city} onChange={update('city')} /></Field>
        <Field label="Estado"><TextInput maxLength={2} value={draft.state} onChange={update('state')} /></Field>
      </FormSection>

      <FormSection title="Situação">
        <Field label="Cadastro">
          <select className="mission-input mt-1 min-h-11 w-full min-w-0 px-3" value={draft.status} onChange={update('status')}>
            <option value="active">Ativo</option>
            <option value="inactive">Inativo</option>
          </select>
        </Field>
        <Field label="Situação na comunidade" className="sm:col-span-2">
          <TextInput maxLength={100} value={draft.community_status} onChange={update('community_status')} />
        </Field>
      </FormSection>

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="mission-btn mission-btn-primary inline-flex min-h-11 items-center gap-2 px-4 font-semibold">
          <Save size={17} /> Salvar cadastro
        </button>
        <button type="button" className="mission-btn min-h-11 px-4" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  )
}
