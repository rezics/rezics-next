import type { FakeRoute } from '../fake-modules';
import { game, gameStudio, gameSubjectMap, gameSummary } from '../fixtures/game-showcase';

let visit: symbol | undefined;

export function prepareDriveSubjects() {
  const owner = (visit = Symbol());
  return () => {
    if (visit === owner) visit = undefined;
  };
}

// Both exact reads already come from the game catalogue. Offer the same pair in the owner's name picker.
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects:suggest',
    story: ({ request }) => {
      const params = new URL(request.url).searchParams;
      const query = params.get('q')?.trim().toLocaleLowerCase();
      if (!visit || !query || params.has('filter')) return;
      const locale = params.get('languages') ?? 'en';
      const subjects = [game, gameStudio].flatMap(({ id }) => {
        const { type, labels } = gameSubjectMap.get(id)!;
        if (!Object.values(labels).some((label) => label.toLocaleLowerCase().includes(query))) return [];
        return [{ id, type, labels, summary: gameSummary(id, locale) }];
      });
      if (!subjects.length) return;
      return {
        status: 200,
        subjects: subjects.slice(0, Number(params.get('limit')) || 8),
        as_of: '2026-12-15T12:05:00Z',
      };
    },
  },
];
