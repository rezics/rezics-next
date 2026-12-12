import { isPlatformClosedError, type KernelClient } from '@rezics/client';
import type { SessionEnv } from '../session/client';
import { discussionReaderSession } from './discussion-reader-session';

export type DiscussionPosition = { state: 'none' | 'restart' } | { state: 'saved'; postId: string };
export type PositionIntent = Readonly<{ postId: string | null; idempotencyKey: string }>;
export type PositionRequest = Readonly<{ threadId: string; viewerId: string; intent?: PositionIntent }>;
export type PositionResult =
  | { kind: 'ready'; position: DiscussionPosition }
  | { kind: 'confirmed' | 'denied' | 'unavailable' | 'uncertain' };

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function isId(value: unknown): value is string {
  return typeof value === 'string' && id.test(value);
}

export function validatePositionRequest(input: unknown): PositionRequest {
  if (!input || typeof input !== 'object' || !('threadId' in input) || !('viewerId' in input))
    throw new Error('Invalid reading position request');
  if (!isId(input.threadId) || !isId(input.viewerId)) throw new Error('Invalid reading position target');
  const target = { threadId: input.threadId, viewerId: input.viewerId };
  if (!('intent' in input)) return target;
  const command = input.intent;
  if (
    !command ||
    typeof command !== 'object' ||
    !('postId' in command) ||
    (command.postId !== null && !isId(command.postId)) ||
    !('idempotencyKey' in command) ||
    !isId(command.idempotencyKey)
  )
    throw new Error('Invalid reading position command');
  return { ...target, intent: { postId: command.postId, idempotencyKey: command.idempotencyKey } };
}

export async function requestDiscussionPosition(
  input: PositionRequest,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<PositionResult> {
  const session = await discussionReaderSession(request, env, input.viewerId);
  if (session.kind !== 'ready') return { kind: session.kind };
  const { authorization } = session;

  const target = client.threads({ id: input.threadId })['reading-position'];
  const fetch = { cache: 'no-store', redirect: 'manual', signal: request.signal } as const;
  try {
    if (input.intent) {
      const headers = { authorization, 'idempotency-key': JSON.stringify(input.intent.idempotencyKey) };
      const result = await target.put({ postId: input.intent.postId }, { fetch, headers });
      if (result.status === 204 && !result.error) return { kind: 'confirmed' };
      if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
      if (result.status === 408) return { kind: 'uncertain' };
      if (result.status >= 400 && result.status < 500) return { kind: 'unavailable' };
      return { kind: 'uncertain' };
    }
    const result = await target.get({ fetch, headers: { authorization } });
    if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
    const data = result.data;
    if (result.status !== 200 || result.error || !data) return { kind: 'unavailable' };
    if (data.state === 'none' || data.state === 'restart') return { kind: 'ready', position: { state: data.state } };
    if (data.state === 'saved' && isId(data.postId))
      return { kind: 'ready', position: { state: 'saved', postId: data.postId } };
    return { kind: 'unavailable' };
  } catch (error) {
    if (isPlatformClosedError(error)) return { kind: 'denied' };
    return { kind: input.intent ? 'uncertain' : 'unavailable' };
  }
}
