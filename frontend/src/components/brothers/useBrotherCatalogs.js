import { useCallback, useEffect, useState } from 'react'

import { api } from '../../services/api'

/**
 * Carrega people / groups / ministries uma vez para o workspace pastoral.
 * @param {ReturnType<typeof import('./useBrotherAccess').useBrotherAccess>} access
 */
export function useBrotherCatalogs(access) {
  const [people, setPeople] = useState([])
  const [groups, setGroups] = useState([])
  const [ministries, setMinistries] = useState([])
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    setError('')
    try {
      const tasks = []
      if (access.canLoadPeople) {
        tasks.push(
          api.brotherPeople()
            .then((items) => setPeople(Array.isArray(items) ? items : []))
            .catch(() => setPeople([]))
        )
      } else {
        setPeople([])
      }
      if (access.canReadGroups) {
        tasks.push(
          api.brotherGroups()
            .then((items) => setGroups(Array.isArray(items) ? items : []))
            .catch(() => setGroups([]))
        )
      } else {
        setGroups([])
      }
      if (access.canReadServices) {
        tasks.push(
          api.brotherMinistries({ active: 'true' })
            .then((items) => setMinistries(Array.isArray(items) ? items : []))
            .catch(() => setMinistries([]))
        )
      } else {
        setMinistries([])
      }
      await Promise.all(tasks)
    } catch (err) {
      setError(err.message || 'Não foi possível carregar os catálogos.')
    }
  }, [access.canLoadPeople, access.canReadGroups, access.canReadServices])

  useEffect(() => {
    reload()
  }, [reload])

  return { people, groups, ministries, error, reload }
}
