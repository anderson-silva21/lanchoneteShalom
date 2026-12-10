import { productFormData } from '../utils/productFormData.js'

// Sempre same-origin /api: Vite (dev/preview) faz proxy; em produção o Express pode servir o dist.
// Evita upload grande cross-origin para :4000, que em alguns ambientes responde 413 sem JSON.
const defaultApiUrl = typeof window !== 'undefined'
  ? `${window.location.origin}/api`
  : 'http://localhost:4000/api'

const API_URL = import.meta.env?.VITE_API_URL || defaultApiUrl

let authToken = localStorage.getItem('lanchonete_token') || ''

export function setToken(token) {
  authToken = token || ''
  if (token) localStorage.setItem('lanchonete_token', token)
  else localStorage.removeItem('lanchonete_token')
}

export function getToken() {
  return authToken
}

async function readJson(response) {
  const contentType = String(response.headers.get('content-type') || '')
  const text = await response.text()
  if (!text) return {}
  if (contentType.includes('application/json') || /^[{[]/.test(text.trim())) {
    try {
      return JSON.parse(text)
    } catch {
      const error = new Error('Resposta inválida do servidor.')
      error.status = response.status
      throw error
    }
  }
  const error = new Error(
    contentType.includes('text/html') || text.trimStart().toLowerCase().startsWith('<!doctype')
      ? 'A API retornou HTML em vez de JSON. Verifique se o backend está no ar.'
      : 'Resposta inválida do servidor.'
  )
  error.status = response.status
  throw error
}

async function request(path, options = {}) {
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...options.headers
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body: options.body && !(options.body instanceof FormData) ? JSON.stringify(options.body) : options.body
  })

  if (!response.ok) {
    const errorPayload = await readJson(response).catch(() => ({}))
    const error = new Error(errorPayload.message || 'Não foi possível completar a acao.')
    error.payload = errorPayload
    error.status = response.status
    throw error
  }

  if (response.status === 204) return null
  return readJson(response)
}

async function download(path, filename) {
  const response = await fetch(`${API_URL}${path}`, {
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
  })

  if (!response.ok) throw new Error('Não foi possível baixar o arquivo.')

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/** Resolve URL de mídia protegida com API absoluta ou relativa (`VITE_API_URL=/api`). */
export function resolveProtectedMediaUrl(path, apiUrl = API_URL, origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4000') {
  if (!path) throw new Error('Imagem indisponível.')
  if (/^https?:\/\//i.test(path)) return path
  const base = /^https?:\/\//i.test(apiUrl) ? apiUrl : origin
  return new URL(path, base).href
}

export async function fetchProtectedImage(path) {
  const response = await fetch(resolveProtectedMediaUrl(path), {
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    cache: 'no-store'
  })
  if (!response.ok) throw new Error('Imagem indisponível.')
  const contentType = String(response.headers.get('content-type') || '')
  if (contentType.includes('text/html')) throw new Error('Imagem indisponível.')
  return URL.createObjectURL(await response.blob())
}

async function parseUploadResponse(response, fallbackMessage) {
  let payload = {}
  try {
    payload = await readJson(response)
  } catch (error) {
    if (response.ok) throw error
  }
  if (!response.ok) {
    const message = payload.message
      || (response.status === 413
        ? 'Arquivo grande demais (HTTP 413). O limite da API é 64 MB; se houver proxy/IIS/nginx, aumente o limite de body.'
        : `${fallbackMessage} (HTTP ${response.status})`)
    const error = new Error(message)
    error.status = response.status
    error.payload = payload
    throw error
  }
  return payload
}

async function uploadForm(path, formData) {
  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      body: formData
    })
  } catch (error) {
    throw new Error(
      error?.message?.includes('Failed to fetch')
        ? 'Não foi possível conectar à API para enviar o arquivo. Verifique se o backend está no ar.'
        : (error?.message || 'Não foi possível enviar o arquivo.'),
      { cause: error }
    )
  }
  return parseUploadResponse(response, 'Não foi possível enviar o arquivo.')
}

async function uploadBrotherPhoto(id, file) {
  const form = new FormData()
  form.append('photo', file)
  const response = await fetch(`${API_URL}/brothers/${id}/photo`, {
    method: 'PUT', headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}, body: form
  })
  return parseUploadResponse(response, 'Não foi possível enviar a foto.')
}

