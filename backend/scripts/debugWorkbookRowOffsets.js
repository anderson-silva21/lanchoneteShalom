const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');

const file = process.argv[2] || 'C:/Users/w521091/Downloads/Quadrante Difusão de São José dos Campos - 2026.xlsx';
const ROW_EMU = 190500; // default Excel row height in EMUs

function resolveTarget(drawingPath, target) {
  if (target.startsWith('../')) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(drawingPath), target));
  }
  return path.posix.normalize(path.posix.join(path.posix.dirname(drawingPath), target));
}

async function main() {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const drawingPath = Object.keys(zip.files).find((name) => /xl\/drawings\/drawing\d+\.xml$/i.test(name));
  const relPath = `${path.posix.dirname(drawingPath)}/_rels/${path.posix.basename(drawingPath)}.rels`;
  const relXml = await zip.file(relPath).async('string');
  const rels = new Map();
  for (const tag of relXml.matchAll(/<Relationship[^>]*>/g)) {
    const id = tag[0].match(/Id="([^"]+)"/)?.[1];
    const target = tag[0].match(/Target="([^"]+)"/)?.[1];
    if (id && target) rels.set(id, resolveTarget(drawingPath, target));
  }

  const drawingXml = await zip.file(drawingPath).async('string');
  const blocks = [...drawingXml.matchAll(/<xdr:(?:two|one)CellAnchor[\s\S]*?<\/xdr:(?:two|one)CellAnchor>/g)].map((m) => m[0]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.getWorksheet('OBRA');

  const rows = [];
  for (const xml of blocks) {
    const from = xml.match(/<xdr:from>[\s\S]*?<\/xdr:from>/)?.[0] || '';
    const to = xml.match(/<xdr:to>[\s\S]*?<\/xdr:to>/)?.[0] || '';
    const fromCol = Number(from.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
    const fromRow = Number(from.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]);
    const fromRowOff = Number(from.match(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/)?.[1] || 0);
    const toRow = Number(to.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]);
    const toRowOff = Number(to.match(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/)?.[1] || 0);
    if (fromCol !== 1) continue;
    const embed = xml.match(/r:embed="(rId\d+)"/)?.[1];
    const start = fromRow + fromRowOff / ROW_EMU;
    const end = (Number.isFinite(toRow) ? toRow + toRowOff / ROW_EMU : start + 1);
    const center = (start + end) / 2;
    const byNative = fromRow + 1;
    const byCenter = Math.floor(center) + 1;
    const byStartFrac = Math.floor(start + 1e-9) + 1;
    rows.push({
      fromRow,
      fromRowOff,
      toRow,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      center: Number(center.toFixed(3)),
      byNative,
      byCenter,
      byStartFrac,
      nameNative: String(sheet.getRow(byNative).getCell(3).value || '').trim(),
      nameCenter: String(sheet.getRow(byCenter).getCell(3).value || '').trim(),
      target: path.posix.basename(rels.get(embed) || '')
    });
  }
  rows.sort((a, b) => a.start - b.start);
  console.log(JSON.stringify(rows.slice(0, 25), null, 2));
  const shifted = rows.filter((row) => row.nameNative !== row.nameCenter);
  console.log('shiftedCount', shifted.length);
  console.log(JSON.stringify(shifted.slice(0, 20), null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
