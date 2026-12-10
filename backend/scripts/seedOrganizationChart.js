const path = require('path');

const args = new Set(process.argv.slice(2));
const defaultDevDbPath = path.resolve(__dirname, '../../database/lanchonete.dev.sqlite');
const mainDbPath = path.resolve(__dirname, '../../database/lanchonete.sqlite');
const selectedDbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : defaultDevDbPath;

if (process.env.NODE_ENV === 'production') {
  console.error('Seed do organograma bloqueado com NODE_ENV=production.');
  process.exit(1);
}
if (selectedDbPath === mainDbPath) {
  console.error('Seed do organograma bloqueado no banco principal database/lanchonete.sqlite.');
  process.exit(1);
}

process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.DB_PATH = selectedDbPath;
process.env.BACKUP_BEFORE_MIGRATIONS = process.env.BACKUP_BEFORE_MIGRATIONS || 'false';

const { db, initDatabase } = require('../src/db');
initDatabase();

const admin = db.prepare("SELECT * FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
if (!admin) {
  console.error('Admin não encontrado.');
  process.exit(1);
}

const { publicUser } = require('../src/middleware/auth');
const { seedSjcOrganizationChart } = require('../src/services/organizationSeedService');

console.log('Montando organograma SJC 2026...');
const result = seedSjcOrganizationChart(publicUser(admin));
console.log('Organograma SJC carregado.');
console.log(JSON.stringify(result, null, 2));

if (args.has('--inspect')) {
  console.log(db.prepare(`
    SELECT u.id, u.name, u.unit_type, p.name AS parent,
      (SELECT GROUP_CONCAT(COALESCE(b.preferred_name,b.full_name)||' ('||a.function_title||')', '; ')
       FROM organizational_unit_assignments a JOIN brothers b ON b.id=a.brother_id
       WHERE a.unit_id=u.id AND a.ended_on IS NULL) AS people
    FROM organizational_units u
    LEFT JOIN organizational_units p ON p.id=u.parent_unit_id
    WHERE u.active=1
    ORDER BY u.id
  `).all());
}
