const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { hasBrotherPermission } = require('../services/brotherPermissionsService');
const { recordAudit } = require('../services/auditService');
const { db } = require('../db');
const { brazilDate, parseBrazilTimestamp } = require('../utils/time');
const { generateCalendarIcs } = require('../utils/icalendar');
const {
  CALENDAR_CATEGORIES,
  calendarItems,
  exportRange,
  getFeedSubscription,
  markFeedAccessed,
  maxLastModified,
  preferences,
  revokeFeedToken,
  rotateFeedToken,
  savePreferences,
  validateCategories
} = require('../services/calendarFeedService');

const router = express.Router();
const privateCalendarRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Muitas requisicoes de calendário. Tente novamente em instantes.' }
});
const publicFeedRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: 'Muitas consultas ao calendário. Tente novamente em instantes.'
});

const categoriesSchema = z.object({
  general: z.boolean(), services: z.boolean(), groups: z.boolean(), pastoral: z.boolean(), personal: z.boolean()
}).strict();

function feedBaseUrl(req) {
  const configured = String(process.env.CALENDAR_FEED_BASE_URL || '').trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
      return url.toString().replace(/\/+$/, '');
    } catch {
      return null;
    }
  }
  if (process.env.NODE_ENV === 'production') return null;
  return `${req.protocol}://${req.get('host')}/api`;
}

function buildFeedUrl(req, token) {
  const base = feedBaseUrl(req);
  if (!base) return null;
  return `${base}/calendar/feeds/${token}.ics`;
}

function getRangeForFeed() {
  const today = brazilDate();
  const end = new Date(`${today}T12:00:00Z`);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);
  return { from: today, to: end.toISOString().slice(0, 10) };
}

function calendarResponse(req, res, items, userId, range, fallbackModified, download = false) {
  const now = new Date();
  const domain = (() => {
    try { return new URL(String(process.env.CALENDAR_FEED_BASE_URL || 'https://calendar.shalom')).host; } catch { return 'calendar.shalom'; }
  })();
  const body = generateCalendarIcs(items, { userId, domain, rangeEnd: range.to, now });
  const etag = `"${require('node:crypto').createHash('sha256').update(body).digest('hex')}"`;
  const lastModified = parseBrazilTimestamp(maxLastModified(items, fallbackModified)) || now;
  const lastModifiedHttp = lastModified.toUTCString();
  res.set({
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="shalom-calendar.ics"`,
    'Cache-Control': 'private, max-age=0, must-revalidate',
    ETag: etag,
    'Last-Modified': lastModifiedHttp
  });
  const ifNoneMatch = reqHeader(req, 'if-none-match');
  const ifModifiedSince = Date.parse(reqHeader(req, 'if-modified-since'));
  const matchesEtag = ifNoneMatch.split(',').map((value) => value.trim()).some((value) => value === etag || value === `W/${etag}`);
  if (matchesEtag || (!ifNoneMatch && Number.isFinite(ifModifiedSince) && lastModified.getTime() <= ifModifiedSince)) {
    return res.status(304).end();
  }
  return res.status(200).send(body);
}

function reqHeader(req, name) {
  return String(req.get(name) || '').trim();
}

function canAccessCalendar(user) {
  return ['brothers:calendar:read','brothers:calendar:manage','brothers:followups:read','brothers:followups:create','brothers:self:access']
    .some((permission) => hasBrotherPermission(user, permission));
}

function requireCalendarAccess(req, res, next) {
  if (!canAccessCalendar(req.user)) return res.status(403).json({ message: 'Acesso ao calendário não autorizado.' });
  return next();
}

router.get('/feeds/:token.ics', publicFeedRateLimit, (req, res) => {
  if (process.env.NODE_ENV === 'production' && !req.secure) {
    return res.status(426).json({ message: 'O feed de calendário exige conexão HTTPS.' });
  }
  const subscription = getFeedSubscription(req.params.token);
  if (!subscription) return res.status(404).json({ message: 'Feed de calendário indisponivel.' });

  const range = getRangeForFeed();
  const items = calendarItems(subscription.user, subscription.categories, range);
  markFeedAccessed(subscription.user.id);
  return calendarResponse(req, res, items, subscription.user.id, range, new Date().toISOString());
});

router.use(privateCalendarRateLimit, authenticate, requireCalendarAccess);

router.get('/me', (req, res) => {
  const result = preferences(req.user.id);
  if (!result) return res.status(403).json({ message: 'Acesso ao calendário não autorizado.' });
  return res.json(result);
});

router.put('/me', (req, res) => {
  if (!feedBaseUrl(req)) return res.status(503).json({ message: 'Configure uma URL base HTTPS para disponibilizar a assinatura do calendário.' });
  const categories = categoriesSchema.parse(req.body.categories);
  const saved = savePreferences(req.user.id, categories);
  const feedUrl = saved.token ? buildFeedUrl(req, saved.token) : null;
  if (saved.token && !feedUrl) return res.status(503).json({ message: 'Configure uma URL base HTTPS para disponibilizar a assinatura do calendário.' });
  if (saved.token) recordAudit({ req, strict: true, action: 'calendar.feed.create', entityType: 'calendar_feed', entityId: req.user.id, summary: 'Assinatura do calendário criada.' });
  return res.json({ ...saved.preferences, ...(feedUrl ? { feed_url: feedUrl } : {}) });
});

router.post('/me/token', (req, res) => {
  if (!feedBaseUrl(req)) return res.status(503).json({ message: 'Configure uma URL base HTTPS para disponibilizar a assinatura do calendário.' });
  const rotated = rotateFeedToken(req.user.id);
  const feedUrl = buildFeedUrl(req, rotated.token);
  if (!feedUrl) return res.status(503).json({ message: 'Configure uma URL base HTTPS para disponibilizar a assinatura do calendário.' });
  recordAudit({ req, strict: true, action: 'calendar.feed.rotate', entityType: 'calendar_feed', entityId: req.user.id, summary: 'Endereço de assinatura do calendário renovado.' });
  return res.json({ ...rotated.preferences, feed_url: feedUrl });
});

router.delete('/me', (req, res) => {
  revokeFeedToken(req.user.id);
  recordAudit({ req, strict: true, action: 'calendar.feed.revoke', entityType: 'calendar_feed', entityId: req.user.id, summary: 'Assinatura do calendário revogada.' });
  return res.json({ active: false });
});

router.get('/export.ics', (req, res) => {
  const period = String(req.query.period || '30d');
  const range = exportRange(period);
  const stored = preferences(req.user.id);
  const defaults = stored?.categories || {};
  const categories = req.query.categories
    ? Object.fromEntries(CALENDAR_CATEGORIES.map(({ id }) => [id, String(req.query.categories).split(',').includes(id)]))
    : defaults;
  const parsed = categoriesSchema.parse(categories);
  const authorizedCategories = validateCategories(req.user, parsed);
  const items = calendarItems(req.user, authorizedCategories, range);
  return calendarResponse(req, res, items, req.user.id, range, new Date().toISOString(), true);
});

module.exports = router;
