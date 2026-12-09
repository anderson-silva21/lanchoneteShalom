import { useEffect, useState } from 'react'
import { UserCog } from 'lucide-react'

import { brotherPermissionOptions } from '../../access'
import { api } from '../../services/api'

function ModuleUserAccess({ user, onSave }) {
  const [selected, setSelected] = useState(user.permissions || [])

  useEffect(() => setSelected(user.permissions || []), [user.id, user.permissions])

  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm font-semibold">Editar permissões</summary>
      <fieldset className="mt-2 grid gap-2">
        {brotherPermissionOptions.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(option.value)}
              onChange={(event) => setSelected(
                event.target.checked
                  ? [...selected, option.value]
                  : selected.filter((permission) => permission !== option.value)
              )}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <button type="button" className="mission-btn mt-2 min-h-10 px-3" onClick={() => onSave(user.id, selected, Boolean(user.active))}>
        Salvar permissões
      </button>
    </details>
  )
}

export function PastoralUsersPanel({ people, users, onUsersChange, onMessage, onTemporaryPassword }) {
  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    brother_id: '',
    permissions: ['brothers:calendar:read', 'brothers:self:access']
  })

  async function createUser(event) {
    event.preventDefault()
    onMessage('')
    try {
      const result = await api.createPastoralUser({ ...newUser, brother_id: Number(newUser.brother_id) })
      onTemporaryPassword?.(result.temporary_password)
      onMessage(`Usuário ${result.user.username} criado. Informe a senha temporária ao usuário.`)
      onUsersChange(await api.pastoralUsers())
    } catch (error) {
      onMessage(error.message)
    }
  }

  async function updateUserAccess(id, permissions, active) {
    try {
      await api.updatePastoralUser(id, { permissions, active })
      onUsersChange(await api.pastoralUsers())
      onMessage('Acesso atualizado.')
    } catch (error) {
      onMessage(error.message)
    }
  }

  async function resetPassword(id) {
    try {
      const result = await api.resetPastoralUserPassword(id)
      onTemporaryPassword?.(result.temporary_password)
      onMessage('Senha temporária redefinida.')
    } catch (error) {
      onMessage(error.message)
    }
  }

  return (
    <div className="grid gap-6">
      <form onSubmit={createUser} className="grid gap-3 rounded-2xl border border-line p-4 dark:border-shalom-gold/20 sm:grid-cols-2">
        <h3 className="font-display text-lg font-semibold sm:col-span-2">
          <UserCog size={19} className="mr-2 inline" />
          Criar usuário exclusivo da Gestão de Irmãos
        </h3>
        <label className="text-sm">
          Nome de acesso
          <input
            required
            minLength="2"
            className="mission-input mt-1 h-11 w-full px-3"
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
          />
        </label>
        <label className="text-sm">
          Usuário
          <input
            required
            pattern="[a-z0-9._-]{3,40}"
            className="mission-input mt-1 h-11 w-full px-3"
            value={newUser.username}
            onChange={(e) => setNewUser({ ...newUser, username: e.target.value.toLowerCase() })}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          Vincular ao cadastro
          <select
            required
            className="mission-input mt-1 h-11 w-full px-3"
            value={newUser.brother_id}
            onChange={(e) => setNewUser({ ...newUser, brother_id: e.target.value })}
          >
            <option value="">Selecionar irmão</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.preferred_name || p.full_name}</option>
            ))}
          </select>
        </label>
        <fieldset className="grid gap-2 sm:col-span-2">
          <legend className="mb-1 text-sm font-semibold">Permissões do usuário</legend>
          {brotherPermissionOptions.map((option) => (
            <label key={option.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={newUser.permissions.includes(option.value)}
                onChange={(e) => setNewUser({
                  ...newUser,
                  permissions: e.target.checked
                    ? [...newUser.permissions, option.value]
                    : newUser.permissions.filter((p) => p !== option.value)
                })}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        <button className="mission-btn mission-btn-primary min-h-11 px-4">Criar usuário</button>
      </form>

      <section className="grid gap-3">
        <h3 className="font-display text-lg font-semibold">Usuários exclusivos da Gestão de Irmãos</h3>
        {users.map((item) => (
          <article key={item.id} className="grid gap-2 rounded-xl border border-line p-3 dark:border-shalom-gold/20">
            <strong>
              {item.name}{' '}
              <span className="mission-muted font-normal">@{item.username}</span>
              {!item.active && <span className="ml-2 text-xs text-shalom-orange">Inativo</span>}
            </strong>
            <span className="mission-muted text-sm">
              Cadastro vinculado: {item.preferred_name || item.full_name || `#${item.brother_id}`}
            </span>
            <ModuleUserAccess user={item} onSave={updateUserAccess} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!item.active}
                className="mission-btn min-h-10 px-3 disabled:opacity-50"
                onClick={() => resetPassword(item.id)}
              >
                Redefinir senha
              </button>
              <button
                type="button"
                className="mission-btn min-h-10 px-3"
                onClick={() => updateUserAccess(item.id, item.permissions, !item.active)}
              >
                {item.active ? 'Desativar acesso' : 'Reativar acesso'}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  )
}
