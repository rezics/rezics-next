import { readdir } from 'node:fs/promises';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  capacity,
  defaultView,
  emptyTable,
  lengths,
  writeTable,
  type ResearchTable,
  type Study,
} from '../../packages/definitions/src/research-table.ts';
import { fileOf, productVisits, publicSources, visitLayout, type Candidate } from './visits.ts';

const folder = 'docs/research/opportunities';
const fit = ['Direct', 'Combine', 'Gap', 'Gated'];
const { values } = parseArgs({
  options: {
    page: { type: 'string', default: '1' },
    since: { type: 'string' },
    domain: { type: 'string' },
    owner: { type: 'string' },
    topic: { type: 'string' },
    fit: { type: 'string' },
    trials: { type: 'boolean' },
    visits: { type: 'boolean' },
  },
});
const page = Number(values.page);
if (!Number.isSafeInteger(page) || page < 1) throw new Error('Expected --page followed by a positive page number.');
const domain = values.domain?.toLowerCase().replace(/^www\./, '');
if (domain !== undefined && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain))
  throw new Error('Use a public domain such as fandomshelf.com with --domain.');
const jobFilter = values.fit !== undefined || values.topic !== undefined || values.trials;
if (values.visits && jobFilter) throw new Error('Use --fit, --topic and --trials only for opportunities.');
const selectedFit = fit.find((label) => label.toLowerCase() === values.fit?.toLowerCase());
if (values.fit !== undefined && !selectedFit) throw new Error('Choose a fit from ' + fit.join(', '));

function git(...args: string[]) {
  const result = Bun.spawnSync(['git', '--no-lazy-fetch', '--literal-pathspecs', ...args], {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
  });
  if (!result.success) throw new Error(result.stderr.toString().trim() || 'Could not read local Git history.');
  return result.stdout.toString();
}

// Only compare the files a study explicitly cites. Never turn a change into a new fit automatically.
function references(text: string) {
  const paths = new Set<string>();
  for (const [, target] of text.matchAll(/\]\((\.\.?\/[^)\s]+)\)/g)) {
    const path = posix.join(folder, target!);
    if (!path.startsWith('../')) paths.add(path);
  }
  return [...paths];
}

function changedFiles(revision: string, paths: string[]) {
  if (!revision.trim()) throw new Error('Use a local commit or branch with --since.');
  const base = git('rev-parse', '--verify', '--end-of-options', revision + '^{commit}').trim();
  const changed = new Set<string>();
  for (let i = 0; i < paths.length; i += 128) {
    const names = git(
      'diff',
      '--no-renames',
      '--no-ext-diff',
      '--name-only',
      '-z',
      base,
      '--',
      ...paths.slice(i, i + 128),
    );
    for (const name of names.split('\0')) if (name) changed.add(name);
  }
  return changed;
}

const topics = new URL('../../' + folder + '/', import.meta.url);
const files = (await readdir(topics)).filter((name) => name.endsWith('.md')).sort();
const names = files.map((name) => name.slice(0, -3));
if (values.topic !== undefined && !names.includes(values.topic))
  throw new Error('Choose a topic from ' + names.join(', '));
