import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, hasKernelOrigin } from '../kernel/client';
import { directKernelFetch } from '../kernel/direct-fetch';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { settingsCommandKeyHeader } from './command-headers';

const uuid = v.pipe(v.string(), v.uuid());
const owner = { viewer: uuid, accountId: uuid };
const page = { ...owner, cursor: v.nullable(v.pipe(v.string(), v.nonEmpty(), v.maxLength(4096))) };
const write = { ...owner, ticket: uuid, key: uuid };
const requestSchema = v.variant('verb', [
  v.strictObject({ ...page, verb: v.literal('list') }),
  v.strictObject({ ...page, verb: v.literal('retained') }),
  v.strictObject({ ...owner, ticket: uuid, verb: v.literal('preview') }),
  v.strictObject({ ...write, verb: v.literal('restore') }),
  v.strictObject({ ...write, verb: v.literal('clear') }),
  v.strictObject({
    ...write,
    verb: v.literal('return'),
    reason: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(512)),
  }),
]);
export type TrashRequest = v.InferOutput<typeof requestSchema>;
export type TrashRow = { ticket: string; kind: string; deletedAt: string; restoreUntil: string; reference?: string };
export type TrashPage = { items: TrashRow[]; cursor: string | null };
export type Preview = { title: string; text?: string; public?: boolean };
type Reply =
  | ({ state: 'page' } & TrashPage)
  | ({ state: 'preview' } & Preview)
  | { state: 'ok' | 'failed' | 'changed' | 'denied' };

export const trashAction = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(requestSchema, input))
  .handler(async ({ data }): Promise<Reply> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (!hasKernelOrigin() || request.method !== 'POST' || request.headers.has('authorization'))
      return { state: 'denied' };
    await prepareSession(request, env as Partial<SessionEnv>);
    const token = requestCsrfToken(request);
    const authorization = viewerCredential(request);
    const { accountId, viewer } = data;
    const staff = data.verb === 'retained' || data.verb === 'return';
    if (
      !authorization ||
      !token ||
      request.headers.get('x-csrf-token') !== token ||
      sessionSubject(request) !== viewer ||
      (!staff && viewer !== accountId)
    )
      return { state: 'denied' };
    const client = kernelClient(undefined, authorization, directKernelFetch);
    const fetch = { signal: request.signal, cache: 'no-store', redirect: 'manual' } as const;
    const failure = (status: number): Reply => ({
      state: [401, 403].includes(status) ? 'denied' : [404, 409, 410, 412].includes(status) ? 'changed' : 'failed',
    });
    if (data.verb === 'list' || data.verb === 'retained') {
      const options = { query: data.cursor ? { cursor: data.cursor } : {}, fetch };
      const result =
        data.verb === 'list'
          ? await client.accounts({ accountId }).trash.get(options)
          : await client.platform.accounts({ accountId }).retained.get(options);
      return result.error || !result.data ? failure(result.status) : { ...result.data, state: 'page' };
    }
    const { ticket } = data;
    if (data.verb === 'preview') {
      const result = await client.accounts({ accountId }).trash({ ticket }).get({ fetch });
      return result.error || !result.data ? failure(result.status) : { ...result.data, state: 'preview' };
    }
    const options = { fetch, headers: { 'idempotency-key': settingsCommandKeyHeader(data.key) } };
    const result =
      data.verb === 'return'
        ? await client.platform
            .accounts({ accountId })
            .retained({ ticket })
            .return.post({ reason: data.reason }, options)
        : await client.accounts({ accountId }).trash({ ticket })[data.verb].post(undefined, options);
    return result.error || !result.data?.done ? failure(result.status) : { state: 'ok' };
  });
