const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { randomBytes } = require('node:crypto');
const ExcelJS = require('exceljs');
const sharp = require('sharp');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shalom-brother-import-'));
process.env.DB_PATH = path.join(tempDir, 'import.sqlite');
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const { db, dbPath, initDatabase } = require('../src/db');
initDatabase();
const { publicUser, signUser } = require('../src/middleware/auth');
const app = express();
app.use('/api/brothers', require('../src/routes/brothers'));

let server;
let baseUrl;
let token;
let firstId;
let secondId;
let unrelatedPhotoBrotherId;
let groupId;

test.before(async () => {
  const admin = db.prepare("SELECT * FROM users WHERE role='admin' LIMIT 1").get();
  token = signUser(publicUser(admin));
  firstId = Number(db.prepare("INSERT INTO brothers (full_name,status,created_by) VALUES ('Irmã Pastora','active',?)").run(admin.id).lastInsertRowid);
  secondId = Number(db.prepare("INSERT INTO brothers (full_name,status,created_by) VALUES ('Outro Irmão','active',?)").run(admin.id).lastInsertRowid);
  unrelatedPhotoBrotherId = Number(db.prepare("INSERT INTO brothers (full_name,status,created_by,photo_url) VALUES ('Fora do Quadrante','active',?,'')").run(admin.id).lastInsertRowid);
  const ministryId = Number(db.prepare("INSERT INTO ministries (name,active) VALUES ('Pastoreio',1)").run().lastInsertRowid);
  db.prepare("INSERT INTO ministries (name,active) VALUES ('Música',1)").run();
  db.prepare("INSERT INTO brother_ministry_memberships (brother_id,ministry_id,started_on) VALUES (?,?,'2026-01-01')").run(firstId, ministryId);
  groupId = Number(db.prepare("INSERT INTO prayer_groups (name,active) VALUES ('CAL',1)").run().lastInsertRowid);
  const photoDir = path.join(path.dirname(dbPath), 'uploads', 'brothers');
  fs.mkdirSync(photoDir, { recursive: true });
  fs.writeFileSync(path.join(photoDir, `${secondId}-manual.webp`), Buffer.from('manual-photo'));
  fs.writeFileSync(path.join(photoDir, `${unrelatedPhotoBrotherId}.webp`), Buffer.from('existing-photo'));
  db.prepare('UPDATE brothers SET photo_url=? WHERE id=?').run(`/api/brothers/${unrelatedPhotoBrotherId}/photo`, unrelatedPhotoBrotherId);
  db.prepare('UPDATE brothers SET photo_url=? WHERE id=?').run(`/api/brothers/${secondId}/photo?source=manual`, secondId);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (db.open) db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('importação da aba OBRA vincula foto pela coluna B e registra pastor pelo serviço Pastoreio', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('OBRA');
  sheet.getRow(1).values = ['Nº', 'Foto', 'Nome', 'Nascimento', 'Serviço 1', 'Serviço 2'];
  sheet.getRow(2).values = [1, null, 'Irmã Pastora', new Date('1990-02-03T00:00:00.000Z'), null, 'Pastoreio', null, null, null, 'CAL'];
  sheet.getRow(3).values = [2, null, 'Outro Irmão', new Date('1992-04-05T00:00:00.000Z'), null, 'Música'];
  sheet.getRow(4).values = [3, null, 'Pessoa Nova', new Date('1995-06-07T00:00:00.000Z')];
  const imageBuffer = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#dd7722' } }).png().toBuffer();
  const imageId = workbook.addImage({ buffer: imageBuffer, extension: 'png' });
  sheet.addImage(imageId, 'B2:B2');
  const bytes = await workbook.xlsx.writeBuffer();
  const form = new FormData();
  form.append('workbook', new Blob([bytes]), 'quadrante.xlsx');
  const response = await fetch(`${baseUrl}/brothers/import-workbook`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    message: 'Importação da aba OBRA concluída.',
    people: 3, created: 1, photos: 1, pastors: 1, serviceLinks: 2, groupLinks: 1,
    createdMinistries: 0, createdGroups: 0, organization_seeded: false
  });
  assert.equal(db.prepare('SELECT photo_url FROM brothers WHERE id=?').get(firstId).photo_url, `/api/brothers/${firstId}/photo?source=quadrant`);
  assert.equal(db.prepare('SELECT photo_url FROM brothers WHERE id=?').get(secondId).photo_url, `/api/brothers/${secondId}/photo?source=manual`);
  assert.equal(db.prepare('SELECT photo_url FROM brothers WHERE id=?').get(unrelatedPhotoBrotherId).photo_url, `/api/brothers/${unrelatedPhotoBrotherId}/photo`);
  assert.equal(fs.readFileSync(path.join(path.dirname(dbPath), 'uploads', 'brothers', `${unrelatedPhotoBrotherId}.webp`), 'utf8'), 'existing-photo');
  assert.equal(fs.existsSync(path.join(path.dirname(dbPath), 'uploads', 'brothers', `${secondId}-manual.webp`)), true);
  const imageResponse = await fetch(`${baseUrl}/brothers/${secondId}/photo?source=manual`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get('content-type'), 'image/webp');
  assert.equal(db.prepare("SELECT role FROM brother_pastoral_roles WHERE brother_id=? AND ended_on IS NULL").get(firstId).role, 'pastor');
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM brother_pastoral_roles WHERE brother_id=? AND ended_on IS NULL").get(secondId).total, 0);
  assert.equal(db.prepare('SELECT ministry_id FROM brother_ministry_memberships WHERE brother_id=? AND ended_on IS NULL').get(secondId).ministry_id, 2);
  assert.equal(db.prepare('SELECT group_id FROM brother_group_memberships WHERE brother_id=? AND ended_on IS NULL').get(firstId).group_id, groupId);
  assert.equal(db.prepare("SELECT birth_date FROM brothers WHERE full_name='Pessoa Nova'").get().birth_date, '1995-06-07');
  assert.equal(fs.existsSync(path.join(path.dirname(dbPath), 'uploads', 'brothers', `${firstId}.webp`)), true);
  const directory = await fetch(`${baseUrl}/brothers?status=active`, { headers: { authorization: `Bearer ${token}` } });
  const listed = (await directory.json()).items.find((person) => person.id === firstId);
  assert.equal(listed.photo_url, `/api/brothers/${firstId}/photo?source=quadrant`);
});

