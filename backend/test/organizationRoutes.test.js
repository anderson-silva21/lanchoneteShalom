const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shalom-organization-'));
process.env.DB_PATH = path.join(tempDir, 'organization.sqlite');
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const { db, initDatabase } = require('../src/db');
initDatabase();
const { publicUser, signUser } = require('../src/middleware/auth');
const { replaceUserRoles } = require('../src/services/userRolesService');
const app = express();
app.use(express.json());
app.use('/api/organization', require('../src/routes/organization'));
app.use('/api/brothers', require('../src/routes/brothers'));
app.use('/api/pastoral', require('../src/routes/pastoral'));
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
  return { response, body: await response.json().catch(() => null) };
}

test('organograma reflete unidades, responsáveis e serviços e preserva vigência e histórico', async () => {
  const emptyTree = await request('/organization/tree');
  assert.equal(emptyTree.response.status, 200);
  assert.deepEqual(emptyTree.body.units, []);

  const person = await request('/brothers', { method: 'POST', body: { full_name: 'Marcelo Motta' } });
  assert.equal(person.response.status, 201, JSON.stringify(person.body));
  const brotherId = person.body.id;

  const community = await request('/organization/units', {
    method: 'POST', body: { name: 'Comunidade Católica Shalom', unit_type: 'Comunidade', description: null, started_on: '2020-01-01', parent_unit_id: null, active: true }
  });
  assert.equal(community.response.status, 201, JSON.stringify(community.body));
  const mission = await request('/organization/units', {
    method: 'POST', body: { name: 'Missão Aparecida do Norte', unit_type: 'Missão', description: null, started_on: '2021-01-01', parent_unit_id: community.body.id, active: true }
  });
  assert.equal(mission.response.status, 201, JSON.stringify(mission.body));
  const diffusion = await request('/organization/units', {
    method: 'POST', body: { name: 'Difusão São José dos Campos', unit_type: 'Difusão', description: null, started_on: '2022-01-01', parent_unit_id: mission.body.id, active: true }
  });
  assert.equal(diffusion.response.status, 201, JSON.stringify(diffusion.body));

  const assignment = await request(`/organization/units/${diffusion.body.id}/responsibles`, {
    method: 'POST', body: { brother_id: brotherId, function_title: 'Responsável pela Difusão', started_on: '2026-01-01', is_primary: true }
  });
  assert.equal(assignment.response.status, 201, JSON.stringify(assignment.body));
  const quickResponsible = await request(`/organization/units/${diffusion.body.id}/responsibles/with-brother`, {
    method: 'POST', body: { brother: { full_name: 'Irmão Criado no Fluxo' }, function_title: 'Apoio', started_on: '2026-02-01', is_primary: false }
  });
  assert.equal(quickResponsible.response.status, 201, JSON.stringify(quickResponsible.body));
  assert.equal(quickResponsible.body.brother.full_name, 'Irmão Criado no Fluxo');
  const brothersBeforeRollback = db.prepare('SELECT COUNT(*) AS total FROM brothers').get().total;
  const failedResponsible = await request('/organization/units/999999/responsibles/with-brother', {
    method: 'POST', body: { brother: { full_name: 'Cadastro Deve Reverter' }, function_title: 'Apoio', started_on: '2026-02-01', is_primary: false }
  });
  assert.equal(failedResponsible.response.status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM brothers').get().total, brothersBeforeRollback);
  const service = await request('/brothers/ministries', {
    method: 'POST', body: { name: 'Comunicação', description: null, responsible_brother_id: brotherId, responsibility_started_on: '2022-01-01', organizational_unit_id: diffusion.body.id, active: true }
  });
  assert.equal(service.response.status, 201, JSON.stringify(service.body));
  const secondService = await request('/brothers/ministries', {
    method: 'POST', body: { name: 'Evangelização', description: null, responsible_brother_id: null, organizational_unit_id: mission.body.id, active: true }
  });
  assert.equal(secondService.response.status, 201, JSON.stringify(secondService.body));
  const quickMember = await request(`/organization/ministries/${service.body.id}/members/with-brother`, {
    method: 'POST', body: { brother: { full_name: 'Integrante Criado no Fluxo' }, function_title: 'Integrante', started_on: '2023-05-01' }
  });
  assert.equal(quickMember.response.status, 201, JSON.stringify(quickMember.body));
  assert.equal(quickMember.body.brother.full_name, 'Integrante Criado no Fluxo');
  const membership = await request(`/brothers/${brotherId}/ministries`, {
    method: 'POST', body: { ministry_id: service.body.id, function_title: 'Integrante', started_on: '2023-01-01' }
  });
  assert.equal(membership.response.status, 201, JSON.stringify(membership.body));
  const transfer = await request(`/brothers/ministries/${service.body.id}/members/${membership.body.id}/transfer`, {
    method: 'POST', body: { ministry_id: secondService.body.id, function_title: 'Coordenador', started_on: '2024-01-01' }
  });
  assert.equal(transfer.response.status, 201, JSON.stringify(transfer.body));
  assert.equal(transfer.body.ended_on, '2023-12-31');

  const pastoralRole = await request('/pastoral/roles', {
    method: 'POST', body: { brother_id: brotherId, role: 'pastor', started_on: '2022-01-01' }
  });
  assert.equal(pastoralRole.response.status, 201, JSON.stringify(pastoralRole.body));
  const group = await request('/brothers/groups', { method: 'POST', body: { name: 'Grupo São José', active: true } });
  assert.equal(group.response.status, 201, JSON.stringify(group.body));
  const groupMembership = await request(`/brothers/${brotherId}/groups`, {
    method: 'POST', body: { group_id: group.body.id, started_on: '2022-01-01' }
  });
  assert.equal(groupMembership.response.status, 201, JSON.stringify(groupMembership.body));

  let tree = await request('/organization/tree');
  let diffusionNode = tree.body.units[0].children[0].children[0];
  assert.equal(diffusionNode.responsibles[0].full_name, 'Marcelo Motta');
  assert.equal(diffusionNode.ministries[0].name, 'Comunicação');
  assert.equal(diffusionNode.ministries[0].responsible.started_on, '2022-01-01');
  assert.equal(tree.body.units[0].children[0].ministries[0].name, 'Evangelização');
  assert.equal(tree.body.prayer_groups[0].name, 'Grupo São José');
  assert.equal(tree.body.prayer_groups[0].independent, true);
  assert.ok(tree.body.pastoral.pastors.some((person) => person.full_name === 'Marcelo Motta'));

  const cycle = await request(`/organization/units/${community.body.id}`, {
    method: 'PATCH', body: { name: 'Comunidade Católica Shalom', unit_type: 'Comunidade', description: null, started_on: '2020-01-01', parent_unit_id: diffusion.body.id, active: true }
  });
  assert.equal(cycle.response.status, 409);

  const ended = await request(`/organization/responsibles/${assignment.body.id}/end`, {
    method: 'PATCH', body: { ended_on: '2026-10-31' }
  });
  assert.equal(ended.response.status, 200, JSON.stringify(ended.body));
  tree = await request('/organization/tree');
  diffusionNode = tree.body.units[0].children[0].children[0];
  assert.equal(diffusionNode.responsibles.length, 1);
  assert.equal(diffusionNode.responsibles[0].full_name, 'Irmão Criado no Fluxo');
  const endedHistory = diffusionNode.history.find((entry) => entry.action === 'responsible.ended');
  assert.equal(JSON.parse(endedHistory.details).ended_on, '2026-10-31');

  const userId = Number(db.prepare('INSERT INTO users (name,username,email,password_hash,role) VALUES (?,?,?,?,?)')
    .run('Sem permissão', 'sem.permissão', 'sem-permissão@example.test', bcrypt.hashSync('senha-temporaria', 4), 'brothers').lastInsertRowid);
  replaceUserRoles(userId, ['brothers']);
  const denied = await request('/organization/units', {
    method: 'POST', token: signUser(publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(userId))),
    body: { name: 'Sem permissão', unit_type: 'Difusão', parent_unit_id: null, active: true }
  });
  assert.equal(denied.response.status, 403);
});
