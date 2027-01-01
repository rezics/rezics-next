import type { FakeRoute } from '../fake-modules';
import { isResultShelf } from '../../features/feed/home-work-library/catalogue';
import { reviewBooks, reviewDate, reviewMedia } from '../fixtures/collection-showcase';
import type { BookEntrySnapshot } from './book-discovery-shelf';
import { storyAccountId, storyViewerId } from './identities';
import { recordedBookState } from './library-entry-states';

type Entry = BookEntrySnapshot & {
  subjectId: string;
  createdAt: string;
  updatedAt: string;
};

const entries = new Map<string, Entry>();

export function bookSearchEntry(id: string) {
  return storyAccountId() === storyViewerId ? entries.get(id) : undefined;
}

/** The list and the destination read one shelf. Only a confirmed change updates it. */
export function prepareBookSearchShelf() {
  entries.clear();
  for (const [book, role] of [
    [reviewBooks[0]!, 'active'],
    [reviewBooks[2]!, 'planned'],
    [reviewMedia[0]!, 'active'],
    [reviewMedia[1]!, 'planned'],
  ] as const) {
    entries.set(book.id, {
      subjectId: book.id,
      state: recordedBookState(role)!,
      audience: 'private',
      revision: 1,
      incarnationId: crypto.randomUUID(),
      createdAt: reviewDate,
      updatedAt: reviewDate,
    });
  }
}

export function bookSearchShelfRoutes(visible: (id: string) => string | undefined): FakeRoute[] {
  const path = /^\/v1\/libraryEntries\/([^/]+)$/;
  return [
    {
      method: 'POST',
      path: '/v1/libraryEntryStates',
      story: async ({ request }) => {
        if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
        const { subjectIds } = (await request.json()) as { subjectIds: string[] };
        const rows = subjectIds.flatMap((subjectId) => {
          const type = visible(subjectId);
          if (!isResultShelf(type)) return [];
          const current = bookSearchEntry(subjectId);
          return [
            {
              subjectId,
              type,
              entry: current ? { state: 'present', entryState: current.state } : { state: 'absent' },
            },
          ];
        });
        return { status: 200, rows };
      },
    },
    ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
      method,
      path,
      story: async ({ request, match }) => {
        const subjectId = match![1]!;
        const type = visible(subjectId);
        if (!type || (method !== 'GET' && !isResultShelf(type))) return;
        if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
        const current = bookSearchEntry(subjectId);
        if (method === 'GET')
          return current ? { status: 200, libraryEntry: current } : { status: 404, code: 'not_found' };
        if (storyAccountId() !== storyViewerId) return;
        const body =
          method === 'PUT'
            ? ((await request.json()) as Partial<Entry>)
            : Object.fromEntries(new URL(request.url).searchParams);
        if (current?.incarnationId !== body.incarnationId || (current && Number(body.revision) !== current.revision))
          return { status: 409, code: 'conflict', effect_status: 'not_applied' };
        if (method === 'DELETE') {
          entries.delete(subjectId);
          return { status: 204 };
        }
        if (!body.state) return { status: 400, code: 'invalid_request' };
        const entry: Entry = {
          subjectId,
          state: body.state,
          audience: body.audience === 'public' ? 'public' : 'private',
          revision: (current?.revision ?? 0) + 1,
          incarnationId: current?.incarnationId ?? crypto.randomUUID(),
          createdAt: reviewDate,
          updatedAt: reviewDate,
        };
        entries.set(subjectId, entry);
        return { status: current ? 200 : 201, libraryEntry: entry };
      },
    })),
  ];
}
