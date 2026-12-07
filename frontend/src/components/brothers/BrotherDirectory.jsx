import { Filter, Search } from 'lucide-react'
import { BrotherAvatar } from './BrotherAvatar'

function DirectoryFilters({ groups, ministries, filters, setFilters }) {
  const update = (field) => (event) => {
    const value = event.target.value
    setFilters((current) => ({ ...current, [field]: value, page: 1 }))
  }

  return <>
    <select aria-label="Filtrar grupo de oração" className="mission-input h-11 min-w-0 px-3" value={filters.group_id} onChange={update('group_id')}>
      <option value="">Todos os grupos</option>
      {groups.filter((group) => group.active).map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
    </select>
    <select aria-label="Filtrar serviço" className="mission-input h-11 min-w-0 px-3" value={filters.ministry_id} onChange={update('ministry_id')}>
      <option value="">Todos os serviços</option>
      {ministries.filter((ministry) => ministry.active).map((ministry) => <option key={ministry.id} value={ministry.id}>{ministry.name}</option>)}
    </select>
    <select aria-label="Situação cadastral" className="mission-input h-11 min-w-0 px-3" value={filters.status} onChange={update('status')}>
      <option value="">Todas as situações</option>
      <option value="active">Ativos</option>
      <option value="inactive">Inativos</option>
    </select>
  </>
}

export function BrotherDirectory({
  directory,
  groups,
  ministries,
  filters,
  setFilters,
  search,
  setSearch,
  busy,
  onOpenBrother
}) {
  return (
    <section className="grid min-w-0 gap-3" aria-label="Lista de irmãos">
      <div className="brothers-directory-filters min-w-0">
        <label className="relative min-w-0">
          <span className="sr-only">Pesquisar irmão</span>
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 mission-muted -translate-y-1/2" />
          <input
            className="mission-input h-11 w-full min-w-0 pl-9 pr-3"
            placeholder="Pesquisar por nome"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setFilters((current) => ({ ...current, page: 1 }))
            }}
          />
        </label>
        <details className="brothers-filter-disclosure sm:hidden">
          <summary><Filter size={16} /> Filtros</summary>
          <div className="grid min-w-0 gap-2 pt-2">
            <DirectoryFilters groups={groups} ministries={ministries} filters={filters} setFilters={setFilters} />
          </div>
        </details>
        <div className="hidden min-w-0 gap-2 sm:grid sm:grid-cols-3">
          <DirectoryFilters groups={groups} ministries={ministries} filters={filters} setFilters={setFilters} />
        </div>
      </div>

      <div className="divide-y divide-line/80 dark:divide-shalom-gold/10">
        {directory.items.map((person) => (
          <button
            type="button"
            key={person.id}
            disabled={busy}
            onClick={() => onOpenBrother(person.id)}
            className="brother-directory-row"
          >
            <BrotherAvatar photoUrl={person.photo_url} person={person} />
            <span className="min-w-0 flex-1">
              <strong className="block truncate">{person.preferred_name || person.full_name}</strong>
              <span className="mission-muted mt-1 block truncate text-xs">{person.community_status || 'Comunidade Shalom'}</span>
            </span>
            <span className={`brother-status ${person.status === 'active' ? 'is-active' : ''}`}>
              {person.status === 'active' ? 'Ativo' : 'Inativo'}
            </span>
            <span className="brother-open-label">Perfil</span>
          </button>
        ))}
        {!directory.items.length && <p className="mission-muted py-8 text-center text-sm">Nenhum irmão encontrado.</p>}
      </div>

      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="mission-muted text-xs">{directory.pagination.total} cadastros</span>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="mission-btn min-h-10 px-3" disabled={filters.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>Anterior</button>
          <span className="text-sm">{directory.pagination.page}/{Math.max(directory.pagination.total_pages, 1)}</span>
          <button type="button" className="mission-btn min-h-10 px-3" disabled={filters.page >= directory.pagination.total_pages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>Próxima</button>
        </div>
      </div>
    </section>
  )
}
