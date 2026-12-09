const coordinatorPermissions = new Set([
  'brothers:read',
  'brothers:create',
  'brothers:update',
  'brothers:groups:manage',
  'brothers:ministries:manage',
  'brothers:pastoral:manage',
  'brothers:calendar:read',
  'brothers:calendar:manage',
  'brothers:followups:read',
  'brothers:followups:create',
  'brothers:followups:update'
])

export function hasBrotherPermission(subject, permission) {
  const permissions = subject?.brother_permissions || []

  if (subject?.role === 'admin' || subject?.roles?.includes('admin')) return true
  if (permissions.includes('brothers:pastoral:coordinate') && coordinatorPermissions.has(permission)) return true
  if (permissions.includes('brothers:calendar:manage') && permission === 'brothers:calendar:read') return true

  return permissions.includes(permission)
}
