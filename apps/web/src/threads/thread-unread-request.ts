import { isPlatformClosedError, type KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { SessionEnv } from '../session/client';
import { discussionReaderSession } from './discussion-reader-session';

const id = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u));
const cursor = v.pipe(v.string(), v.maxLength(4096), v.regex(/^[!-~]+$/u));
const mark = v.strictObject({ postId: id, edge: v.picklist(['through', 'from']) });
const next = v.variant('state', [
  v.strictObject({ state: v.literal('unread'), postId: id }),
  v.strictObject({ state: v.literal('caught_up') }),
  v.strictObject({ state: v.literal('more'), cursor }),
]);
export const frontier = v.variant('state', [
  v.strictObject({ state: v.literal('none') }),
  v.strictObject({ state: v.literal('restart'), version: id }),
  v.strictObject({ state: v.literal('marked'), version: id, mark, next }),
]);
const intent = v.strictObject({ key: id, expectedVersion: v.nullable(id), mark: v.nullable(mark) });
const input = v.strictObject({ threadId: id, viewerId: id, intent: v.optional(intent) });

export type ReadMark = v.InferOutput<typeof mark>;
export type Frontier = v.InferOutput<typeof frontier>;
export type FrontierIntent = v.InferOutput<typeof intent>;
export type FrontierResult =
  | { kind: 'ready'; value: Frontier }
  | { kind: 'confirmed' | 'conflict' | 'denied' | 'unavailable' | 'uncertain' };

export function validateUnread(inputValue: unknown) {
  return v.parse(input, inputValue);
}

export async function requestUnread(
  data: ReturnType<typeof validateUnread>,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<FrontierResult> {
  const session = await discussionReaderSession(request, env, data.viewerId);
  if (session.kind !== 'ready') return { kind: session.kind };
  const { authorization } = session;
  const endpoint = client.threads({ id: data.threadId })['read-frontier'];
  const fetch = { cache: 'no-store', redirect: 'manual', signal: request.signal } as const;
  try {
    if (data.intent) {
      const { key, ...body } = data.intent;
      const result = await endpoint.put(body, {
        fetch,
        headers: { authorization, 'idempotency-key': JSON.stringify(key) },
      });
      if (result.status === 204 && !result.error) return { kind: 'confirmed' };
      if (result.status === 409) return { kind: 'conflict' };
      if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
      if (result.status === 408) return { kind: 'uncertain' };
      return { kind: result.status >= 400 && result.status < 500 ? 'unavailable' : 'uncertain' };
    }
    const result = await endpoint.get({ fetch, headers: { authorization } });
    if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
    if (result.status !== 200 || result.error) return { kind: 'unavailable' };
    const checked = v.safeParse(frontier, result.data);
    return checked.success ? { kind: 'ready', value: checked.output } : { kind: 'unavailable' };
  } catch (error) {
    if (isPlatformClosedError(error)) return { kind: 'denied' };
    return { kind: data.intent ? 'uncertain' : 'unavailable' };
  }
}
