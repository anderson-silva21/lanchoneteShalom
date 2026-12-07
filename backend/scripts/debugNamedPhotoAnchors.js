const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');
const { imageAnchorRow } = require('../src/services/brotherWorkbookImportService');

const file = process.argv[2] || 'C:/Users/w521091/Downloads/Quadrante Difusão de São José dos Campos - 2026.xlsx';
const targets = [
  'Anderson Faria',
  'Anderson Soares da Silva',
  'Andréa Gonçalves de Souza Rodrigues',
  'Andrea Gonçalves de Souza Rodrigues',
  'Danielle Maria Ribeiro de Sousa',
  'Daniele',
  'André Coelho Xavier'
];

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();
}

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.getWorksheet('OBRA');

  console.log('--- people rows ---');
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const name = String(sheet.getRow(rowNumber).getCell(3).value || '').trim();
    if (!name) continue;
    if (targets.some((target) => normalize(name).includes(normalize(target).split(' ')[0]) && normalize(name).includes(normalize(target).split(' ').at(-1)))) {
      console.log({ rowNumber, name, height: sheet.getRow(rowNumber).height });
    }
  }

  console.log('--- images near those names ---');
  for (const image of sheet.getImages()) {
    const tl = image.range.tl;
    if (Math.floor(Number(tl.nativeCol)) !== 1) continue;
    const naive = Math.floor(Number(tl.nativeRow)) + 1;
    const visual = imageAnchorRow(image, sheet);
    const naiveName = String(sheet.getRow(naive).getCell(3).value || '').trim();
    const visualName = String(sheet.getRow(visual).getCell(3).value || '').trim();
    const interesting = [naiveName, visualName].some((name) => targets.some((target) => normalize(name).includes(normalize(target).split(' ')[0])));
    if (!interesting) continue;
    console.log({
      imageId: image.imageId,
      media: wb.model.media[image.imageId]?.name,
      nativeRow: tl.nativeRow,
      nativeRowOff: tl.nativeRowOff,
      rowProp: tl.row,
      naive,
      naiveName,
      visual,
      visualName
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
