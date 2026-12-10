const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');
const sharp = require('sharp');
const { db, dbPath } = require('../db');
const { recordAudit } = require('./auditService');
const { isSjcQuadrante2026Filename, seedSjcOrganizationChart } = require('./organizationSeedService');

const PHOTO_COLUMN = 1; // coluna B (0-based)
const NAME_COLUMN = 3;
const BIRTH_COLUMN = 4;
const SERVICE_COLUMNS = [6, 7];
const GROUP_COLUMN = 10;
const EMU_PER_POINT = 12700;

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function excelDate(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function personKey(name, birthDate) {
  return `${normalize(name)}|${birthDate || ''}`;
}

function rowHeightEmu(sheet, zeroBasedRow) {
  const excelRow = sheet.getRow(zeroBasedRow + 1);
  const points = excelRow.height || sheet.properties?.defaultRowHeight || 15;
  return Math.max(Number(points) || 15, 1) * EMU_PER_POINT;
}

function resolveZeroBasedRow(sheet, nativeRow, nativeRowOff = 0) {
  let row = Math.floor(Number(nativeRow));
  let remaining = Math.max(0, Number(nativeRowOff) || 0);
  if (!Number.isFinite(row) || row < 0) return null;
  // No Quadrante as linhas de foto são altas; rowOff perto da altura inteira empurra a imagem para a linha seguinte.
  for (let guard = 0; guard < 100 && remaining > 0; guard += 1) {
    const height = rowHeightEmu(sheet, row);
    if (remaining < height - 1) break;
    remaining -= height;
    row += 1;
  }
  return row;
}

function imageHeightEmu(image) {
  // ExcelJS expõe a altura do oneCellAnchor em pixels; no drawing.xml 1px = 9525 EMUs.
  const pixelHeight = Number(image.range?.ext?.height);
  if (Number.isFinite(pixelHeight) && pixelHeight > 0) return pixelHeight * 9525;

  const bottom = image.range?.br;
  const top = image.range?.tl;
  if (bottom && top && Number.isFinite(Number(bottom.nativeRow)) && Number.isFinite(Number(top.nativeRow))) {
    const rowDelta = Number(bottom.nativeRow) - Number(top.nativeRow);
    const offDelta = (Number(bottom.nativeRowOff) || 0) - (Number(top.nativeRowOff) || 0);
    if (rowDelta > 0 || offDelta > 0) return Math.max(rowDelta * 190500 + offDelta, 0);
  }
  return 0;
}

function imageAnchorRow(image, sheet) {
  const topLeft = image.range?.tl;
  if (!topLeft) return null;

  // Usa o centro vertical da imagem: no Quadrante o from+rowOff costuma cair na borda e a foto ocupa a linha de baixo.
  if (sheet && Number.isFinite(Number(topLeft.nativeRow))) {
    const centerOffset = (Number(topLeft.nativeRowOff) || 0) + Math.floor(imageHeightEmu(image) / 2);
    const zeroBased = resolveZeroBasedRow(sheet, topLeft.nativeRow, centerOffset);
    if (zeroBased !== null) return zeroBased + 1;
  }

  const fractional = Number(topLeft.row);
  if (Number.isFinite(fractional)) {
    const heightFraction = imageHeightEmu(image) > 0 ? 0.45 : 0;
    const center = fractional + heightFraction;
    const zeroBased = (center % 1) >= 0.85 ? Math.ceil(center) : Math.floor(center);
    return zeroBased + 1;
  }

  const native = Number(topLeft.nativeRow);
  return Number.isFinite(native) ? Math.floor(native) + 1 : null;
}

function parseWorkbookPeople(sheet) {
  const byName = new Map();

  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const name = String(row.getCell(NAME_COLUMN).value || '').trim();
    if (!name) continue;

    const birthDate = excelDate(row.getCell(BIRTH_COLUMN).value);
    const services = SERVICE_COLUMNS
      .map((column) => String(row.getCell(column).text || '').trim())
      .filter(Boolean);
    const groupName = String(row.getCell(GROUP_COLUMN).text || '').trim();
    const entry = { rowNumber, name, birthDate, services, groups: groupName ? [groupName] : [] };
    const nameKey = normalize(name);
    byName.set(nameKey, [...(byName.get(nameKey) || []), entry]);
  }

  const source = new Map();
  const keyByRow = new Map();
  for (const rows of byName.values()) {
    const dated = [...new Set(rows.map((row) => row.birthDate).filter(Boolean))];
    if (dated.length > 1) {
      const undated = rows.filter((row) => !row.birthDate);
      if (undated.length) {
        return {
          error: {
            status: 409,
            body: { message: `Homônimo "${rows[0].name}" sem data de nascimento na linha ${undated[0].rowNumber}. Informe a data para distinguir os cadastros.` }
          }
        };
      }
      for (const birthDate of dated) {
        const group = rows.filter((row) => row.birthDate === birthDate);
        const key = personKey(group[0].name, birthDate);
        source.set(key, mergeRows(group));
        for (const row of group) keyByRow.set(row.rowNumber, key);
      }
      continue;
    }

    const birthDate = dated[0] || null;
    const displayName = rows.find((row) => row.name)?.name;
    if (rows.some((row) => row.name !== displayName)) {
      return {
        error: {
          status: 409,
          body: { message: `Nomes ambíguos na aba OBRA (linha ${rows.find((row) => row.name !== displayName).rowNumber}).` }
        }
      };
    }
    const key = personKey(displayName, birthDate);
    source.set(key, mergeRows(rows.map((row) => ({ ...row, birthDate }))));
    for (const row of rows) keyByRow.set(row.rowNumber, key);
  }

  return { source, keyByRow };
}

