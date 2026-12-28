import type { BookCandidate } from '@rezics/client/reading-shelf';
import type { ReadNextChange, ReadNextMember } from '@rezics/client/read-next';
import type { FakeRoute } from '../fake-modules';
import { bookId, bookStatement, bookSubjectMap, bookSummary } from '../fixtures/book-showcase';
import { prepareBookShowcase } from './book-showcase';
import { prepareReadingSignals } from './reading-signals';

type Library = {
  accountId: string;
  books: BookCandidate[];
  members: ReadNextMember[];
  revision: () => number;
  append: (command: ReadNextChange) => Promise<'saved' | 'changed' | 'unknown'>;
};

const queue = bookId(610);
let visit: Library | undefined;

// The shelf and its picker share the exact editions, holdings, history and mutable queue.
export function prepareBookChoice(library: Library) {
  visit = library;
  const closeBooks = prepareBookShowcase('rich');
  const closeSignals = prepareReadingSignals(bookId(100), 'rich');
  return () => {
    if (visit === library) visit = undefined;
    closeSignals();
    closeBooks();
  };
}

function selected(request: Request) {
  const subjectId = new URL(request.url).searchParams.get('subjectId');
  return visit?.books.find((book) => book.subjectId === subjectId);
}

function windowOf<T>(list: T[], query: URLSearchParams) {
  const limit = Number(query.get('limit')) || 5;
  const start = Number(query.get('cursor')) || 0;
  return { rows: list.slice(start, start + limit), next: start + limit < list.length ? String(start + limit) : null };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/libraryRecords',
    story: ({ request }) => {
      if (!visit) return;
      const query = new URL(request.url).searchParams;
      const book = selected(request);
      const source = query.get('scope') === 'everything' ? visit.books : book?.state ? [book] : [];
      const { rows, next } = windowOf(source, query);
      return {
        status: 200,
        next,
        records: rows.map(({ subjectId, state, revision, incarnationId }) => ({
          subjectId,
          state,
          revision,
          incarnationId,
          subject: bookSummary(subjectId),
        })),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([a-f0-9-]+)$/,
    story: ({ match, request }) => {
      const book = visit?.books.find((row) => row.subjectId === match?.[1]);
      if (!book) return;
      const subject = bookSubjectMap.get(book.subjectId)!;
      const summary = bookSummary(book.subjectId, new URL(request.url).searchParams.get('language') ?? 'en');
      return {
        status: 200,
        summary: { ...summary, label: { ...summary.label, value: book.title } },
        subject: {
          ...subject,
          statements: {
            ...subject.statements,
            'rezics:characterCount':
              book.characterCount === null
                ? []
                : [bookStatement('rezics:characterCount', { amount: '+' + book.characterCount, unit: '1' })],
          },
        },
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/copies',
    story: ({ request }) => {
      const book = selected(request);
      if (book)
        return {
          status: 200,
          next: null,
          purchased: book.purchased,
          copies: book.holdings?.map((copy) => ({ ...copy, subjectId: book.subjectId, status: 'owned' })),
        };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/(progressSessionDiscovery|progressSessions)$/,
    story: ({ request }) => {
      const book = selected(request);
      if (book)
        return {
          status: 200,
          next: null,
          viewerState: 'signed_in',
          hasVersionHistory: false,
          progressSessions: book.sessions?.map((row) => ({
            ...row,
            allowedActions: { open: { allowed: row.canOpen } },
          })),
        };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (!visit || query.get('readNext') !== 'true' || query.get('curatorAccountId') !== visit.accountId) return;
      return {
        status: 200,
        next: null,
        readNext: true,
        ownerManagement: 'owner',
        ownerAccountId: visit.accountId,
        collections: [
          {
            id: queue,
            revision: visit.revision(),
            membershipKind: 'curated',
            visibility: 'private',
            curatorAccountId: visit.accountId,
          },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections/' + queue + '/members',
    story: ({ request }) => {
      if (!visit) return;
      const { rows, next } = windowOf(visit.members, new URL(request.url).searchParams);
      return {
        status: 200,
        next,
        members: rows.map((row) => ({
          ...row,
          target: { family: 'subject', id: row.subjectId },
          subject: bookSummary(row.subjectId!),
        })),
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!visit) return;
      const { resources } = (await request.json()) as { resources?: { type: string; id: string }[] };
      const row = resources?.[0];
      if (row?.type !== 'library.collection' || row.id !== queue) return;
      return {
        status: 200,
        resources: [
          { ...row, viewerActions: [{ action: 'collection:update', operations: ['collection_member.create'] }] },
        ],
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/collections/' + queue + '/members',
    story: async ({ request }) => {
      const library = visit;
      if (!library) return;
      const { target } = (await request.json()) as { target: { id: string } };
      if (visit !== library || !library.books.some((book) => book.subjectId === target.id)) return { status: 409 };
      const revision = library.revision();
      if (request.headers.get('if-match') !== '"' + revision + '"') return { status: 412 };
      const idempotencyKey = JSON.parse(request.headers.get('idempotency-key') ?? 'null');
      const result = await library.append({ action: 'add', revision, subjectId: target.id, idempotencyKey });
      if (result !== 'saved') return { status: 503 };
      return {
        status: 201,
        member: library.members.at(-1),
        headers: { 'Library-Collection-Revision': String(library.revision()) },
      };
    },
  },
];