async function uploadBackup(file) {
  const response = await fetch(`${API_URL}/backup/import`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Backup-Filename': file.name,
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
    },
    body: file
  })
  return parseUploadResponse(response, 'Não foi possível importar o backup.')
}

export const api = {
  login: (username, password) => request('/auth/login', { method: 'POST', body: { username, password } }),
  me: () => request('/auth/me', { cache: 'no-store' }),
  changePassword: (payload) => request('/auth/change-password', { method: 'POST', body: payload }),
  users: () => request('/users'),
  createUser: (payload) => request('/users', { method: 'POST', body: payload }),
  updateUserRoles: (id, roles) => request(`/users/${id}/roles`, { method: 'PATCH', body: { roles } }),
  resetUserPassword: (id) => request(`/users/${id}/reset-password`, { method: 'POST' }),
  deleteUser: (id) => request(`/users/${id}`, { method: 'DELETE' }),
  updateUserBrotherPermissions: (id, permissions) => request(`/users/${id}/brother-permissions`, { method: 'PATCH', body: { permissions } }),
  brothers: (params = {}) => request(`/brothers?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  brotherAddressByPostalCode: (postalCode) => request(`/brothers/address-by-postal-code?${new URLSearchParams({ postal_code: postalCode })}`, { cache: 'no-store' }),
  brother: (id) => request(`/brothers/${id}`, { cache: 'no-store' }),
  createBrother: (payload) => request('/brothers', { method: 'POST', body: payload }),
  updateBrother: (id, payload) => request(`/brothers/${id}`, { method: 'PATCH', body: payload }),
  uploadBrotherPhoto,
  importBrotherWorkbook: (file) => { const form = new FormData(); form.append('workbook', file); return uploadForm('/brothers/import-workbook', form) },
  brotherPeople: () => request('/brothers/people', { cache: 'no-store' }),
  brotherGroups: () => request('/brothers/groups', { cache: 'no-store' }),
  brotherGroup: (id) => request(`/brothers/groups/${id}`, { cache: 'no-store' }),
  filterBrotherGroups: (filters = {}) => request(`/brothers/groups?${new URLSearchParams(Object.entries(filters).filter(([,value])=>value!==''&&value!==null&&value!==undefined))}`, { cache: 'no-store' }),
  createBrotherGroup: (payload) => request('/brothers/groups', { method: 'POST', body: payload }),
  updateBrotherGroup: (id, payload) => request(`/brothers/groups/${id}`, { method: 'PATCH', body: payload }),
  deleteBrotherGroup: (id) => request(`/brothers/groups/${id}`, { method: 'DELETE' }),
  addBrotherToGroup: (groupId, payload) => request(`/brothers/groups/${groupId}/members`, { method: 'POST', body: payload }),
  removeBrotherFromGroup: (groupId, membershipId, ended_on) => request(`/brothers/groups/${groupId}/members/${membershipId}/end`, { method: 'PATCH', body: { ended_on } }),
  transferBrotherGroup: (groupId, membershipId, payload) => request(`/brothers/groups/${groupId}/members/${membershipId}/transfer`, { method: 'POST', body: payload }),
  addGroupPastor: (groupId, payload) => request(`/brothers/groups/${groupId}/pastors`, { method: 'POST', body: payload }),
  endGroupPastor: (groupId, linkId, ended_on) => request(`/brothers/groups/${groupId}/pastors/${linkId}/end`, { method: 'PATCH', body: { ended_on } }),
  brotherMinistries: (filters = {}) => request(`/brothers/ministries?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value !== null && value !== undefined))}`, { cache: 'no-store' }),
  createBrotherMinistry: (payload) => request('/brothers/ministries', { method: 'POST', body: payload }),
  updateBrotherMinistry: (id, payload) => request(`/brothers/ministries/${id}`, { method: 'PATCH', body: payload }),
  deleteBrotherMinistry: (id) => request(`/brothers/ministries/${id}`, { method: 'DELETE' }),
  ministryStructure: (id) => request(`/brothers/ministries/${id}/structure`, { cache: 'no-store' }),
  organizationTree: () => request('/organization/tree', { cache: 'no-store' }),
  organizationChart: () => request('/organization/chart', { cache: 'no-store' }),
  saveOrganizationChartPositions: (payload) => request('/organization/chart/positions', { method: 'PUT', body: payload }),
  rebuildOrganizationChart: () => request('/organization/chart/rebuild', { method: 'POST', body: {} }),
  createOrganizationChartNode: (payload) => request('/organization/chart/nodes', { method: 'POST', body: payload }),
  updateOrganizationChartNode: (id, payload) => request(`/organization/chart/nodes/${id}`, { method: 'PATCH', body: payload }),
  deleteOrganizationChartNode: (id) => request(`/organization/chart/nodes/${id}`, { method: 'DELETE' }),
  createOrganizationChartEdge: (payload) => request('/organization/chart/edges', { method: 'POST', body: payload }),
  deleteOrganizationChartEdge: (id) => request(`/organization/chart/edges/${id}`, { method: 'DELETE' }),
  createOrganizationUnit: (payload) => request('/organization/units', { method: 'POST', body: payload }),
  updateOrganizationUnit: (id, payload) => request(`/organization/units/${id}`, { method: 'PATCH', body: payload }),
  organizationBoardSettings: () => request('/organization/board-settings', { cache: 'no-store' }),
  saveOrganizationBoardSettings: (payload) => request('/organization/board-settings', { method: 'PUT', body: payload }),
  createOrganizationService: (payload) => request('/organization/services', { method: 'POST', body: payload }),
  updateOrganizationService: (id, payload) => request(`/organization/services/${id}`, { method: 'PATCH', body: payload }),
  assignOrganizationResponsible: (id, payload) => request(`/organization/units/${id}/responsibles`, { method: 'POST', body: payload }),
  endOrganizationResponsible: (id, ended_on) => request(`/organization/responsibles/${id}/end`, { method: 'PATCH', body: { ended_on } }),
  createBrotherAndAssignOrganizationResponsible: (id, payload) => request(`/organization/units/${id}/responsibles/with-brother`, { method: 'POST', body: payload }),
  createBrotherAndAddMinistryMember: (id, payload) => request(`/organization/ministries/${id}/members/with-brother`, { method: 'POST', body: payload }),
  createMinistryNode: (id, payload) => request(`/brothers/ministries/${id}/nodes`, { method: 'POST', body: payload }),
  updateMinistryNode: (id, nodeId, payload) => request(`/brothers/ministries/${id}/nodes/${nodeId}`, { method: 'PATCH', body: payload }),
  addBrotherToMinistryNode: (id, nodeId, payload) => request(`/brothers/ministries/${id}/nodes/${nodeId}/members`, { method: 'POST', body: payload }),
  transferBrotherMinistry: (ministryId, membershipId, payload) => request(`/brothers/ministries/${ministryId}/members/${membershipId}/transfer`, { method: 'POST', body: payload }),
  addBrotherGroup: (id, payload) => request(`/brothers/${id}/groups`, { method: 'POST', body: payload }),
  endBrotherGroup: (id, membershipId, ended_on) => request(`/brothers/${id}/groups/${membershipId}/end`, { method: 'PATCH', body: { ended_on } }),
  addBrotherMinistry: (id, payload) => request(`/brothers/${id}/ministries`, { method: 'POST', body: payload }),
  endBrotherMinistry: (id, membershipId, ended_on) => request(`/brothers/${id}/ministries/${membershipId}/end`, { method: 'PATCH', body: { ended_on } }),
  brotherFollowups: (id) => request(`/brothers/${id}/followups`, { cache: 'no-store' }),
  createBrotherFollowup: (id, payload) => request(`/brothers/${id}/followups`, { method: 'POST', body: payload }),
  updateBrotherFollowup: (id, followupId, payload) => request(`/brothers/${id}/followups/${followupId}`, { method: 'PATCH', body: payload }),
  pastoralMe: () => request('/pastoral/me', { cache: 'no-store' }),
  pastoralOverview: () => request('/pastoral/overview', { cache: 'no-store' }),
  pastoralHome: () => request('/pastoral/home', { cache: 'no-store' }),
  pastoralOrgchart: () => request('/pastoral/orgchart', { cache: 'no-store' }),
  pastoralAssignRole: (payload) => request('/pastoral/roles', { method: 'POST', body: payload }),
  pastoralAssignSheep: (payload) => request('/pastoral/assignments', { method: 'POST', body: payload }),
  pastoralEndAssignment: (id, ended_on) => request(`/pastoral/assignments/${id}/end`, { method: 'PATCH', body: { ended_on } }),
  pastoralEndCoordinatorLink: (id, ended_on) => request(`/pastoral/coordinator-assignments/${id}/end`, { method: 'PATCH', body: { ended_on } }),
  pastoralCalendar: (from, to) => request(`/pastoral/calendar?${new URLSearchParams({ from, to })}`, { cache: 'no-store' }),
  calendarFeedPreferences: () => request('/calendar/me', { cache: 'no-store' }),
  saveCalendarFeedPreferences: (categories) => request('/calendar/me', { method: 'PUT', body: { categories } }),
  rotateCalendarFeedToken: () => request('/calendar/me/token', { method: 'POST', body: {} }),
  revokeCalendarFeed: () => request('/calendar/me', { method: 'DELETE' }),
  downloadCalendarExport: (period, categories) => download(`/calendar/export.ics?${new URLSearchParams({ period, categories: categories.join(',') })}`, 'shalom-calendar.ics'),
  pastoralSheep: () => request('/pastoral/sheep', { cache: 'no-store' }),
  pastoralSheepProfile: (id) => request(`/pastoral/sheep/${id}`, { cache: 'no-store' }),
  pastoralPastors: () => request('/pastoral/pastors', { cache: 'no-store' }),
  createPastoralAppointment: (payload) => request('/pastoral/appointments', { method: 'POST', body: payload }),
  pastoralAppointments: () => request('/pastoral/appointments', { cache: 'no-store' }),
  updatePastoralAppointment: (id, payload) => request(`/pastoral/appointments/${id}`, { method: 'PATCH', body: payload }),
  pastoralAppointmentHistory: (id) => request(`/pastoral/appointments/${id}/history`, { cache: 'no-store' }),
  createPastoralEvent: (payload) => request('/pastoral/events', { method: 'POST', body: payload }),
  createPersonalPastoralEvent: (payload) => request('/pastoral/personal-events', { method: 'POST', body: payload }),
  updatePersonalPastoralEvent: (id, payload) => request(`/pastoral/personal-events/${id}`, { method: 'PATCH', body: payload }),
  updatePersonalPastoralOccurrence: (id, date, payload) => request(`/pastoral/personal-events/${id}/occurrences/${date}`, { method: 'PUT', body: payload }),
  updatePastoralEvent: (id, payload) => request(`/pastoral/events/${id}`, { method: 'PATCH', body: payload }),
  updatePastoralOccurrence: (id, date, payload) => request(`/pastoral/events/${id}/occurrences/${date}`, { method: 'PUT', body: payload }),
  groupSchedules: (groupId) => request(`/pastoral/groups/${groupId}/schedules`, { cache: 'no-store' }),
  createGroupSchedule: (groupId, payload) => request(`/pastoral/groups/${groupId}/schedules`, { method: 'POST', body: payload }),
  updateGroupSchedule: (groupId, id, payload) => request(`/pastoral/groups/${groupId}/schedules/${id}`, { method: 'PATCH', body: payload }),
  updateGroupOccurrence: (id, date, payload) => request(`/pastoral/group-schedules/${id}/occurrences/${date}`, { method: 'PUT', body: payload }),
  pastoralUsers: () => request('/pastoral/users', { cache: 'no-store' }),
  createPastoralUser: (payload) => request('/pastoral/users', { method: 'POST', body: payload }),
  updatePastoralUser: (id, payload) => request(`/pastoral/users/${id}`, { method: 'PATCH', body: payload }),
  resetPastoralUserPassword: (id) => request(`/pastoral/users/${id}/reset-password`, { method: 'POST' }),
  dashboard: () => request('/analytics/dashboard', { cache: 'no-store' }),
  publicLibraryCategories: () => request('/public/library/categories', { cache: 'no-store' }),
  publicLibraryProducts: (params = {}) => request(`/public/library/products?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  publicLibraryProduct: (id) => request(`/public/library/products/${id}`, { cache: 'no-store' }),
  publicLibraryWhatsApp: (id) => request(`/public/library/products/${id}/whatsapp`, { cache: 'no-store' }),
  createPublicLibraryRequest: (payload) => request('/public/library/requests', { method: 'POST', body: payload }),
  publicLibraryRequest: (reference) => request(`/public/library/requests/${encodeURIComponent(reference)}`, { cache: 'no-store' }),
  selfServiceProducts: () => request('/public/self-service/products', { cache: 'no-store' }),
  createSelfServiceSale: (payload) => request('/public/self-service/sales', { method: 'POST', body: payload }),
  libraryDashboard: (params = {}) => request(`/library/dashboard?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  librarySpreadsheet: (params = {}) => request(`/library/spreadsheet?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  librarySpreadsheetOptions: () => request('/library/spreadsheet/options', { cache: 'no-store' }),
  downloadLibrarySpreadsheet: (params = {}, format = 'csv') => download(`/library/spreadsheet/export?${new URLSearchParams({ ...params, format })}`, `livraria.${format}`),
  librarySellers: () => request('/library/sellers', { cache: 'no-store' }),
  librarySellersByVisibility: (visibility = 'active') => request(`/library/sellers?${new URLSearchParams({ visibility })}`, { cache: 'no-store' }),
  createLibrarySeller: (payload) => request('/library/sellers', { method: 'POST', body: payload }),
  updateLibrarySeller: (id, payload) => request(`/library/sellers/${id}`, { method: 'PATCH', body: payload }),
  removeLibrarySeller: (id) => request(`/library/sellers/${id}`, { method: 'DELETE' }),
  librarySellerMonitoring: () => request('/library/seller-monitoring', { cache: 'no-store' }),
  libraryRequests: (params = {}) => request(`/library/requests?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  libraryRequest: (reference) => request(`/library/requests/${encodeURIComponent(reference)}`, { cache: 'no-store' }),
  updateLibraryRequestItems: (reference, payload) => request(`/library/requests/${encodeURIComponent(reference)}/items`, { method: 'PATCH', body: payload }),
  cancelLibraryRequest: (reference) => request(`/library/requests/${encodeURIComponent(reference)}/cancel`, { method: 'PATCH' }),
  reassignLibraryRequest: (reference, payload) => request(`/library/requests/${encodeURIComponent(reference)}/reassign`, { method: 'PATCH', body: payload }),
  convertLibraryRequest: (reference, payload) => request(`/library/requests/${encodeURIComponent(reference)}/convert`, { method: 'POST', body: payload }),
  libraryCategories: () => request('/library/categories', { cache: 'no-store' }),
  createLibraryCategory: (payload) => request('/library/categories', { method: 'POST', body: payload }),
  libraryProducts: (params = {}) => request(`/library/products?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  createLibraryProduct: (payload) => request('/library/products', { method: 'POST', body: productFormData(payload) }),
  updateLibraryProduct: (id, payload) => request(`/library/products/${id}`, { method: 'PATCH', body: productFormData(payload) }),
  createLibraryMovement: (payload) => request('/library/movements', { method: 'POST', body: payload }),
  libraryMovements: () => request('/library/movements?limit=120', { cache: 'no-store' }),
  createLibrarySale: (payload) => request('/library/sales', { method: 'POST', body: payload }),
  librarySales: () => request('/library/sales?limit=120', { cache: 'no-store' }),
  libraryInstallmentPlans: (params = {}) => request(`/library/installment-plans?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  libraryInstallmentPlan: (id) => request(`/library/installment-plans/${id}`, { cache: 'no-store' }),
  payLibraryInstallment: (id, payload) => request(`/library/installments/${id}/pay`, { method: 'PATCH', body: payload }),
  cancelLibraryInstallmentPlan: (id) => request(`/library/installment-plans/${id}/cancel`, { method: 'PATCH' }),
  products: (params = {}) => request(`/products?${new URLSearchParams(params)}`),
  posProducts: () => request('/products?catalog=pos'),
  productCategories: () => request('/products/categories'),
  createProduct: (product) => request('/products', { method: 'POST', body: productFormData(product) }),
  importProducts: (payload) => request('/products/import', { method: 'POST', body: payload }),
  productHistory: (id) => request(`/products/${id}/history`, { cache: 'no-store' }),
  updateProduct: (id, product) => request(`/products/${id}`, { method: 'PATCH', body: productFormData(product) }),
  updateProductPosVisibility: (id, visible_in_pos) => request(`/products/${id}/pos-visibility`, { method: 'PATCH', body: { visible_in_pos } }),
  deleteProduct: (id, payload) => request(`/products/${id}`, { method: 'DELETE', body: payload }),
  combos: () => request('/combos'),
  managedCombos: () => request('/combos/manage'),
  createCombo: (combo) => request('/combos', { method: 'POST', body: combo }),
  updateCombo: (id, combo) => request(`/combos/${id}`, { method: 'PATCH', body: combo }),
  deleteCombo: (id) => request(`/combos/${id}`, { method: 'DELETE' }),
  createSale: (sale) => request('/sales', { method: 'POST', body: sale }),
  generatePix: (amountCents, signal) => request('/pix/gerar', { method: 'POST', body: { amountCents }, signal }),
  pendingPayments: () => request('/sales/pending', { cache: 'no-store' }),
  cashClosing: (params = {}) => request(`/sales/closing?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  saveCashClosing: (payload) => request('/sales/closing', { method: 'POST', body: payload }),
  confirmSalePayment: (id, payload) => request(`/sales/${id}/payment`, { method: 'PATCH', body: payload }),
  updateSaleItemCost: (saleId, itemId, payload) => request(`/sales/${saleId}/items/${itemId}/cost`, { method: 'PATCH', body: payload }),
  events: () => request('/sales/events'),
  createEvent: (event) => request('/sales/events', { method: 'POST', body: event }),
  updateEvent: (id, event) => request(`/sales/events/${id}`, { method: 'PATCH', body: event }),
  sales: () => request('/sales?limit=80'),
  movements: () => request('/inventory/movements'),
  batches: (params = {}) => request(`/inventory/batches?${new URLSearchParams(params)}`),
  updateBatch: (id, payload) => request(`/inventory/batches/${id}`, { method: 'PATCH', body: payload }),
  productStock: (id, params = {}) => request(`/inventory/products/${id}/stock?${new URLSearchParams(params)}`),
  createMovement: (movement) => request('/inventory/movements', { method: 'POST', body: movement }),
  sheets: () => request('/spreadsheet/sheets'),
  sheet: (sheet) => request(`/spreadsheet/${sheet}`),
  downloadSheet: (sheet, params = {}, format = 'csv') => download(`/spreadsheet/${sheet}/export?${new URLSearchParams({ ...params, format })}`, `planilha-${sheet}.${format}`),
  updateSheetProduct: (id, payload) => request(`/spreadsheet/produtos/${id}`, { method: 'PATCH', body: payload }),
  updateSheetSale: (id, payload) => request(`/spreadsheet/vendas/${id}`, { method: 'PATCH', body: payload }),
  deleteSheetSale: (id, payload) => request(`/spreadsheet/vendas/${id}`, { method: 'DELETE', body: payload }),
  confirmSheetSalePayment: (id, payload) => request(`/spreadsheet/vendas/${id}`, { method: 'PATCH', body: payload }),
  updateSheetMovement: (id, payload) => request(`/spreadsheet/movimentacoes/${id}`, { method: 'PATCH', body: payload }),
  setupStatus: () => request('/system/setup-status', { cache: 'no-store' }),
  updateInitialLoad: (payload) => request('/system/initial-load', { method: 'PATCH', body: payload }),
  systemHealth: () => request('/system/health', { cache: 'no-store' }),
  auditLogs: (params = {}) => request(`/system/audit-logs?${new URLSearchParams(params)}`, { cache: 'no-store' }),
  telegramAlertsStatus: () => request('/system/telegram-alerts', { cache: 'no-store' }),
  updateTelegramAlerts: (payload) => request('/system/telegram-alerts', { method: 'PATCH', body: payload }),
  testTelegramAlerts: () => request('/system/telegram-alerts/test', { method: 'POST' }),
  resetOperationalData: (payload) => request('/system/reset-operational-data', { method: 'POST', body: payload }),
  backup: () => request('/backup', { method: 'POST' }),
  backups: () => request('/backup'),
  downloadBackup: (file) => download(`/backup/${encodeURIComponent(file)}/download`, file),
  importBackup: (file) => uploadBackup(file),
  restoreBackup: (file, payload) => request(`/backup/${encodeURIComponent(file)}/restore`, { method: 'POST', body: payload }),
}
