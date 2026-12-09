const { db } = require('../db');
const { hasBrotherPermission } = require('./brotherPermissionsService');
const { recordAudit } = require('./auditService');
const { addMembership, addMinistryNodeMember, createBrother, listMinistries, ministryStructure, getPrayerGroup } = require('./brothersService');
const { pastoralTree } = require('./pastoralService');

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function writeHistory(unitId, actor, req, action, summary, details) {
  db.prepare('INSERT INTO organizational_unit_history (unit_id,actor_user_id,action,summary,details) VALUES (?,?,?,?,?)')
    .run(unitId, actor.id, action, summary, details ? JSON.stringify(details) : null);
  recordAudit({ req, strict: true, action: `organization.unit.${action}`, entityType: 'organizational_unit', entityId: unitId, summary, metadata: details });
}

function validateUnitParent(parentId, currentId = null) {
  if (parentId === null || parentId === undefined) return;
  const parent = db.prepare('SELECT id FROM organizational_units WHERE id=? AND active=1').get(parentId);
  if (!parent) throw failure(404, 'A unidade superior ativa não foi encontrada.');
  if (Number(parentId) === Number(currentId)) throw failure(409, 'Uma unidade não pode ser superior a si mesma.');
  if (currentId) {
    const descendant = db.prepare(`WITH RECURSIVE descendants(id) AS (
      SELECT id FROM organizational_units WHERE parent_unit_id=?
      UNION ALL SELECT unit.id FROM organizational_units unit JOIN descendants tree ON unit.parent_unit_id=tree.id
    ) SELECT 1 FROM descendants WHERE id=?`).get(currentId, parentId);
    if (descendant) throw failure(409, 'A estrutura organizacional não pode conter ciclos.');
  }
}

function saveUnit(id, payload, actor, req) {
  const existing = id ? db.prepare('SELECT * FROM organizational_units WHERE id=?').get(id) : null;
  if (id && !existing) throw failure(404, 'Unidade organizacional não encontrada.');
  validateUnitParent(payload.parent_unit_id, id);
  const duplicate = db.prepare(`SELECT id FROM organizational_units WHERE lower(name)=lower(?) AND parent_unit_id IS ? AND id<>?`)
    .get(payload.name, payload.parent_unit_id ?? null, id || 0);
  if (duplicate) throw failure(409, 'Já existe uma unidade com este nome neste nivel.');

  const unitId = db.transaction(() => {
    let resultId = id;
    if (id) {
      db.prepare("UPDATE organizational_units SET parent_unit_id=?,unit_type=?,name=?,description=?,started_on=?,active=?,updated_at=datetime('now','-3 hours') WHERE id=?")
        .run(payload.parent_unit_id ?? null, payload.unit_type, payload.name, payload.description ?? null, payload.started_on, payload.active ? 1 : 0, id);
    } else {
      resultId = Number(db.prepare('INSERT INTO organizational_units (parent_unit_id,unit_type,name,description,started_on,active,created_by) VALUES (?,?,?,?,?,?,?)')
        .run(payload.parent_unit_id ?? null, payload.unit_type, payload.name, payload.description ?? null, payload.started_on, payload.active ? 1 : 0, actor.id).lastInsertRowid);
    }
    const changed = !existing || existing.name !== payload.name || existing.unit_type !== payload.unit_type
      || existing.description !== (payload.description ?? null) || existing.started_on !== payload.started_on || Number(existing.active) !== Number(payload.active)
      || Number(existing.parent_unit_id || 0) !== Number(payload.parent_unit_id || 0);
    if (changed) writeHistory(resultId, actor, req, id ? 'updated' : 'created', id ? 'Unidade organizacional atualizada.' : 'Unidade organizacional criada.', {
      parent_unit_id: payload.parent_unit_id ?? null, name: payload.name, unit_type: payload.unit_type, started_on: payload.started_on, active: payload.active
    });
    return resultId;
  })();
  return unitId;
}

