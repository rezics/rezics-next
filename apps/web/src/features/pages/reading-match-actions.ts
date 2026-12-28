import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';

type Visit = { viewer: string; locale: string };
type Query = Visit & { subjectId?: string; cursor?: string };
type Choice = Parameters<KernelClient['readingMatches']['put']>[0];
export type MatchChange = { choice: Choice; key: string };
type Matches = NonNullable<Awaited<ReturnType<KernelClient['readingMatches']['get']>>['data']>;
type Choices = NonNullable<Awaited<ReturnType<KernelClient['readingMatchChoices']['get']>>['data']>;
type Page = ({ kind: 'book' } & Matches) | ({ kind: 'mine' } & Choices);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function visit({ viewer, locale }: Visit) {
  if (typeof viewer !== 'string' || !viewer || viewer.length > 128 || !isLocale(locale))
    throw new TypeError('Invalid reading partner visit');
  return { viewer, locale };
}

async function reader({ viewer, locale }: Visit) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const { env } = await import('cloudflare:workers');
  const { prepareSession, sessionSubject, viewerCredential } = await import('../../session/request');
  const { kernelClient } = await import('../../kernel/client');
  if ((await prepareSession(request, env as Partial<SessionEnv>)) || sessionSubject(request) !== viewer)
    throw new Error('Reader changed');
  const credential = viewerCredential(request);
  if (!credential) throw new Error('Reader unavailable');
  const fetch = { signal: request.signal, cache: 'no-store', redirect: 'manual' } as const;
  return { client: kernelClient(locale, credential), fetch };
}

export const readMatchPage = createServerFn({ method: 'POST' })
  .validator(({ subjectId, cursor, ...identity }: Query) => {
    if (
      (subjectId !== undefined && (typeof subjectId !== 'string' || !uuid.test(subjectId))) ||
      (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 4096))
    )
      throw new TypeError('Invalid reading partner page');
    return { ...visit(identity), subjectId, cursor };
  })
  .handler(async ({ data }): Promise<Page> => {
    const { client, fetch } = await reader(data);
    const query = data.cursor ? { cursor: data.cursor } : {};
    if (data.subjectId) {
      const reply = await client.readingMatches.get({ query: { ...query, subjectId: data.subjectId }, fetch });
      if (reply.status !== 200 || reply.error || reply.data?.subjectId !== data.subjectId)
        throw new Error('Reading partners unavailable');
      return { kind: 'book', ...reply.data };
    }
    const reply = await client.readingMatchChoices.get({ query, fetch });
    if (reply.status !== 200 || reply.error || !reply.data) throw new Error('Reading partner choices unavailable');
    return { kind: 'mine', ...reply.data };
  });

export const changeMatchChoice = createServerFn({ method: 'POST' })
  .validator(({ choice, key, ...identity }: Visit & MatchChange) => {
    const { subjectId, seeking, expectedRevision } = choice;
    if (
      typeof subjectId !== 'string' ||
      !uuid.test(subjectId) ||
      typeof seeking !== 'boolean' ||
      typeof expectedRevision !== 'string' ||
      !/^(0|[1-9][0-9]{0,18})$/.test(expectedRevision) ||
      typeof key !== 'string' ||
      !uuid.test(key)
    )
      throw new TypeError('Invalid reading partner choice');
    return { ...visit(identity), choice: { subjectId, seeking, expectedRevision }, key };
  })
  .handler(async ({ data }): Promise<'saved' | 'refused' | 'uncertain'> => {
    const { client, fetch } = await reader(data);
    const reply = await client.readingMatches.put(data.choice, {
      headers: { 'idempotency-key': JSON.stringify(data.key) },
      fetch,
    });
    if (reply.status >= 400 && reply.status < 500) return 'refused';
    return reply.status === 200 &&
      !reply.error &&
      reply.data?.subjectId === data.choice.subjectId &&
      reply.data.seeking === data.choice.seeking
      ? 'saved'
      : 'uncertain';
  });
