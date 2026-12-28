import { defaultView, lengths, type ResearchTable } from '../../packages/definitions/src/research-table.ts';
import type { Candidate } from './links.ts';

export const sourceLayout = {
  properties: [
    { key: 'p1', type: 'text', name: 'Next check' },
    { key: 'p2', type: 'count', name: 'Related entries' },
    { key: 'p3', type: 'choice', name: 'Review', options: ['Still applies', 'Revisit', 'Could not check'] },
    { key: 'p4', type: 'text', name: 'Checked on' },
  ],
  views: [
    { name: 'To check', view: { ...defaultView, presence: { p3: 'missing' } } },
    { name: 'Most entries', view: { ...defaultView, sort: 'p2', descending: true } },
    { name: 'Next checks', view: { ...defaultView, sort: 'p1', presence: { p1: 'answered' } } },
    { name: 'Set a date', view: { ...defaultView, where: { p3: 'Revisit' }, presence: { p1: 'missing' } } },
    { name: 'By review', view: { ...defaultView, board: true, group: 'p3' } },
    { name: 'Revisit', view: { ...defaultView, where: { p3: 'Revisit' } } },
    { name: 'Could not check', view: { ...defaultView, where: { p3: 'Could not check' } } },
    { name: 'Oldest checks', view: { ...defaultView, sort: 'p4', presence: { p4: 'answered' } } },
  ],
} satisfies Pick<ResearchTable, 'properties' | 'views'>;

// Group the complete selection before paging. Different anchors can identify different reviews on one listing.
export function sourceQueue(entries: Pick<Candidate, 'row' | 'sources'>[]) {
  const index = new Map<string, { title: string; paths: Set<string> }>();
  for (const { row, sources } of entries) {
    for (const { hostname, href, label } of sources) {
      let entry = index.get(href);
      if (!entry) {
        const site = hostname.replace(/^www\./, '');
        if (href.length > lengths.source)
          throw new Error('Use a shorter primary reference in ' + row.source + ' · ' + href);
        const title = site + ' · ' + (label || row.title);
        entry = { title: title.length <= lengths.title ? title : row.title, paths: new Set() };
        index.set(href, entry);
      }
      entry.paths.add(row.source);
    }
  }
  return Array.from(index, ([source, { title, paths }]) => {
    const finding = [...paths].join('\n');
    if (finding.length > lengths.finding)
      throw new Error('Narrow the entries with --owner or another filter before reviewing ' + source);
    return { title, source, finding, answers: { p2: paths.size } };
  });
}
