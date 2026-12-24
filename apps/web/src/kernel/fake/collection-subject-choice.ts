import type { FakeRoute } from '../fake-modules';
import collections from '../recorded/library-collections.json';
import book from '../recorded/subject-page.json';
import { likeReader } from './like-choice';

// The owner list reports occurrences. Retrying the same command must not increment the count twice.
let visit: Map<string, { keys: Set<string>; visibility: string; publishOnAdd: boolean }> | undefined;

export function prepareSubjectCollections(publishOnAdd = false) {
  const current = new Map(
    collections.collections.map(({ id, visibility }) => [id, { keys: new Set<string>(), visibility, publishOnAdd }]),
  );
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/subjects/${book.subject}/collections`,
    story: () => {
      if (!visit) return;
      const row = collections.collections.find((item) => item.visibility === 'public')!;
      return {
        status: 200,
        next: null,
        count: { value: 1, exact: true },
        collections: [
          {
            id: row.id,
            title: row.title,
            curatorAccountId: likeReader,
            curator: { ...row.curator, id: likeReader },
            multiplicity: 1 + visit.get(row.id)!.keys.size,
          },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      const commands = visit;
      if (
        !commands ||
        !request.headers.has('authorization') ||
        new URL(request.url).searchParams.get('curatorAccountId') !== likeReader
      )
        return;
      return {
        status: 200,
        next: null,
        collections: collections.collections.map((row) => ({
          ...row,
          curatorAccountId: likeReader,
          curator: { ...row.curator, id: likeReader },
          visibility: commands.get(row.id)!.visibility,
          memberCount: row.memberCount + commands.get(row.id)!.keys.size,
        })),
      };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/collections\/([^/]+)\/members$/,
    story: async ({ request, match }) => {
      const commands = visit?.get(match?.[1] ?? '');
      if (!commands || !request.headers.has('authorization')) return;
      const key = request.headers.get('idempotency-key');
      const body = (await request.json()) as { subjectId?: string; expectedVisibility?: string };
      if (!key || body.subjectId !== book.subject) return { status: 400, code: 'invalid_request' };
      if (commands.keys.has(key)) return { status: 201 };
      if (commands.publishOnAdd) commands.visibility = 'public';
      if (commands.visibility !== body.expectedVisibility) return { status: 409, code: 'conflict' };
      commands.keys.add(key);
      return { status: 201 };
    },
  },
];