function mergeRows(rows) {
  return {
    name: rows[0].name,
    birthDate: rows.find((row) => row.birthDate)?.birthDate || null,
    services: [...new Set(rows.flatMap((row) => row.services))],
    groups: [...new Set(rows.flatMap((row) => row.groups))],
    rowNumbers: rows.map((row) => row.rowNumber)
  };
}

function collectPhotos(sheet, workbook, source, keyByRow) {
  const photos = new Map();
  for (const image of sheet.getImages()) {
    if (Math.floor(Number(image.range?.tl?.nativeCol)) !== PHOTO_COLUMN) continue;
    const rowNumber = imageAnchorRow(image, sheet);
    if (!rowNumber) continue;
    const key = keyByRow.get(rowNumber);
    if (!key || !source.has(key)) continue;
    const media = workbook.getImage(image.imageId);
    if (media?.buffer && !photos.has(key)) photos.set(key, media.buffer);
  }
  return photos;
}

function canonicalizeService(rawService) {
  if (normalize(rawService) === 'sem servico') return null;

  let serviceName = rawService.replace(/^coord\.?\s*/i, '').replace(/^n[uú]cleo\s*/i, '').trim();
  let functionTitle = null;
  if (/^coord\.?\s*/i.test(rawService)) functionTitle = 'Coordenador(a)';
  else if (/^n[uú]cleo\s*/i.test(rawService)) functionTitle = 'Núcleo';

  const normalizedService = normalize(serviceName);
  if (normalizedService === 'gestor financeiro') {
    serviceName = 'Gestão Financeira';
    functionTitle = 'Gestor(a)';
  } else if (normalizedService === 'acompanhador') {
    serviceName = 'Acompanhamento';
    functionTitle = 'Acompanhador(a)';
  } else if (normalizedService === 'promotoria apostolica') {
    serviceName = 'Promotor Apostólico';
  } else if (
    normalizedService === '1 anuncio'
    || normalizedService === '1o anuncio'
    || normalizedService === 'primeiro anuncio'
  ) {
    serviceName = 'PRIMEIRO ANÚNCIO';
  }

  return { serviceName, functionTitle };
}

