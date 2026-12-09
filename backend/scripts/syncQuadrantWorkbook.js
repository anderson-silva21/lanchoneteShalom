const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');
const sharp = require('sharp');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
if (!process.env.DB_PATH) throw new Error('Defina DB_PATH para apontar ao banco que será auditado.');
const { db, dbPath } = require('../src/db');

const repoRoot = path.resolve(__dirname, '../..');
const workbookPath = path.join(repoRoot, 'Quadrante Difusão de São José dos Campos - 2026.xlsx');
const photoDirectory = path.join(path.dirname(dbPath), 'uploads', 'brothers');
const apply = process.argv.includes('--apply');

function normalizedName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();
}

function excelDate(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function brotherIndex() {
  const index = new Map();
  for (const brother of db.prepare('SELECT id,full_name,birth_date FROM brothers').all()) {
    const key = normalizedName(brother.full_name);
    index.set(key, [...(index.get(key) || []), brother]);
  }
  return index;
}

async function readSource() {
  if (!fs.existsSync(workbookPath)) throw new Error(`Planilha não encontrada: ${workbookPath}`);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(workbookPath);
  const sheet = workbook.getWorksheet('OBRA');
  if (!sheet) throw new Error('A aba OBRA não existe na planilha.');

  const people = new Map();
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const fullName = String(row.getCell(3).value || '').trim();
    if (!fullName) continue;
    const key = normalizedName(fullName);
    const birthDate = excelDate(row.getCell(4).value);
    const previous = people.get(key);
    if (previous && (previous.fullName !== fullName || (previous.birthDate && birthDate && previous.birthDate !== birthDate))) {
      throw new Error(`A planilha tem nomes ou datas conflitantes na linha ${rowNumber}.`);
    }
    const services = [row.getCell(6).text, row.getCell(7).text].map((value) => String(value || '').trim()).filter(Boolean);
    people.set(key, {
      fullName, birthDate: birthDate || previous?.birthDate || null,
      services: [...new Set([...(previous?.services || []), ...services])],
      rows: [...(previous?.rows || []), rowNumber]
    });
  }

  const emuPerPoint = 12700;
  const rowHeightEmu = (zeroBasedRow) => {
    const points = sheet.getRow(zeroBasedRow + 1).height || sheet.properties?.defaultRowHeight || 15;
    return Math.max(Number(points) || 15, 1) * emuPerPoint;
  };
  const resolveRow = (nativeRow, nativeRowOff = 0) => {
    let row = Math.floor(Number(nativeRow));
    let remaining = Math.max(0, Number(nativeRowOff) || 0);
    if (!Number.isFinite(row) || row < 0) return -1;
    for (let guard = 0; guard < 100 && remaining > 0; guard += 1) {
      const height = rowHeightEmu(row);
      if (remaining < height - 1) break;
      remaining -= height;
      row += 1;
    }
    return row;
  };
  const images = sheet.getImages().map((image) => {
    const tl = image.range?.tl || {};
    const heightEmu = Number(image.range?.ext?.height) > 0 ? Number(image.range.ext.height) * 9525 : 0;
    const rowIndex = Number.isFinite(Number(tl.nativeRow))
      ? resolveRow(tl.nativeRow, (Number(tl.nativeRowOff) || 0) + Math.floor(heightEmu / 2))
      : (Number.isFinite(Number(tl.row)) ? ((Number(tl.row) % 1) >= 0.85 ? Math.ceil(Number(tl.row)) : Math.floor(Number(tl.row))) : -1);
    const rowNumber = rowIndex + 1;
    const columnNumber = Math.floor(Number(tl.nativeCol ?? tl.col)) + 1;
    const media = workbook.getImage(image.imageId);
    const row = sheet.getRow(rowNumber);
    const fullName = String(row.getCell(3).value || '').trim();
    const birthDate = excelDate(row.getCell(4).value);
    const prayerGroup = String(row.getCell(10).value || '').trim();
    return {
      rowNumber,
      columnNumber,
      key: `${normalizedName(fullName)}|${birthDate || ''}`,
      nameKey: normalizedName(fullName),
      fullName,
      birthDate,
      prayerGroup,
      media
    };
  });

  return { people, images };
}

