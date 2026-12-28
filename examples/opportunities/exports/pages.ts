import { readFolder } from '../../../apps/web/src/knowledge/folder-source.ts';
import { folderDifferences } from '../../../apps/web/src/knowledge/folder-differences.ts';
import { hostedImportLimits } from '../../../apps/web/src/studio/hosted-import-archive.ts';
import { localBytes } from '../../local-file.ts';

async function pages(path: string) {
  const bytes = await localBytes(path, hostedImportLimits.archiveBytes);
  const file = new File([bytes], 'notes.zip');
  const { notes, skipped } = await readFolder([file], true, new AbortController().signal);
  if (!notes.length || skipped.length) throw new Error('Choose a complete ZIP with readable Markdown pages only.');
  return new Map(notes.map((note) => [note.path, note]));
}
const [command, path, ...args] = process.argv.slice(2);
if (!path || !['offline', 'compare'].includes(command ?? ''))
  throw new Error('Choose offline or compare and a notes ZIP.');
const first = await pages(path);
if (command === 'offline') {
  if (first.size > 8 || args.length > 64 || args.some((term) => !term.trim() || term.length > 120))
    throw new Error('Choose up to eight exported pages and 64 exact call numbers.');
  const rows = [...first.values()].map(({ path, links, source }) => ({
    path,
    links: links.map(({ target }) => (target && first.has(target) ? target : null)),
    found: args.filter((term) => source.includes(term)),
  }));
  const missing = args.filter((term) => !rows.some(({ found }) => found.includes(term)));
  console.log(JSON.stringify({ rows, missing }));
  if (missing.length || rows.some(({ links }) => links.includes(null))) process.exitCode = 2;
} else if (command === 'compare' && args.length >= 1 && args.length <= 2) {
  let previous = first;
  for (const [index, path] of args.entries()) {
    const next = await pages(path);
    const changes = [];
    for (const key of new Set([...previous.keys(), ...next.keys()])) {
      const a = previous.get(key);
      const b = next.get(key);
      if (!a || !b) changes.push({ path: key, state: a ? 'removed' : 'added' });
      else if (a.source !== b.source) {
        const ranges = folderDifferences(a.source, b.source).map(({ from, to }) => ({ from, to }));
        changes.push({ path: key, state: 'changed', ranges });
      }
    }
    console.log(JSON.stringify({ from: index + 1, to: index + 2, changes }));
    previous = next;
  }
} else throw new Error('Use offline ZIP [call numbers] or compare FIRST.zip SECOND.zip [THIRD.zip].');