function ensureCatalogEntries(source) {
  // Inclui inativos: nome é UNIQUE; reativar evita SQLITE_CONSTRAINT_UNIQUE na importação.
  const ministryByName = new Map(db.prepare('SELECT id,name,active FROM ministries').all().map((item) => [normalize(item.name), item]));
  const groupByName = new Map(db.prepare('SELECT id,name,active FROM prayer_groups').all().map((item) => [normalize(item.name), item]));
  const insertMinistry = db.prepare('INSERT INTO ministries (name, active) VALUES (?, 1)');
  const insertGroup = db.prepare('INSERT INTO prayer_groups (name, active) VALUES (?, 1)');
  const reactivateMinistry = db.prepare("UPDATE ministries SET active=1, updated_at=datetime('now','-3 hours') WHERE id=?");
  const reactivateGroup = db.prepare("UPDATE prayer_groups SET active=1, updated_at=datetime('now','-3 hours') WHERE id=?");
  const createdMinistries = [];
  const createdGroups = [];

  for (const person of source.values()) {
    for (const rawService of person.services) {
      const canonical = canonicalizeService(rawService);
      if (!canonical) continue;
      const key = normalize(canonical.serviceName);
      const existing = ministryByName.get(key);
      if (existing) {
        if (!Number(existing.active)) {
          reactivateMinistry.run(existing.id);
          existing.active = 1;
        }
        continue;
      }
      const id = Number(insertMinistry.run(canonical.serviceName).lastInsertRowid);
      ministryByName.set(key, { id, name: canonical.serviceName, active: 1 });
      createdMinistries.push(canonical.serviceName);
    }
    for (const groupName of person.groups) {
      const key = normalize(groupName);
      if (!key) continue;
      const existing = groupByName.get(key);
      if (existing) {
        if (!Number(existing.active)) {
          reactivateGroup.run(existing.id);
          existing.active = 1;
        }
        continue;
      }
      const id = Number(insertGroup.run(groupName).lastInsertRowid);
      groupByName.set(key, { id, name: groupName, active: 1 });
      createdGroups.push(groupName);
    }
  }

  return { ministryByName, groupByName, createdMinistries, createdGroups };
}

function resolveAssignments(source, ministryByName, groupByName) {
  for (const person of source.values()) {
    const groupNames = person.groups;
    person.ministries = [];
    for (const rawService of person.services) {
      const canonical = canonicalizeService(rawService);
      if (!canonical) continue;
      const ministry = ministryByName.get(normalize(canonical.serviceName));
      if (!ministry) continue;
      const existing = person.ministries.find((item) => item.id === ministry.id);
      if (existing) {
        if (canonical.functionTitle) existing.function_title = canonical.functionTitle;
      } else {
        person.ministries.push({ id: ministry.id, function_title: canonical.functionTitle });
      }
    }
    person.groups = groupNames
      .map((name) => groupByName.get(normalize(name)))
      .filter(Boolean)
      .map((group) => group.id);
  }
}

function indexExistingPeople() {
  const peopleByName = new Map();
  for (const person of db.prepare('SELECT id, full_name, birth_date FROM brothers').all()) {
    const key = normalize(person.full_name);
    peopleByName.set(key, [...(peopleByName.get(key) || []), person]);
  }
  return peopleByName;
}

function resolveExistingBrother(person, peopleByName) {
  const candidates = peopleByName.get(normalize(person.name)) || [];
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  if (!person.birthDate) return 'ambiguous';
  const matches = candidates.filter((candidate) => candidate.birth_date === person.birthDate);
  if (matches.length === 1) return matches[0];
  return 'ambiguous';
}

