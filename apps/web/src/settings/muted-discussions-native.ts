import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { settingsThreadHref } from './adapters/content';
import { isPlatformClosedError } from './ports/vocabulary';

export const mutedDiscussionId = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u));
export const mutedDiscussionCursor = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096)));
const pageSize = 20;
const nativePage = v.strictObject({
  viewer: v.strictObject({ accountId: mutedDiscussionId }),
  items: v.pipe(
    v.array(
      v.strictObject({
        id: mutedDiscussionId,
        target: v.variant('state', [
          v.strictObject({ state: v.literal('withheld') }),
          v.strictObject({
            state: v.literal('available'),
            threadId: mutedDiscussionId,
            title: v.nullable(v.pipe(v.string(), v.maxLength(512))),
          }),
        ]),
      }),
    ),
    v.maxLength(pageSize),
  ),
  next: mutedDiscussionCursor,
});

export type MutedDiscussionsPage = Readonly<{
  accountId: string;
  items: readonly Readonly<{ id: string; target: Readonly<{ title: string; href: string }> | null }>[];
  next: string | null;
}>;
export type MutedDiscussionsRead =
  | { kind: 'page'; page: MutedDiscussionsPage }
  | { kind: 'denied' | 'invalid-cursor' | 'unavailable' };
export type ClearMutedDiscussion = 'cleared' | 'denied' | 'unavailable';

export interface MutedDiscussionsIO {
  read(accountId: string, cursor: string | null, signal: AbortSignal): Promise<MutedDiscussionsRead>;
  clear(accountId: string, muteId: string, csrfToken: string, signal: AbortSignal): Promise<ClearMutedDiscussion>;
}

function denied(status: number) {
  return status === 401 || status === 403 || status === 404;
}

export function decodeMutedDiscussionsPage(
  value: unknown,
  accountId: string,
  cursor: string | null,
): MutedDiscussionsRead {
  const checked = v.safeParse(nativePage, value);
  if (!checked.success || checked.output.viewer.accountId !== accountId) return { kind: 'unavailable' };
  const { items, next } = checked.output;
  if ((next !== null && next === cursor) || new Set(items.map(({ id }) => id)).size !== items.length)
    return { kind: 'unavailable' };
  return {
    kind: 'page',
    page: {
      accountId,
      items: items.map(({ id, target }) => ({
        id,
        target:
          target.state === 'withheld'
            ? null
            : {
                title: target.title ?? m.threads_untitled(),
                href: settingsThreadHref(getLocale(), { id: target.threadId, title: target.title }),
              },
      })),
      next,
    },
  };
}

export async function readNativeMutedDiscussions(
  client: Pick<KernelClient, 'accounts'>,
  accountId: string,
  cursor: string | null,
  signal: AbortSignal,
): Promise<MutedDiscussionsRead> {
  try {
    const result = await client.accounts({ accountId })['notification-mutes'].get({
      query: { limit: pageSize, ...(cursor === null ? {} : { cursor }) },
      fetch: { cache: 'no-store', redirect: 'manual', signal },
    });
    if (denied(result.status)) return { kind: 'denied' };
    const problem: unknown = result.error?.value;
    if (
      result.status === 400 &&
      problem &&
      typeof problem === 'object' &&
      'code' in problem &&
      problem.code === 'invalid_cursor'
    )
      return { kind: 'invalid-cursor' };
    if (result.status !== 200 || result.error) return { kind: 'unavailable' };
    return decodeMutedDiscussionsPage(result.data, accountId, cursor);
  } catch (error) {
    return { kind: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
  }
}

export async function clearNativeMutedDiscussion(
  client: Pick<KernelClient, 'accounts'>,
  accountId: string,
  muteId: string,
  signal: AbortSignal,
): Promise<ClearMutedDiscussion> {
  try {
    const result = await client
      .accounts({ accountId })
      ['notification-mutes'].$clear.post({ muteId }, { fetch: { cache: 'no-store', redirect: 'manual', signal } });
    if (result.status === 204 && !result.error) return 'cleared';
    if (denied(result.status)) return 'denied';
  } catch (error) {
    if (isPlatformClosedError(error)) return 'denied';
    // A transport failure cannot establish whether the choice was cleared.
  }
  return 'unavailable';
}
