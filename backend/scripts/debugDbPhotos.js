const path = require('path');
const fs = require('fs');

process.env.DB_PATH = path.resolve(__dirname, '../../database/lanchonete.dev.sqlite');
const { db } = require('../src/db');

const names = [
  'Abdo Hallack Neto',
  'Adrielle Garcia Palma',
  'Alice de Albuquerque Santos',
  'Aline dos Santos',
  'Ana Carolina Farias de Oliveira',
  'Ana CAROLINA Santos Godoi',
  'Ana Paula Silva de Oliveira'
];

for (const name of names) {
  const row = db.prepare('SELECT id, full_name, photo_url FROM brothers WHERE full_name=?').get(name);
  if (!row) {
    console.log({ name, missing: true });
    continue;
  }
  const filename = row.photo_url?.includes('source=manual') ? `${row.id}-manual.webp` : `${row.id}.webp`;
  const file = path.join(path.dirname(process.env.DB_PATH), 'uploads', 'brothers', filename);
  console.log({
    id: row.id,
    name: row.full_name,
    photo_url: row.photo_url,
    exists: fs.existsSync(file),
    size: fs.existsSync(file) ? fs.statSync(file).size : 0,
    file
  });
}
