const { db } = require('../db');
const { brazilDate } = require('../utils/time');
const { hasBrotherPermission } = require('./brotherPermissionsService');
const { assignResponsible, endResponsible, saveUnit } = require('./organizationService');
const { listMinistries, saveMinistry } = require('./brothersService');

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function canReadChart(user) {
  return ['brothers:read', 'brothers:ministries:manage', 'brothers:pastoral:manage', 'brothers:pastoral:coordinate',
    'brothers:followups:read', 'brothers:followups:create', 'brothers:self:access', 'brothers:groups:manage']
    .some((permission) => hasBrotherPermission(user, permission));
}

function canEditChart(user) {
  return hasBrotherPermission(user, 'brothers:pastoral:manage');
}

function ensureLayout(actorId = null) {
  const existing = db.prepare('SELECT * FROM organization_chart_layouts ORDER BY id LIMIT 1').get();
  if (existing) return existing;
  const id = Number(db.prepare('INSERT INTO organization_chart_layouts (name, updated_by) VALUES (?, ?)').run('principal', actorId).lastInsertRowid);
  return db.prepare('SELECT * FROM organization_chart_layouts WHERE id = ?').get(id);
}

function touchLayout(layoutId, actorId) {
  db.prepare("UPDATE organization_chart_layouts SET updated_by = ?, updated_at = datetime('now','-3 hours') WHERE id = ?")
    .run(actorId ?? null, layoutId);
}

function resolveNode(row) {
  const node = {
    id: row.id,
    layout_id: row.layout_id,
    kind: row.kind,
    unit_id: row.unit_id,
    ministry_id: row.ministry_id,
    brother_id: row.brother_id,
    assignment_id: row.assignment_id,
    title: row.title,
    subtitle: row.subtitle,
    pos_x: row.pos_x,
    pos_y: row.pos_y,
    width: row.width,
    height: row.height,
    photo_url: null,
    unit_type: null,
    active: true
  };

  if (row.kind === 'unit' && row.unit_id) {
    const unit = db.prepare('SELECT id, name, unit_type, description, parent_unit_id, active FROM organizational_units WHERE id = ?').get(row.unit_id);
    if (unit) {
      node.title = unit.name;
      node.subtitle = unit.unit_type;
      node.unit_type = unit.unit_type;
      node.parent_unit_id = unit.parent_unit_id;
      node.active = Boolean(unit.active);
      node.description = unit.description;
      const primary = db.prepare(`SELECT a.id, a.brother_id, a.function_title, b.full_name, b.preferred_name, b.photo_url
        FROM organizational_unit_assignments a JOIN brothers b ON b.id = a.brother_id
        WHERE a.unit_id = ? AND a.ended_on IS NULL ORDER BY a.is_primary DESC, a.id LIMIT 1`).get(unit.id);
      if (primary) {
        node.brother_id = primary.brother_id;
        node.assignment_id = primary.id;
        node.photo_url = primary.photo_url;
        node.person_name = primary.preferred_name || primary.full_name;
        node.subtitle = primary.function_title || unit.unit_type;
      }
    }
  } else if (row.kind === 'service' && row.ministry_id) {
    const ministry = db.prepare(`SELECT m.id, m.name, m.description, m.active, m.organizational_unit_id, m.responsible_brother_id,
        b.full_name AS responsible_name, b.preferred_name AS responsible_preferred_name, b.photo_url AS responsible_photo_url
      FROM ministries m LEFT JOIN brothers b ON b.id = m.responsible_brother_id WHERE m.id = ?`).get(row.ministry_id);
    if (ministry) {
      node.title = ministry.name;
      node.subtitle = 'Serviço';
      node.active = Boolean(ministry.active);
      node.description = ministry.description;
      node.organizational_unit_id = ministry.organizational_unit_id;
      node.unit_id = ministry.organizational_unit_id;
      if (ministry.responsible_brother_id) {
        node.brother_id = ministry.responsible_brother_id;
        node.photo_url = ministry.responsible_photo_url;
        node.person_name = ministry.responsible_preferred_name || ministry.responsible_name;
        node.subtitle = ministry.responsible_preferred_name || ministry.responsible_name || 'Coordenador';
      }
    }
  } else if (row.kind === 'person' && row.brother_id) {
    const brother = db.prepare("SELECT id, full_name, preferred_name, photo_url, status FROM brothers WHERE id = ?").get(row.brother_id);
    if (brother) {
      node.title = brother.preferred_name || brother.full_name;
      node.person_name = node.title;
      node.full_name = brother.full_name;
      node.photo_url = brother.photo_url;
      node.active = brother.status === 'active';
      if (row.assignment_id) {
        const assignment = db.prepare('SELECT function_title, unit_id, ended_on FROM organizational_unit_assignments WHERE id = ?').get(row.assignment_id);
        if (assignment) {
          node.subtitle = assignment.function_title || row.subtitle || 'Responsável';
          node.unit_id = assignment.unit_id;
          node.active = node.active && !assignment.ended_on;
        }
      } else if (row.subtitle) {
        node.subtitle = row.subtitle;
      } else {
        node.subtitle = 'Irmão';
      }
    }
  } else if (row.kind === 'label') {
    node.title = row.title || 'Rótulo';
    node.subtitle = row.subtitle || '';
  }

  return node;
}

