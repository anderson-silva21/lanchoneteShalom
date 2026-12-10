import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { api } from '../../services/api'
import { BrotherAvatar } from './BrotherAvatar'
import { hasBrotherPermission as perm } from './access'
import { saoPauloToday } from './saoPauloToday'

function Person({ person, onClick }) {
  const content = (
    <>
      <BrotherAvatar photoUrl={person.photo_url} person={person} className="h-12 w-12 text-sm" />
      <strong>{person.preferred_name || person.full_name}</strong>
    </>
  )
  return onClick
    ? <button type="button" className="mt-3 flex items-center gap-3 text-left" onClick={(event) => { event.stopPropagation(); onClick() }}>{content}</button>
    : <span className="mt-3 flex items-center gap-3">{content}</span>
}

export function PastoralOrgChart({ tree, people, user, refresh }) {
  const navigate = useNavigate()
  const [role, setRole] = useState({ brother_id: '', role: 'pastor', started_on: saoPauloToday() })
  const [assignment, setAssignment] = useState({ sheep_brother_id: '', pastor_brother_id: '', started_on: saoPauloToday() })
  const [message, setMessage] = useState('')
  const manage = perm(user, 'brothers:pastoral:manage')
  const peopleOptions = people.map((item) => (
    <option key={item.id} value={item.id}>{item.preferred_name || item.full_name}</option>
  ))

  async function assignRole(event) {
    event.preventDefault()
    setMessage('')
    try {
      await api.pastoralAssignRole(role)
      setMessage('Papel pastoral atualizado.')
      refresh()
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function assignSheep(event) {
    event.preventDefault()
    setMessage('')
    try {
      await api.pastoralAssignSheep(assignment)
      setMessage('Vínculo pastoral atualizado.')
      refresh()
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function endCoordinatorLink(id) {
    try {
      await api.pastoralEndCoordinatorLink(id, saoPauloToday())
      setMessage('Vínculo com a coordenação encerrado.')
      refresh()
    } catch (error) {
      setMessage(error.message)
    }
  }

  return (
    <div className="grid gap-5">
      {message && <p role="status" className="mission-muted text-sm">{message}</p>}

      {tree?.coordinator && (
        <section className="rounded-2xl border border-line p-4 dark:border-shalom-gold/20">
          <h3 className="font-display text-lg font-semibold">Coordenador dos Pastores</h3>
          <Person
            person={tree.coordinator}
            onClick={perm(user, 'brothers:read') ? () => navigate(`/gestao-irmaos/${tree.coordinator.id}`) : undefined}
          />
        </section>
      )}

      {tree?.self && (
        <section className="rounded-2xl border border-line p-4 dark:border-shalom-gold/20">
          <h3 className="font-display text-lg font-semibold">Meu cadastro</h3>
          <Person person={tree.self} />
          <p className="mt-2 text-sm">
            Pastor{(tree.self_pastors?.length || 0) === 1 ? '' : 'es'} responsável{(tree.self_pastors?.length || 0) === 1 ? '' : 'eis'}:{' '}
            {(tree.self_pastors || []).length
              ? tree.self_pastors.map((item) => item.preferred_name || item.full_name).join(', ')
              : (tree.self_pastor?.preferred_name || tree.self_pastor?.full_name || 'Sem vínculo ativo')}
          </p>
        </section>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {(tree?.pastors || []).map((pastor) => (
          <details key={pastor.id} open className="rounded-2xl border border-line p-4 dark:border-shalom-gold/20">
            <summary className="cursor-pointer list-none">
              <Person
                person={pastor}
                onClick={perm(user, 'brothers:read') ? () => navigate(`/gestao-irmaos/${pastor.id}`) : undefined}
              />
              <span className="mission-muted mt-2 block text-sm">{pastor.sheep_count} ovelhas vinculadas</span>
            </summary>
            <div className="mt-4 grid gap-2 border-t border-line pt-3 dark:border-shalom-gold/20">
              {pastor.sheep?.map((sheep) => (
                perm(user, 'brothers:read')
                  ? (
                    <button
                      key={sheep.id}
                      type="button"
                      onClick={() => navigate(`/gestao-irmaos/${sheep.id}`)}
                      className="rounded-xl bg-black/5 px-3 py-2 text-left text-sm dark:bg-white/5"
                    >
                      {sheep.preferred_name || sheep.full_name}
                    </button>
                    )
                  : (
                    <div key={sheep.id} className="rounded-xl bg-black/5 px-3 py-2 text-sm dark:bg-white/5">
                      {sheep.preferred_name || sheep.full_name}
                    </div>
                    )
              ))}
              {pastor.sheep?.length === 0 && (
                <p className="mission-muted text-sm">Lista restrita pelas permissões deste perfil.</p>
              )}
              {manage && pastor.coordinator_assignment_id && (
                <button
                  type="button"
                  className="mission-btn mt-2 min-h-10 justify-self-start px-3"
                  onClick={() => endCoordinatorLink(pastor.coordinator_assignment_id)}
                >
                  Encerrar vínculo com coordenação
                </button>
              )}
            </div>
          </details>
        ))}
      </div>

      {manage && (
        <details className="mt-3 border-t border-line pt-3 dark:border-shalom-gold/20">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-shalom-blue dark:text-shalom-gold">
            Gerenciar estrutura pastoral
          </summary>
          <div className="mt-3 grid gap-5 lg:grid-cols-2">
            <form onSubmit={assignRole} className="grid gap-3">
              <h3 className="font-display text-lg font-semibold">Definir papel pastoral</h3>
              <select
                required
                className="mission-input h-11 px-3"
                value={role.brother_id}
                onChange={(event) => setRole({ ...role, brother_id: event.target.value })}
              >
                <option value="">Selecionar irmão</option>
                {peopleOptions}
              </select>
              <select
                className="mission-input h-11 px-3"
                value={role.role}
                onChange={(event) => setRole({ ...role, role: event.target.value })}
              >
                <option value="coordinator">Coordenador</option>
                <option value="pastor">Pastor</option>
                <option value="sheep">Ovelha</option>
              </select>
              <input
                type="date"
                className="mission-input h-11 px-3"
                value={role.started_on}
                onChange={(event) => setRole({ ...role, started_on: event.target.value })}
              />
              <button className="mission-btn mission-btn-primary min-h-11 px-4">Salvar papel</button>
            </form>

            <form onSubmit={assignSheep} className="grid gap-3">
              <h3 className="font-display text-lg font-semibold">Vincular ovelha a pastor</h3>
              <select
                required
                className="mission-input h-11 px-3"
                value={assignment.sheep_brother_id}
                onChange={(event) => setAssignment({ ...assignment, sheep_brother_id: event.target.value })}
              >
                <option value="">Selecionar ovelha</option>
                {peopleOptions}
              </select>
              <select
                required
                className="mission-input h-11 px-3"
                value={assignment.pastor_brother_id}
                onChange={(event) => setAssignment({ ...assignment, pastor_brother_id: event.target.value })}
              >
                <option value="">Selecionar pastor</option>
                {peopleOptions}
              </select>
              <input
                type="date"
                className="mission-input h-11 px-3"
                value={assignment.started_on}
                onChange={(event) => setAssignment({ ...assignment, started_on: event.target.value })}
              />
              <button className="mission-btn mission-btn-primary min-h-11 px-4">Salvar vínculo</button>
            </form>
          </div>
        </details>
      )}
    </div>
  )
}
