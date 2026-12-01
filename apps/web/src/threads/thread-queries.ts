import { queryOptions } from '@tanstack/react-query';
import { personalRead, publicRead, readQueryKey } from '../kernel/query';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { readBoardPage, readThreadPage, readThreadSlug } from './reads';
import { readThreadPersonal } from './reads';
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
) {
  return queryOptions({
    ...publicRead,
    queryKey: readQueryKey(
      [
        'thread-page',
        id,
        cursor ?? null,
        expectedSlug ?? null,
        ...(post === undefined ? [] : [post]),
        ...(expectedReaderSubject === undefined ? [] : ['reader', expectedReaderSubject]),
      ],
      credentialMode,
    ),
    queryFn: () =>
      readThreadPage({
        data: {
          id,
          ...(cursor === undefined ? {} : { cursor }),
          ...(expectedSlug === undefined ? {} : { expectedSlug }),
          ...(post === undefined ? {} : { post }),
          ...(expectedReaderSubject === undefined ? {} : { expectedReaderSubject }),
          credentialMode,
        },
      }),
  });
}

export function threadPersonalQuery(
  id: string,
  cursor: string | undefined,
  postIds: string[],
  { readReactions = false }: { readReactions?: boolean } = {},
) {
  return queryOptions({
    ...personalRead,
    queryKey: ['thread-personal', id, cursor ?? null, readReactions, ...postIds],
    queryFn: async ({ signal }) => ({
      ...(await readThreadPersonal({ data: { id, postIds: readReactions ? postIds : [], readReactions }, signal })),
      idempotencyKey: crypto.randomUUID(),
    }),
  });
}

export function boardPageQuery(
  id: string,
  cursor: string | undefined,
  sort: 'hot' | 'new' | undefined,
  credentialMode: CredentialMode,
  questionStatus?: BoardQuestionStatus,
) {
  return queryOptions({
    ...publicRead,
    queryKey: readQueryKey(
      ['board-page', id, cursor ?? null, sort ?? null, ...(questionStatus ? [questionStatus] : [])],
      credentialMode,
    ),
    queryFn: () =>
      readBoardPage({
        data: {
          id,
          ...(cursor === undefined ? {} : { cursor }),
          ...(sort === undefined ? {} : { sort }),
          ...(questionStatus === undefined ? {} : { questionStatus }),
          credentialMode,
        },
      }),
  });
}