function listEdges(layoutId) {
  return db.prepare(`SELECT id, layout_id, kind, source_node_id, target_node_id, label
    FROM organization_chart_edges WHERE layout_id = ? ORDER BY id`).all(layoutId);
}

function listNodes(layoutId) {
  return db.prepare('SELECT * FROM organization_chart_nodes WHERE layout_id = ? ORDER BY id').all(layoutId).map(resolveNode);
}

const NODE_W = 240;
const NODE_H = 140;
const H_GAP = 80;
const V_GAP = 200;
const SERVICE_GAP = 80;
const SERVICE_ROW_GAP = 56;
const SERVICES_PER_ROW = 4;
const SERVICE_OFFSET_Y = 120;

function servicesGridSize(count) {
  if (!count) return { width: 0, rows: 0 };
  const cols = Math.min(SERVICES_PER_ROW, count);
  const rows = Math.ceil(count / SERVICES_PER_ROW);
  return {
    width: cols * NODE_W + SERVICE_GAP * Math.max(0, cols - 1),
    rows
  };
}

function placeServiceGrid(services, originX, originY, onPlace) {
  services.forEach((ministry, index) => {
    const row = Math.floor(index / SERVICES_PER_ROW);
    const col = index % SERVICES_PER_ROW;
    const rowStart = row * SERVICES_PER_ROW;
    const colsInRow = Math.min(SERVICES_PER_ROW, services.length - rowStart);
    const rowWidth = colsInRow * NODE_W + SERVICE_GAP * Math.max(0, colsInRow - 1);
    const startX = originX + NODE_W / 2 - rowWidth / 2;
    const x = startX + col * (NODE_W + SERVICE_GAP);
    const y = originY + row * (NODE_H + SERVICE_ROW_GAP);
    onPlace(ministry, x, y);
  });
}