function syncMemberships(brotherId, person, today, userId, statements) {
  const expectedMinistries = new Map(person.ministries.map((item) => [item.id, item]));
  for (const membership of statements.activeMinistries.all(brotherId)) {
    const expected = expectedMinistries.get(membership.ministry_id);
    if (expected) {
      statements.updateMinistryTitle.run(expected.function_title, membership.id);
      expectedMinistries.delete(membership.ministry_id);
    } else {
      statements.endMinistry.run(membership.started_on > today ? membership.started_on : today, membership.id);
    }
  }
  for (const ministry of expectedMinistries.values()) {
    statements.insertMinistry.run(brotherId, ministry.id, ministry.function_title, today, userId);
  }

  const expectedGroups = new Set(person.groups);
  for (const membership of statements.activeGroups.all(brotherId)) {
    if (expectedGroups.has(membership.group_id)) expectedGroups.delete(membership.group_id);
    else statements.endGroup.run(membership.started_on > today ? membership.started_on : today, membership.id);
  }
  for (const groupId of expectedGroups) {
    statements.insertGroup.run(brotherId, groupId, today, userId);
  }
}

async function importQuadrantWorkbook(req) {
  if (!req.file || !/\.xlsx$/i.test(req.file.originalname)) {
    return { status: 400, body: { message: 'Selecione a planilha .xlsx do Quadrante.' } };
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(req.file.buffer);
  const sheet = workbook.getWorksheet('OBRA');
  if (!sheet) return { status: 400, body: { message: 'A planilha precisa conter a aba OBRA.' } };

  const parsed = parseWorkbookPeople(sheet);
  if (parsed.error) return parsed.error;
  const { source, keyByRow } = parsed;

  const peopleByName = indexExistingPeople();
  const ambiguous = [...source.values()].filter((person) => resolveExistingBrother(person, peopleByName) === 'ambiguous');
  if (ambiguous.length) {
    return {
      status: 409,
      body: { message: `${ambiguous.length} nome(s) da planilha correspondem a mais de um cadastro. Corrija os homônimos antes de importar.` }
    };
  }

  const { ministryByName, groupByName, createdMinistries, createdGroups } = ensureCatalogEntries(source);
  resolveAssignments(source, ministryByName, groupByName);

  const photos = collectPhotos(sheet, workbook, source, keyByRow);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const photoDir = path.join(path.dirname(dbPath), 'uploads', 'brothers');
  fs.mkdirSync(photoDir, { recursive: true });

  const photoBuffers = new Map();
  for (const [key, buffer] of photos) {
    photoBuffers.set(key, await sharp(buffer).rotate().resize(512, 512, { fit: 'cover' }).webp({ quality: 84 }).toBuffer());
  }

  const backupDir = path.join(path.dirname(dbPath), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  db.pragma('wal_checkpoint(FULL)');
  fs.copyFileSync(dbPath, path.join(backupDir, `lanchonete-pre-workbook-import-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`));

  const pastorPeople = [...source.entries()].filter(([, person]) => person.services.some((service) => normalize(service) === 'pastoreio'));
  const statements = {
    updateDate: db.prepare("UPDATE brothers SET birth_date=COALESCE(?,birth_date),updated_at=datetime('now','-3 hours') WHERE id=?"),
    setPhoto: db.prepare("UPDATE brothers SET photo_url=?,updated_at=datetime('now','-3 hours') WHERE id=?"),
    clearPastors: db.prepare("UPDATE brother_pastoral_roles SET ended_on=? WHERE role='pastor' AND ended_on IS NULL"),
    endCurrentRoles: db.prepare('UPDATE brother_pastoral_roles SET ended_on=? WHERE brother_id=? AND ended_on IS NULL'),
    insertPastor: db.prepare("INSERT INTO brother_pastoral_roles (brother_id,role,started_on,assigned_by) VALUES (?,'pastor',?,?)"),
    insertBrother: db.prepare("INSERT INTO brothers (full_name,birth_date,status,created_by,updated_by) VALUES (?,?,'active',?,?)"),
    activeMinistries: db.prepare('SELECT id, ministry_id, started_on FROM brother_ministry_memberships WHERE brother_id=? AND ended_on IS NULL'),
    endMinistry: db.prepare('UPDATE brother_ministry_memberships SET ended_on=? WHERE id=?'),
    updateMinistryTitle: db.prepare('UPDATE brother_ministry_memberships SET function_title=? WHERE id=?'),
    insertMinistry: db.prepare('INSERT INTO brother_ministry_memberships (brother_id,ministry_id,function_title,started_on,created_by) VALUES (?,?,?,?,?)'),
    activeGroups: db.prepare('SELECT id, group_id, started_on FROM brother_group_memberships WHERE brother_id=? AND ended_on IS NULL'),
    endGroup: db.prepare('UPDATE brother_group_memberships SET ended_on=? WHERE id=?'),
    insertGroup: db.prepare('INSERT INTO brother_group_memberships (brother_id,group_id,started_on,created_by) VALUES (?,?,?,?)')
  };

  const brotherIds = new Map();
  db.transaction(() => {
    for (const [key, person] of source) {
      const existing = resolveExistingBrother(person, peopleByName);
      const brotherId = existing
        ? existing.id
        : Number(statements.insertBrother.run(person.name, person.birthDate, req.user.id, req.user.id).lastInsertRowid);
      brotherIds.set(key, brotherId);
      if (existing) statements.updateDate.run(person.birthDate, brotherId);
      syncMemberships(brotherId, person, today, req.user.id, statements);
    }

    const clearStaleQuadrant = db.prepare("UPDATE brothers SET photo_url=NULL,updated_at=datetime('now','-3 hours') WHERE id=? AND photo_url LIKE '%?source=quadrant'");
    for (const [key, brotherId] of brotherIds) {
      if (photoBuffers.has(key)) {
        const manualPath = path.join(photoDir, `${brotherId}-manual.webp`);
        if (fs.existsSync(manualPath)) fs.rmSync(manualPath);
        statements.setPhoto.run(`/api/brothers/${brotherId}/photo?source=quadrant`, brotherId);
        continue;
      }
      clearStaleQuadrant.run(brotherId);
    }

    statements.clearPastors.run(today);
    for (const [key] of pastorPeople) {
      const brotherId = brotherIds.get(key);
      statements.endCurrentRoles.run(today, brotherId);
      statements.insertPastor.run(brotherId, today, req.user.id);
    }
  })();

  const keptPhotoIds = new Set();
  for (const [key, buffer] of photoBuffers) {
    const brotherId = brotherIds.get(key);
    keptPhotoIds.add(brotherId);
    const destination = path.join(photoDir, `${brotherId}.webp`);
    const temporary = `${destination}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, buffer, { mode: 0o600 });
    fs.renameSync(temporary, destination);
  }
  for (const brotherId of brotherIds.values()) {
    if (keptPhotoIds.has(brotherId)) continue;
    const stalePath = path.join(photoDir, `${brotherId}.webp`);
    if (fs.existsSync(stalePath)) fs.rmSync(stalePath);
  }

  const result = {
    people: source.size,
    created: [...source.values()].filter((person) => !resolveExistingBrother(person, peopleByName)).length,
    photos: photoBuffers.size,
    pastors: pastorPeople.length,
    serviceLinks: [...source.values()].reduce((total, person) => total + person.ministries.length, 0),
    groupLinks: [...source.values()].reduce((total, person) => total + person.groups.length, 0),
    createdMinistries: createdMinistries.length,
    createdGroups: createdGroups.length,
    organization_seeded: false
  };

  let message = 'Importação da aba OBRA concluída.';
  if (isSjcQuadrante2026Filename(req.file.originalname)) {
    const org = seedSjcOrganizationChart(req.user, req);
    result.organization_seeded = true;
    result.organization = org;
    message = 'Importação da aba OBRA concluída e organograma da Difusão São José dos Campos 2026 montado.';
  }

  recordAudit({
    req,
    strict: true,
    action: 'brothers.workbook.import',
    entityType: 'brother',
    summary: message,
    metadata: result
  });

  return { status: 200, body: { message, ...result } };
}

module.exports = {
  importQuadrantWorkbook,
  normalize,
  excelDate,
  personKey,
  imageAnchorRow,
  resolveZeroBasedRow
};
