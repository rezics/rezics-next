import type { FavoriteTarget } from '../favorites/contract';
import { presentSavedTargets } from '../favorites/subject';
import { contentFavorites } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { prepareExpectedReader } from '../session/expected-reader';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { followWriteHeaders } from './follow-transport';
import type { RecordAudience } from './record-audience';

const uuid = v.pipe(v.string(), v.uuid());
const kind = v.picklist(['following', 'favorites']);
const audience = v.picklist(['private', 'public']);
const read = v.strictObject({
  kind,
  accountId: v.optional(uuid),
  audience: v.picklist(['all', 'private', 'public']),
  subject: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(256))),
  cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});
const edit = v.strictObject({
  kind,
  id: uuid,
  transactionId: v.optional(uuid),
  audience,
  idempotencyKey: uuid,
  expectedReader: v.string(),
  expectedCredential: v.string(),
});

export type SavedTarget =
  | FavoriteTarget
  | {
      resourceKind: 'realm_category';
      resourceId: string;
      realmId: string;
      category: 'characters' | 'works' | 'concepts';
      title: string | null;
    };
export type SavedDestination = { kind: 'favorites' } | { kind: 'collection'; id: string; title: string } | null;
type SavedEntry = {
  destination?: SavedDestination;
  savedAt?: string;
  id?: string;
  transactionId?: string;
  audience?: RecordAudience;
  target: SavedTarget | null;
};
type SavedPage = { entries: SavedEntry[]; next: string | null };

export const readSavedRecords = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof read>) => v.parse(read, input))
  .handler(async ({ data }): Promise<SavedPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if ((await prepareSession(request, env)) || (sessionSubject(request) ?? null) !== data.subject)
      throw new Error('Reader changed');
    const authorization = viewerCredential(request);
    const client = kernelClient(undefined, data.accountId ? undefined : (authorization ?? undefined));
    const fetch = { cache: 'no-store', redirect: 'manual', signal: request.signal } as const;
    const seek = data.cursor ? { cursor: data.cursor } : {};
    const publicView = data.accountId !== undefined;
    if (publicView && data.audience !== 'public') throw new Error('Invalid public view');
    if (!publicView && (!data.subject || !authorization)) throw new Error('Sign in required');
    const query = { ...seek, ...(data.audience === 'all' ? {} : { audience: data.audience }) };
    const result = data.accountId
      ? data.kind === 'following'
        ? await client.publicFollowRecords.get({ query: { accountId: data.accountId, ...seek }, fetch })
        : await client.publicFavoriteRecords.get({ query: { accountId: data.accountId, ...seek }, fetch })
      : data.kind === 'following'
        ? await client.followRecords.get({ query, fetch })
        : await client.contentFavorites.records.get({ query, fetch });
    if (result.error || result.status !== 200 || !result.data) throw new Error('Records unavailable');
    const entries: SavedEntry[] = [];
    for (const row of result.data.entries) {
      let target: SavedTarget | null = null;
      const item = row.target;
      if (item && 'threadId' in item) {
        target = {
          threadId: item.threadId,
          postId: item.postId,
          title: item.title,
          ...(!publicView && data.kind === 'favorites' && item.postId && 'post' in item && item.post
            ? { post: item.post }
            : {}),
        };
      } else if (item) {
        const { resourceKind, resourceId, title } = item;
        if (resourceKind === 'realm_category' && 'realmId' in item && item.realmId && item.category)
          target = { resourceKind, resourceId, title, realmId: item.realmId, category: item.category };
        else if (
          resourceKind === 'subject' ||
          resourceKind === 'collection' ||
          resourceKind === 'zone' ||
          resourceKind === 'realm' ||
          resourceKind === 'conversation'
        )
          target = { resourceKind, resourceId, title };
      }
      if (publicView) {
        if (target && !('id' in row) && !('audience' in row) && !('destination' in row) && !('savedAt' in row))
          entries.push({ target });
      } else if ('id' in row && row.id && row.audience) {
        if (data.kind === 'favorites') {
          if (!('destination' in row)) throw new Error('Missing saved link destination');
          const source = row.destination;
          const destination: SavedDestination =
            source?.kind === 'collection'
              ? { kind: source.kind, id: source.id, title: source.title }
              : source?.kind === 'favorites'
                ? { kind: source.kind }
                : null;
          entries.push({ target, id: row.id, audience: row.audience, destination, savedAt: row.savedAt });
          continue;
        }
        const transactionId = 'transactionId' in row ? row.transactionId : undefined;
        entries.push({ target, id: row.id, audience: row.audience, ...(transactionId ? { transactionId } : {}) });
      }
    }
    if (data.kind === 'favorites')
      await presentSavedTargets(entries, request.signal, publicView ? undefined : (authorization ?? undefined));
    return { entries, next: result.data.next };
  });

export const changeSavedAudience = createServerFn({ method: 'POST' })
  .validator((input: v.InferInput<typeof edit>) => v.parse(edit, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, env, data);
    if (!authorization) return false;
    const client = kernelClient();
    const options = {
      fetch: { cache: 'no-store', signal: request.signal, redirect: 'manual' } as const,
      headers: followWriteHeaders(authorization, data.idempotencyKey),
    };
    if (data.kind === 'favorites') {
      const result = await contentFavorites(client)({ id: data.id }).patch({ audience: data.audience }, options);
      return !result.error && result.status === 200 && result.data?.id === data.id;
    }
    if (!data.transactionId) return false;
    const result = await client
      .follows({ targetId: data.id })
      .patch({ audience: data.audience, transactionId: data.transactionId }, options);
    return !result.error && result.status === 200;
  });
