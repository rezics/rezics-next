import type { FakeRoute } from '../fake-modules';
import { book } from '../fixtures/book-showcase';

type Person = { accountId: string; handle: string | null; displayName: string | null };

/** Explicit volunteers for this invented book. Public statuses and follows supply no matching evidence. */
export function readingMatchRoutes(
  visit: () => { matchRevision: number } | undefined,
  profiles: Person[],
): FakeRoute[] {
  const volunteers = profiles
    .slice(0, 22)
    .map(({ accountId, handle, displayName }) => ({ accountId, handle, displayName }));
  return [
    {
      method: 'GET',
      path: '/v1/readingMatches',
      story: ({ request }) => {
        const current = visit();
        const query = new URL(request.url).searchParams;
        if (!current || query.get('subjectId') !== book.id) return;
        if (!request.headers.has('authorization')) return { status: 401 };
        const seeking = current.matchRevision % 2 === 1;
        const start = Number(query.get('cursor'));
        const records = seeking ? volunteers.slice(start, start + 20) : [];
        const next = seeking && start + 20 < volunteers.length ? String(start + 20) : null;
        return {
          status: 200,
          subjectId: book.id,
          revision: String(current.matchRevision),
          seeking,
          eligible: true,
          records,
          next,
        };
      },
    },
    {
      method: 'PUT',
      path: '/v1/readingMatches',
      story: async ({ request }) => {
        const current = visit();
        if (!current) return;
        if (!request.headers.has('authorization')) return { status: 401 };
        const { subjectId, expectedRevision, seeking } = (await request.clone().json()) as {
          subjectId: string;
          expectedRevision: string;
          seeking: boolean;
        };
        if (
          subjectId !== book.id ||
          expectedRevision !== String(current.matchRevision) ||
          seeking === (current.matchRevision % 2 === 1)
        )
          return { status: 409, code: 'conflict' };
        current.matchRevision++;
        return { status: 200, subjectId, revision: String(current.matchRevision), seeking };
      },
    },
    {
      method: 'GET',
      path: '/v1/readingMatchChoices',
      story: ({ request }) => {
        const current = visit();
        if (!current) return;
        if (!request.headers.has('authorization')) return { status: 401 };
        const choices =
          current.matchRevision % 2 === 1
            ? [{ subjectId: book.id, title: book.label, revision: String(current.matchRevision) }]
            : [];
        return { status: 200, choices, next: null };
      },
    },
  ];
}
