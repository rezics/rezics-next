import { readdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  capacity,
  defaultView,
  emptyTable,
  writeTable,
  type ResearchTable,
  type Study,
} from '../../packages/definitions/src/research-table.ts';
import { changedFiles, changeSince, folder, previousSections, sections } from './history.ts';
import { ideaLayout, productIdeas } from './ideas.ts';
import { fileOf, finding, publicSources, references, type Candidate } from './links.ts';
import { sourceLayout, sourceQueue } from './sources.ts';
import { productVisits, visitLayout } from './visits.ts';

const fit = ['Direct', 'Combine', 'Gap', 'Gated'];
const { values } = parseArgs({
  options: {
    page: { type: 'string', default: '1' },
    since: { type: 'string' },
    'updates-since': { type: 'string' },
    domain: { type: 'string' },
    owner: { type: 'string' },
    topic: { type: 'string' },
    fit: { type: 'string' },
    trials: { type: 'boolean' },
    sources: { type: 'boolean' },
    visits: { type: 'boolean' },
    ideas: { type: 'boolean' },
    'without-idea': { type: 'boolean' },
  },
});
const page = Number(values.page);
if (!Number.isSafeInteger(page) || page < 1) throw new Error('Expected --page followed by a positive page number.');
const domain = values.domain?.toLowerCase().replace(/^www\./, '');
if (domain !== undefined && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain))
  throw new Error('Use a public domain such as fandomshelf.com with --domain.');
const revision = values['updates-since'];
const unlisted = values['without-idea'];
if (unlisted && (values.ideas || values.visits)) throw new Error('Use --without-idea with individual jobs only.');
const jobFilter =
  values.fit !== undefined || values.topic !== undefined || values.trials || revision !== undefined || unlisted;
if (values.visits && (jobFilter || values.ideas))
  throw new Error('Combine --visits only with --owner, --domain, --since, --sources or --page.');
if (values.ideas && (values.fit !== undefined || values.topic !== undefined))
  throw new Error('Use --fit and --topic for individual jobs. An idea can span several topics and fits.');
const selectedFit = fit.find((label) => label.toLowerCase() === values.fit?.toLowerCase());
if (values.fit !== undefined && !selectedFit) throw new Error('Choose a fit from ' + fit.join(', '));

const topics = new URL('../../' + folder + '/', import.meta.url);
const files = (await readdir(topics)).filter((name) => name.endsWith('.md')).sort();
const names = files.map((name) => name.slice(0, -3));
if (values.topic !== undefined && !names.includes(values.topic))
  throw new Error('Choose a topic from ' + names.join(', '));
