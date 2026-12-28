import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { savedSubjects } from '../favorites/subject';
import type { LibrarySubject } from '../library/subject-summary';
import { kernelClient } from '../kernel/client';
import type { RecordAudience } from '../library/record-audience';
import type { SessionEnv } from '../session/client';
import { discussionReaderSession } from './discussion-reader-session';

export type LikeTarget = { kind: 'thread' | 'post' | 'subject'; id: string };
export type LikeEntry = {
  targetId: string;
  targetKind: LikeTarget['kind'];
  threadId: string | null;
  title: string | null;
  subject?: LibrarySubject;
  audience: RecordAudience;
};
export type LikePage = { entries: LikeEntry[]; nextCursor: string | null };
type Read = {
  subject?: string;
  accountId?: string;
  audience?: RecordAudience;
  cursor?: string;
  targetId?: string;
};
type Write = { subject: string; target: LikeTarget; audience: RecordAudience | null; key: string };
type Options = { headers: Record<string, string>; fetch: { cache: 'no-store'; signal: AbortSignal } };
type Result<T> = Promise<{ data: T | null; status: number; error?: unknown }>;
type LikesClient = {
  get(options: Options & { query: Omit<Read, 'subject'> }): Result<LikePage>;
  (target: { targetKind: LikeTarget['kind'] }): Record<
    string,
    {
      put(body: { audience: RecordAudience }, options: Options): Result<void>;
      delete(body: undefined, options: Options): Result<void>;
    }
  >;
};

function nativeLikes() {
  return (kernelClient() as unknown as { likes: LikesClient }).likes;
}

function id(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
    throw new Error('Invalid Like identity');
  return value;
}

function audience(value: unknown): RecordAudience {
  if (value !== 'private' && value !== 'public') throw new Error('Invalid Like audience');
  return value;
}

export const readLikes = createServerFn({ method: 'GET' })
  .validator((input: Read): Read => {
    if (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 4096))
      throw new Error('Invalid Like cursor');
    return {
      ...(input.accountId !== undefined ? { accountId: id(input.accountId) } : { subject: id(input.subject) }),
      ...(input.audience !== undefined && { audience: audience(input.audience) }),
      ...(input.cursor && { cursor: input.cursor }),
      ...(input.targetId !== undefined && { targetId: id(input.targetId) }),
    };
  })
  .handler(async ({ data }): Promise<LikePage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { subject, ...query } = data;
    const request = getRequest();
    const headers: Record<string, string> = {};
    if (subject) {
      const session = await discussionReaderSession(request, env as Partial<SessionEnv>, subject);
      if (session.kind !== 'ready') throw new Error('Like reader unavailable');
      headers.authorization = session.authorization;
    }
    const result = await nativeLikes().get({ query, headers, fetch: { cache: 'no-store', signal: request.signal } });
    const page = result.data;
    if (
      result.error ||
      result.status !== 200 ||
      !page ||
      !Array.isArray(page.entries) ||
      page.entries.some(
        (row) =>
          (query.accountId && row.audience !== 'public') ||
          (query.audience && row.audience !== query.audience) ||
          (query.targetId && row.targetId !== query.targetId),
      )
    )
      throw new Error('Like list unavailable');
    // Point reads recheck the audience only. Only a displayed list needs a preview batch.
    if (query.targetId) return page;
    const subjects = await savedSubjects(
      page.entries.flatMap((row) => (row.targetKind === 'subject' ? [row.targetId] : [])),
      request.signal,
      headers.authorization,
    );
    for (const row of page.entries) {
      const source = row.targetKind === 'subject' && subjects.get(row.targetId);
      if (source) row.subject = source;
    }
    return page;
  });

export const writeLike = createServerFn({ method: 'POST' })
  .validator((input: Write): Write => {
    const kind = input.target.kind;
    if (kind !== 'subject' && kind !== 'thread' && kind !== 'post') throw new Error('Invalid Like target');
    return {
      subject: id(input.subject),
      target: { kind, id: id(input.target.id) },
      audience: input.audience === null ? null : audience(input.audience),
      key: id(input.key),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const session = await discussionReaderSession(request, env as Partial<SessionEnv>, data.subject);
    if (session.kind !== 'ready') throw new Error('Like reader unavailable');
    const options: Options = {
      headers: { authorization: session.authorization, 'idempotency-key': JSON.stringify(data.key) },
      fetch: { cache: 'no-store', signal: request.signal },
    };
    // Calling Eden's "post" segment invokes HTTP POST. Select the validated UUID as a path property instead.
    const route = nativeLikes()({ targetKind: data.target.kind })[data.target.id]!;
    const result =
      data.audience === null
        ? await route.delete(undefined, options)
        : await route.put({ audience: data.audience }, options);
    return result.status === 204 && !result.error;
  });
