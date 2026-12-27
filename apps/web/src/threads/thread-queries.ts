import { queryOptions } from '@tanstack/react-query';
import { personalRead, publicRead, readQueryKey } from '../kernel/query';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { readThreadPage, readThreadSlug } from './reads';
import { readThreadPersonal } from './reads';
import type { LoadedThreadPage } from './thread-page';
import type { BoardQuestionStatus } from './board-question-status';

export type CredentialMode = ReadCredentialMode;

export function threadSlugQuery(id: string, credentialMode: CredentialMode, expectedReaderSubject?: string) {
  const reader = expectedReaderSubject === undefined ? {} : { expectedReaderSubject };
  return queryOptions({
    ...publicRead,
    queryKey: readQueryKey(
      ['thread-slug', id, ...(expectedReaderSubject ? [expectedReaderSubject] : [])],
      credentialMode,
    ),
    queryFn: () => readThreadSlug({ data: { id, credentialMode, ...reader } }),
  });
}

export function threadPageQuery(
  id: string,
  cursor: string | undefined,
  credentialMode: CredentialMode,
  expectedSlug?: string,
  post?: string,
  expectedReaderSubject?: string,
  sort?: 'new',
  feedSubjectId?: string,
) {
  return queryOptions({
    ...publicRead,
    queryKey: readQueryKey(
      [
        'thread-page',
        id,
        cursor ?? null,
        expectedSlug ?? null,
        ...(sort ? ['sort', sort] : []),
        ...(post === undefined ? [] : [post]),
        ...(expectedReaderSubject === undefined ? [] : ['reader', expectedReaderSubject]),
        ...(feedSubjectId === undefined ? [] : ['feed', feedSubjectId]),
      ],
      credentialMode,
    ),
    queryFn: () =>
      readThreadPage({
        data: {
          id,
          ...(cursor === undefined ? {} : { cursor }),
          ...(expectedSlug === undefined ? {} : { expectedSlug }),
          ...(sort ? { sort } : {}),
          ...(post === undefined ? {} : { post }),
          ...(expectedReaderSubject === undefined ? {} : { expectedReaderSubject }),
          ...(feedSubjectId === undefined ? {} : { feedSubjectId }),
          credentialMode,
        },
      }),
  });
}

/** Only a current composed page can rule out review votes before the personal read. */
export function needsThreadReviewVotes(page: Pick<LoadedThreadPage, 'thread' | 'composed'> | undefined): boolean {
  return !page?.composed || page.thread.kind !== 'discussion';
}

export function threadPersonalQuery(
  id: string,
  cursor: string | undefined,
  postIds: string[],
  { readReactions = false, readReviewVotes }: { readReactions?: boolean; readReviewVotes: boolean },
) {
  return queryOptions({
    ...personalRead,
    queryKey: ['thread-personal', id, cursor ?? null, readReactions, readReviewVotes, ...postIds],
    queryFn: async ({ signal }) => ({
      ...(await readThreadPersonal({
        data: { id, postIds: readReactions ? postIds : [], readReactions, readReviewVotes },
        signal,
      })),
      idempotencyKey: crypto.randomUUID(),
    }),
  });
}
