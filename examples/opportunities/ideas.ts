import { posix } from 'node:path';
import { defaultView, type ResearchTable } from '../../packages/definitions/src/research-table.ts';
import { changeSince, folder, ideaFile, sections } from './history.ts';
import { finding, publicSources, references, type Candidate } from './links.ts';

const groups = new Map([
  ['Start with a small comparison', 'First comparisons'],
  ['Check a project budget', 'Project budget'],
  ['Find an existing group', 'Existing group'],
  ['Start with a guide or a file', 'Guide or file'],
]);

export function ideaLayout(updates: boolean) {
  return {
    properties: [
      { key: 'p1', type: 'choice', name: 'Next step', options: [...groups.values()] },
      updates
        ? { key: 'p2', type: 'choice', name: 'Change', options: ['Added', 'Revised', 'Linked case'] }
        : { key: 'p2', type: 'text', name: 'First reference' },
      { key: 'p3', type: 'count', name: 'Linked cases' },
      { key: 'p4', type: 'count', name: 'Comparison order' },
    ],
    views: [
      ...(updates ? [{ name: 'By change', view: { ...defaultView, board: true, group: 'p2' as const } }] : []),
      { name: 'By next step', view: { ...defaultView, board: true, group: 'p1' } },
      { name: 'First trials', view: { ...defaultView, presence: { p4: 'answered' }, sort: 'p4' } },
      { name: 'Project budgets', view: { ...defaultView, where: { p1: 'Project budget' } } },
      { name: 'Existing groups', view: { ...defaultView, where: { p1: 'Existing group' } } },
      { name: 'Guides and files', view: { ...defaultView, where: { p1: 'Guide or file' } } },
    ],
  } satisfies Pick<ResearchTable, 'properties' | 'views'>;
}

// Follow direct case links once. A reused feature alone cannot put a proposal in the result.
export async function productIdeas(cases: Candidate[], before?: Map<string, string>) {
  const byPath = new Map(cases.map((item) => [item.row.source, item]));
  const text = await Bun.file(new URL('../../' + ideaFile, import.meta.url)).text();
  const ideas: (Candidate & { jobs: string[] })[] = [];
  let priority = 0;
  for (const section of sections(ideaFile, text)) {
    const { group, title, body, path } = section;
    const step = groups.get(group);
    const direct = references(posix.dirname(ideaFile), body);
    const paths = direct.filter((target) => target.startsWith(folder + '/'));
    const jobs = paths.map((target) => {
      const job = byPath.get(target);
      if (!job) throw new Error('Unknown case in ' + title + ' · ' + target);
      return job;
    });
    const citations = publicSources(body);
    const domain = citations[0]?.hostname.replace(/^www\./, '');
    if (!step || !domain || !jobs.length) throw new Error('Check group, reference and case links for ' + title);
    const change = changeSince(before, section) ?? (jobs.some((job) => job.change) ? 'Linked case' : undefined);
    const sources = [...citations, ...jobs.flatMap((job) => job.sources)];
    ideas.push({
      jobs: paths,
      ...(change && { change }),
      links: [...new Set([...direct, ...jobs.flatMap((job) => job.links)])],
      sources: [...new Map(sources.map((url) => [url.href, url])).values()],
      row: {
        title,
        source: path,
        finding: finding(title, body, paths),
        answers: {
          p1: step,
          p2: change ?? domain,
          p3: jobs.length,
          ...(step === 'First comparisons' ? { p4: ++priority } : {}),
        },
      },
    });
  }
  return ideas;
}
