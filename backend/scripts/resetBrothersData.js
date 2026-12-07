const fs = require('fs');
const path = require('path');

process.env.DB_PATH = process.env.DB_PATH || path.resolve(__dirname, '../../database/lanchonete.dev.sqlite');
const { db, dbPath } = require('../src/db');

const photoDir = path.join(path.dirname(dbPath), 'uploads', 'brothers');
const tables = [
  'brother_followup_history',
  'brother_followups',
  'brother_history',
  'brother_group_memberships',
  'brother_ministry_memberships',
  'brother_pastoral_roles',
  'brother_account_links',
  'pastoral_assignments',
  'pastoral_coordinator_assignments',
  'prayer_group_pastors',
  'prayer_group_occurrences',
  'prayer_group_schedules',
  'prayer_group_history',
  'ministry_structure_history',
  'ministry_structure_nodes',
  'ministry_responsibility_assignments',
  'ministry_history',
  'organizational_unit_assignments',
  'organizational_unit_history',
  'community_event_participants',
  'community_event_occurrences',
  'community_events',
  'brothers',
  'prayer_groups',
  'ministries',
  'organizational_units'
];

const existing = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name));

db.exec('PRAGMA foreign_keys = OFF; BEGIN;');
for (const table of tables) {
  if (!existing.has(table)) continue;
  db.exec(`DELETE FROM ${table};`);
}
db.exec('COMMIT; PRAGMA foreign_keys = ON;');

if (fs.existsSync(photoDir)) {
  for (const entry of fs.readdirSync(photoDir, { withFileTypes: true })) {
    if (entry.isFile()) fs.rmSync(path.join(photoDir, entry.name));
  }
}

const counts = {
  brothers: db.prepare('SELECT COUNT(*) AS total FROM brothers').get().total,
  ministries: db.prepare('SELECT COUNT(*) AS total FROM ministries').get().total,
  groups: db.prepare('SELECT COUNT(*) AS total FROM prayer_groups').get().total
};
console.log(JSON.stringify({ message: 'Dados da Gestão de Irmãos limpos.', dbPath, photoDir, counts }, null, 2));
db.close();
