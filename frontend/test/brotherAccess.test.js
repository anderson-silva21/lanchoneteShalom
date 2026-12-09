import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasBrotherPermission } from '../src/components/brothers/access.js'

test('coordenação recebe as permissões operacionais previstas no módulo', () => {
  const coordinator = { role: 'brothers', brother_permissions: ['brothers:pastoral:coordinate'] }

  for (const permission of [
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
  ]) {
    assert.equal(hasBrotherPermission(coordinator, permission), true, permission)
  }

  assert.equal(hasBrotherPermission(coordinator, 'brothers:users:manage'), false)
})

test('admin tem acesso ao módulo e outros perfis recebem somente concessões explícitas', () => {
  assert.equal(hasBrotherPermission({ roles: ['admin'], brother_permissions: [] }, 'brothers:users:manage'), true)
  assert.equal(hasBrotherPermission({ role: 'brothers', brother_permissions: ['brothers:calendar:manage'] }, 'brothers:calendar:read'), true)
  assert.equal(hasBrotherPermission({ role: 'brothers', brother_permissions: [] }, 'brothers:read'), false)
})
