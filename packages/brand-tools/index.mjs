import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname } from 'node:path';
import sharp from 'sharp';

const products = new Set(['rezics', 'browser', 'reader', 'vault', 'launcher', 'vault-mono', 'launcher-mono']);

/** Return the original bytes unless a monochrome icon was requested. */
export function readMark(product, ink) {
  if (!products.has(product)) throw new Error('Unknown REZICS product mark: ' + product);
  if (ink && (product === 'vault' || product === 'launcher')) product += '-mono';
  const original = readFileSync(new URL('../ui/brand/' + product + '.svg', import.meta.url));
  if (ink === undefined) return original;
  if (!/^#[a-f0-9]{6}$/i.test(ink)) throw new Error('Expected a six-digit hex ink color');
  return Buffer.from(original.toString().replace(/fill="[^"]*"/g, 'fill="' + ink + '"'));
}

/** Render the original curves at their final size, leaving room for platform masks where needed. */
export async function renderPng(product, size, { scale = 1, background, ink } = {}) {
  if (!Number.isInteger(size) || size < 1 || size > 8192) throw new Error('Invalid icon size');
  if (!(scale > 0 && scale <= 1)) throw new Error('Icon scale must be in (0, 1]');
  const width = Math.max(1, Math.round(size * scale));
  const svg = readMark(product, ink)
    .toString()
    .replace('<svg ', '<svg width="' + width + '" height="' + width + '" ');
  let image = sharp(Buffer.from(svg)).ensureAlpha();
  if (background) image = image.flatten({ background });
  if (width !== size) {
    const start = Math.floor((size - width) / 2);
    const end = size - width - start;
    image = image.extend({ top: start, left: start, right: end, bottom: end, background: background || '#00000000' });
  }
  return image.png().toBuffer();
}

// Current Windows and macOS icon containers both support PNG entries.
export async function ico(render) {
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
  const directory = Buffer.alloc(6 + 16 * sizes.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  const entries = await Promise.all(sizes.map(render));
  for (const [index, data] of entries.entries()) {
    const at = 6 + index * 16;
    directory[at] = directory[at + 1] = sizes[index] % 256;
    directory.writeUInt16LE(1, at + 4);
    directory.writeUInt16LE(32, at + 6);
    directory.writeUInt32LE(data.length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    offset += data.length;
  }
  return Buffer.concat([directory, ...entries]);
}

function chunk(type, payload) {
  const header = Buffer.alloc(8);
  header.write(type, 0, 4, 'ascii');
  header.writeUInt32BE(8 + payload.length, 4);
  return Buffer.concat([header, payload]);
}

async function icns(render) {
  const types = {
    icp4: 16,
    icp5: 32,
    icp6: 64,
    ic07: 128,
    ic08: 256,
    ic09: 512,
    ic10: 1024,
    ic11: 32,
    ic12: 64,
    ic13: 256,
    ic14: 512,
  };
  const entries = await Promise.all(Object.entries(types).map(async ([type, n]) => chunk(type, await render(n))));
  return chunk('icns', Buffer.concat(entries));
}

export async function writeIcon(product, path, size, options) {
  const render = (n) => renderPng(product, n, options);
  const format = extname(path).toLowerCase();
  let data;
  if (format === '.png') data = await render(size);
  else if (format === '.ico') data = await ico(render);
  else if (format === '.icns') data = await icns(render);
  else if (format === '.svg') data = readMark(product, options?.ink);
  else throw new Error('Expected a PNG, ICO, ICNS or SVG output path');
  await mkdir(dirname(path), { recursive: true });
  // Preserve native build inputs when repeated hooks render identical bytes.
  const previous = await readFile(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!data.equals(previous ?? Buffer.alloc(0))) await writeFile(path, data);
}

export const extensionIcons = { 16: 'mark-16.png', 32: 'mark-32.png', 48: 'mark.png', 128: 'mark-128.png' };

export async function extensionArtwork(product) {
  const icons = await Promise.all(
    Object.entries(extensionIcons).map(async ([size, fileName]) => ({
      type: 'asset',
      fileName,
      source: await renderPng(product, Number(size)),
    })),
  );
  return [...icons, { type: 'asset', fileName: 'mark.svg', source: readMark(product) }];
}
