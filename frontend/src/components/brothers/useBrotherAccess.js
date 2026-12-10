import { useMemo } from 'react'

import { hasBrotherPermission as perm } from './access'

/** Flags de acesso da Gestão de Irmãos a partir do usuário autenticado. */
export function useBrotherAccess(user) {
  return useMemo(() => {
    const canRead = perm(user, 'brothers:read')
    const canCreate = perm(user, 'brothers:create')
    const canUpdate = perm(user, 'brothers:update')
    const canManageGroups = perm(user, 'brothers:groups:manage')
    const canManageMinistries = perm(user, 'brothers:ministries:manage')
    const canManagePastoral = perm(user, 'brothers:pastoral:manage')
    const canCoordinatePastoral = perm(user, 'brothers:pastoral:coordinate')
    const canReadCalendar = perm(user, 'brothers:calendar:read')
    const canManageCalendar = perm(user, 'brothers:calendar:manage')
    const canReadFollowups = perm(user, 'brothers:followups:read')
    const canCreateFollowups = perm(user, 'brothers:followups:create')
    const canUpdateFollowups = perm(user, 'brothers:followups:update')
    const canSelfAccess = perm(user, 'brothers:self:access')
    const canManageUsers = perm(user, 'brothers:users:manage')
    const isAdmin = user?.role === 'admin' || user?.roles?.includes('admin')

    const canReadGroups = canRead || canManageGroups
    const canReadServices = canRead || canManageMinistries
    const canCalendar = canReadCalendar || canManageCalendar || canReadFollowups || canCreateFollowups || canSelfAccess
    const canStructure = canCoordinatePastoral || canManagePastoral || canRead || canSelfAccess || canManageMinistries || canManageGroups
    const canReadPastoralTree = canRead || canCoordinatePastoral || canManagePastoral || canReadCalendar || canSelfAccess
    const canLoadPeople = canRead || canCreate || canManageGroups || canManageMinistries || canManagePastoral || canManageUsers

    return {
      canRead,
      canCreate,
      canUpdate,
      canManageGroups,
      canManageMinistries,
      canManagePastoral,
      canCoordinatePastoral,
      canReadCalendar,
      canManageCalendar,
      canReadFollowups,
      canCreateFollowups,
      canUpdateFollowups,
      canSelfAccess,
      canManageUsers,
      canImportWorkbook: isAdmin,
      canReadGroups,
      canReadServices,
      canCalendar,
      canStructure,
      canReadPastoralTree,
      canLoadPeople,
      canReadAppointments: canReadFollowups,
      canCreateAppointments: canCreateFollowups,
      canUpdateAppointments: canUpdateFollowups
    }
  }, [user])
}
