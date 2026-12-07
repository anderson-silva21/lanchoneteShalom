const { createHash, randomBytes } = require('node:crypto');
const { db } = require('../db');
const { getBrotherPermissions, hasBrotherPermission } = require('./brotherPermissionsService');
const { getUserRoles } = require('./userRolesService');
const { listCalendar } = require('./pastoralService');
const { brazilDate } = require('../utils/time');

const CALENDAR_CATEGORIES = [
  { id: 'general', label: 'Eventos gerais da Obra' },
  { id: 'services', label: 'Eventos dos serviços e ministérios' },
  { id: 'groups', label: 'Grupos de oração' },
  { id: 'pastoral', label: 'Acompanhamentos pastorais' },
  { id: 'personal', label: 'Compromissos pessoais' }
];

function hashFeedToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function issueFeedToken() {
  return randomBytes(32).toString('hex');
}

function feedUser(userId) {
  const user = db.prepare('SELECT id,role,active FROM users WHERE id=?').get(userId);
  if (!user || !user.active) return null;
  return {
    ...user,
    roles: getUserRoles(user.id),
    brother_permissions: getBrotherPermissions(user.id)
  };
}

function canAccessCalendar(user) {
  return ['brothers:calendar:read','brothers:calendar:manage','brothers:followups:read','brothers:followups:create','brothers:self:access']
    .some((permission) => hasBrotherPermission(user, permission));
}

function availableCategories(user) {
  const canCalendar = canAccessCalendar(user);
  return {
    general: canCalendar,
    services: canCalendar,
    groups: canCalendar,
    pastoral: canCalendar && ['brothers:followups:read','brothers:followups:create','brothers:self:access']
      .some((permission) => hasBrotherPermission(user, permission)),
    personal: canCalendar && ['brothers:followups:create','brothers:self:access']
      .some((permission) => hasBrotherPermission(user, permission))
  };
}

function parseCategories(value) {
  try {
    const parsed = JSON.parse(value || '{}');
    return Object.fromEntries(CALENDAR_CATEGORIES.map(({ id }) => [id, parsed[id] === true]));
  } catch {
    return Object.fromEntries(CALENDAR_CATEGORIES.map(({ id }) => [id, false]));
  }
}

function preferences(userId) {
  const user = feedUser(userId);
  if (!user || !canAccessCalendar(user)) return null;
  const subscription = db.prepare('SELECT categories,token_hash,revoked_at,last_accessed_at,updated_at FROM calendar_feed_subscriptions WHERE user_id=?').get(userId);
  const available = availableCategories(user);
  const saved = parseCategories(subscription?.categories);
  const categories = Object.fromEntries(CALENDAR_CATEGORIES.map(({ id }) => [id, subscription ? saved[id] && available[id] : available[id]]));
  return {
    categories,
    available_categories: CALENDAR_CATEGORIES.map(({ id, label }) => ({ id, label, available: available[id] })),
    active: Boolean(subscription?.token_hash && !subscription.revoked_at),
    configured: Boolean(subscription),
    revoked: Boolean(subscription?.revoked_at),
    last_accessed_at: subscription?.last_accessed_at || null,
    updated_at: subscription?.updated_at || null
  };
}

function validateCategories(user, requested) {
  const available = availableCategories(user);
  for (const { id } of CALENDAR_CATEGORIES) {
    if (requested[id] && !available[id]) {
      throw Object.assign(new Error('Uma ou mais categorias não estão disponíveis para este usuário.'), { status: 403 });
    }
  }
  return Object.fromEntries(CALENDAR_CATEGORIES.map(({ id }) => [id, requested[id] && available[id]]));
}

function savePreferences(userId, categories) {
  const user = feedUser(userId);
  if (!user || !canAccessCalendar(user)) throw Object.assign(new Error('Acesso ao calendário não autorizado.'), { status: 403 });
  const normalized = validateCategories(user, categories);
  const existing = db.prepare('SELECT token_hash,revoked_at FROM calendar_feed_subscriptions WHERE user_id=?').get(userId);
  const token = !existing ? issueFeedToken() : null;
  const tokenHash = token ? hashFeedToken(token) : existing.token_hash;
  db.prepare(`INSERT INTO calendar_feed_subscriptions (user_id,token_hash,categories,created_at,updated_at,revoked_at)
    VALUES (?,?,?,datetime('now','-3 hours'),datetime('now','-3 hours'),NULL)
    ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,categories=excluded.categories,updated_at=excluded.updated_at,
      revoked_at=CASE WHEN calendar_feed_subscriptions.token_hash IS NULL THEN NULL ELSE calendar_feed_subscriptions.revoked_at END`)
    .run(userId, tokenHash, JSON.stringify(normalized));
  return { token, preferences: preferences(userId) };
}

