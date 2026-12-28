import { readdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  capacity,
  defaultView,
  emptyTable,
  lengths,
  writeTable,
  type Study,
} from '../../packages/definitions/src/research-table.ts';

const folder = 'docs/research/opportunities';
const fit = ['Direct', 'Combine', 'Gap', 'Gated'];
const { values } = parseArgs({ options: { page: { type: 'string', default: '1' } } });
const page = Number(values.page);
if (!Number.isSafeInteger(page) || page < 1) throw new Error('Expected --page followed by a positive page number.');

const start = (page - 1) * capacity;
const rows: Study[] = [];
const topics = new URL('../../' + folder + '/', import.meta.url);
const index = await Bun.file(new URL('../../opportunities.md', topics)).text();
const shortlist = index.split(/^## What to try first\r?$/m)[1]?.split(/^## /m)[0] ?? '';
const first = new Map<string, number>();
for (const [, path] of shortlist.matchAll(/^\| \[[^\]]+\]\((research\/opportunities\/[^)]+)\)/gm)) {
  const source = 'docs/' + path;
  if (first.has(source)) throw new Error('Repeated trial in docs/opportunities.md · ' + source);
  first.set(source, first.size + 1);
}
if (!first.size) throw new Error('Link the first trials to their studies in docs/opportunities.md');
let total = 0;

// Each study uses one plain H3 per job. Keep the narrative with the decision owner.
for (const name of (await readdir(topics)).sort()) {
  if (!name.endsWith('.md')) continue;
  const text = await Bun.file(new URL(name, topics)).text();
  const seen = new Set<string>();
  for (const section of text.split(/(?=^#{1,3} )/m)) {
    if (!section.startsWith('### ')) continue;
    const [heading, ...lines] = section.trim().split(/\r?\n/);
    const title = heading!.slice(4).trim();
    const body = lines.join('\n').trim();
    const category = body.match(/^\*\*(\w+)\.\*\*\s+/);
    const slug = title
      .toLocaleLowerCase('en')
      .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '')
      .replace(/\s/g, '-');
    const source = body.match(/\]\((https?:\/\/[^)]+)\)/)?.[1];
    if (!slug || seen.has(slug) || !category || !fit.includes(category[1]!) || !source) {
      throw new Error(`Check heading, fit and public reference in ${name} · ${title}`);
    }
    seen.add(slug);
    const path = `${folder}/${name}#${slug}`;
    const priority = first.get(path);
    first.delete(path);
    if (total++ < start || rows.length === capacity) continue;
    const finding = body
      .slice(category[0].length)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*|`/g, '')
      .replace(/([^\n])\n(?=[^\n])/g, '$1 ');
    if (finding.length > lengths.finding) throw new Error(`Shorten the finding for ${title}`);
    rows.push({
      id: rows.length + 1,
      title,
      source: path,
      status: 'queue',
      year: null,
      finding,
      answers: {
        p1: category[1]!,
        p2: name.slice(0, -3),
        p3: new URL(source).hostname.replace(/^www\./, ''),
        ...(priority ? { p4: priority } : {}),
      },
    });
  }
  if (!seen.size) throw new Error(`No opportunities in ${name}`);
}
if (first.size) throw new Error('Unknown trial in docs/opportunities.md · ' + [...first.keys()].join(', '));
if (!rows.length) throw new Error(`No page ${page} among ${total} opportunities`);
const file = writeTable(
  {
    ...emptyTable,
    nextId: rows.length + 1,
    properties: [
      { key: 'p1', type: 'choice', name: 'Fit', options: fit },
      { key: 'p2', type: 'text', name: 'Topic' },
      { key: 'p3', type: 'text', name: 'First public reference' },
      { key: 'p4', type: 'count', name: 'Priority' },
    ],
    views: [
      { name: 'By fit', view: { ...defaultView, board: true, group: 'p1' } },
      { name: 'First trials', view: { ...defaultView, presence: { p4: 'answered' }, sort: 'p4' } },
      { name: 'By topic', view: { ...defaultView, sort: 'p2' } },
      { name: 'Missing steps', view: { ...defaultView, where: { p1: 'Gap' } } },
      { name: 'Check access', view: { ...defaultView, where: { p1: 'Gated' } } },
      { name: 'Try a handoff', view: { ...defaultView, where: { p1: 'Combine' } } },
    ],
    rows,
  },
  false,
);
console.error(
  `Jobs ${start + 1}–${start + rows.length} of ${total}. ` +
    (start + rows.length < total ? `Continue with --page ${page + 1}` : 'End of catalogue.'),
);
await Bun.write(Bun.stdout, file + '\n');
