import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { MediaProblem } from '../media/kernel';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

const id = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
const version = v.nullable(v.pipe(v.string(), v.uuid()));
const reason = v.nullable(v.picklist(['off_topic', 'safety', 'concluded']));
const reader = v.strictObject({ threadId: id, viewerId: v.nullable(id) });
const lock = v.strictObject({ version, reason, canManage: v.boolean() });
const command = v.strictObject({
  threadId: id,
  viewerId: id,
  expectedVersion: version,
  reason,
  idempotencyKey: v.pipe(v.string(), v.uuid()),
});

export type ReplyLock = v.InferOutput<typeof lock>;
export type ReplyLockCommand = v.InferOutput<typeof command>;
export type ReplyLockRead = { state: 'current'; lock: ReplyLock } | { state: 'denied' | 'unavailable' };
export type ReplyLockResult = 'changed' | 'stale' | 'denied' | 'uncertain';

async function credential(request: Request, viewerId: string) {
  await prepareSession(request, env as Partial<SessionEnv>);
  return sessionSubject(request) === viewerId ? viewerCredential(request) : null;
}

export const readReplyLock = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(reader, input))
  .handler(async ({ data }): Promise<ReplyLockRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      const authorization = data.viewerId === null ? null : await credential(request, data.viewerId);
      if (data.viewerId !== null && !authorization) return { state: 'denied' };
      request.signal.throwIfAborted();
      const result = await kernelClient()
        .threads({ id: data.threadId })
        ['reply-lock'].get({
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
        });
      if ([401, 403, 404].includes(result.status)) return { state: 'denied' };
      if (result.status !== 200 || result.error || !result.response) return { state: 'unavailable' };
      const parsed = v.safeParse(lock, result.data);
      if (!parsed.success || (parsed.output.reason !== null && parsed.output.version === null))
        return { state: 'unavailable' };
      return { state: 'current', lock: { ...parsed.output, canManage: !!authorization && parsed.output.canManage } };
    } catch {
      return { state: 'unavailable' };
    }
  });

export const changeReplyLock = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(command, input))
  .handler(async ({ data }): Promise<ReplyLockResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      const authorization = await credential(request, data.viewerId);
      if (!authorization) return 'denied';
      request.signal.throwIfAborted();
      const result = await kernelClient()
        .threads({ id: data.threadId })
        ['reply-lock'].put(
          { expectedVersion: data.expectedVersion, reason: data.reason },
          {
            headers: { authorization, 'idempotency-key': JSON.stringify(data.idempotencyKey) },
            fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
          },
        );
      if (!result.response) return 'uncertain';
      if (result.status === 204) return 'changed';
      if (result.status === 409) return 'stale';
      if (result.status === 401 || result.status === 403 || result.status === 404) return 'denied';
    } catch (error) {
      if (error instanceof MediaProblem && error.problem.status === 403) return 'denied';
    }
    return 'uncertain';
  });
