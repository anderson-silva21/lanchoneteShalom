const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');

const file = process.argv[2] || 'C:/Users/w521091/Downloads/Quadrante Difusão de São José dos Campos - 2026.xlsx';

function attr(tag, name) {
  const match = tag.match(new RegExp(`${name}="([^"]+)"`));
  return match ? match[1] : null;
}

async function main() {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const drawingFiles = Object.keys(zip.files).filter((name) => /xl\/drawings\/drawing\d+\.xml$/i.test(name)).sort();
  const sheetRels = Object.keys(zip.files).filter((name) => /xl\/worksheets\/_rels\/sheet\d+\.xml\.rels$/i.test(name)).sort();

  console.log({ drawingFiles, sheetRels });

  // Find which drawing belongs to OBRA (first sheet typically)
  for (const relPath of sheetRels) {
    const xml = await zip.file(relPath).async('string');
    const drawing = [...xml.matchAll(/Target="([^"]*drawing[^"]*)"/gi)].map((m) => m[1]);
    console.log(relPath, drawing);
  }

  const drawingPath = drawingFiles[0];
  const relPath = drawingPath.replace('xl/drawings/', 'xl/drawings/_rels/') + '.rels';
  const relXml = await zip.file(relPath).async('string');
  const rels = new Map();
  for (const match of relXml.matchAll(/Id="(rId\d+)"[^>]*Target="([^"]+)"/g)) {
    rels.set(match[1], path.posix.normalize(`xl/drawings/${match[2]}`.replace(/\\/g, '/')));
  }
  // also handle Target without path join issues
  for (const match of relXml.matchAll(/Target="([^"]+)"[^>]*Id="(rId\d+)"/g)) {
    const target = match[1].replace(/^\.\.\//, 'xl/');
    rels.set(match[2], target.replace(/\\/g, '/'));
  }
  console.log('rels', [...rels.entries()].slice(0, 10));

  const drawingXml = await zip.file(drawingPath).async('string');
  const anchors = [];
  const twoCell = [...drawingXml.matchAll(/<xdr:twoCellAnchor[\s\S]*?<\/xdr:twoCellAnchor>/g)];
  const oneCell = [...drawingXml.matchAll(/<xdr:oneCellAnchor[\s\S]*?<\/xdr:oneCellAnchor>/g)];
  for (const block of [...twoCell, ...oneCell]) {
    const xml = block[0];
    const from = xml.match(/<xdr:from>[\s\S]*?<\/xdr:from>/)?.[0] || '';
    const col = Number(from.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
    const row = Number(from.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]);
    const embed = xml.match(/r:embed="(rId\d+)"/)?.[1];
    const target = rels.get(embed);
    anchors.push({ col, row, excelRow: row + 1, embed, target });
  }
  anchors.sort((a, b) => a.row - b.row || a.col - b.col);
  console.log('anchorCount', anchors.length);
  console.log(JSON.stringify(anchors.filter((a) => a.col === 1).slice(0, 12), null, 2));

  // Compare ExcelJS imageId mapping vs zip targets for first people
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.getWorksheet('OBRA');
  const compare = [];
  for (const image of sheet.getImages()) {
    const col = Number(image.range.tl.nativeCol);
    const row = Math.floor(Number(image.range.tl.nativeRow)) + 1;
    if (col !== 1) continue;
    const name = String(sheet.getRow(row).getCell(3).value || '').trim();
    const zipAnchor = anchors.find((a) => a.col === 1 && a.excelRow === row);
    const media = wb.getImage(image.imageId);
    compare.push({
      row,
      name,
      excelImageId: image.imageId,
      excelMediaName: wb.model.media[image.imageId]?.name,
      zipTarget: zipAnchor?.target || null,
      excelLen: media?.buffer?.length || 0
    });
  }
  compare.sort((a, b) => a.row - b.row);
  console.log(JSON.stringify(compare.slice(0, 15), null, 2));

  // For Adrielle/Abdo, write both excel buffer and zip buffer hashes/lengths
  const crypto = require('crypto');
  for (const person of compare.slice(0, 8)) {
    if (!person.zipTarget || !zip.file(person.zipTarget)) continue;
    const zipBuf = await zip.file(person.zipTarget).async('nodebuffer');
    const excelBuf = wb.getImage(
      sheet.getImages().find((image) => Math.floor(Number(image.range.tl.nativeRow)) + 1 === person.row && Number(image.range.tl.nativeCol) === 1)?.imageId
    )?.buffer;
    console.log({
      name: person.name,
      zipTarget: person.zipTarget,
      zipSha: crypto.createHash('sha1').update(zipBuf).digest('hex').slice(0, 12),
      excelSha: excelBuf ? crypto.createHash('sha1').update(excelBuf).digest('hex').slice(0, 12) : null,
      same: excelBuf && Buffer.compare(excelBuf, zipBuf) === 0
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
