import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { readSessionIdentity } from '../session/state';
import {
  watchPagesPerFile,
  type AccountExportRequest,
  type AccountExportResult,
  type ExportCategory,
  type WatchContinuation,
} from './account-export';
import { createServerSettingsAmbient } from './adapters/ambient';
import { settingsMediaFailure, settingsThreadHref } from './adapters/content';
import { createEditableProfileSource } from './editable-profile-source';
import { withManagedReadDeadline } from './managed-read-deadline';
import { exportPreferenceValues } from './preferences';
import { watchPageLimit } from './watch-controller';
import { readWatchInventoryNative, type ManagedWatch, type WatchKind } from './watch-native';

async function exportWatchKind(
  client: KernelClient,
  accountId: string,
  kind: WatchKind,
  start: string | null,
  signal: AbortSignal,
) {
  const watches: Pick<ManagedWatch, 'subscriptionId' | 'createdAt' | 'target'>[] = [];
  const seen = new Set<string>();
  const visited = new Set<string>();
  let cursor = start;
  for (let page = 0; page < watchPagesPerFile; page++) {
    signal.throwIfAborted();
    if (cursor) visited.add(cursor);
    const result = await readWatchInventoryNative(
      client,
      accountId,
      { kind, limit: watchPageLimit, cursor },
      settingsThreadHref,
      signal,
      settingsMediaFailure,
    );
    if (result.kind !== 'page') return { state: result.kind } as const;
    if (result.page.viewer.accountId !== accountId) return { state: 'denied' } as const;
    cursor = result.page.next;
    if (cursor !== null && visited.has(cursor)) return { state: 'invalid_cursor' } as const;
    for (const { subscriptionId, createdAt, target } of result.page.watches) {
      if (seen.has(subscriptionId)) return { state: 'unavailable' } as const;
      seen.add(subscriptionId);
      watches.push({ subscriptionId, createdAt, target });
    }
    if (cursor === null) break;
  }
  return { state: 'ready', data: { items: watches, truncated: cursor !== null }, cursor } as const;
}

async function exportWatches(
  client: KernelClient,
  accountId: string,
  continuation: WatchContinuation | undefined,
  signal: AbortSignal,
) {
  const read = (kind: WatchKind) =>
    continuation?.[kind] === null
      ? undefined
      : exportWatchKind(client, accountId, kind, continuation?.[kind] ?? null, signal);
  const [thread, publication] = await Promise.all([read('thread'), read('publication')]);
  if (thread?.state === 'denied' || publication?.state === 'denied') return { state: 'denied' } as const;
  if (thread?.state === 'invalid_cursor' || publication?.state === 'invalid_cursor')
    return { state: 'invalid_cursor' } as const;
  if (!thread && !publication) return undefined;
  if (thread && thread.state !== 'ready') return undefined;
  if (publication && publication.state !== 'ready') return undefined;

  const part = continuation?.part ?? 1;
  const next =
    thread?.cursor || publication?.cursor
      ? { part: part + 1, thread: thread?.cursor ?? null, publication: publication?.cursor ?? null }
      : null;
  if (next && !Number.isSafeInteger(next.part)) return undefined;
  return { state: 'ready', part, data: { thread: thread?.data, publication: publication?.data }, next } as const;
}

export async function loadAccountExport(
  request: Request,
  env: Partial<SessionEnv>,
  { accountId, categories, continuation }: AccountExportRequest,
  createClient: (authorization: string) => KernelClient,
): Promise<AccountExportResult> {
  if (request.method !== 'POST' || request.headers.has('authorization')) return { state: 'denied' };
  const ambient = createServerSettingsAmbient();
  try {
    return await withManagedReadDeadline<AccountExportResult>(
      async (signal) => {
        await prepareSession(request, env);
        const authorization = viewerCredential(request);
        const token = requestCsrfToken(request);
        if (!authorization || !token || sessionSubject(request) !== accountId) return { state: 'denied' };
        signal.throwIfAborted();
        const client = createClient(authorization);
        function selected<T>(category: ExportCategory, read: () => Promise<T>) {
          return categories.includes(category) ? read().catch(() => undefined) : undefined;
        }
        const [profile, preferences, watches] = await Promise.all([
          selected('profile', async () => {
            const { profile } = await createEditableProfileSource(client).read(authorization, accountId, signal);
            return profile.kind === 'actor' ? profile : undefined;
          }),
          selected('preferences', async () => {
            const result = await client.accounts({ accountId }).preferences.get({
              headers: { authorization, 'cache-control': 'no-store' },
              fetch: { signal, cache: 'no-store', redirect: 'manual' },
            });
            return result.status === 200 && !result.error ? exportPreferenceValues(result.data) : undefined;
          }),
          selected('watches', () => exportWatches(client, accountId, continuation, signal)),
        ]);
        signal.throwIfAborted();
        // Bypass the per-request identity memo after paging. A revoked or replaced session gets no file.
        const current = await readSessionIdentity(new Request(request.url, { headers: request.headers }), env);
        if (current.state !== 'signed-in' || current.subject !== accountId || current.csrfToken !== token)
          return { state: 'denied' };
        if (watches && watches.state !== 'ready') return watches;
        const data = { profile, preferences, watches: watches?.data };
        const unavailable = categories.filter((category) => !data[category]);
        if (unavailable.length) return { state: 'unavailable', categories: unavailable };
        const json = JSON.stringify({
          format: 'rezics-account',
          version: 1,
          accountId,
          exportedAt: new Date(ambient.now()).toISOString(),
          privacy: 'private',
          fullExport: false,
          categories,
          part: watches?.part,
          data,
        });
        return { state: 'ready', accountId, json, next: watches?.next ?? null };
      },
      request.signal,
      ambient.timer,
    );
  } catch (error) {
    if (settingsMediaFailure(error)?.status === 403) return { state: 'denied' };
    return { state: 'unavailable', categories };
  }
}