function assignResponsible(unitId, payload, actor, req) {
  const unit = db.prepare('SELECT id,name FROM organizational_units WHERE id=? AND active=1').get(unitId);
  if (!unit) throw failure(404, 'Unidade organizacional ativa não encontrada.');
  const brother = db.prepare("SELECT id,full_name,preferred_name FROM brothers WHERE id=? AND status='active'").get(payload.brother_id);
  if (!brother) throw failure(404, 'Irmão ativo não encontrado.');

  const assignmentId = db.transaction(() => {
    if (payload.is_primary) {
      const current = db.prepare('SELECT * FROM organizational_unit_assignments WHERE unit_id=? AND is_primary=1 AND ended_on IS NULL').get(unitId);
      if (current && current.brother_id !== payload.brother_id) {
        if (payload.started_on <= current.started_on) throw failure(400, 'A nova responsabilidade deve iniciar depois da atual.');
        const endedOn = new Date(`${payload.started_on}T12:00:00Z`);
        endedOn.setUTCDate(endedOn.getUTCDate() - 1);
        const endedDate = endedOn.toISOString().slice(0, 10);
        db.prepare('UPDATE organizational_unit_assignments SET ended_on=? WHERE id=?').run(endedDate, current.id);
        writeHistory(unitId, actor, req, 'responsible.ended', 'Responsabilidade principal encerrada por transferência.', {
          assignment_id: current.id, brother_id: current.brother_id, ended_on: endedDate
        });
      }
    }
    const result = Number(db.prepare('INSERT INTO organizational_unit_assignments (unit_id,brother_id,function_title,is_primary,started_on,assigned_by) VALUES (?,?,?,?,?,?)')
      .run(unitId, payload.brother_id, payload.function_title, payload.is_primary ? 1 : 0, payload.started_on, actor.id).lastInsertRowid);
    writeHistory(unitId, actor, req, 'responsible.assigned', 'Responsabilidade atribuida a irmão.', {
      assignment_id: result, brother_id: brother.id, function_title: payload.function_title, is_primary: payload.is_primary, started_on: payload.started_on
    });
    return result;
  })();
  return { id: assignmentId, unit_id: unitId, brother_id: brother.id, full_name: brother.full_name, preferred_name: brother.preferred_name,
    function_title: payload.function_title, is_primary: payload.is_primary, started_on: payload.started_on, ended_on: null };
}

function endResponsible(assignmentId, endedOn, actor, req) {
  const assignment = db.prepare('SELECT * FROM organizational_unit_assignments WHERE id=? AND ended_on IS NULL').get(assignmentId);
  if (!assignment) throw failure(404, 'Responsabilidade ativa não encontrada.');
  if (endedOn < assignment.started_on) throw failure(400, 'A data de encerramento deve ser posterior ao início.');
  db.transaction(() => {
    db.prepare('UPDATE organizational_unit_assignments SET ended_on=? WHERE id=?').run(endedOn, assignmentId);
    writeHistory(assignment.unit_id, actor, req, 'responsible.ended', 'Responsabilidade encerrada.', {
      assignment_id: assignmentId, brother_id: assignment.brother_id, ended_on: endedOn
    });
  })();
  return { id: assignmentId, unit_id: assignment.unit_id, brother_id: assignment.brother_id, ended_on: endedOn };
}

function createBrotherAndAssignResponsible(unitId, brotherPayload, assignmentPayload, actor, req) {
  return db.transaction(() => {
    const brother = createBrother({ ...brotherPayload, status: 'active' }, actor, req);
    const assignment = assignResponsible(unitId, { ...assignmentPayload, brother_id: brother.id }, actor, req);
    return { brother, assignment };
  })();
}

function createBrotherAndAddMinistryMember(ministryId, nodeId, brotherPayload, membershipPayload, actor, req) {
  return db.transaction(() => {
    const brother = createBrother({ ...brotherPayload, status: 'active' }, actor, req);
    const membership = nodeId
      ? addMinistryNodeMember(ministryId, nodeId, brother.id, membershipPayload, actor, req)
      : addMembership('ministry', brother.id, { ...membershipPayload, ministry_id: ministryId }, actor, req);
    return { brother, membership };
  })();
}

function personNode(person, relationType) {
  const functionTitle = person.function_title || person.role || null;
  const pastoralMember = /pastoreio|pastor/i.test(String(functionTitle || ''));
  return { id: `${relationType}-${person.id || person.brother_id || person.membership_id || person.id}`, source_id: person.id || person.membership_id || null,
    membership_id: person.membership_id || person.id || null, type: pastoralMember ? 'pastoral_person' : 'person', name: person.preferred_name || person.full_name,
    full_name: person.full_name, preferred_name: person.preferred_name || null,
    brother_id: person.brother_id || person.id, function_title: functionTitle,
    started_on: person.started_on || null, ended_on: person.ended_on || null, active: !person.ended_on, relation_type: relationType, photo_url: person.photo_url || null };
}

function mapMinistryNode(node) {
  return { id: `ministry-node-${node.id}`, source_id: node.id, parent_node_id: node.parent_node_id, type: 'service_node', unit_type: node.node_type, name: node.name, description: node.description,
    responsible_brother_id: node.responsible_brother_id,
    active: node.active, responsible: node.responsible_brother_id ? { brother_id: node.responsible_brother_id,
      name: node.responsible_preferred_name || node.responsible_name, full_name: node.responsible_name, photo_url: node.responsible_photo_url } : null,
    children: [...node.children.map(mapMinistryNode), ...node.members.map((member) => personNode(member, 'service'))] };
}

