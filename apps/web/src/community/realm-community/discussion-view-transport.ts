import { isPlatformClosedError, type DiscussionViewChange, type DiscussionViewList } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../../session/request';
import { classificationSelection } from './classification-request';
import { id, policyName, revision } from './discussion-policy-schema';

// Only committed listing operands can cross this boundary. A reply phrase is a separate private action.
const selection = v.omit(v.strictObject(classificationSelection), ['fieldsOnly', 'cursor']);
const fields = { name: policyName, realmId: id, selection };
const response = v.strictObject({
  views: v.pipe(
    v.array(v.strictObject({ ...fields, viewId: id, revision, subscribed: v.boolean(), supportsAlerts: v.boolean() })),
    v.maxLength(20),
    v.check((rows) => new Set(rows.map((row) => row.viewId)).size === rows.length),
  ),
});
const command = v.strictObject({
  accountId: id,
  key: id,
  csrfToken: v.pipe(v.string(), v.nonEmpty()),
  change: v.union([
    v.strictObject({
      ...fields,
      action: v.literal('save'),
      policyRevision: revision,
      viewId: v.exactOptional(id),
      expectedRevision: revision,
    }),
    v.strictObject({
      action: v.picklist(['subscribe', 'unsubscribe', 'remove']),
      viewId: id,
      expectedRevision: revision,
    }),
  ]),
});
export type ViewCommand = v.InferOutput<typeof command>;
type Inventory = { kind: 'ready'; page: DiscussionViewList } | { kind: 'denied' | 'unavailable' };
export type ViewReceipt = { viewId: string; revision: number; action: DiscussionViewChange['action'] };
type ChangeResult = ViewReceipt | 'denied' | 'conflict' | 'unknown';

async function forOwner(request: Request, accountId: string, csrfToken?: string) {
  if (await prepareSession(request, env as Partial<SessionEnv>)) return;
  const credential = viewerCredential(request);
  if (!credential || sessionSubject(request) !== accountId) return;
  if (csrfToken !== undefined && requestCsrfToken(request) !== csrfToken) return;
  return kernelClient(undefined, credential);
}

export const readDiscussionViews = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(v.strictObject({ accountId: id }), input))
  .handler(async ({ data }): Promise<Inventory> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      return await readWithin<Inventory>(
        async (signal) => {
          const client = await forOwner(request, data.accountId);
          if (!client) return { kind: 'denied' };
          signal.throwIfAborted();
          const result = await client
            .accounts({ accountId: data.accountId })
            ['discussion-views'].get({ fetch: { cache: 'no-store', redirect: 'manual', signal } });
          if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
          if (result.status !== 200 || result.error || !v.is(response, result.data)) return { kind: 'unavailable' };
          return { kind: 'ready', page: result.data };
        },
        request.signal,
        3000,
      );
    } catch (error) {
      return { kind: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  });

export const changeDiscussionView = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(command, input))
  .handler(async ({ data }): Promise<ChangeResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { accountId, csrfToken, key, change } = data;
    try {
      const client = await forOwner(getRequest(), accountId, csrfToken);
      if (!client) return 'denied';
      const body: DiscussionViewChange = change;
      const result = await client.accounts({ accountId })['discussion-views'].put(body, {
        headers: { 'idempotency-key': JSON.stringify(key) },
        fetch: { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10000) },
      });
      if (result.status === 409) return 'conflict';
      if ([400, 401, 403, 404, 422].includes(result.status)) return 'denied';
      if (
        result.status !== 200 ||
        result.error ||
        !result.data ||
        !v.is(id, result.data.viewId) ||
        (change.viewId && result.data.viewId !== change.viewId) ||
        !v.is(revision, result.data.revision) ||
        result.data.revision !== change.expectedRevision + Number(change.action !== 'remove')
      )
        return 'unknown';
      return { viewId: result.data.viewId, revision: result.data.revision, action: change.action };
    } catch (error) {
      return isPlatformClosedError(error) ? 'denied' : 'unknown';
    }
  });
