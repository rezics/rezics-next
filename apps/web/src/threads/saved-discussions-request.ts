import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

export type SavedDiscussion = {
  threadId: string;
  title: string | null;
  kind: 'discussion' | 'review';
  position: { state: 'saved'; postId: string } | { state: 'restart' };
};

type PageRequest = { viewerId: string; cursor?: string };
type PageResult =
  | { state: 'ready'; items: SavedDiscussion[]; next: string | null }
  | { state: 'denied' | 'expired' | 'unavailable' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(value);
}

function validCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function validateSavedDiscussions(input: PageRequest): PageRequest {
  if (
    !isRecord(input) ||
    !validId(input.viewerId) ||
    (input.cursor !== undefined && !validCursor(input.cursor)) ||
    Object.keys(input).some((key) => key !== 'viewerId' && key !== 'cursor')
  )
    throw new TypeError('Invalid saved discussions request');
  return input;
}

function projectDiscussion(value: unknown): SavedDiscussion {
  if (!isRecord(value) || Object.keys(value).length !== 4) throw new TypeError('Invalid saved discussion');
  const { threadId, title, kind, position } = value;
  if (
    !validId(threadId) ||
    (title !== null && (typeof title !== 'string' || title.length > 1024)) ||
    (kind !== 'discussion' && kind !== 'review') ||
    !isRecord(position)
  )
    throw new TypeError('Invalid saved discussion');
  if (position.state === 'restart' && Object.keys(position).length === 1)
    return { threadId, title, kind, position: { state: 'restart' } };
  if (position.state === 'saved' && validId(position.postId) && Object.keys(position).length === 2)
    return { threadId, title, kind, position: { state: 'saved', postId: position.postId } };
  throw new TypeError('Invalid saved position');
}

export async function requestSavedDiscussions(
  input: PageRequest,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<PageResult> {
  const { signal } = request;
  if (signal.aborted) return { state: 'unavailable' };
  if (await prepareSession(request, env)) return { state: 'denied' };
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== input.viewerId) return { state: 'denied' };

  try {
    signal.throwIfAborted();
    const result = await client.me['thread-reading-positions'].get({
      query: input.cursor === undefined ? {} : { cursor: input.cursor },
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', signal },
    });
    signal.throwIfAborted();
    if ([401, 403, 404].includes(result.status)) return { state: 'denied' };
    if (result.error) {
      const problem = result.error.value;
      if (result.status === 400 && isRecord(problem) && problem.code === 'invalid_cursor') return { state: 'expired' };
      return { state: 'unavailable' };
    }
    const page = result.data;
    if (
      result.status !== 200 ||
      !isRecord(page) ||
      Object.keys(page).length !== 2 ||
      !Array.isArray(page.items) ||
      page.items.length > 8 ||
      (page.next !== null && (!validCursor(page.next) || page.next === input.cursor))
    )
      return { state: 'unavailable' };
    const items = page.items.map(projectDiscussion);
    if (new Set(items.map((item) => item.threadId)).size !== items.length) return { state: 'unavailable' };
    return { state: 'ready', items, next: page.next };
  } catch {
    return { state: 'unavailable' };
  }
}