function rotateFeedToken(userId) {
  const user = feedUser(userId);
  if (!user || !canAccessCalendar(user)) throw Object.assign(new Error('Acesso ao calendário não autorizado.'), { status: 403 });
  const token = issueFeedToken();
  const tokenHash = hashFeedToken(token);
  db.prepare(`INSERT INTO calendar_feed_subscriptions (user_id,token_hash,categories,created_at,updated_at,revoked_at)
    VALUES (?,?,?,datetime('now','-3 hours'),datetime('now','-3 hours'),NULL)
    ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,updated_at=excluded.updated_at,revoked_at=NULL`)
    .run(userId, tokenHash, JSON.stringify(Object.fromEntries(CALENDAR_CATEGORIES.map(({ id }) => [id, availableCategories(user)[id]]))));
  return { token, preferences: preferences(userId) };
}

function revokeFeedToken(userId) {
  db.prepare("UPDATE calendar_feed_subscriptions SET revoked_at=datetime('now','-3 hours'),updated_at=datetime('now','-3 hours') WHERE user_id=? AND token_hash IS NOT NULL AND revoked_at IS NULL")
    .run(userId);
}

function getFeedSubscription(token) {
  if (!/^[a-f\d]{64}$/i.test(token)) return null;
  const subscription = db.prepare('SELECT user_id,categories,token_hash,revoked_at FROM calendar_feed_subscriptions WHERE token_hash=?').get(hashFeedToken(token));
  if (!subscription || subscription.revoked_at) return null;
  const user = feedUser(subscription.user_id);
  if (!user || !canAccessCalendar(user)) return null;
  const available = availableCategories(user);
  const stored = parseCategories(subscription.categories);
  const categories = Object.fromEntries(CALENDAR_CATEGORIES.map(({ id }) => [id, stored[id] && available[id]]));
  return { user, categories };
}

function markFeedAccessed(userId) {
  db.prepare("UPDATE calendar_feed_subscriptions SET last_accessed_at=datetime('now','-3 hours') WHERE user_id=? AND revoked_at IS NULL").run(userId);
}

function itemCategories(item, userId) {
  if (item.event_type === 'pastoral_appointment') return ['pastoral'];
  if (item.visibility === 'private') return Number(item.responsible_user_id) === Number(userId) ? ['personal'] : [];
  const categories = [];
  if (item.service_id) categories.push('services');
  if (item.group_id || item.event_type === 'prayer_group') categories.push('groups');
  if (!categories.length) categories.push('general');
  return categories;
}

function filterCalendarItems(items, userId, categories) {
  return items.filter((item) => itemCategories(item, userId).some((category) => categories[category]));
}

function addDays(value, count) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

function addMonths(value, count) {
  const date = new Date(`${value}T12:00:00Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

function exportRange(period) {
  const today = brazilDate();
  if (period === '30d') return { from: today, to: addDays(today, 29) };
  if (period === '90d') return { from: today, to: addDays(today, 89) };
  if (period === '12m') return { from: today, to: addDays(addMonths(today, 12), -1) };
  if (period !== 'all') throw Object.assign(new Error('Período de exportação inválido.'), { status: 400 });

  const bounds = db.prepare(`SELECT
      MIN(event_date) AS first_event, MAX(COALESCE(recurrence_until,event_date)) AS last_event
    FROM community_events`).get();
  const groupBounds = db.prepare('SELECT MIN(starts_on) AS first_group, MAX(COALESCE(ends_on,starts_on)) AS last_group FROM prayer_group_schedules').get();
  const followupBounds = db.prepare('SELECT MIN(occurred_on) AS first_followup, MAX(occurred_on) AS last_followup FROM brother_followups').get();
  const starts = [bounds.first_event, groupBounds.first_group, followupBounds.first_followup].filter(Boolean).sort();
  const ends = [bounds.last_event, groupBounds.last_group, followupBounds.last_followup, addMonths(today, 12)].filter(Boolean).sort();
  return { from: starts[0] || today, to: ends[ends.length - 1] || addMonths(today, 12) };
}

function calendarItems(user, categories, range) {
  return filterCalendarItems(listCalendar(user, range.from, range.to, { includeCancelled: true }), user.id, categories);
}

function maxLastModified(items, fallback) {
  return items.map((item) => item.updated_at).filter(Boolean).sort().at(-1) || fallback;
}

module.exports = {
  CALENDAR_CATEGORIES,
  availableCategories,
  calendarItems,
  exportRange,
  feedUser,
  getFeedSubscription,
  hashFeedToken,
  issueFeedToken,
  markFeedAccessed,
  maxLastModified,
  preferences,
  revokeFeedToken,
  rotateFeedToken,
  savePreferences,
  validateCategories
};