function buildTree(user) {
  const canReadStructure = ['brothers:read','brothers:ministries:manage','brothers:pastoral:manage','brothers:pastoral:coordinate']
    .some((permission) => hasBrotherPermission(user, permission));
  const canReadGroups = hasBrotherPermission(user, 'brothers:read') || hasBrotherPermission(user, 'brothers:groups:manage');
  const units = canReadStructure ? db.prepare(`SELECT unit.*,
      (SELECT COUNT(*) FROM organizational_unit_assignments a WHERE a.unit_id=unit.id AND a.ended_on IS NULL) AS responsible_count
    FROM organizational_units unit ORDER BY unit.name COLLATE NOCASE,id`).all().map((unit) => {
      const responsibles = db.prepare(`SELECT a.id,a.brother_id,a.function_title,a.is_primary,a.started_on,a.ended_on,b.full_name,b.preferred_name,b.photo_url
        FROM organizational_unit_assignments a JOIN brothers b ON b.id=a.brother_id WHERE a.unit_id=? AND a.ended_on IS NULL
        ORDER BY a.is_primary DESC,b.full_name COLLATE NOCASE`).all(unit.id).map((person) => ({ ...person, is_primary: Boolean(person.is_primary) }));
      const history = db.prepare('SELECT id,action,summary,details,created_at FROM organizational_unit_history WHERE unit_id=? ORDER BY id DESC LIMIT 50').all(unit.id);
      return { id: `unit-${unit.id}`, source_id: unit.id, type: 'unit', unit_type: unit.unit_type, name: unit.name, description: unit.description,
        active: Boolean(unit.active), parent_unit_id: unit.parent_unit_id, started_on: unit.started_on, created_at: unit.created_at, updated_at: unit.updated_at,
        responsibles, children: [], ministries: [], history };
    }) : [];
  const unitMap = new Map(units.map((unit) => [unit.source_id, unit]));
  const roots = [];
  for (const unit of units) {
    const parent = unit.parent_unit_id ? unitMap.get(unit.parent_unit_id) : null;
    if (parent) parent.children.push(unit);
    else roots.push(unit);
  }

  const unassignedMinistries = [];
  if (canReadStructure) {
    for (const ministry of listMinistries()) {
      const structure = ministryStructure(ministry.id);
      const serviceNode = { id: `ministry-${ministry.id}`, source_id: ministry.id, type: 'service', name: ministry.name, description: ministry.description,
        active: ministry.active, organizational_unit_id: ministry.organizational_unit_id, responsible: ministry.responsible_brother_id ? {
          brother_id: ministry.responsible_brother_id, name: ministry.responsible_preferred_name || ministry.responsible_name,
          full_name: ministry.responsible_name, photo_url: ministry.responsible_photo_url, started_on: ministry.responsibility_started_on
        } : null, history: structure.history, children: [
          ...structure.nodes.map(mapMinistryNode),
          ...structure.root_members.map((member) => personNode(member, 'service'))
        ] };
      const owner = ministry.organizational_unit_id ? unitMap.get(ministry.organizational_unit_id) : null;
      if (owner) owner.ministries.push(serviceNode);
      else unassignedMinistries.push(serviceNode);
    }
  }

  const groups = canReadGroups ? db.prepare("SELECT id FROM prayer_groups WHERE active=1 ORDER BY name COLLATE NOCASE").all()
    .map(({ id }) => getPrayerGroup(id)).map((group) => ({ id: `group-${group.id}`, source_id: group.id, type: 'prayer_group', name: group.name,
      description: group.description, active: group.active, independent: true,
      responsible: group.responsible_brother_id ? { brother_id: group.responsible_brother_id,
        name: group.responsible_preferred_name || group.responsible_name, full_name: group.responsible_name, photo_url: group.responsible_photo_url } : null,
      children: [
        ...group.pastors.filter((person) => !person.ended_on).map((person) => personNode({ ...person, function_title: 'Pastor do grupo' }, 'group_pastor')),
        ...group.members.filter((person) => !person.ended_on).map((person) => personNode({ ...person, function_title: 'Integrante' }, 'group'))
      ], history: group.history })) : [];

  const canReadPastoral = ['brothers:read','brothers:pastoral:manage','brothers:pastoral:coordinate','brothers:followups:read','brothers:followups:create','brothers:self:access']
    .some((permission) => hasBrotherPermission(user, permission));
  const pastoral = canReadPastoral ? pastoralTree(user) : null;
  return { units: roots, unassigned_ministries: unassignedMinistries, prayer_groups: groups, pastoral };
}

module.exports = { assignResponsible, buildTree, createBrotherAndAddMinistryMember, createBrotherAndAssignResponsible, endResponsible, saveUnit };