const directory = await Bun.file(new URL('../index/opportunities.md', topics)).text();
const listed = new Set(
  Array.from(directory.matchAll(/\]\(\.\.\/opportunities\/([^)]+#[^)]+)\)/g), ([, link]) => folder + '/' + link),
);
const index = await Bun.file(new URL('../../products/opportunities.md', topics)).text();
const shortlist = index.split(/^## What to try first\r?$/m)[1]?.split(/^## /m)[0] ?? '';
const first = new Map<string, number>();
for (const [, path] of shortlist.matchAll(/^\| \[[^\]]+\]\(\.\.\/(research\/opportunities\/[^)]+)\)/gm)) {
  const source = 'docs/' + path;
  if (first.has(source)) throw new Error('Repeated trial in docs/products/opportunities.md · ' + source);
  first.set(source, first.size + 1);
}
if (!first.size) throw new Error('Link the first trials to their studies in docs/products/opportunities.md');
// Each study uses one plain H3 per job. Keep the narrative with the decision owner.
const cases: Candidate[] = [];
const before = revision === undefined ? undefined : previousSections(revision, !!values.ideas);
for (const name of files) {
  const text = await Bun.file(new URL(name, topics)).text();
  for (const section of sections(folder + '/' + name, text)) {
    const { title, body, path } = section;
    const category = body.match(/^\*\*(\w+)\.\*\*\s+/);
    const sources = publicSources(body);
    const source = sources[0];
    const links = references(folder, body);
    if (!category || !fit.includes(category[1]!) || !source || !links.length) {
      throw new Error(`Check heading, fit, public reference and local link in ${name} · ${title}`);
    }
    if (!listed.delete(path)) throw new Error('Add to docs/research/index/opportunities.md · ' + path);
    const priority = first.get(path);
    first.delete(path);
    const change = changeSince(before, section);
    cases.push({
      ...(change && { change }),
      links,
      sources,
      row: {
        title,
        source: path,
        finding: finding(title, body.slice(category[0].length)),
        answers: {
          p1: category[1]!,
          p2: name.slice(0, -3),
          p3: change ?? source.hostname.replace(/^www\./, ''),
          ...(priority ? { p4: priority } : {}),
        },
      },
    });
  }
}
if (first.size) throw new Error('Unknown trial in docs/products/opportunities.md · ' + [...first.keys()].join(', '));
if (listed.size) throw new Error('Unknown opportunity in the directory · ' + [...listed].join(', '));
const entries = values.visits ? await productVisits(cases) : values.ideas ? await productIdeas(cases, before) : cases;
if (before?.size && page === 1) {
  console.error(`${before.size} earlier links are absent from the current catalogue. Check for moves or removals.`);
}
// Compare direct case links across all current proposals before narrowing the jobs.
const covered = unlisted ? new Set((await productIdeas(cases)).flatMap(({ jobs }) => jobs)) : undefined;
const selected = entries.filter(({ row, change }) => {
  if (covered?.has(row.source)) return false;
  if (before && !change) return false;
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
const matches = selected.flatMap(({ row, links, sources }) => {
  if (owner && !links.some((link) => link === owner || fileOf(link) === owner)) return [];
  const owners = changed && [...new Set(links.map(fileOf).filter((link) => changed.has(link)))];
  if (owners?.length === 0) return [];
  const urls = domain
    ? sources.filter(({ hostname }) => hostname === domain || hostname.endsWith('.' + domain))
    : sources;
  if (domain && !urls.length) return [];
  return [{ row, owners, sources: urls }];
});
const sources = values.sources ? sourceQueue(matches) : undefined;
const total = sources?.length ?? matches.length;
const rows: Study[] = [];
function add(row: Candidate['row']) {
  rows.push({ ...row, id: rows.length + 1, status: 'queue', year: null });
}
if (sources) {
  for (const row of sources.slice(start, start + capacity)) add(row);
} else {
  for (const { row, owners, sources } of matches.slice(start, start + capacity)) {
    if (owners || domain)
      console.error(row.source, ...(owners ?? []), ...(domain ? sources.map((url) => url.href) : []));
    add(row);
  }
}
if (!rows.length && (page !== 1 || (!changed && !domain && !owner && !jobFilter && !sources)))
  throw new Error(`No page ${page} among ${total} entries`);
const layout = {
  properties: [
    { key: 'p1', type: 'choice', name: 'Fit', options: fit },
    { key: 'p2', type: 'text', name: 'Topic' },
    before
      ? { key: 'p3', type: 'choice', name: 'Change', options: ['Added', 'Revised'] }
      : { key: 'p3', type: 'text', name: 'First public reference' },
    { key: 'p4', type: 'count', name: 'Priority' },
  ],
  views: [
    ...(before ? [{ name: 'By change', view: { ...defaultView, board: true, group: 'p3' as const } }] : []),
    { name: 'By fit', view: { ...defaultView, board: true, group: 'p1' } },
    { name: 'First trials', view: { ...defaultView, presence: { p4: 'answered' }, sort: 'p4' } },
    { name: 'By topic', view: { ...defaultView, sort: 'p2' } },
    { name: 'Missing steps', view: { ...defaultView, where: { p1: 'Gap' } } },
    { name: 'Check access', view: { ...defaultView, where: { p1: 'Gated' } } },
    { name: 'Try a handoff', view: { ...defaultView, where: { p1: 'Combine' } } },
  ],
} satisfies Pick<ResearchTable, 'properties' | 'views'>;
const fields = sources ? sourceLayout : values.visits ? visitLayout : values.ideas ? ideaLayout(!!before) : layout;
const file = writeTable({ ...emptyTable, nextId: rows.length + 1, ...fields, rows }, false);
const label = sources ? 'Sources' : values.visits ? 'Visits' : values.ideas ? 'Ideas' : 'Jobs';
console.error(
  total
    ? `${label} ${start + 1}–${start + rows.length} of ${total}. ` +
        (start + rows.length < total ? `Continue with --page ${page + 1}` : 'End of catalogue.')
    : sources
      ? 'No matching sources.'
      : 'No matching cases.',
);
await Bun.write(Bun.stdout, file + '\n');