async function main() {
  const { people, images } = await readSource();
  const existing = brotherIndex();
  const missing = [...people.values()].filter((person) => (existing.get(normalizedName(person.fullName)) || []).length !== 1);
  if (missing.length) throw new Error(`A reconciliação exige nomes completos sem ambiguidade; divergências: ${missing.map((p) => p.fullName).join('; ')}`);

  const matchedPhotos = new Map();
  let skippedImages = 0;
  for (const image of images) {
    if (image.columnNumber !== 2 || !image.nameKey || !image.media?.buffer) { skippedImages += 1; continue; }
    const person = people.get(image.nameKey);
    if (!person) { skippedImages += 1; continue; }
    const key = `${image.nameKey}|${image.birthDate || ''}|${normalizedName(image.prayerGroup)}`;
    if (!matchedPhotos.has(key)) matchedPhotos.set(key, { image, person });
  }

  const photos = new Map();
  for (const { image, person } of matchedPhotos.values()) {
    const candidates = existing.get(normalizedName(person.fullName)) || [];
    const brother = candidates.length === 1
      ? candidates[0]
      : candidates.find((item) => item.birth_date === (image.birthDate || person.birthDate));
    if (!brother || photos.has(brother.id)) continue;
    photos.set(brother.id, { brother, image, person });
  }

  const birthChanges = [...people.values()].filter((person) => {
    const brother = existing.get(normalizedName(person.fullName))[0];
    return brother.birth_date !== person.birthDate;
  });
  const blankNameImages = images.filter((image) => !image.fullName).length;
  const report = {
    sourceRows: [...people.values()].reduce((count, person) => count + person.rows.length, 0),
    uniquePeople: people.size,
    missingOrAmbiguousPeople: missing.length,
    birthDatesToCorrect: birthChanges.length,
    embeddedImages: images.length,
    photoLinksWithExactNameAndGroup: photos.size,
    imagesSkipped: skippedImages,
    imagesWithoutName: blankNameImages,
    mode: apply ? 'apply' : 'dry-run'
  };
  console.log(JSON.stringify(report, null, 2));
  if (!apply) return;

  db.pragma('wal_checkpoint(FULL)');
  const backupDirectory = path.join(path.dirname(dbPath), 'backups');
  fs.mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(dbPath, path.join(backupDirectory, `lanchonete-pre-quadrant-sync-${stamp}.sqlite`));
  fs.mkdirSync(photoDirectory, { recursive: true });

  const imageBuffers = new Map();
  for (const [brotherId, value] of photos) {
    const buffer = await sharp(value.image.media.buffer).rotate().resize(256, 256, { fit: 'cover' }).webp({ quality: 80 }).toBuffer();
    imageBuffers.set(brotherId, buffer);
  }

  const updateBirthday = db.prepare('UPDATE brothers SET birth_date=?,updated_at=datetime(\'now\',\'-3 hours\') WHERE id=?');
  const updatePhoto = db.prepare('UPDATE brothers SET photo_url=?,updated_at=datetime(\'now\',\'-3 hours\') WHERE id=?');
  const updatePastoralBadge = db.prepare("UPDATE brother_ministry_memberships SET function_title='Pastoreio' WHERE ministry_id=(SELECT id FROM ministries WHERE name='Pastoreio' COLLATE NOCASE) AND ended_on IS NULL AND function_title IS NULL");
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const endPastoralRole = db.prepare('UPDATE brother_pastoral_roles SET ended_on=? WHERE brother_id=? AND ended_on IS NULL');
  const clearWorkbookPastors = db.prepare("UPDATE brother_pastoral_roles SET ended_on=? WHERE role='pastor' AND ended_on IS NULL");
  const assignWorkbookPastor = db.prepare("INSERT INTO brother_pastoral_roles (brother_id,role,started_on) VALUES (?,'pastor',?)");
  const deactivate = db.prepare("UPDATE brothers SET status='inactive',updated_at=datetime('now','-3 hours') WHERE id=?");
  const endResponsibility = db.prepare('UPDATE organizational_unit_assignments SET ended_on=? WHERE brother_id=? AND ended_on IS NULL');
  const sourceAliases = [
    { shortName: 'Igor Lucas', fullName: 'Igor Lucas Arruda Ferreira' },
    { shortName: 'Marcelo Motta', fullName: 'Marcello Motta Araujo' }
  ];
  const inactiveAliases = sourceAliases.map(({ shortName, fullName }) => ({
    short: db.prepare('SELECT id FROM brothers WHERE full_name=?').get(shortName),
    full: db.prepare('SELECT id FROM brothers WHERE full_name=?').get(fullName),
    shortName
  })).filter(({ short, full }) => short && full);
  const extraSourceRecord = db.prepare("SELECT id FROM brothers WHERE full_name='Theresa' AND status='active'").get();
  const coordinatorId = db.prepare("SELECT id FROM brothers WHERE full_name='Adrielle Garcia Palma' AND status='active'").get()?.id;
  const addCoordinator = coordinatorId && !db.prepare("SELECT 1 FROM brother_pastoral_roles WHERE role='coordinator' AND ended_on IS NULL").get();
  const assignCoordinator = db.prepare("INSERT INTO brother_pastoral_roles (brother_id,role,started_on) VALUES (?,'coordinator',?)");
  const setPreferredName = db.prepare('UPDATE brothers SET preferred_name=COALESCE(preferred_name,?) WHERE id=?');
  const applyData = db.transaction(() => {
    for (const person of people.values()) {
      const brother = existing.get(normalizedName(person.fullName))[0];
      updateBirthday.run(person.birthDate, brother.id);
    }
    for (const brotherId of imageBuffers.keys()) updatePhoto.run(`/api/brothers/${brotherId}/photo?source=quadrant`, brotherId);
    updatePastoralBadge.run();
    clearWorkbookPastors.run(today);
    for (const person of people.values()) {
      if (!person.services.some((service) => normalizedName(service) === 'pastoreio')) continue;
      const brother = existing.get(normalizedName(person.fullName))[0];
      endPastoralRole.run(today, brother.id);
      assignWorkbookPastor.run(brother.id, today);
    }
    for (const { short, full, shortName } of inactiveAliases) {
      endPastoralRole.run(today, short.id);
      deactivate.run(short.id);
      setPreferredName.run(shortName, full.id);
    }
    if (extraSourceRecord) {
      endResponsibility.run(today, extraSourceRecord.id);
      deactivate.run(extraSourceRecord.id);
    }
    if (addCoordinator) assignCoordinator.run(coordinatorId, today);
  });
  applyData();

  for (const brotherId of imageBuffers.keys()) {
    const manualPhotoPath = path.join(photoDirectory, `${brotherId}-manual.webp`);
    if (fs.existsSync(manualPhotoPath)) fs.rmSync(manualPhotoPath);
  }
  for (const [brotherId, buffer] of imageBuffers) {
    const destination = path.join(photoDirectory, `${brotherId}.webp`);
    const temporary = `${destination}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, buffer, { mode: 0o600 });
    fs.renameSync(temporary, destination);
  }
  console.log('Sincronização da aba OBRA concluída.');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => db.close());
