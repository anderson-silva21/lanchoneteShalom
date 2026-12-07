const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');

const file = process.argv[2] || 'C:/Users/w521091/Downloads/Quadrante Difusão de São José dos Campos - 2026.xlsx';

async function main() {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const drawingPath = Object.keys(zip.files).find((name) => /xl\/drawings\/drawing\d+\.xml$/i.test(name));
  const xml = await zip.file(drawingPath).async('string');
  const blocks = [...xml.matchAll(/<xdr:(?:two|one)CellAnchor[\s\S]*?<\/xdr:(?:two|one)CellAnchor>/g)].map((m) => m[0]);
  for (const block of blocks.slice(0, 3)) {
    console.log('BLOCK\n', block.slice(0, 600), '\n---\n');
  }
  const withExt = blocks.filter((block) => /ext[^>]*cy=/.test(block) || /<xdr:ext/.test(block));
  console.log('blocks', blocks.length, 'withExt', withExt.length);
  if (withExt[0]) console.log(withExt[0].match(/<xdr:ext[^>]*>/)?.[0]);
  if (withExt[1]) console.log(withExt[1].match(/<xdr:ext[^>]*>/)?.[0]);

  // Find anchors whose from row is 90 or 89 or 33 or 35
  for (const block of blocks) {
    const from = block.match(/<xdr:from>[\s\S]*?<\/xdr:from>/)?.[0] || '';
    const col = Number(from.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
    const row = Number(from.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]);
    if (col !== 1 || ![89, 90, 33, 35, 20, 21].includes(row)) continue;
    const rowOff = Number(from.match(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/)?.[1] || 0);
    const ext = block.match(/<xdr:ext[^>]*\/>|<xdr:ext[^>]*>[\s\S]*?<\/xdr:ext>/)?.[0];
    const cy = Number(ext?.match(/cy="(\d+)"/)?.[1] || 0);
    const to = block.match(/<xdr:to>[\s\S]*?<\/xdr:to>/)?.[0];
    console.log({ row, rowOff, cy, ext, to: to?.slice(0, 200), embed: block.match(/r:embed="([^"]+)"/)?.[1] });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
