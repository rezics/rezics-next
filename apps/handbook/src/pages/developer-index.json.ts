import { fileURLToPath } from 'node:url';
import { getCollection } from 'astro:content';
import { managerId, type DevelopmentEntry } from '../../../../scripts/development-sites';
import { capacityTerms } from '../../../../scripts/journeys';
import { readJourneyDirectory } from '../../../../scripts/journeys/read';
import { repository } from '../documents';

// Keep the walk-through and visitor choices on the Handbook page. The Hub only needs a link.
export async function GET() {
  const { journeys } = readJourneyDirectory(fileURLToPath(repository));
  const entries: DevelopmentEntry[] = journeys.map(({ title, access, url, terms, steps, capacity }) => {
    const { pathname, hash } = new URL(url);
    return {
      title,
      path: pathname + hash,
      section: 'Reader journeys / ' + access,
      terms: [
        ...terms,
        ...(capacity ? ['large collections', ...capacityTerms] : []),
        ...steps.map(({ catalogue, story }) => managerId(catalogue, story)),
      ].join(' '),
    };
  });
  const docs = await getCollection('docs', (page) => page.data.pagefind !== false && !page.data.draft);
  const labels = new Map<string, number>();
  for (const { data } of docs) labels.set(data.title, (labels.get(data.title) ?? 0) + 1);
  for (const { id, data } of docs) {
    const parts = id.split('/');
    if (labels.get(data.title) === 1) parts.pop();
    const section = parts.join(' / ').replaceAll('-', ' ');
    entries.push({
      title: data.title,
      path: id === 'index' ? '/' : '/' + id + '/',
      section: section ? section[0]!.toUpperCase() + section.slice(1) : 'Handbook',
    });
  }
  return Response.json(entries);
}
