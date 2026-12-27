import type { RealmBookLabelPage } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

const id = v.pipe(v.string(), v.uuid());
const property = v.picklist(['schema:genre', 'schema:keywords']);
const target = { reader: v.pipe(v.string(), v.minLength(1), v.maxLength(256)), realmId: id };
const read = v.strictObject({
  ...target,
  query: v.strictObject({
    property,
    bookId: v.exactOptional(id),
    conceptId: v.exactOptional(id),
    cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
  }),
});
const write = v.strictObject({
  ...target,
  key: id,
  change: v.strictObject({
    property,
    bookId: id,
    conceptId: id,
    expectedRealmHead: id,
    expectedDecisionId: v.nullable(id),
    action: v.picklist(['endorse', 'withdraw']),
  }),
});

async function credential(reader: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  return sessionSubject(request) === reader ? viewerCredential(request) : null;
}

export type RealmLabelRead =
  | { kind: 'ready'; page: RealmBookLabelPage }
  | { kind: 'denied' | 'unavailable' | 'restart' };
export type RealmLabelWrite = { kind: 'saved'; decisionId: string } | { kind: 'denied' | 'conflict' | 'unavailable' };

export const readRealmLabels = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(read, input))
  .handler(async ({ data: { realmId, reader, query } }): Promise<RealmLabelRead> => {
    const authorization = await credential(reader);
    if (!authorization) return { kind: 'denied' };
    const result = await kernelClient()
      .realms({ realmId })
      .bookLabels.get({
        headers: { authorization },
        query,
        fetch: { signal: getRequest().signal, cache: 'no-store' },
      });
    if (result.error || !result.data) {
      if (query.cursor && (result.status === 400 || result.status === 409)) return { kind: 'restart' };
      return { kind: [400, 401, 403, 404].includes(result.status) ? 'denied' : 'unavailable' };
    }
    const page = result.data;
    if (
      page.realm.id !== realmId ||
      page.property !== query.property ||
      page.direction !== (query.bookId ? 'concepts' : 'books') ||
      page.anchor.id !== (query.bookId ?? query.conceptId) ||
      (query.bookId && query.conceptId && (page.items.length !== 1 || page.items[0]?.target.id !== query.conceptId))
    )
      return { kind: 'denied' };
    return { kind: 'ready', page };
  });

export const changeRealmLabel = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(write, input))
  .handler(async ({ data: { realmId, reader, change, key } }): Promise<RealmLabelWrite> => {
    const authorization = await credential(reader);
    if (!authorization) return { kind: 'denied' };
    const result = await kernelClient()
      .realms({ realmId })
      .bookLabels.post(change, {
        headers: { authorization, 'idempotency-key': JSON.stringify(key) },
      });
    if (!result.error && result.data) return { kind: 'saved', decisionId: result.data.decisionId };
    if (result.status === 409 || result.status === 422) return { kind: 'conflict' };
    return { kind: [400, 401, 403, 404].includes(result.status) ? 'denied' : 'unavailable' };
  });
