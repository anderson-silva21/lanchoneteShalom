const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shalom-org-seed-'));
process.env.DB_PATH = path.join(tempDir, 'seed.sqlite');
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.BACKUP_BEFORE_MIGRATIONS = 'false';

const { db, initDatabase } = require('../src/db');
initDatabase();
const { publicUser } = require('../src/middleware/auth');
const { isSjcQuadrante2026Filename, seedSjcOrganizationChart } = require('../src/services/organizationSeedService');

test.after(() => {
  if (db.open) db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('reconhece o nome exato do Quadrante SJC 2026', () => {
  assert.equal(isSjcQuadrante2026Filename('Quadrante Difusão de São José dos Campos - 2026.xlsx'), true);
  assert.equal(isSjcQuadrante2026Filename('C:\\Downloads\\Quadrante Difusão de São José dos Campos - 2026.xlsx'), true);
  assert.equal(isSjcQuadrante2026Filename('quadrante difusao de sao jose dos campos - 2026.xlsx'), true);
  assert.equal(
    isSjcQuadrante2026Filename(Buffer.from('Quadrante Difusão de São José dos Campos - 2026.xlsx', 'utf8').toString('latin1')),
    true
  );
  assert.equal(isSjcQuadrante2026Filename('Quadrante Difusão de São José dos Campos - 2025.xlsx'), false);
  assert.equal(isSjcQuadrante2026Filename('outro.xlsx'), false);
});

test('seed monta setores e canvas da Difusão SJC', () => {
  const admin = db.prepare("SELECT * FROM users WHERE role='admin' LIMIT 1").get();
  const result = seedSjcOrganizationChart(publicUser(admin));
  assert.ok(result.diffusionId);
  assert.ok(result.sectors.promotoriaId);
  assert.equal(
    db.prepare('SELECT name FROM organizational_units WHERE id=?').get(result.diffusionId).name,
    'Difusão São José dos Campos'
  );
  assert.ok(db.prepare('SELECT COUNT(*) AS total FROM organization_chart_nodes').get().total > 0);
  assert.equal(
    db.prepare('SELECT title_override FROM organization_board_settings WHERE id=1').get().title_override,
    'Difusão São José dos Campos'
  );
});
