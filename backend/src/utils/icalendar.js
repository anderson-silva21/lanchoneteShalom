const { parseBrazilTimestamp } = require('./time');

const LINE_LIMIT_BYTES = 75;

function escapeText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldLine(line) {
  const output = [];
  let current = '';
  let currentBytes = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character, 'utf8');
    if (currentBytes + bytes > LINE_LIMIT_BYTES) {
      output.push(current);
      current = ` ${character}`;
      currentBytes = 1 + bytes;
    } else {
      current += character;
      currentBytes += bytes;
    }
  }
  output.push(current);
  return output.join('\r\n');
}

function compactDate(value) {
  return String(value || '').slice(0, 10).replace(/-/g, '');
}

function compactUtc(value) {
  const date = value instanceof Date ? value : parseBrazilTimestamp(value);
  if (!date || !Number.isFinite(date.getTime())) return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function localDateTimeUtc(date, time = '00:00') {
  return compactUtc(`${date} ${time}:00`);
}

function recurrenceUntilUtc(date, timed) {
  if (!date) return '';
  if (!timed) return compactDate(date);
  return compactUtc(`${date} 23:59:59`);
}

function datePlusOne(value) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function statusLine(status) {
  if (status === 'cancelled') return 'STATUS:CANCELLED';
  if (status === 'completed') return 'STATUS:CONFIRMED';
  return 'STATUS:CONFIRMED';
}

function sequenceFor(item) {
  const modified = item.updated_at ? parseBrazilTimestamp(item.updated_at) : null;
  return Number.isFinite(modified?.getTime()) ? Math.floor(modified.getTime() / 1000) : 0;
}

function eventLines(item, { uid, now, rangeEnd, override = false }) {
  const date = item.occurrence_date;
  const startTime = item.start_time || '';
  const endTime = item.end_time || '';
  const timed = Boolean(startTime);
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${compactUtc(item.created_at || item.updated_at || now)}`,
    `LAST-MODIFIED:${compactUtc(item.updated_at || now)}`,
    `SEQUENCE:${sequenceFor(item)}`,
    timed ? `DTSTART:${localDateTimeUtc(date, startTime)}` : `DTSTART;VALUE=DATE:${compactDate(date)}`
  ];

  if (endTime && timed) lines.push(`DTEND:${localDateTimeUtc(date, endTime)}`);
  else if (!timed) lines.push(`DTEND;VALUE=DATE:${compactDate(datePlusOne(date))}`);

  if (override && item.series_date) {
    const recurrenceDate = item.series_date;
    const recurrenceTime = item.recurrence_start_time || startTime;
    lines.push(timed
      ? `RECURRENCE-ID:${localDateTimeUtc(recurrenceDate, recurrenceTime || '00:00')}`
      : `RECURRENCE-ID;VALUE=DATE:${compactDate(recurrenceDate)}`);
  }

  if (item.recurrence && !override) {
    const interval = Math.max(1, Number(item.recurrence_interval) || 1);
    const until = item.recurrence_until && item.recurrence_until < rangeEnd ? item.recurrence_until : rangeEnd;
    const untilValue = recurrenceUntilUtc(until, timed);
    lines.push(`RRULE:FREQ=WEEKLY;INTERVAL=${interval}${untilValue ? `;UNTIL=${untilValue}` : ''}`);
  }

  const title = item.event_type === 'pastoral_appointment' ? 'Acompanhamento pastoral' : item.title;
  lines.push(`SUMMARY:${escapeText(title)}`);
  if (item.event_type !== 'pastoral_appointment' && item.visibility !== 'private' && item.description) {
    lines.push(`DESCRIPTION:${escapeText(item.description)}`);
  }
  if (item.location) lines.push(`LOCATION:${escapeText(item.location)}`);
  lines.push(statusLine(item.status));
  lines.push('END:VEVENT');
  return lines;
}

function generateCalendarIcs(items, { userId, domain = 'calendar.shalom', rangeEnd, now = new Date() }) {
  const lines = [
    'BEGIN:VCALENDAR',
    'PRODID:-//Shalom//Gestao de Irmaos//PT-BR',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Gestão de Irmãos'
  ];
  const series = new Map();
  const standalone = [];

  for (const item of items) {
    if (item.recurrence && item.series_date) {
      const kind = item.event_type === 'prayer_group' ? 'group' : 'event';
      const key = `${kind}-${item.source_id}-${userId}`;
      const entry = series.get(key) || { uid: `${key}@${domain}`, master: null, overrides: [] };
      if (item.has_override || item.occurrence_date !== item.series_date) entry.overrides.push(item);
      else if (!entry.master) entry.master = item;
      series.set(key, entry);
    } else {
      const kind = item.event_type === 'pastoral_appointment' ? 'followup' : 'event';
      standalone.push({ item, uid: `${kind}-${item.source_id || item.id}-${userId}@${domain}` });
    }
  }

  for (const entry of series.values()) {
    const master = entry.master || entry.overrides[0];
    if (master) lines.push(...eventLines(master, { uid: entry.uid, now, rangeEnd }));
    for (const item of entry.overrides) lines.push(...eventLines(item, { uid: entry.uid, now, rangeEnd, override: true }));
  }
  for (const { item, uid } of standalone) lines.push(...eventLines(item, { uid, now, rangeEnd }));
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

module.exports = { escapeText, foldLine, generateCalendarIcs };
