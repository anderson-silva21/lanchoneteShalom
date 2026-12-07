const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');

const file = process.argv[2] || 'C:/Users/w521091/Downloads/Quadrante Difusão de São José dos Campos - 2026.xlsx';
const EMU_PER_POINT = 12700;

function resolveTarget(drawingPath, target) {
  return path.posix.normalize(path.posix.join(path.posix.dirname(drawingPath), target));
}

function rowHeightEmu(sheet, zeroBasedRow) {
  const row = sheet.getRow(zeroBasedRow + 1);
  const points = row.height || sheet.properties?.defaultRowHeight || 15;
  return points * EMU_PER_POINT;
}

function resolveRow(sheet, nativeRow, rowOff = 0) {
  let row = nativeRow;
  let remaining = Math.max(0, Number(rowOff) || 0);
  // Guard against runaway offsets on sparse sheets.
  for (let i = 0; i < 50 && remaining > 0; i += 1) {
    const height = rowHeightEmu(sheet, row);
    if (remaining < height) break;
    remaining -= height;
    row += 1;
  }
  return row;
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

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.getWorksheet('OBRA');
  console.log('defaultRowHeight', sheet.properties?.defaultRowHeight);
  console.log('sampleHeights', [1, 2, 3, 4, 5, 6, 7].map((r) => ({ r, h: sheet.getRow(r).height })));

  const drawingXml = await zip.file(drawingPath).async('string');
  const blocks = [...drawingXml.matchAll(/<xdr:(?:two|one)CellAnchor[\s\S]*?<\/xdr:(?:two|one)CellAnchor>/g)].map((m) => m[0]);
  const rows = [];
  for (const xml of blocks) {
    const from = xml.match(/<xdr:from>[\s\S]*?<\/xdr:from>/)?.[0] || '';
    const fromCol = Number(from.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
    if (fromCol !== 1) continue;
    const fromRow = Number(from.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]);
    const fromRowOff = Number(from.match(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/)?.[1] || 0);
    const extCy = Number(xml.match(/<a:ext[^>]*cy="(\d+)"/)?.[1] || 0);
    const embed = xml.match(/r:embed="(rId\d+)"/)?.[1];
    const topRow = resolveRow(sheet, fromRow, fromRowOff);
    const centerRow = resolveRow(sheet, fromRow, fromRowOff + Math.floor(extCy / 2));
    const excelRow = centerRow + 1;
    const name = String(sheet.getRow(excelRow).getCell(3).value || '').trim();
    const naiveName = String(sheet.getRow(fromRow + 1).getCell(3).value || '').trim();
    rows.push({
      fromRow,
      fromRowOff,
      extCy,
      rowHeight: sheet.getRow(fromRow + 1).height || sheet.properties?.defaultRowHeight || 15,
      topExcel: topRow + 1,
      centerExcel: excelRow,
      naiveName,
      name,
      target: path.posix.basename(rels.get(embed) || ''),
      changed: name !== naiveName
    });
  }
  rows.sort((a, b) => a.centerExcel - b.centerExcel);
  console.log(JSON.stringify(rows.slice(0, 20), null, 2));
  console.log('changed', rows.filter((r) => r.changed).length, 'of', rows.length);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