function insertChartNode(layoutId, kind, refs, title, subtitle, x, y) {
  return Number(db.prepare(`INSERT INTO organization_chart_nodes
    (layout_id, kind, unit_id, ministry_id, brother_id, assignment_id, title, subtitle, pos_x, pos_y, width, height)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    layoutId, kind, refs.unit_id ?? null, refs.ministry_id ?? null, refs.brother_id ?? null, refs.assignment_id ?? null,
    title, subtitle, x, y, NODE_W, NODE_H
  ).lastInsertRowid);
}

function seedLayoutFromDomain(layoutId, actor) {
  const units = db.prepare('SELECT * FROM organizational_units WHERE active = 1 ORDER BY name COLLATE NOCASE, id').all();
  const ministries = listMinistries({ active: true });
  const byParent = new Map();
  for (const unit of units) {
    const key = unit.parent_unit_id == null ? 'root' : String(unit.parent_unit_id);
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(unit);
  }
  const servicesByUnit = new Map();
  const unassignedServices = [];
  for (const ministry of ministries) {
    if (ministry.organizational_unit_id) {
      const key = String(ministry.organizational_unit_id);
      if (!servicesByUnit.has(key)) servicesByUnit.set(key, []);
      servicesByUnit.get(key).push(ministry);
    } else unassignedServices.push(ministry);
  }

  const subtreeWidth = new Map();
  function measure(unit) {
    const children = byParent.get(String(unit.id)) || [];
    const services = servicesByUnit.get(String(unit.id)) || [];
    const childWidths = children.map(measure);
    const childrenRow = childWidths.length
      ? childWidths.reduce((sum, width) => sum + width, 0) + H_GAP * (childWidths.length - 1)
      : 0;
    const servicesRow = servicesGridSize(services.length).width;
    const width = Math.max(NODE_W, childrenRow, servicesRow);
    subtreeWidth.set(unit.id, width);
    return width;
  }

  const roots = byParent.get('root') || units.filter((unit) => !unit.parent_unit_id);
  roots.forEach(measure);

  const unitNodeIds = new Map();
  const positions = [];

  function place(unit, left, depth) {
    const width = subtreeWidth.get(unit.id) || NODE_W;
    const x = left + width / 2 - NODE_W / 2;
    const y = 64 + depth * (NODE_H + V_GAP);
    positions.push({ unit, x, y, depth });
    const children = byParent.get(String(unit.id)) || [];
    let cursor = left;
    for (const child of children) {
      const childWidth = subtreeWidth.get(child.id) || NODE_W;
      place(child, cursor, depth + 1);
      cursor += childWidth + H_GAP;
    }
  }

  let rootCursor = 64;
  for (const root of roots) {
    const width = subtreeWidth.get(root.id) || NODE_W;
    place(root, rootCursor, 0);
    rootCursor += width + H_GAP * 2;
  }

  for (const item of positions) {
    const nodeId = insertChartNode(layoutId, 'unit', { unit_id: item.unit.id }, item.unit.name, item.unit.unit_type, item.x, item.y);
    unitNodeIds.set(item.unit.id, nodeId);
  }

  for (const unit of units) {
    if (!unit.parent_unit_id) continue;
    const sourceId = unitNodeIds.get(unit.id);
    const targetId = unitNodeIds.get(unit.parent_unit_id);
    if (sourceId && targetId) {
      db.prepare(`INSERT OR IGNORE INTO organization_chart_edges (layout_id, kind, source_node_id, target_node_id, label)
        VALUES (?, 'hierarchy', ?, ?, NULL)`).run(layoutId, sourceId, targetId);
    }
  }

  let deepestServiceBottom = positions.reduce((max, item) => Math.max(max, item.y + NODE_H), 64);

  for (const unit of units) {
    const services = servicesByUnit.get(String(unit.id)) || [];
    if (!services.length) continue;
    const ownerNodeId = unitNodeIds.get(unit.id);
    const owner = positions.find((item) => item.unit.id === unit.id);
    const originY = (owner?.y || 0) + NODE_H + SERVICE_OFFSET_Y;
    placeServiceGrid(services, owner?.x || 0, originY, (ministry, x, y) => {
      deepestServiceBottom = Math.max(deepestServiceBottom, y + NODE_H);
      const serviceNodeId = insertChartNode(layoutId, 'service', { ministry_id: ministry.id }, ministry.name, 'Serviço', x, y);
      if (ownerNodeId) {
        db.prepare(`INSERT OR IGNORE INTO organization_chart_edges (layout_id, kind, source_node_id, target_node_id, label)
          VALUES (?, 'hierarchy', ?, ?, NULL)`).run(layoutId, serviceNodeId, ownerNodeId);
      }
    });
  }

  if (unassignedServices.length) {
    const originY = deepestServiceBottom + V_GAP;
    const chartLeft = positions.reduce((min, item) => Math.min(min, item.x), 64);
    const chartRight = positions.reduce((max, item) => Math.max(max, item.x + NODE_W), chartLeft + NODE_W);
    const chartCenterX = (chartLeft + chartRight) / 2 - NODE_W / 2;
    placeServiceGrid(unassignedServices, chartCenterX, originY, (ministry, x, y) => {
      insertChartNode(layoutId, 'service', { ministry_id: ministry.id }, ministry.name, 'Serviço (sem unidade)', x, y);
    });
  }

  touchLayout(layoutId, actor?.id);
}

function rebuildChartLayout(actor) {
  if (!canEditChart(actor)) throw failure(403, 'Sem permissão para editar o organograma.');
  const layout = ensureLayout(actor.id);
  db.transaction(() => {
    db.prepare('DELETE FROM organization_chart_edges WHERE layout_id=?').run(layout.id);
    db.prepare('DELETE FROM organization_chart_nodes WHERE layout_id=?').run(layout.id);
    seedLayoutFromDomain(layout.id, actor);
  })();
  return getChart(actor);
}

function getChart(user) {
  if (!canReadChart(user)) throw failure(403, 'Sem permissão para consultar o organograma.');
  const layout = ensureLayout(user.id);
  const nodeCount = db.prepare('SELECT COUNT(*) AS n FROM organization_chart_nodes WHERE layout_id = ?').get(layout.id).n;
  if (nodeCount === 0) {
    const hasUnits = db.prepare('SELECT COUNT(*) AS n FROM organizational_units WHERE active = 1').get().n;
    if (hasUnits > 0) seedLayoutFromDomain(layout.id, user);
  }
  return {
    layout: { id: layout.id, name: layout.name, updated_at: layout.updated_at },
    nodes: listNodes(layout.id),
    edges: listEdges(layout.id),
    can_edit: canEditChart(user)
  };
}

function createNode(payload, actor, req) {
  if (!canEditChart(actor)) throw failure(403, 'Sem permissão para editar o organograma.');
  const layout = ensureLayout(actor.id);
  const kind = payload.kind || 'unit';
  if (!['unit', 'service', 'person', 'label'].includes(kind)) throw failure(400, 'Tipo de balão inválido.');

  return db.transaction(() => {
    let unitId = payload.unit_id ?? null;
    let ministryId = payload.ministry_id ?? null;
    let brotherId = payload.brother_id ?? null;
    let assignmentId = payload.assignment_id ?? null;
    let title = payload.title || null;
    let subtitle = payload.subtitle || null;

    if (kind === 'unit' && !unitId) {
      unitId = saveUnit(null, {
        parent_unit_id: payload.parent_unit_id ?? null,
        unit_type: payload.unit_type || 'Unidade',
        name: payload.title || 'Nova unidade',
        description: payload.description ?? null,
        started_on: payload.started_on || brazilDate(),
        active: true
      }, actor, req);
      title = payload.title || 'Nova unidade';
      subtitle = payload.unit_type || 'Unidade';
    }
    if (kind === 'service' && !ministryId) {
      const created = saveMinistry(null, {
        name: payload.title || `Serviço ${Date.now()}`,
        description: payload.description ?? null,
        responsible_brother_id: payload.brother_id ?? null,
        organizational_unit_id: payload.unit_id ?? null,
        responsibility_started_on: payload.started_on || brazilDate(),
        active: true
      }, actor, req);
      ministryId = created.id;
      title = created.name;
      subtitle = 'Serviço';
    }
    if (kind === 'person' && brotherId) {
      const brother = db.prepare("SELECT id, full_name, preferred_name FROM brothers WHERE id = ? AND status = 'active'").get(brotherId);
      if (!brother) throw failure(404, 'Irmão ativo não encontrado.');
      title = brother.preferred_name || brother.full_name;
      subtitle = payload.subtitle || 'Irmão';
      if (payload.unit_id) {
        const assignment = assignResponsible(payload.unit_id, {
          brother_id: brotherId,
          function_title: payload.subtitle || 'Responsável',
          is_primary: Boolean(payload.is_primary),
          started_on: payload.started_on || brazilDate()
        }, actor, req);
        assignmentId = assignment.id;
        unitId = payload.unit_id;
        subtitle = assignment.function_title;
      }
    }

    const id = Number(db.prepare(`INSERT INTO organization_chart_nodes
      (layout_id, kind, unit_id, ministry_id, brother_id, assignment_id, title, subtitle, pos_x, pos_y, width, height)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      layout.id, kind, unitId, ministryId, brotherId, assignmentId, title, subtitle,
      Number(payload.pos_x) || 80, Number(payload.pos_y) || 80,
      Number(payload.width) || 220, Number(payload.height) || 120
    ).lastInsertRowid);
    touchLayout(layout.id, actor.id);
    return resolveNode(db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ?').get(id));
  })();
}

