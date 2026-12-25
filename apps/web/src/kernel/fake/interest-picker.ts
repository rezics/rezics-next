import type { FakeRoute } from '../fake-modules';
import { catalogue } from '../fixtures/zone-catalogue';
import { searchHit } from '../fixtures/zone-catalogue-read';

let visit: symbol | undefined;

export function prepareInterestPicker() {
  const owner = (visit = Symbol());
  return () => {
    if (visit === owner) visit = undefined;
  };
}

// The configured Zone fixture already serves these Concepts' exact reads and scheme statements.
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects:suggest',
    story: ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (!visit || params.get('filter') !== JSON.stringify({ type: { in: ['skos:Concept'] } })) return;
      const query = params.get('q')?.trim().toLowerCase();
      if (!query) return;
      const locale = params.get('languages') ?? 'en';
      const subjects = catalogue
        .filter(
          (entry) =>
            entry.type === 'skos:Concept' &&
            Object.values(entry.labels).some((text) => text.toLowerCase().includes(query)),
        )
        .slice(0, Number(params.get('limit')) || 8)
        .map((entry) => searchHit(entry, locale));
      return { status: 200, subjects, as_of: '2026-12-01T00:00:00Z' };
    },
  },
];
