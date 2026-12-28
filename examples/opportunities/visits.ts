import { readdir } from 'node:fs/promises';
import { posix } from 'node:path';
import { defaultView, lengths, type ResearchTable, type Study } from '../../packages/definitions/src/research-table.ts';

export type Candidate = {
  row: Pick<Study, 'title' | 'source' | 'finding' | 'answers'>;
  links: string[];
  sources: URL[];
};

export function publicSources(markdown: string) {
  return [...markdown.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map(([, url]) => new URL(url!));
}

export function fileOf(target: string) {
  return target.split('#')[0]!;
}

const relations = ['No shared path', 'Same file', 'Same section', 'Cited study'];
export const visitLayout = {
  properties: [
    { key: 'p1', type: 'choice', name: 'Closest link', options: relations },
    { key: 'p2', type: 'text', name: 'Owner folder' },
    { key: 'p3', type: 'text', name: 'First reference' },
    { key: 'p4', type: 'count', name: 'Related cases' },
  ],
  views: [
    { name: 'By link', view: { ...defaultView, board: true, group: 'p1' } },
    { name: 'No shared path', view: { ...defaultView, where: { p1: 'No shared path' } } },
    { name: 'File only', view: { ...defaultView, where: { p1: 'Same file' } } },
    { name: 'By owner', view: { ...defaultView, sort: 'p2' } },
    { name: 'Check evidence', view: { ...defaultView, presence: { p3: 'missing' } } },
  ],
} satisfies Pick<ResearchTable, 'properties' | 'views'>;

/** An explicit citation is stronger than sharing a section or file. None of these establishes demand. */
export async function productVisits(cases: Candidate[]) {
  const cited = new Map<string, Set<string>>();
  for (const { row, links } of cases) {
    for (const path of links) {
      for (const key of new Set([path, fileOf(path)])) {
        if (!cited.has(key)) cited.set(key, new Set());
        cited.get(key)!.add(row.source);
      }
    }
  }
  const folder = 'docs/research/product-visits';
  const base = new URL('../../' + folder + '/', import.meta.url);
  const visits: Candidate[] = [];
  for (const name of (await readdir(base)).sort()) {
    if (!name.endsWith('.md')) continue;
    const text = await Bun.file(new URL(name, base)).text();
    const title = text.match(/^# (.+)/)?.[1]?.trim();
    const target = text.match(/^\[Current contract\]\(([^)]+)\)/m)?.[1];
    if (!title || !target) throw new Error('Check the question and current contract in ' + name);
    const source = folder + '/' + name;
    const owner = posix.join(folder, target);
    const file = fileOf(owner);
    const section = owner !== file && cited.has(owner);
    const priority = cited.has(source) ? 3 : section ? 2 : cited.has(file) ? 1 : 0;
    const closest = priority === 3 ? source : section ? owner : file;
    const matches = cited.get(closest) ?? new Set<string>();
    const sources = publicSources(text);
    const domain = sources[0]?.hostname.replace(/^www\./, '');
    let finding = 'Current contract\n' + owner;
    if (matches.size) {
      const links = '\n\nClosest case links\n' + [...matches].join('\n');
      finding +=
        finding.length + links.length <= lengths.finding ? links : '\n\nList the cases with --owner ' + closest;
    }
    visits.push({
      row: {
        title,
        source,
        finding,
        answers: {
          p1: relations[priority]!,
          p2: posix
            .dirname(file)
            .split('/')
            .slice(0, file.startsWith('apps/web/src/') ? 4 : 3)
            .join('/'),
          ...(domain ? { p3: domain } : {}),
          p4: matches.size,
        },
      },
      links: [source, owner],
      sources,
    });
  }
  const order = (entry: Candidate) => relations.indexOf(String(entry.row.answers?.p1));
  return visits.sort((a, b) => order(a) - order(b));
}