function updateNode(nodeId, payload, actor, req) {
  if (!canEditChart(actor)) throw failure(403, 'Sem permissão para editar o organograma.');
  const node = db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ?').get(nodeId);
  if (!node) throw failure(404, 'Balão não encontrado.');

  return db.transaction(() => {
    let { unit_id: unitId, ministry_id: ministryId, brother_id: brotherId, assignment_id: assignmentId, title, subtitle } = node;

    if (payload.unit_id !== undefined) unitId = payload.unit_id;
    if (payload.ministry_id !== undefined) ministryId = payload.ministry_id;
    if (payload.brother_id !== undefined) brotherId = payload.brother_id;
    if (payload.title !== undefined) title = payload.title;
    if (payload.subtitle !== undefined) subtitle = payload.subtitle;

    if (node.kind === 'unit' && unitId && (payload.title || payload.unit_type || payload.parent_unit_id !== undefined || payload.description !== undefined)) {
      const unit = db.prepare('SELECT * FROM organizational_units WHERE id = ?').get(unitId);
      if (!unit) throw failure(404, 'Unidade não encontrada.');
      saveUnit(unitId, {
        parent_unit_id: payload.parent_unit_id !== undefined ? payload.parent_unit_id : unit.parent_unit_id,
        unit_type: payload.unit_type || unit.unit_type,
        name: payload.title || unit.name,
        description: payload.description !== undefined ? payload.description : unit.description,
        started_on: payload.started_on || unit.started_on || brazilDate(),
        active: unit.active
      }, actor, req);
      title = payload.title || unit.name;
      subtitle = payload.unit_type || unit.unit_type;
    }

    if (node.kind === 'service' && ministryId && (payload.title || payload.unit_id !== undefined || payload.brother_id !== undefined || payload.description !== undefined)) {
      const ministry = db.prepare('SELECT * FROM ministries WHERE id = ?').get(ministryId);
      if (!ministry) throw failure(404, 'Serviço não encontrado.');
      const nextBrotherId = payload.brother_id !== undefined ? (payload.brother_id || null) : ministry.responsible_brother_id;
      const nextUnitId = payload.unit_id !== undefined ? (payload.unit_id || null) : ministry.organizational_unit_id;
      saveMinistry(ministryId, {
        name: payload.title || ministry.name,
        description: payload.description !== undefined ? payload.description : ministry.description,
        responsible_brother_id: nextBrotherId,
        organizational_unit_id: nextUnitId,
        responsibility_started_on: payload.started_on || brazilDate(),
        active: Boolean(ministry.active)
      }, actor, req);
      title = payload.title || ministry.name;
      brotherId = nextBrotherId;
      unitId = nextUnitId;
      if (nextBrotherId) {
        const responsible = db.prepare('SELECT preferred_name, full_name FROM brothers WHERE id = ?').get(nextBrotherId);
        subtitle = responsible?.preferred_name || responsible?.full_name || 'Coordenador';
      } else {
        subtitle = 'Serviço';
      }
    }

    if (node.kind === 'person' && brotherId && payload.unit_id && !assignmentId) {
      const assignment = assignResponsible(payload.unit_id, {
        brother_id: brotherId,
        function_title: payload.subtitle || subtitle || 'Responsável',
        is_primary: Boolean(payload.is_primary),
        started_on: payload.started_on || brazilDate()
      }, actor, req);
      assignmentId = assignment.id;
      unitId = payload.unit_id;
      subtitle = assignment.function_title;
    }

    db.prepare(`UPDATE organization_chart_nodes SET unit_id=?, ministry_id=?, brother_id=?, assignment_id=?, title=?, subtitle=?,
      pos_x=COALESCE(?, pos_x), pos_y=COALESCE(?, pos_y), width=COALESCE(?, width), height=COALESCE(?, height),
      updated_at=datetime('now','-3 hours') WHERE id=?`).run(
      unitId, ministryId, brotherId, assignmentId, title, subtitle,
      payload.pos_x ?? null, payload.pos_y ?? null, payload.width ?? null, payload.height ?? null, nodeId
    );
    touchLayout(node.layout_id, actor.id);
    return resolveNode(db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ?').get(nodeId));
  })();
}

function deleteNode(nodeId, actor) {
  if (!canEditChart(actor)) throw failure(403, 'Sem permissão para editar o organograma.');
  const node = db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ?').get(nodeId);
  if (!node) throw failure(404, 'Balão não encontrado.');
  db.prepare('DELETE FROM organization_chart_edges WHERE source_node_id = ? OR target_node_id = ?').run(nodeId, nodeId);
  db.prepare('DELETE FROM organization_chart_nodes WHERE id = ?').run(nodeId);
  touchLayout(node.layout_id, actor.id);
  return { id: nodeId, deleted: true };
}

function applyHierarchy(source, target, actor, req) {
  if (source.kind === 'unit' && target.kind === 'unit' && source.unit_id && target.unit_id) {
    const unit = db.prepare('SELECT * FROM organizational_units WHERE id = ?').get(source.unit_id);
    if (!unit) throw failure(404, 'Unidade de origem não encontrada.');
    saveUnit(source.unit_id, {
      parent_unit_id: target.unit_id,
      unit_type: unit.unit_type,
      name: unit.name,
      description: unit.description,
      started_on: unit.started_on || brazilDate(),
      active: Boolean(unit.active)
    }, actor, req);
    return 'Reporta a';
  }
  if (source.kind === 'service' && target.kind === 'unit' && source.ministry_id && target.unit_id) {
    const ministry = db.prepare('SELECT * FROM ministries WHERE id = ?').get(source.ministry_id);
    if (!ministry) throw failure(404, 'Serviço não encontrado.');
    saveMinistry(source.ministry_id, {
      name: ministry.name,
      description: ministry.description,
      responsible_brother_id: ministry.responsible_brother_id,
      organizational_unit_id: target.unit_id,
      responsibility_started_on: brazilDate(),
      active: Boolean(ministry.active)
    }, actor, req);
    return 'Pertence a';
  }
  if (source.kind === 'service' && target.kind === 'person' && source.ministry_id && target.brother_id) {
    const ministry = db.prepare('SELECT * FROM ministries WHERE id = ?').get(source.ministry_id);
    if (!ministry) throw failure(404, 'Serviço não encontrado.');
    const personUnitId = target.unit_id
      || db.prepare('SELECT unit_id FROM organizational_unit_assignments WHERE brother_id = ? AND ended_on IS NULL ORDER BY is_primary DESC, id LIMIT 1')
        .get(target.brother_id)?.unit_id
      || ministry.organizational_unit_id
      || null;
    saveMinistry(source.ministry_id, {
      name: ministry.name,
      description: ministry.description,
      responsible_brother_id: target.brother_id,
      organizational_unit_id: personUnitId,
      responsibility_started_on: brazilDate(),
      active: Boolean(ministry.active)
    }, actor, req);
    db.prepare(`UPDATE organization_chart_nodes SET brother_id = ?, unit_id = COALESCE(?, unit_id),
      updated_at = datetime('now','-3 hours') WHERE id = ?`)
      .run(target.brother_id, personUnitId, source.id);
    return 'Coordenado por';
  }
  if (source.kind === 'person' && target.kind === 'unit' && source.brother_id && target.unit_id) {
    const assignment = assignResponsible(target.unit_id, {
      brother_id: source.brother_id,
      function_title: source.subtitle || 'Responsável',
      is_primary: true,
      started_on: brazilDate()
    }, actor, req);
    db.prepare('UPDATE organization_chart_nodes SET unit_id = ?, assignment_id = ?, subtitle = ?, updated_at = datetime(\'now\',\'-3 hours\') WHERE id = ?')
      .run(target.unit_id, assignment.id, assignment.function_title, source.id);
    return 'Responsável por';
  }
  throw failure(400, 'Esta combinação de balões não admite vínculo hierárquico.');
}

function clearHierarchy(source, target, actor, req) {
  if (source.kind === 'unit' && target.kind === 'unit' && source.unit_id) {
    const unit = db.prepare('SELECT * FROM organizational_units WHERE id = ?').get(source.unit_id);
    if (!unit) return;
    if (Number(unit.parent_unit_id) !== Number(target.unit_id)) return;
    saveUnit(source.unit_id, {
      parent_unit_id: null,
      unit_type: unit.unit_type,
      name: unit.name,
      description: unit.description,
      started_on: unit.started_on || brazilDate(),
      active: Boolean(unit.active)
    }, actor, req);
  } else if (source.kind === 'service' && target.kind === 'unit' && source.ministry_id) {
    const ministry = db.prepare('SELECT * FROM ministries WHERE id = ?').get(source.ministry_id);
    if (!ministry) return;
    if (Number(ministry.organizational_unit_id) !== Number(target.unit_id)) return;
    saveMinistry(source.ministry_id, {
      name: ministry.name,
      description: ministry.description,
      responsible_brother_id: ministry.responsible_brother_id,
      organizational_unit_id: null,
      responsibility_started_on: brazilDate(),
      active: Boolean(ministry.active)
    }, actor, req);
  } else if (source.kind === 'service' && target.kind === 'person' && source.ministry_id && target.brother_id) {
    const ministry = db.prepare('SELECT * FROM ministries WHERE id = ?').get(source.ministry_id);
    if (!ministry) return;
    if (Number(ministry.responsible_brother_id) !== Number(target.brother_id)) return;
    saveMinistry(source.ministry_id, {
      name: ministry.name,
      description: ministry.description,
      responsible_brother_id: null,
      organizational_unit_id: ministry.organizational_unit_id,
      responsibility_started_on: brazilDate(),
      active: Boolean(ministry.active)
    }, actor, req);
    db.prepare(`UPDATE organization_chart_nodes SET brother_id = NULL, updated_at = datetime('now','-3 hours') WHERE id = ?`)
      .run(source.id);
  } else if (source.kind === 'person' && target.kind === 'unit' && source.assignment_id) {
    const assignment = db.prepare('SELECT * FROM organizational_unit_assignments WHERE id = ? AND ended_on IS NULL').get(source.assignment_id);
    if (assignment && Number(assignment.unit_id) === Number(target.unit_id)) {
      endResponsible(source.assignment_id, brazilDate(), actor, req);
      db.prepare('UPDATE organization_chart_nodes SET assignment_id = NULL, unit_id = NULL, updated_at = datetime(\'now\',\'-3 hours\') WHERE id = ?').run(source.id);
    }
  }
}

function createEdge(payload, actor, req) {
  if (!canEditChart(actor)) throw failure(403, 'Sem permissão para editar o organograma.');
  const layout = ensureLayout(actor.id);
  const kind = payload.kind === 'functional' ? 'functional' : 'hierarchy';
  const source = db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ? AND layout_id = ?').get(payload.source_node_id, layout.id);
  const target = db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ? AND layout_id = ?').get(payload.target_node_id, layout.id);
  if (!source || !target) throw failure(404, 'Balão de origem ou destino não encontrado.');
  if (source.id === target.id) throw failure(400, 'Um balão não pode se conectar a si mesmo.');

  const existing = db.prepare('SELECT id FROM organization_chart_edges WHERE layout_id=? AND source_node_id=? AND target_node_id=? AND kind=?')
    .get(layout.id, source.id, target.id, kind);
  if (existing) return listEdges(layout.id).find((edge) => edge.id === existing.id);

  return db.transaction(() => {
    let label = payload.label || null;
    if (kind === 'hierarchy') label = applyHierarchy(source, target, actor, req);
    const id = Number(db.prepare(`INSERT INTO organization_chart_edges (layout_id, kind, source_node_id, target_node_id, label)
      VALUES (?, ?, ?, ?, ?)`).run(layout.id, kind, source.id, target.id, label).lastInsertRowid);
    touchLayout(layout.id, actor.id);
    return db.prepare('SELECT id, layout_id, kind, source_node_id, target_node_id, label FROM organization_chart_edges WHERE id = ?').get(id);
  })();
}

function deleteEdge(edgeId, actor, req) {
  if (!canEditChart(actor)) throw failure(403, 'Sem permissão para editar o organograma.');
  const edge = db.prepare('SELECT * FROM organization_chart_edges WHERE id = ?').get(edgeId);
  if (!edge) throw failure(404, 'Ligação não encontrada.');
  const source = db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ?').get(edge.source_node_id);
  const target = db.prepare('SELECT * FROM organization_chart_nodes WHERE id = ?').get(edge.target_node_id);
  db.transaction(() => {
    if (edge.kind === 'hierarchy' && source && target) clearHierarchy(source, target, actor, req);
    db.prepare('DELETE FROM organization_chart_edges WHERE id = ?').run(edgeId);
    touchLayout(edge.layout_id, actor.id);
  })();
  return { id: edgeId, deleted: true };
}

function savePositions(payload, actor) {
  if (!canEditChart(actor)) throw failure(403, 'Sem permissão para editar o organograma.');
  const layout = ensureLayout(actor.id);
  const nodes = Array.isArray(payload.nodes) ? payload.nodes : [];
  const update = db.prepare(`UPDATE organization_chart_nodes SET pos_x=?, pos_y=?, width=COALESCE(?, width), height=COALESCE(?, height),
    updated_at=datetime('now','-3 hours') WHERE id=? AND layout_id=?`);
  db.transaction(() => {
    for (const node of nodes) {
      if (!node?.id) continue;
      update.run(Number(node.pos_x) || 0, Number(node.pos_y) || 0, node.width ?? null, node.height ?? null, Number(node.id), layout.id);
    }
    touchLayout(layout.id, actor.id);
  })();
  return getChart(actor);
}

module.exports = {
  createEdge, createNode, deleteEdge, deleteNode, getChart, rebuildChartLayout, savePositions, updateNode
};