const directory = await Bun.file(new URL('../index/opportunities.md', topics)).text();
const listed = new Set(
  Array.from(directory.matchAll(/\]\(\.\.\/opportunities\/([^)]+#[^)]+)\)/g), ([, link]) => folder + '/' + link),
);
const index = await Bun.file(new URL('../../opportunities.md', topics)).text();
const shortlist = index.split(/^## What to try first\r?$/m)[1]?.split(/^## /m)[0] ?? '';
const first = new Map<string, number>();
for (const [, path] of shortlist.matchAll(/^\| \[[^\]]+\]\((research\/opportunities\/[^)]+)\)/gm)) {
  const source = 'docs/' + path;
  if (first.has(source)) throw new Error('Repeated trial in docs/opportunities.md · ' + source);
  first.set(source, first.size + 1);
}
if (!first.size) throw new Error('Link the first trials to their studies in docs/opportunities.md');
// Each study uses one plain H3 per job. Keep the narrative with the decision owner.
const cases: Candidate[] = [];
for (const name of files) {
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
    const sources = publicSources(body);
    const source = sources[0];
    const links = references(body);
    if (!slug || seen.has(slug) || !category || !fit.includes(category[1]!) || !source || !links.length) {
      throw new Error(`Check heading, fit, public reference and local link in ${name} · ${title}`);
    }
    seen.add(slug);
    const path = `${folder}/${name}#${slug}`;
    if (!listed.delete(path)) throw new Error('Add to docs/research/index/opportunities.md · ' + path);
    const priority = first.get(path);
    first.delete(path);
    const finding = body
      .slice(category[0].length)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*|`/g, '')
      .replace(/([^\n])\n(?=[^\n])/g, '$1 ');
    if (finding.length > lengths.finding) throw new Error(`Shorten the finding for ${title}`);
    cases.push({
      links,
      sources,
      row: {
        title,
        source: path,
        finding,
        answers: {
          p1: category[1]!,
          p2: name.slice(0, -3),
          p3: source.hostname.replace(/^www\./, ''),
          ...(priority ? { p4: priority } : {}),
        },
      },
    });
  }
  if (!seen.size) throw new Error(`No opportunities in ${name}`);
}
if (first.size) throw new Error('Unknown trial in docs/opportunities.md · ' + [...first.keys()].join(', '));
if (listed.size) throw new Error('Unknown opportunity in the directory · ' + [...listed].join(', '));
const entries = values.visits ? await productVisits(cases) : cases;
const selected = entries.filter(({ row }) => {
  if (selectedFit && row.answers?.p1 !== selectedFit) return false;
  if (values.topic && row.answers?.p2 !== values.topic) return false;
  return !values.trials || !!row.answers?.p4;
});
if (values.trials) selected.sort((a, b) => Number(a.row.answers?.p4) - Number(b.row.answers?.p4));
const owner = values.owner;
if (owner !== undefined && !owner.trim()) throw new Error('Use a repository path with --owner.');
const changed =
  values.since === undefined
    ? undefined
    : changedFiles(values.since, [...new Set(selected.flatMap(({ links }) => links.map(fileOf)))]);
const start = (page - 1) * capacity;
let total = 0;
const rows: Study[] = [];
for (const { row, links, sources } of selected) {
  if (owner && !links.some((link) => link === owner || fileOf(link) === owner)) continue;
  const owners = changed && [...new Set(links.map(fileOf).filter((link) => changed.has(link)))];
  const matches = domain
    ? sources.filter(({ hostname }) => hostname === domain || hostname.endsWith('.' + domain))
    : undefined;
  if (owners?.length === 0 || matches?.length === 0) continue;
  if (total++ < start || rows.length === capacity) continue;
  if (owners || matches) console.error(row.source, ...(owners ?? []), ...(matches ?? []).map((url) => url.href));
  rows.push({ ...row, id: rows.length + 1, status: 'queue', year: null });
}
if (!rows.length && (page !== 1 || (!changed && !domain && !owner && !jobFilter)))
  throw new Error(`No page ${page} among ${total} entries`);
const layout = {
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
} satisfies Pick<ResearchTable, 'properties' | 'views'>;
const file = writeTable(
  { ...emptyTable, nextId: rows.length + 1, ...(values.visits ? visitLayout : layout), rows },
  false,
);
console.error(
  total
    ? `${values.visits ? 'Visits' : 'Jobs'} ${start + 1}–${start + rows.length} of ${total}. ` +
        (start + rows.length < total ? `Continue with --page ${page + 1}` : 'End of catalogue.')
    : 'No matching cases.',
);
await Bun.write(Bun.stdout, file + '\n');
