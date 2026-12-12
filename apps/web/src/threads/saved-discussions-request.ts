import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { frontier, type Frontier } from './thread-unread-request';

type Discussion = {
  threadId: string;
  title: string | null;
  kind: 'discussion' | 'review';
};

export type SavedDiscussion = Discussion & {
  position: { state: 'saved'; postId: string } | { state: 'restart' };
};

export type TrackedDiscussion = Discussion & {
  status: Extract<Frontier, { state: 'marked' }>['next'] | { state: 'restart' };
};

type PageRequest = { viewerId: string; cursor?: string };
type PageResult<Item> =
  | { state: 'ready'; items: Item[]; next: string | null }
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

function projectHeading(value: Record<string, unknown>): Discussion {
  const { threadId, title, kind } = value;
  if (
    Object.keys(value).length !== 4 ||
    !validId(threadId) ||
    (title !== null && (typeof title !== 'string' || title.length > 1024)) ||
    (kind !== 'discussion' && kind !== 'review')
  )
    throw new TypeError('Invalid saved discussion');
  return { threadId, title, kind };
}

function projectDiscussion(value: unknown): SavedDiscussion {
  if (!isRecord(value) || !isRecord(value.position)) throw new TypeError('Invalid saved discussion');
  const heading = projectHeading(value);
  const { position } = value;
  if (position.state === 'restart' && Object.keys(position).length === 1)
    return { ...heading, position: { state: 'restart' } };
  if (position.state === 'saved' && validId(position.postId) && Object.keys(position).length === 2)
    return { ...heading, position: { state: 'saved', postId: position.postId } };
  throw new TypeError('Invalid saved position');
}

function projectTracked(value: unknown): TrackedDiscussion {
  if (!isRecord(value)) throw new TypeError('Invalid tracked discussion');
  const heading = projectHeading(value);
  const marker = v.parse(frontier, value.frontier);
  if (marker.state === 'none') throw new TypeError('Missing unread marker');
  // Only the readable destination belongs in this list. Keep the stored marker and its version on the server.
  return { ...heading, status: marker.state === 'restart' ? { state: 'restart' } : marker.next };
}

async function requestPage<Item extends Discussion>(
  input: PageRequest,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
  list: 'saved' | 'tracked',
  project: (value: unknown) => Item,
): Promise<PageResult<Item>> {
  const { signal } = request;
  if (signal.aborted) return { state: 'unavailable' };
  if (await prepareSession(request, env)) return { state: 'denied' };
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== input.viewerId) return { state: 'denied' };

  try {
    signal.throwIfAborted();
    const options = {
      query: input.cursor === undefined ? {} : { cursor: input.cursor },
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', signal } as const,
    };
    const result =
      list === 'saved'
        ? await client.me['thread-reading-positions'].get(options)
        : await client.me['thread-read-frontiers'].get(options);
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
      page.items.length > (list === 'saved' ? 8 : 4) ||
      (page.next !== null && (!validCursor(page.next) || page.next === input.cursor))
    )
      return { state: 'unavailable' };
    const items = page.items.map(project);
    if (new Set(items.map((item) => item.threadId)).size !== items.length) return { state: 'unavailable' };
    return { state: 'ready', items, next: page.next };
  } catch {
    return { state: 'unavailable' };
  }
}

export function requestSavedDiscussions(
  input: PageRequest,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
) {
  return requestPage(input, request, env, client, 'saved', projectDiscussion);
}

export function requestTrackedDiscussions(
  input: PageRequest,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
) {
  return requestPage(input, request, env, client, 'tracked', projectTracked);
}
