const { db } = require('../db');
const { brazilDate } = require('../utils/time');
const { saveBoardSettings } = require('./organizationService');
const { rebuildChartLayout } = require('./organizationChartService');

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Multer lê Content-Disposition em latin1; nomes UTF-8 do browser chegam mojibake. */
function decodeUploadFilename(filename) {
  const raw = String(filename || '');
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (decoded.includes('\uFFFD')) return raw;
    return decoded;
  } catch {
    return raw;
  }
}

function isSjcQuadrante2026Filename(filename) {
  const expected = normalize('Quadrante Difusão de São José dos Campos - 2026.xlsx');
  const candidates = [filename, decodeUploadFilename(filename)];
  return candidates.some((value) => normalize(String(value || '').replace(/^.*[\\/]/, '')) === expected);
}

function findBrother(query) {
  const needle = normalize(query);
  if (!needle) return null;
  const people = db.prepare('SELECT id, full_name, preferred_name, status FROM brothers').all();
  const exact = people.find((person) => normalize(person.full_name) === needle || normalize(person.preferred_name) === needle);
  if (exact) return exact;
  const active = people.filter((person) => person.status === 'active');
  const pool = active.length ? active : people;
  const starts = pool.filter((person) => {
    const full = normalize(person.full_name);
    const preferred = normalize(person.preferred_name);
    return full.startsWith(needle) || preferred.startsWith(needle) || full.split(' ')[0] === needle;
  });
  if (starts.length === 1) return starts[0];
  const contains = pool.filter((person) => normalize(person.full_name).includes(needle) || normalize(person.preferred_name).includes(needle));
  if (contains.length === 1) return contains[0];
  return starts[0] || contains[0] || null;
}

function ensureBrother(name, actorId) {
  const existing = findBrother(name);
  if (existing) {
    if (existing.status !== 'active') {
      db.prepare("UPDATE brothers SET status='active', updated_at=datetime('now','-3 hours') WHERE id=?").run(existing.id);
    }
    return existing.id;
  }
  return Number(db.prepare(`
    INSERT INTO brothers (full_name, preferred_name, status, community_status, created_by, updated_by)
    VALUES (?, ?, 'active', 'membro', ?, ?)
  `).run(name, name.split(/\s+/)[0], actorId, actorId).lastInsertRowid);
}

function ensureUnit({ name, unitType, parentId = null, description = null, board = {}, actorId }) {
  let unit = db.prepare(`
    SELECT * FROM organizational_units
    WHERE lower(name)=lower(?) AND ((parent_unit_id IS NULL AND ? IS NULL) OR parent_unit_id=?)
  `).get(name, parentId, parentId);
  if (!unit) {
    const id = Number(db.prepare(`
      INSERT INTO organizational_units
        (parent_unit_id, unit_type, name, description, started_on, active, board_accent, board_soft, board_icon, board_order, created_by)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    `).run(
      parentId, unitType, name, description, '2020-01-01',
      board.accent || null, board.soft || null, board.icon || null, board.order ?? null, actorId
    ).lastInsertRowid);
    unit = db.prepare('SELECT * FROM organizational_units WHERE id=?').get(id);
  } else {
    db.prepare(`UPDATE organizational_units SET active=1, unit_type=?, description=COALESCE(?, description),
      board_accent=COALESCE(?, board_accent), board_soft=COALESCE(?, board_soft),
      board_icon=COALESCE(?, board_icon), board_order=COALESCE(?, board_order),
      updated_at=datetime('now','-3 hours') WHERE id=?`)
      .run(
        unitType, description,
        board.accent || null, board.soft || null, board.icon || null, board.order ?? null,
        unit.id
      );
  }
  return unit.id;
}

