const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');
const sharp = require('sharp');
const { db, dbPath } = require('../db');
const { recordAudit } = require('./auditService');

async function importQuadrantWorkbook(req) {
    if (!req.file || !/\.xlsx$/i.test(req.file.originalname)) return { status: 400, body: { message: 'Selecione a planilha .xlsx do Quadrante.' } };
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(req.file.buffer);
    const sheet = workbook.getWorksheet('OBRA');
    if (!sheet) return { status: 400, body: { message: 'A planilha precisa conter a aba OBRA.' } };
    const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();
    const source = new Map();
    for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      const name = String(row.getCell(3).value || '').trim();
      if (!name) continue;
      const key = normalize(name);
      const dateValue = row.getCell(4).value;
      const birthDate = dateValue instanceof Date && !Number.isNaN(dateValue.getTime())
        ? `${dateValue.getUTCFullYear()}-${String(dateValue.getUTCMonth() + 1).padStart(2, '0')}-${String(dateValue.getUTCDate()).padStart(2, '0')}` : null;
      const services = [row.getCell(6).text, row.getCell(7).text].map((value) => String(value || '').trim()).filter(Boolean);
      const groupName = String(row.getCell(10).text || '').trim();
      const previous = source.get(key);
      if (previous && previous.name !== name) return { status: 409, body: { message: `Nomes ambíguos na aba OBRA (linha ${rowNumber}).` } };
      source.set(key, { name, birthDate: birthDate || previous?.birthDate || null, services: [...new Set([...(previous?.services || []), ...services])], groups: [...new Set([...(previous?.groups || []), ...(groupName ? [groupName] : [])])] });
    }
    const peopleByName = new Map();
    for (const person of db.prepare('SELECT id,full_name FROM brothers').all()) {
      const key = normalize(person.full_name);
      peopleByName.set(key, [...(peopleByName.get(key) || []), person]);
    }
    const ambiguous = [...source.keys()].filter((key) => (peopleByName.get(key) || []).length > 1);
    if (ambiguous.length) return { status: 409, body: { message: `${ambiguous.length} nome(s) da planilha correspondem a mais de um cadastro. Corrija os homônimos antes de importar.` } };
    const ministryByName = new Map(db.prepare('SELECT id,name FROM ministries WHERE active=1').all().map((item) => [normalize(item.name), item]));
    const groupByName = new Map(db.prepare('SELECT id,name FROM prayer_groups WHERE active=1').all().map((item) => [normalize(item.name), item]));
    const unknownAssignments = new Set();
    for (const person of source.values()) {
      const groupNames = person.groups;
      person.ministries = [];
      for (const rawService of person.services) {
        if (normalize(rawService) === 'sem servico') continue;
        let serviceName = rawService.replace(/^coord\.?\s*/i, '').replace(/^n[uú]cleo\s*/i, '').trim();
        let functionTitle = null;
        if (/^coord\.?\s*/i.test(rawService)) functionTitle = 'Coordenador(a)';
        else if (/^n[uú]cleo\s*/i.test(rawService)) functionTitle = 'Núcleo';
        if (normalize(serviceName) === 'gestor financeiro') { serviceName = 'Gestão Financeira'; functionTitle = 'Gestor(a)'; }
        if (normalize(serviceName) === 'acompanhador') { serviceName = 'Acompanhamento'; functionTitle = 'Acompanhador(a)'; }
        if (normalize(serviceName) === 'promotoria apostolica') serviceName = 'Promotor Apostólico';
        if (normalize(serviceName) === '1 anuncio' || normalize(serviceName) === '1o anuncio') serviceName = 'PRIMEIRO ANÚNCIO';
        const ministry = ministryByName.get(normalize(serviceName));
        if (!ministry) { unknownAssignments.add(rawService); continue; }
        const existing = person.ministries.find((item) => item.id === ministry.id);
        if (existing) { if (functionTitle) existing.function_title = functionTitle; }
        else person.ministries.push({ id: ministry.id, function_title: functionTitle });
      }
      person.groups = groupNames.map((name) => groupByName.get(normalize(name))).filter(Boolean).map((group) => group.id);
      for (const rawGroup of groupNames) if (!groupByName.has(normalize(rawGroup))) unknownAssignments.add(rawGroup);
    }
    if (unknownAssignments.size) return { status: 409, body: { message: `Crie ou corrija antes os seguintes serviços/grupos ausentes no sistema: ${[...unknownAssignments].join(', ')}.` } };
    const photos = new Map();
    for (const image of sheet.getImages()) {
      if (image.range.tl.nativeCol !== 1) continue;
      const row = sheet.getRow(image.range.tl.nativeRow + 1);
      const key = normalize(row.getCell(3).value);
      const media = workbook.getImage(image.imageId);
      if (source.has(key) && media?.buffer && !photos.has(key)) photos.set(key, media.buffer);
    }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const photoDir = path.join(path.dirname(dbPath), 'uploads', 'brothers');
    fs.mkdirSync(photoDir, { recursive: true });
    const photoBuffers = new Map();
    for (const [key, buffer] of photos) photoBuffers.set(key, await sharp(buffer).rotate().resize(512, 512, { fit: 'cover' }).webp({ quality: 84 }).toBuffer());
    const backupDir = path.join(path.dirname(dbPath), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    db.pragma('wal_checkpoint(FULL)');
    fs.copyFileSync(dbPath, path.join(backupDir, `lanchonete-pre-workbook-import-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`));
    const pastorPeople = [...source.entries()].filter(([, person]) => person.services.some((service) => normalize(service) === 'pastoreio'));
    const updateDate = db.prepare("UPDATE brothers SET birth_date=COALESCE(?,birth_date),updated_at=datetime('now','-3 hours') WHERE id=?");
    const setPhoto = db.prepare("UPDATE brothers SET photo_url=?,updated_at=datetime('now','-3 hours') WHERE id=?");
    const clearPhotos = db.prepare("UPDATE brothers SET photo_url=NULL WHERE photo_url IS NULL OR photo_url NOT LIKE '%?source=manual'");
    const clearPastors = db.prepare("UPDATE brother_pastoral_roles SET ended_on=? WHERE role='pastor' AND ended_on IS NULL");
    const endCurrentRoles = db.prepare('UPDATE brother_pastoral_roles SET ended_on=? WHERE brother_id=? AND ended_on IS NULL');
    const insertPastor = db.prepare("INSERT INTO brother_pastoral_roles (brother_id,role,started_on,assigned_by) VALUES (?,'pastor',?,?)");
    const insertBrother = db.prepare("INSERT INTO brothers (full_name,birth_date,status,created_by,updated_by) VALUES (?,?,'active',?,?)");
    const activeMinistries = db.prepare('SELECT id,started_on FROM brother_ministry_memberships WHERE brother_id=? AND ended_on IS NULL');
    const endMinistry = db.prepare('UPDATE brother_ministry_memberships SET ended_on=? WHERE id=?');
    const updateMinistryTitle = db.prepare('UPDATE brother_ministry_memberships SET function_title=? WHERE id=?');
    const insertMinistry = db.prepare('INSERT INTO brother_ministry_memberships (brother_id,ministry_id,function_title,started_on,created_by) VALUES (?,?,?,?,?)');
    const activeGroups = db.prepare('SELECT id,started_on FROM brother_group_memberships WHERE brother_id=? AND ended_on IS NULL');
    const endGroup = db.prepare('UPDATE brother_group_memberships SET ended_on=? WHERE id=?');
    const insertGroup = db.prepare('INSERT INTO brother_group_memberships (brother_id,group_id,started_on,created_by) VALUES (?,?,?,?)');
    const brotherIds = new Map();
    const importData = db.transaction(() => {
      for (const [key, person] of source) {
        const existing = peopleByName.get(key) || [];
        const brotherId = existing.length ? existing[0].id : Number(insertBrother.run(person.name, person.birthDate, req.user.id, req.user.id).lastInsertRowid);
        brotherIds.set(key, brotherId);
        if (existing.length) updateDate.run(person.birthDate, brotherId);
        const expectedMinistries = new Map(person.ministries.map((item) => [item.id, item]));
        for (const membership of activeMinistries.all(brotherId)) {
          const expected = expectedMinistries.get(membership.id);
          if (expected) {
            updateMinistryTitle.run(expected.function_title, membership.id);
            expectedMinistries.delete(membership.id);
          } else endMinistry.run(membership.started_on > today ? membership.started_on : today, membership.id);
        }
        for (const ministry of expectedMinistries.values()) insertMinistry.run(brotherId, ministry.id, ministry.function_title, today, req.user.id);
        const expectedGroups = new Set(person.groups);
        for (const membership of activeGroups.all(brotherId)) {
          if (expectedGroups.has(membership.id)) expectedGroups.delete(membership.id);
          else endGroup.run(membership.started_on > today ? membership.started_on : today, membership.id);
        }
        for (const groupId of expectedGroups) insertGroup.run(brotherId, groupId, today, req.user.id);
      }
      clearPhotos.run();
      for (const key of photoBuffers.keys()) {
        const brotherId = brotherIds.get(key);
        const manualPath = path.join(photoDir, `${brotherId}-manual.webp`);
        if (fs.existsSync(manualPath)) fs.rmSync(manualPath);
        setPhoto.run(`/api/brothers/${brotherId}/photo`, brotherId);
      }
      clearPastors.run(today);
      for (const [key] of pastorPeople) {
        const brotherId = brotherIds.get(key);
        endCurrentRoles.run(today, brotherId);
        insertPastor.run(brotherId, today, req.user.id);
      }
    });
    importData();
    const photoIds = new Set();
    for (const [key, buffer] of photoBuffers) {
      const brotherId = brotherIds.get(key);
      photoIds.add(brotherId);
      fs.writeFileSync(path.join(photoDir, `${brotherId}.webp`), buffer, { mode: 0o600 });
    }
    for (const entry of fs.readdirSync(photoDir, { withFileTypes: true })) {
      if (entry.isFile() && /^\d+\.webp$/.test(entry.name) && !photoIds.has(Number(entry.name.slice(0, -5)))) fs.rmSync(path.join(photoDir, entry.name));
    }
    const result = {
      people: source.size,
      created: [...source.keys()].filter((key) => !(peopleByName.get(key) || []).length).length,
      photos: photoBuffers.size,
      pastors: pastorPeople.length,
      serviceLinks: [...source.values()].reduce((total, person) => total + person.ministries.length, 0),
      groupLinks: [...source.values()].reduce((total, person) => total + person.groups.length, 0)
    };
    recordAudit({ req, strict: true, action: 'brothers.workbook.import', entityType: 'brother', summary: 'Planilha OBRA importada para a Gestão de Irmãos.', metadata: result });
    return { status: 200, body: { message: 'Importação da aba OBRA concluída.', ...result } };

}

module.exports = { importQuadrantWorkbook };
