import { Upload } from 'lucide-react'

import { formatDate } from '../../utils/formatters'
import { BrotherAvatar } from './BrotherAvatar'

function DateLabel({ value }) {
  return value ? formatDate(value) : '—'
}

export function BrotherProfile({
  selected,
  access,
  catalogs,
  membership,
  followupsState,
  busy,
  photoBusy = false,
  onEdit,
  onChangePhoto,
  onSaveMembership,
  onEndMembership,
  onSaveFollowup,
  onBeginEditFollowup
}) {
  const { canUpdate, canReadFollowups, canCreateFollowups, canUpdateFollowups } = access
  const { groups, ministries } = catalogs
  const { draft: membershipDraft, setDraft: setMembershipDraft } = membership
  const {
    items: followups,
    draft: followupDraft,
    setDraft: setFollowupDraft,
    editingId: editingFollowupId
  } = followupsState

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="mission-muted text-sm">
          {selected.status === 'active' ? 'Cadastro ativo' : 'Cadastro inativo'}
          {selected.community_status ? ` · ${selected.community_status}` : ''}
        </p>
        {canUpdate ? <button type="button" className="mission-btn min-h-11 px-4" onClick={onEdit}>Editar cadastro</button> : null}
      </div>

      <section className="flex flex-wrap items-center gap-4 border-b border-line/80 pb-5 dark:border-shalom-gold/10">
        <BrotherAvatar
          key={selected.photo_url || selected.id}
          photoUrl={selected.photo_url}
          person={selected}
          className="h-20 w-20 text-xl"
        />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-semibold">{selected.preferred_name || selected.full_name}</h3>
          <p className="mission-muted mt-1 text-xs">
            {selected.photo_url?.includes('source=quadrant')
              ? 'Foto importada do Quadrante. Você pode substituí-la se estiver incorreta.'
              : selected.photo_url
                ? 'Foto do cadastro.'
                : 'Sem foto cadastrada.'}
          </p>
          {canUpdate ? (
            <label className={`mission-btn mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 px-4 ${photoBusy || busy ? 'pointer-events-none opacity-60' : ''}`}>
              <Upload size={17} />
              {selected.photo_url ? 'Trocar foto' : 'Adicionar foto'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={photoBusy || busy}
                onChange={(event) => {
                  const file = event.target.files?.[0] || null
                  event.currentTarget.value = ''
                  if (file) onChangePhoto?.(file)
                }}
              />
            </label>
          ) : null}
          {canUpdate ? <p className="mission-muted mt-2 text-xs">JPEG, PNG ou WebP, até 5 MB.</p> : null}
        </div>
      </section>

      <section className="grid gap-3 border-b border-line/80 pb-5 dark:border-shalom-gold/10 sm:grid-cols-2 lg:grid-cols-3">
        <h3 className="font-display text-lg font-semibold sm:col-span-2 lg:col-span-3">Dados pessoais</h3>
        <p><span className="mission-muted block text-xs">Nome completo</span>{selected.full_name}</p>
        <p><span className="mission-muted block text-xs">Nome de preferência</span>{selected.preferred_name || '—'}</p>
        <p><span className="mission-muted block text-xs">Nascimento</span><DateLabel value={selected.birth_date} /></p>
        <p><span className="mission-muted block text-xs">Telefone</span>{selected.phone || '—'}</p>
        <p><span className="mission-muted block text-xs">E-mail</span>{selected.email || '—'}</p>
        <p><span className="mission-muted block text-xs">Ingresso</span><DateLabel value={selected.community_joined_on} /></p>
        <p className="sm:col-span-2 lg:col-span-3">
          <span className="mission-muted block text-xs">Endereço</span>
          {[selected.address_street, selected.address_number, selected.address_complement, selected.district, selected.city, selected.state, selected.postal_code].filter(Boolean).join(', ') || '—'}
        </p>
      </section>

      <section className="grid gap-3 border-b border-line/80 pb-5 dark:border-shalom-gold/10">
        <h3 className="font-display text-lg font-semibold">Grupos de oração</h3>
        {selected.groups.map((item) => (
          <div key={item.membership_id} className="flex flex-wrap items-center gap-2 text-sm">
            <strong className="mr-auto">{item.name}</strong>
            <span>{item.responsible_name ? `Responsável: ${item.responsible_name} · ` : ''}<DateLabel value={item.started_on} /> – {item.ended_on ? <DateLabel value={item.ended_on} /> : 'atual'}</span>
            {canUpdate && !item.ended_on ? <button type="button" className="mission-btn min-h-9 px-2 text-xs" onClick={() => onEndMembership('group', item)}>Encerrar</button> : null}
          </div>
        ))}
        {canUpdate ? (
          <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto]">
            <select aria-label="Grupo de oração" className="mission-input h-11 px-3" value={membershipDraft.group_id} onChange={(event) => setMembershipDraft({ ...membershipDraft, group_id: event.target.value })}>
              <option value="">Selecionar grupo</option>
              {groups.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <input aria-label="Início no grupo" type="date" className="mission-input h-11 px-3" value={membershipDraft.started_on} onChange={(event) => setMembershipDraft({ ...membershipDraft, started_on: event.target.value })} />
            <button type="button" className="mission-btn min-h-11 px-3" disabled={!membershipDraft.group_id || busy} onClick={() => onSaveMembership('group')}>Vincular grupo</button>
          </div>
        ) : null}
      </section>

      <section className="grid gap-3 border-b border-line/80 pb-5 dark:border-shalom-gold/10">
        <h3 className="font-display text-lg font-semibold">Serviços e ministérios</h3>
        {selected.ministries.map((item) => (
          <div key={item.membership_id} className="flex flex-wrap items-center gap-2 text-sm">
            <strong className="mr-auto">{item.name}{item.function_title ? ` · ${item.function_title}` : ''}</strong>
            <span>{item.responsible_name ? `Responsável: ${item.responsible_name} · ` : ''}<DateLabel value={item.started_on} /> – {item.ended_on ? <DateLabel value={item.ended_on} /> : 'atual'}</span>
            {canUpdate && !item.ended_on ? <button type="button" className="mission-btn min-h-9 px-2 text-xs" onClick={() => onEndMembership('ministry', item)}>Encerrar</button> : null}
          </div>
        ))}
        {canUpdate ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_180px_auto]">
            <select aria-label="Serviço" className="mission-input h-11 px-3" value={membershipDraft.ministry_id} onChange={(event) => setMembershipDraft({ ...membershipDraft, ministry_id: event.target.value })}>
              <option value="">Selecionar serviço</option>
              {ministries.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <input aria-label="Função desempenhada" maxLength={100} className="mission-input h-11 px-3" placeholder="Função" value={membershipDraft.function_title} onChange={(event) => setMembershipDraft({ ...membershipDraft, function_title: event.target.value })} />
            <input aria-label="Início no serviço" type="date" className="mission-input h-11 px-3" value={membershipDraft.started_on} onChange={(event) => setMembershipDraft({ ...membershipDraft, started_on: event.target.value })} />
            <button type="button" className="mission-btn min-h-11 px-3" disabled={!membershipDraft.ministry_id || busy} onClick={() => onSaveMembership('ministry')}>Vincular serviço</button>
          </div>
        ) : null}
      </section>

      {canReadFollowups || canCreateFollowups ? (
        <section className="grid gap-4 border-b border-line/80 pb-5 dark:border-shalom-gold/10">
          <h3 className="font-display text-lg font-semibold">Acompanhamentos</h3>
          {canReadFollowups ? (
            <div className="divide-y divide-line/80 dark:divide-shalom-gold/10">
              {followups.map((item) => (
                <article key={item.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="mr-auto">{item.category}</strong>
                    <span className="text-xs"><DateLabel value={item.occurred_on} /> · {item.responsible_name} · {item.status}</span>
                    {canUpdateFollowups ? <button type="button" className="mission-btn min-h-9 px-2 text-xs" onClick={() => onBeginEditFollowup(item)}>Editar</button> : null}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{item.notes}</p>
                  {item.next_on ? <p className="mission-muted mt-2 text-xs">Próximo acompanhamento: <DateLabel value={item.next_on} /></p> : null}
                </article>
              ))}
            </div>
          ) : (
            <p className="mission-muted text-sm">Você pode registrar acompanhamentos, mas não consultar os registros anteriores.</p>
          )}
          {canCreateFollowups || (canUpdateFollowups && editingFollowupId) ? (
            <form onSubmit={onSaveFollowup} className="grid gap-3 rounded-lg border border-line/80 p-3 dark:border-shalom-gold/10 sm:grid-cols-2 lg:grid-cols-3">
              <h4 className="font-semibold sm:col-span-2 lg:col-span-3">{editingFollowupId ? 'Editar acompanhamento' : 'Novo acompanhamento'}</h4>
              <label className="text-sm">Data<input required type="date" className="mission-input mt-1 h-11 w-full px-3" value={followupDraft.occurred_on} onChange={(event) => setFollowupDraft({ ...followupDraft, occurred_on: event.target.value })} /></label>
              <label className="text-sm">Categoria<input required maxLength={80} className="mission-input mt-1 h-11 w-full px-3" value={followupDraft.category} onChange={(event) => setFollowupDraft({ ...followupDraft, category: event.target.value })} /></label>
              <label className="text-sm">Situação<select className="mission-input mt-1 h-11 w-full px-3" value={followupDraft.status} onChange={(event) => setFollowupDraft({ ...followupDraft, status: event.target.value })}><option value="completed">Realizado</option><option value="scheduled">Agendado</option><option value="cancelled">Cancelado</option></select></label>
              <label className="text-sm sm:col-span-2 lg:col-span-3">Descrição e observações<textarea required maxLength={10000} className="mission-input mt-1 min-h-28 w-full px-3 py-2" value={followupDraft.notes} onChange={(event) => setFollowupDraft({ ...followupDraft, notes: event.target.value })} /></label>
              <label className="text-sm">Próximo acompanhamento<input type="date" className="mission-input mt-1 h-11 w-full px-3" value={followupDraft.next_on} onChange={(event) => setFollowupDraft({ ...followupDraft, next_on: event.target.value })} /></label>
              <button type="submit" disabled={busy} className="mission-btn mission-btn-primary min-h-11 self-end px-4">{editingFollowupId ? 'Salvar alterações' : 'Registrar acompanhamento'}</button>
            </form>
          ) : null}
        </section>
      ) : null}

      <section className="grid gap-2">
        <h3 className="font-display text-lg font-semibold">Histórico comunitário</h3>
        {selected.history.map((item) => (
          <article key={item.id} className="border-b border-line/70 py-2 text-sm dark:border-shalom-gold/10">
            <p>{item.summary}</p>
            <span className="mission-muted text-xs">{formatDate(item.created_at)} · {item.actor_name || 'Sistema'}</span>
          </article>
        ))}
      </section>
    </div>
  )
}