test('importação reativa serviço inativo em vez de violar UNIQUE ministries.name', async () => {
  const inactiveId = Number(db.prepare("INSERT INTO ministries (name, active) VALUES ('Acompanhamento', 0)").run().lastInsertRowid);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('OBRA');
  sheet.getRow(1).values = ['Nº', 'Foto', 'Nome', 'Nascimento', 'Serviço 1'];
  sheet.getRow(2).values = [1, null, 'Outro Irmão', new Date('1992-04-05T00:00:00.000Z'), null, 'Acompanhador'];
  const form = new FormData();
  form.append('workbook', new Blob([await workbook.xlsx.writeBuffer()]), 'quadrante-reativa.xlsx');
  const response = await fetch(`${baseUrl}/brothers/import-workbook`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.createdMinistries, 0);
  assert.equal(db.prepare('SELECT active FROM ministries WHERE id=?').get(inactiveId).active, 1);
  assert.equal(
    db.prepare('SELECT ministry_id FROM brother_ministry_memberships WHERE brother_id=? AND ended_on IS NULL').get(secondId).ministry_id,
    inactiveId
  );
});

test('importação distingue homônimos pelo nome completo e nascimento e preserva cada foto ancorada', async () => {
  const admin = db.prepare("SELECT id FROM users WHERE username='admin'").get();
  const name = 'Maria de Lourdes da Silva';
  const oneId = Number(db.prepare("INSERT INTO brothers (full_name,birth_date,status,created_by) VALUES (?,?,'active',?)")
    .run(name, '1982-03-04', admin.id).lastInsertRowid);
  const twoId = Number(db.prepare("INSERT INTO brothers (full_name,birth_date,status,created_by) VALUES (?,?,'active',?)")
    .run(name, '1991-08-19', admin.id).lastInsertRowid);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('OBRA');
  sheet.getRow(1).values = ['Nº', 'Foto', 'Nome', 'Nascimento'];
  sheet.getRow(2).values = [1, null, name, new Date('1982-03-04T00:00:00.000Z')];
  sheet.getRow(3).values = [2, null, name, new Date('1991-08-19T00:00:00.000Z')];
  const firstImage = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#dd7722' } }).png().toBuffer();
  const secondImage = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#2277dd' } }).png().toBuffer();
  sheet.addImage(workbook.addImage({ buffer: firstImage, extension: 'png' }), 'B2:B2');
  sheet.addImage(workbook.addImage({ buffer: secondImage, extension: 'png' }), 'B3:B3');
  const form = new FormData();
  form.append('workbook', new Blob([await workbook.xlsx.writeBuffer()]), 'quadrante-homonimos.xlsx');
  const response = await fetch(`${baseUrl}/brothers/import-workbook`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).photos, 2);
  assert.equal(db.prepare('SELECT photo_url FROM brothers WHERE id=?').get(oneId).photo_url, `/api/brothers/${oneId}/photo?source=quadrant`);
  assert.equal(db.prepare('SELECT photo_url FROM brothers WHERE id=?').get(twoId).photo_url, `/api/brothers/${twoId}/photo?source=quadrant`);
  const photoDir = path.join(path.dirname(dbPath), 'uploads', 'brothers');
  const oneBuffer = await sharp(firstImage).rotate().resize(512, 512, { fit: 'cover' }).webp({ quality: 84 }).toBuffer();
  const twoBuffer = await sharp(secondImage).rotate().resize(512, 512, { fit: 'cover' }).webp({ quality: 84 }).toBuffer();
  assert.deepEqual(fs.readFileSync(path.join(photoDir, `${oneId}.webp`)), oneBuffer);
  assert.deepEqual(fs.readFileSync(path.join(photoDir, `${twoId}.webp`)), twoBuffer);
});

