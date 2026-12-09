const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { randomBytes } = require('node:crypto');

function futureDate(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shalom-calendar-feed-'));
process.env.DB_PATH = path.join(tempDir, 'calendar-feed.sqlite');
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.CALENDAR_FEED_BASE_URL = 'https://calendar.example.test/api';

const { db, initDatabase } = require('../src/db');
initDatabase();
const { publicUser, signUser } = require('../src/middleware/auth');
const app = express();
app.use(express.json());
app.use('/api/brothers', require('../src/routes/brothers'));
app.use('/api/pastoral', require('../src/routes/pastoral'));
app.use('/api/calendar', require('../src/routes/calendarFeeds'));
app.use(require('../src/middleware/errorHandler'));

let server;
let baseUrl;
let adminToken;
let adminId;

test.before(async () => {
  const admin = db.prepare("SELECT * FROM users WHERE role='admin' LIMIT 1").get();
  adminId = admin.id;
  adminToken = signUser(publicUser(admin));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (db.open) db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function request(route, options = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.auth === false ? {} : { authorization: `Bearer ${options.token || adminToken}` }),
      ...options.headers
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  return { response, body: await response.text() };
}

test('feed ICS exige token individual, reflete recorrencias e protege notas pastorais', async () => {
  const created = await request('/pastoral/events', {
    method: 'POST',
    body: {
      title: 'Encontro comunitario', event_type: 'work', event_date: '2026-12-01',
      start_time: '19:00', end_time: '20:00', visibility: 'community', status: 'scheduled',
      recurrence_interval: 1, recurrence_until: '2026-12-15', responsible_user_id: adminId
    }
  });
  assert.equal(created.response.status, 201, created.body);
  const createdEvent = JSON.parse(created.body);
  const cancelledOccurrence = await request(`/pastoral/events/${createdEvent.id}/occurrences/2026-12-08`, {
    method: 'PUT', body: { status: 'cancelled' }
  });
  assert.equal(cancelledOccurrence.response.status, 200, cancelledOccurrence.body);

  const brother = await request('/brothers', { method: 'POST', body: { full_name: 'Irmão com acompanhamento' } });
  assert.equal(brother.response.status, 201, brother.body);
  const appointment = await request('/pastoral/appointments', {
    method: 'POST',
    body: {
      brother_id: JSON.parse(brother.body).id, occurred_on: futureDate(3), start_time: '15:00', end_time: '15:30',
      category: 'pastoral', notes: 'NOTA PASTORAL CONFIDENCIAL', location: 'Sala reservada'
    }
  });
  assert.equal(appointment.response.status, 201, appointment.body);

  const feedSettings = await request('/calendar/me', {
    method: 'PUT',
    body: { categories: { general: true, services: false, groups: false, pastoral: true, personal: false } }
  });
  assert.equal(feedSettings.response.status, 200, feedSettings.body);
  const settings = JSON.parse(feedSettings.body);
  assert.match(settings.feed_url, /^https:\/\/calendar\.example\.test\/api\/calendar\/feeds\/[a-f\d]{64}\.ics$/);

  const feed = await request(new URL(settings.feed_url).pathname.replace('/api', ''), { auth: false });
  assert.equal(feed.response.status, 200, feed.body);
  assert.match(feed.response.headers.get('content-type'), /text\/calendar/i);
  assert.match(feed.body, /BEGIN:VCALENDAR/);
  assert.match(feed.body, /BEGIN:VEVENT/);
  assert.match(feed.body, /RRULE:FREQ=WEEKLY;INTERVAL=1/);
  assert.match(feed.body, /SUMMARY:Encontro comunitario/);
  assert.doesNotMatch(feed.body, /NOTA PASTORAL CONFIDENCIAL/);
  assert.match(feed.body, /RECURRENCE-ID:20261208T220000Z/);
  assert.match(feed.body, /SUMMARY:Acompanhamento pastoral/);
  assert.doesNotMatch(feed.body, /Irmao com acompanhamento/);
  assert.match(feed.body, /LOCATION:Sala reservada/);
  assert.ok(feed.body.split('\r\n').every((line) => Buffer.byteLength(line, 'utf8') <= 75));
  const cachedFeed = await request(new URL(settings.feed_url).pathname.replace('/api', ''), {
    auth: false, headers: { 'if-none-match': feed.response.headers.get('etag') }
  });
  assert.equal(cachedFeed.response.status, 304);

  const download = await request('/calendar/export.ics?period=30d');
  assert.equal(download.response.status, 200, download.body);
  assert.match(download.response.headers.get('content-disposition'), /attachment; filename="shalom-calendar\.ics"/);
  assert.match(download.body, /BEGIN:VCALENDAR/);

  const oldFeedPath = new URL(settings.feed_url).pathname.replace('/api', '');
  const rotated = await request('/calendar/me/token', { method: 'POST' });
  assert.equal(rotated.response.status, 200, rotated.body);
  const newFeedPath = new URL(JSON.parse(rotated.body).feed_url).pathname.replace('/api', '');
  assert.equal((await request(oldFeedPath, { auth: false })).response.status, 404);
  assert.equal((await request(newFeedPath, { auth: false })).response.status, 200);
  const revoked = await request('/calendar/me', { method: 'DELETE' });
  assert.equal(revoked.response.status, 200, revoked.body);
  const afterRevocation = await request(newFeedPath, { auth: false });
  assert.equal(afterRevocation.response.status, 404);
  assert.doesNotMatch(afterRevocation.body, /calendar\.example\.test|token|encontro/i);
});
