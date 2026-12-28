import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import { readMemoDocument } from '../../../apps/web/src/knowledge/memo-text-file.ts';
import { localBytes } from '../../local-file.ts';

async function links(path: string) {
  const bytes = await localBytes(path, 1024 * 1024);
  const { links } = readMemoDocument(parseCatalogueJson(bytes, 1024 * 1024), bytes.length);
  if (!links || links.concealed) throw new Error('Choose a visitor document with visible, approved destinations.');
  return links.destinations;
}

const [approved, returned, ...extra] = process.argv.slice(2);
if (!approved || !returned || extra.length) throw new Error('Choose two visitor documents with destinations included.');
const a = await links(approved);
const b = await links(returned);
// Compare occurrences in order. A repeated label can designate a different episode.
const changes = [];
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  if (a[i]?.label !== b[i]?.label || a[i]?.href !== b[i]?.href)
    changes.push({ position: i + 1, before: a[i] ?? null, after: b[i] ?? null });
}
console.log(JSON.stringify({ approved: a.length, returned: b.length, changes }));
if (changes.length) process.exitCode = 2;