function ensureAssignment(unitId, brotherId, functionTitle, isPrimary, actorId, today) {
  const current = db.prepare(`
    SELECT * FROM organizational_unit_assignments
    WHERE unit_id=? AND brother_id=? AND ended_on IS NULL
  `).get(unitId, brotherId);
  if (current) {
    if (current.function_title !== functionTitle || Number(current.is_primary) !== Number(isPrimary)) {
      db.prepare('UPDATE organizational_unit_assignments SET function_title=?, is_primary=? WHERE id=?')
        .run(functionTitle, isPrimary ? 1 : 0, current.id);
    }
    return current.id;
  }
  if (isPrimary) {
    const previous = db.prepare('SELECT id FROM organizational_unit_assignments WHERE unit_id=? AND is_primary=1 AND ended_on IS NULL').get(unitId);
    if (previous) db.prepare('UPDATE organizational_unit_assignments SET ended_on=? WHERE id=?').run(today, previous.id);
  }
  return Number(db.prepare(`
    INSERT INTO organizational_unit_assignments (unit_id, brother_id, function_title, is_primary, started_on, assigned_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(unitId, brotherId, functionTitle, isPrimary ? 1 : 0, '2026-01-01', actorId).lastInsertRowid);
}

function ensureMinistry(name, unitId, responsibleNames, actorId) {
  let ministry = db.prepare('SELECT * FROM ministries WHERE lower(name)=lower(?)').get(name);
  const primaryName = responsibleNames[0] || null;
  const responsibleId = primaryName ? ensureBrother(primaryName, actorId) : null;
  if (!ministry) {
    const id = Number(db.prepare(`
      INSERT INTO ministries (name, description, responsible_brother_id, organizational_unit_id, active, created_by)
      VALUES (?, NULL, ?, ?, 1, ?)
    `).run(name, responsibleId, unitId, actorId).lastInsertRowid);
    if (responsibleId) {
      db.prepare('INSERT INTO ministry_responsibility_assignments (ministry_id, brother_id, started_on, assigned_by) VALUES (?,?,?,?)')
        .run(id, responsibleId, '2026-01-01', actorId);
    }
    ministry = db.prepare('SELECT * FROM ministries WHERE id=?').get(id);
  } else {
    db.prepare(`
      UPDATE ministries
      SET organizational_unit_id=?, responsible_brother_id=COALESCE(?, responsible_brother_id), active=1,
          updated_at=datetime('now','-3 hours')
      WHERE id=?
    `).run(unitId, responsibleId, ministry.id);
    if (responsibleId) {
      const open = db.prepare('SELECT id FROM ministry_responsibility_assignments WHERE ministry_id=? AND ended_on IS NULL').get(ministry.id);
      if (!open) {
        db.prepare('INSERT INTO ministry_responsibility_assignments (ministry_id, brother_id, started_on, assigned_by) VALUES (?,?,?,?)')
          .run(ministry.id, responsibleId, '2026-01-01', actorId);
      }
    }
  }

  for (const personName of responsibleNames) {
    const brotherId = ensureBrother(personName, actorId);
    const membership = db.prepare('SELECT id FROM brother_ministry_memberships WHERE brother_id=? AND ministry_id=? AND ended_on IS NULL')
      .get(brotherId, ministry.id);
    if (!membership) {
      db.prepare(`
        INSERT INTO brother_ministry_memberships (brother_id, ministry_id, function_title, started_on, created_by)
        VALUES (?, ?, ?, ?, ?)
      `).run(brotherId, ministry.id, personName === primaryName ? 'Coordenador' : 'Integrante', '2026-01-01', actorId);
    }
  }
  return ministry.id;
}

function ensureGroup(name, pastorName, actorId) {
  let group = db.prepare('SELECT * FROM prayer_groups WHERE lower(name)=lower(?)').get(name);
  if (!group) {
    const id = Number(db.prepare(`
      INSERT INTO prayer_groups (name, description, responsible_brother_id, active, created_by, starts_on)
      VALUES (?, NULL, ?, 1, ?, ?)
    `).run(name, pastorName ? ensureBrother(pastorName, actorId) : null, actorId, '2026-01-01').lastInsertRowid);
    group = db.prepare('SELECT * FROM prayer_groups WHERE id=?').get(id);
  } else if (!group.active) {
    db.prepare("UPDATE prayer_groups SET active=1, updated_at=datetime('now','-3 hours') WHERE id=?").run(group.id);
  }

  if (pastorName) {
    const brotherId = ensureBrother(pastorName, actorId);
    const role = db.prepare("SELECT id FROM brother_pastoral_roles WHERE brother_id=? AND role='pastor' AND ended_on IS NULL").get(brotherId);
    if (!role) {
      db.prepare("INSERT INTO brother_pastoral_roles (brother_id, role, started_on, assigned_by) VALUES (?, 'pastor', ?, ?)")
        .run(brotherId, '2026-01-01', actorId);
    }
    const link = db.prepare('SELECT id FROM prayer_group_pastors WHERE group_id=? AND brother_id=? AND ended_on IS NULL').get(group.id, brotherId);
    if (!link) {
      db.prepare('INSERT INTO prayer_group_pastors (group_id, brother_id, started_on, created_by) VALUES (?,?,?,?)')
        .run(group.id, brotherId, '2026-01-01', actorId);
    }
    db.prepare('UPDATE prayer_groups SET responsible_brother_id=? WHERE id=?').run(brotherId, group.id);
  }
  return group.id;
}

function deactivateJunkUnits(keepIds) {
  const placeholders = keepIds.map(() => '?').join(',');
  db.prepare(`UPDATE organizational_units SET active=0, updated_at=datetime('now','-3 hours') WHERE id NOT IN (${placeholders})`)
    .run(...keepIds);
}

/**
 * Monta o organograma institucional da Difusão São José dos Campos 2026
 * a partir dos irmãos/serviços já presentes no banco (ex.: após importar o Quadrante).
 */
function seedSjcOrganizationChart(actor, req = null) {
  const actorId = actor?.id;
  if (!actorId) throw Object.assign(new Error('Ator inválido para montar o organograma.'), { status: 400 });
  const today = brazilDate();

  const result = db.transaction(() => {
    const communityId = ensureUnit({
      name: 'Comunidade Católica Shalom', unitType: 'Comunidade', actorId,
      board: { accent: '#0b3a6e', soft: '#d6e2f0', icon: 'landmark', order: 0 }
    });
    const missionId = ensureUnit({
      name: 'Missão Aparecida do Norte', unitType: 'Missão', parentId: communityId, actorId,
      board: { accent: '#5b9bd5', soft: '#d6e8f7', icon: 'church', order: 0 }
    });
    const diffusionId = ensureUnit({
      name: 'Difusão São José dos Campos',
      unitType: 'Difusão',
      parentId: missionId,
      description: 'Organograma institucional 2026',
      actorId,
      board: { accent: '#5dade2', soft: '#d9eef9', icon: 'users', order: 0 }
    });

    ensureAssignment(diffusionId, ensureBrother('Theresa', actorId), 'Coordenação da Obra', true, actorId, today);

    const promotoriaId = ensureUnit({
      name: 'Promotoria Apostólica', unitType: 'Setor', parentId: diffusionId, actorId,
      board: { accent: '#8e44ad', soft: '#ecd9f5', icon: 'church', order: 0 }
    });
    ensureAssignment(promotoriaId, ensureBrother('Cristiano Affá Ferreira', actorId), 'Promotor Apostólico', true, actorId, today);
    ensureAssignment(promotoriaId, ensureBrother('Marcella Rosa', actorId), 'Núcleo', false, actorId, today);

    const primeiroId = ensureUnit({
      name: 'Primeiro Anúncio', unitType: 'Setor', parentId: diffusionId, actorId,
      board: { accent: '#5b9bd5', soft: '#d6e8f7', icon: 'music', order: 1 }
    });
    ensureAssignment(primeiroId, ensureBrother('Igor Lucas', actorId), 'Coordenador', true, actorId, today);
    ensureAssignment(primeiroId, ensureBrother('Marcella', actorId), 'Núcleo', false, actorId, today);
    ensureMinistry('Música', primeiroId, ['Bruna'], actorId);
    ensureMinistry('Liturgia / Intercessão', primeiroId, ['Maria Leticia'], actorId);
    ensureMinistry('Evangelização', primeiroId, ['Camilly'], actorId);
    ensureMinistry('Grupo para o Alto', primeiroId, ['Larissa'], actorId);
    ensureMinistry('Comunicação', primeiroId, ['Danielle'], actorId);
    ensureMinistry('PJJ', primeiroId, ['Marcelo Costa'], actorId);

    const pastoreioId = ensureUnit({
      name: 'Pastoreio', unitType: 'Setor', parentId: diffusionId, actorId,
      board: { accent: '#e67e22', soft: '#fde6d2', icon: 'heart', order: 2 }
    });
    ensureAssignment(pastoreioId, ensureBrother('Adrielle', actorId), 'Coordenador', true, actorId, today);
    ensureMinistry('Celeiro', pastoreioId, [], actorId);
    ensureGroup('Discípulo Amado', 'João Matos', actorId);
    ensureGroup('Santo Agostinho', 'Paulo', actorId);
    ensureGroup('Santa Bernadete', 'Gresivan', actorId);
    ensureGroup('Shekinah', 'Marcello Motta', actorId);
    ensureGroup('Toda Pequena', 'Hellen', actorId);
    ensureGroup('São João Paulo II', 'Wenrry', actorId);

    const cevId = ensureUnit({
      name: 'CEV', unitType: 'Setor', parentId: diffusionId, actorId,
      board: { accent: '#27ae60', soft: '#d5f0e1', icon: 'users', order: 3 }
    });
    ensureAssignment(cevId, ensureBrother('Andréa', actorId), 'Coordenador', true, actorId, today);
    ensureAssignment(cevId, ensureBrother('Marcelo Ap', actorId), 'Núcleo', false, actorId, today);
    ensureMinistry('Equipe CEV', cevId, ['Jean', 'Gabriel', 'Elisângela', 'Edson', 'Dani Barbosa'], actorId);

    const providenciaId = ensureUnit({
      name: 'Providência', unitType: 'Setor', parentId: diffusionId, actorId,
      board: { accent: '#f1c40f', soft: '#fbf3c7', icon: 'book', order: 4 }
    });
    ensureAssignment(providenciaId, ensureBrother('Thiago', actorId), 'Gestor Financeiro', true, actorId, today);
    ensureAssignment(providenciaId, ensureBrother('Jéssica', actorId), 'Núcleo', false, actorId, today);
    ensureMinistry('Lanchonete', providenciaId, ['Anderson Soares', 'Dani Barbosa'], actorId);
    ensureMinistry('Livraria', providenciaId, ['Michelle', 'Miriany'], actorId);
    ensureMinistry('Benfeitor da Paz', providenciaId, [], actorId);
    ensureMinistry('Gestão Financeira', providenciaId, ['Thiago'], actorId);

    ensureMinistry('Promotor Apostólico', promotoriaId, ['Cristiano Affá Ferreira'], actorId);
    ensureMinistry('Promotor Jovem', promotoriaId, ['Marcella Rosa'], actorId);
    ensureMinistry('Obra', diffusionId, ['Theresa'], actorId);
    ensureMinistry('PRIMEIRO ANÚNCIO', primeiroId, ['Igor Lucas'], actorId);
    ensureMinistry('Pastoreio', pastoreioId, ['Adrielle'], actorId);
    ensureMinistry('Intercessão', primeiroId, ['Maria Leticia'], actorId);

    for (const junk of ['Grupo Aberto', 'Grupo Shalom']) {
      const row = db.prepare('SELECT id FROM ministries WHERE lower(name)=lower(?)').get(junk);
      if (row) {
        db.prepare("UPDATE ministries SET active=0, organizational_unit_id=NULL, updated_at=datetime('now','-3 hours') WHERE id=?")
          .run(row.id);
      }
    }

    const keepIds = [communityId, missionId, diffusionId, promotoriaId, primeiroId, pastoreioId, cevId, providenciaId];
    deactivateJunkUnits(keepIds);
    db.prepare('DELETE FROM organization_chart_edges').run();
    db.prepare('DELETE FROM organization_chart_nodes').run();

    return {
      communityId, missionId, diffusionId,
      sectors: { promotoriaId, primeiroId, pastoreioId, cevId, providenciaId }
    };
  })();

  saveBoardSettings({
    title_eyebrow: 'Comunidade Católica Shalom',
    title_override: 'Difusão São José dos Campos',
    footer_text: 'Comunidade Católica Shalom — Obra SJC'
  }, actor, req);

  const chartActor = {
    ...actor,
    role: actor.role || 'admin',
    roles: actor.roles?.includes('admin') ? actor.roles : [...(actor.roles || []), 'admin']
  };
  rebuildChartLayout(chartActor);

  return result;
}

module.exports = {
  decodeUploadFilename,
  isSjcQuadrante2026Filename,
  seedSjcOrganizationChart
};
