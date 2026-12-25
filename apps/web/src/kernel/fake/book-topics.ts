import { parsePublicPageFilter, pickText } from '@rezics/composition';
import type { FakeRoute } from '../fake-modules';
import { catalogue } from '../fixtures/zone-catalogue';
import { matches, searchHit } from '../fixtures/zone-catalogue-read';
import { isRecord, languageList } from './languages';

let visit: symbol | undefined;
export function prepareBookTopics() {
  const owner = (visit = Symbol());
  return () => {
    if (visit === owner) visit = undefined;
  };
}

// Use the same fictional works as the Zone. An exact intersection can be empty.
export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      if (!visit) return;
      const input: unknown = await request.json();
      if (
        !isRecord(input) ||
        input.representation !== 'discovery-v1' ||
        input.text ||
        !isRecord(input.filter) ||
        !Array.isArray(input.filter.and) ||
        input.filter.and.length !== 2
      )
        return;
      const filter = parsePublicPageFilter(input.filter);
      const locale = languageList(input.languages)[0] ?? 'en';
      const results = catalogue
        .filter((entry) => entry.type === 'schema:Book' && matches(entry, filter))
        .sort((a, b) => pickText(a.labels, locale).text.localeCompare(pickText(b.labels, locale).text, locale));
      const start = input.cursor === 'later' ? 2 : 0;
      return {
        status: 200,
        hits: results.slice(start, start === 0 ? 2 : undefined).map((item) => ({
          key: { owner: 'semantic', kind: item.type, route: Number.parseInt(item.id.slice(24, 28), 16), id: item.id },
          matchEvidence: { state: 'unavailable' },
          summary: { kind: 'subject', value: searchHit(item, locale).summary },
          labels: item.labels,
        })),
        kinds: { values: [{ id: 'schema:Book', labels: { en: 'Books' }, icon: 'catalogue' }], next: null },
        applicability: { type: 'all', statement: 'all' },
        next: !start && results.length > 2 ? 'later' : null,
        as_of: '2026-12-01T00:00:00.000Z',
      };
    },
  },
];
