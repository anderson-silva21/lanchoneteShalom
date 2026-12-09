const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { randomBytes } = require('node:crypto');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shalom-brother-photos-'));
process.env.DB_PATH = path.join(tempDir, 'photos.sqlite');
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const { db, dbPath, initDatabase } = require('../src/db');
initDatabase();
const { publicUser, signUser } = require('../src/middleware/auth');
const app = express();
app.use('/api/brothers', require('../src/routes/brothers'));

let server;
let baseUrl;
let adminToken;
let noPhotoPermissionToken;
let brotherId;
let imageBytes;

test.before(async () => {
  const admin = db.prepare("SELECT * FROM users WHERE role='admin' LIMIT 1").get();
  adminToken = signUser(publicUser(admin));
  const userId = Number(db.prepare('INSERT INTO users (name,username,email,password_hash,role) VALUES (?,?,?,?,?)')
    .run('Conta sem leitura', 'photos.no.read', 'photos.no.read@example.test', 'unused', 'cashier').lastInsertRowid);
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  noPhotoPermissionToken = signUser(publicUser(user));
  brotherId = Number(db.prepare("INSERT INTO brothers (full_name,status,photo_url) VALUES ('Pessoa de Teste','active',?)")
    .run('/api/brothers/1/photo').lastInsertRowid);
  db.prepare('UPDATE brothers SET photo_url=? WHERE id=?').run(`/api/brothers/${brotherId}/photo`, brotherId);
  const photoDir = path.join(path.dirname(dbPath), 'uploads', 'brothers');
  fs.mkdirSync(photoDir, { recursive: true });
  imageBytes = Buffer.from('private-test-image');
  fs.writeFileSync(path.join(photoDir, `${brotherId}.webp`), imageBytes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (db.open) db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('fotos pessoais exigem autenticação e permissão da Gestão de Irmãos', async () => {
  const denied = await fetch(`${baseUrl}/brothers/${brotherId}/photo`);
  assert.equal(denied.status, 401);

  const forbidden = await fetch(`${baseUrl}/brothers/${brotherId}/photo`, {
    headers: { authorization: `Bearer ${noPhotoPermissionToken}` }
  });
  assert.equal(forbidden.status, 403);

  const response = await fetch(`${baseUrl}/brothers/${brotherId}/photo`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), imageBytes);
});

test('foto ausente usa fallback sem servir caminho não registrado', async () => {
  const response = await fetch(`${baseUrl}/brothers/${brotherId + 1}/photo`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(response.status, 404);
});
