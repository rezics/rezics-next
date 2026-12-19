import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { readSessionState } from '../session/state';
import {
  watchPageLimit,
  type AccountExportRequest,
  type AccountExportResult,
  type ExportCategory,
} from './account-export';
import { createServerSettingsAmbient } from './adapters/ambient';
import { settingsThreadHref } from './adapters/content';
import { createEditableProfileSource } from './editable-profile-source';
import { withManagedReadDeadline } from './managed-read-deadline';
import { exportPreferenceValues } from './preferences';
import { readWatchInventoryNative, type ManagedWatch, type WatchKind } from './watch-native';

async function exportWatches(client: KernelClient, accountId: string, kind: WatchKind, signal: AbortSignal) {
  const watches: Pick<ManagedWatch, 'subscriptionId' | 'createdAt' | 'target'>[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < watchPageLimit; page++) {
    signal.throwIfAborted();
    const result = await readWatchInventoryNative(
      client,
      accountId,
      { kind, limit: 20, cursor },
      settingsThreadHref,
      signal,
    );
    if (result.kind !== 'page' || result.page.viewer.accountId !== accountId) return undefined;
    for (const { subscriptionId, createdAt, target } of result.page.watches) {
      if (seen.has(subscriptionId)) return undefined;
      seen.add(subscriptionId);
      watches.push({ subscriptionId, createdAt, target });
    }
    cursor = result.page.next;
    if (!cursor) break;
  }
  return { items: watches, truncated: cursor !== null };
}

export async function loadAccountExport(
  request: Request,
  env: Partial<SessionEnv>,
  { accountId, categories }: AccountExportRequest,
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
              fetch: { signal, cache: 'no-store', redirect: 'error' },
            });
            return result.error ? undefined : exportPreferenceValues(result.data);
          }),
          selected('watches', async () => {
            const [thread, publication] = await Promise.all([
              exportWatches(client, accountId, 'thread', signal),
              exportWatches(client, accountId, 'publication', signal),
            ]);
            return thread && publication ? { thread, publication } : undefined;
          }),
        ]);
        signal.throwIfAborted();
        // Bypass the per-request identity memo after paging. A revoked or replaced session gets no file.
        const current = await readSessionState(new Request(request.url, { headers: request.headers }), env);
        if (current.state !== 'signed-in' || current.subject !== accountId || current.csrfToken !== token)
          return { state: 'denied' };
        const data = { profile, preferences, watches };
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
          data,
        });
        const limited = !!watches && (watches.thread.truncated || watches.publication.truncated);
        return { state: 'ready', accountId, json, limited };
      },
      request.signal,
      ambient.timer,
    );
  } catch {
    return { state: 'unavailable', categories };
  }
}
