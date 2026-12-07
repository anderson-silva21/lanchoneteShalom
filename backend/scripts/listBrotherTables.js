process.env.DB_PATH = require('path').resolve(__dirname, '../../database/lanchonete.dev.sqlite');
const { db } = require('../src/db');
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY 1").all()
  .map((row) => row.name)
  .filter((name) => /brother|pastoral|ministr|prayer|organization|community|followup/i.test(name));
console.log(tables.join('\n'));
db.close();
