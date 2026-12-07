const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const file = process.argv[2] || 'C:/Users/w521091/Downloads/Quadrante Difusão de São José dos Campos - 2026.xlsx';
const out = path.resolve(__dirname, '../../database/uploads/_debug-photos');

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.getWorksheet('OBRA');
  const media = wb.model.media || [];
  fs.mkdirSync(out, { recursive: true });
  console.log(JSON.stringify({ mediaCount: media.length, imageCount: sheet.getImages().length }, null, 2));

  const targets = new Set([
    'Abdo Hallack Neto',
    'Adrielle Garcia Palma',
    'Aline dos Santos',
    'Ana Carolina Farias de Oliveira'
  ]);

  for (const image of sheet.getImages()) {
    const top = Number(image.range.tl.nativeRow);
    const col = Number(image.range.tl.nativeCol);
    if (col !== 1 || !Number.isFinite(top)) continue;
    const row = Math.floor(top) + 1;
    const name = String(sheet.getRow(row).getCell(3).value || '').trim();
    if (!targets.has(name)) continue;

    const byGet = wb.getImage(image.imageId);
    const byMedia = media[image.imageId];
    console.log({
      name,
      row,
      imageId: image.imageId,
      getLen: byGet?.buffer?.length || 0,
      mediaName: byMedia?.name,
      mediaLen: byMedia?.buffer?.length || 0
    });

    const safe = name.replace(/[^\w\-]+/g, '_');
    if (byGet?.buffer) {
      await sharp(byGet.buffer).resize(120, 120, { fit: 'cover' }).png().toFile(path.join(out, `get-${row}-${safe}.png`));
    }
    if (byMedia?.buffer) {
      await sharp(byMedia.buffer).resize(120, 120, { fit: 'cover' }).png().toFile(path.join(out, `media-${row}-${safe}.png`));
    }
  }

  // Dump every column-B image with row/name/imageId for mismatch hunting.
  const map = [];
  for (const image of sheet.getImages()) {
    const top = Number(image.range.tl.nativeRow);
    const col = Number(image.range.tl.nativeCol);
    if (col !== 1 || !Number.isFinite(top)) continue;
    const row = Math.floor(top) + 1;
    const name = String(sheet.getRow(row).getCell(3).value || '').trim();
    const mediaItem = media[image.imageId];
    map.push({
      row,
      name,
      imageId: image.imageId,
      mediaName: mediaItem?.name || null,
      hasBuffer: Boolean(mediaItem?.buffer || wb.getImage(image.imageId)?.buffer)
    });
  }
  map.sort((a, b) => a.row - b.row);
  fs.writeFileSync(path.join(out, 'anchor-map.json'), JSON.stringify(map, null, 2));
  console.log('wrote', path.join(out, 'anchor-map.json'));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
