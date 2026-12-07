const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');
const sharp = require('sharp');

const file = process.argv[2] || 'C:/Users/w521091/Downloads/Quadrante Difusão de São José dos Campos - 2026.xlsx';
const out = path.resolve(__dirname, '../../database/uploads/_debug-photos');

function resolveTarget(drawingPath, target) {
  if (target.startsWith('/')) return target.slice(1);
  if (target.startsWith('../')) return path.posix.join(path.posix.dirname(drawingPath), target).replace(/^\.\.\//, 'xl/');
  return path.posix.join(path.posix.dirname(drawingPath), target);
}

async function main() {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const drawingPath = Object.keys(zip.files).find((name) => /xl\/drawings\/drawing\d+\.xml$/i.test(name));
  const relPath = `${path.posix.dirname(drawingPath)}/_rels/${path.posix.basename(drawingPath)}.rels`;
  const relXml = await zip.file(relPath).async('string');
  const rels = new Map();
  for (const match of relXml.matchAll(/<Relationship[^>]*>/g)) {
    const tag = match[0];
    const id = tag.match(/Id="([^"]+)"/)?.[1];
    const target = tag.match(/Target="([^"]+)"/)?.[1];
    if (id && target) rels.set(id, resolveTarget(drawingPath, target));
  }

  const drawingXml = await zip.file(drawingPath).async('string');
  const blocks = [
    ...drawingXml.matchAll(/<xdr:twoCellAnchor[\s\S]*?<\/xdr:twoCellAnchor>/g),
    ...drawingXml.matchAll(/<xdr:oneCellAnchor[\s\S]*?<\/xdr:oneCellAnchor>/g)
  ].map((match) => match[0]);

  const anchors = blocks.map((xml, index) => {
    const from = xml.match(/<xdr:from>[\s\S]*?<\/xdr:from>/)?.[0] || '';
    const to = xml.match(/<xdr:to>[\s\S]*?<\/xdr:to>/)?.[0] || '';
    const fromCol = Number(from.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
    const fromRow = Number(from.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]);
    const fromRowOff = Number(from.match(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/)?.[1] || 0);
    const toCol = Number(to.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
    const toRow = Number(to.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]);
    const toRowOff = Number(to.match(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/)?.[1] || 0);
    const embed = xml.match(/r:embed="(rId\d+)"/)?.[1];
    const target = rels.get(embed);
    const centerRow = (fromRow + toRow) / 2;
    return {
      index,
      embed,
      target,
      fromCol,
      fromRow,
      fromRowOff,
      toCol,
      toRow,
      toRowOff,
      centerRow,
      // Prefer the cell that contains most of the image vertically.
      visualRow: fromRowOff > 200000 ? fromRow + 1 : fromRow,
      excelRowFrom: fromRow + 1,
      excelRowVisual: (fromRowOff > 200000 ? fromRow + 1 : fromRow) + 1,
      excelRowCenter: Math.floor(centerRow) + 1
    };
  });

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.getWorksheet('OBRA');

  const interesting = anchors
    .filter((anchor) => anchor.fromCol === 1 || anchor.toCol === 1 || (anchor.fromCol <= 1 && anchor.toCol >= 1))
    .slice(0, 20)
    .map((anchor) => {
      const byFrom = String(sheet.getRow(anchor.excelRowFrom).getCell(3).value || '').trim();
      const byVisual = String(sheet.getRow(anchor.excelRowVisual).getCell(3).value || '').trim();
      const byCenter = String(sheet.getRow(anchor.excelRowCenter).getCell(3).value || '').trim();
      return { ...anchor, byFrom, byVisual, byCenter };
    });

  console.log(JSON.stringify(interesting, null, 2));

  // Build assignment using visualRow heuristic and export first few mismatches vs nativeFrom
  fs.mkdirSync(out, { recursive: true });
  const assigned = [];
  for (const anchor of anchors) {
    if (anchor.fromCol !== 1) continue;
    const row = anchor.excelRowVisual;
    const name = String(sheet.getRow(row).getCell(3).value || '').trim();
    if (!name || !anchor.target || !zip.file(anchor.target)) continue;
    const buffer = await zip.file(anchor.target).async('nodebuffer');
    const sha = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 12);
    assigned.push({ row, name, target: anchor.target, sha, fromRow: anchor.fromRow, fromRowOff: anchor.fromRowOff });
    if (assigned.length <= 8) {
      await sharp(buffer).resize(120, 120, { fit: 'cover' }).png()
        .toFile(path.join(out, `visual-${row}-${name.replace(/[^\w\-]+/g, '_')}.png`));
    }
  }
  console.log('assigned', assigned.length);
  console.log(JSON.stringify(assigned.slice(0, 12), null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