test('importação do Quadrante SJC 2026 monta o organograma institucional', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('OBRA');
  sheet.getRow(1).values = ['Nº', 'Foto', 'Nome', 'Nascimento', 'Serviço 1'];
  sheet.getRow(2).values = [1, null, 'Theresa Silva', new Date('1980-01-01T00:00:00.000Z'), null, 'Obra'];
  const form = new FormData();
  form.append(
    'workbook',
    new Blob([await workbook.xlsx.writeBuffer()]),
    'Quadrante Difusão de São José dos Campos - 2026.xlsx'
  );
  const response = await fetch(`${baseUrl}/brothers/import-workbook`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.organization_seeded, true);
  assert.equal(body.message.includes('organograma'), true);
  const diffusion = db.prepare("SELECT id, name FROM organizational_units WHERE name='Difusão São José dos Campos' AND active=1").get();
  assert.ok(diffusion);
  const sectors = db.prepare(`
    SELECT name FROM organizational_units
    WHERE parent_unit_id=? AND active=1
    ORDER BY COALESCE(board_order, 9999), name
  `).all(diffusion.id).map((row) => row.name);
  assert.deepEqual(sectors, [
    'Promotoria Apostólica', 'Primeiro Anúncio', 'Pastoreio', 'CEV', 'Providência'
  ]);
  const settings = db.prepare('SELECT title_override FROM organization_board_settings WHERE id=1').get();
  assert.equal(settings?.title_override, 'Difusão São José dos Campos');
  assert.ok(db.prepare('SELECT COUNT(*) AS total FROM organization_chart_nodes').get().total > 0);
});

test('importação do workbook exige perfil Admin', async () => {
  const brothersUserId = Number(db.prepare(`
    INSERT INTO users (name, username, email, password_hash, role, active)
    VALUES ('Gestor Irmãos', 'brothers-import', 'brothers-import@test.local', 'x', 'brothers', 1)
  `).run().lastInsertRowid);
  db.prepare("INSERT INTO brother_permissions (user_id, permission, granted_by) VALUES (?, 'brothers:users:manage', ?)")
    .run(brothersUserId, brothersUserId);
  const brothersUser = db.prepare('SELECT * FROM users WHERE id=?').get(brothersUserId);
  const brothersToken = signUser(publicUser(brothersUser));
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('OBRA');
  const form = new FormData();
  form.append('workbook', new Blob([await workbook.xlsx.writeBuffer()]), 'outro.xlsx');
  const response = await fetch(`${baseUrl}/brothers/import-workbook`, {
    method: 'POST',
    headers: { authorization: `Bearer ${brothersToken}` },
    body: form
  });
  assert.equal(response.status, 403);
});

test('âncora com rowOff em linha alta usa o centro vertical da foto', () => {
  const { imageAnchorRow } = require('../src/services/brotherWorkbookImportService');
  const tallSheet = {
    properties: { defaultRowHeight: 15 },
    getRow() { return { height: 60 }; }
  };
  const shiftedToNext = {
    range: {
      tl: { nativeCol: 1, nativeRow: 90, nativeRowOff: 742950, row: 90.999 },
      ext: { width: 79, height: 76 }
    }
  };
  const firstRow = {
    range: {
      tl: { nativeCol: 1, nativeRow: 1, nativeRowOff: 0, row: 0.968 },
      ext: { width: 79, height: 76 }
    }
  };
  assert.equal(imageAnchorRow(shiftedToNext, tallSheet), 92);
  assert.equal(imageAnchorRow(firstRow, tallSheet), 2);
});

test('envio de foto individual valida e persiste imagem privada', async () => {
  const photo = await sharp({ create: { width: 16, height: 12, channels: 3, background: '#4488cc' } }).jpeg().toBuffer();
  const form = new FormData();
  form.append('photo', new Blob([photo], { type: 'image/jpeg' }), 'perfil.jpg');
  const response = await fetch(`${baseUrl}/brothers/${secondId}/photo`, { method: 'PUT', headers: { authorization: `Bearer ${token}` }, body: form });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).photo_url, `/api/brothers/${secondId}/photo?source=manual`);
  assert.equal(db.prepare('SELECT photo_url FROM brothers WHERE id=?').get(secondId).photo_url, `/api/brothers/${secondId}/photo?source=manual`);
  assert.equal(fs.existsSync(path.join(path.dirname(dbPath), 'uploads', 'brothers', `${secondId}-manual.webp`)), true);
});
