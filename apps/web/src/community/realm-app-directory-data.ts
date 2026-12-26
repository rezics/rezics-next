import { directorySelectionLimit, isDirectoryAppId, validDirectoryApp, type DirectoryApp } from '@rezics/auth-contract';
import { boundedBytes, rawJson } from '../security/bounded-body';
import { trustedAuthUrl } from '../settings/account-safety-links';

export type RealmAppQuery = { after?: string; appIds?: string[] };
export type RealmAppPage = { issuer: string; apps: DirectoryApp[]; next: string | null };

function unavailable(): never {
  throw new Error('App directory unavailable');
}

export function realmAppQuery(value: unknown): RealmAppQuery {
  if (!value || typeof value !== 'object' || Array.isArray(value)) unavailable();
  const keys = Object.keys(value);
  if (!keys.length) return {};
  if (keys.length !== 1) unavailable();
  if (keys[0] === 'after' && 'after' in value && isDirectoryAppId(value.after)) return { after: value.after };
  if (keys[0] === 'appIds' && 'appIds' in value) {
    const ids = value.appIds;
    if (
      Array.isArray(ids) &&
      ids.length <= directorySelectionLimit &&
      ids.every(isDirectoryAppId) &&
      new Set(ids).size === ids.length
    )
      return { appIds: [...ids] };
  }
  unavailable();
}

/** Never send account, Realm, membership, cookie or referrer data to the directory. */
export async function fetchRealmApps(
  input: RealmAppQuery,
  configuredIssuer: string | undefined,
  signal: AbortSignal,
  transport: (request: Request) => Promise<Response>,
): Promise<RealmAppPage> {
  const { after, appIds } = realmAppQuery(input);
  const issuer = trustedAuthUrl(configuredIssuer)?.origin;
  if (!issuer || signal.aborted) unavailable();
  if (appIds && !appIds.length) return { issuer, apps: [], next: null };
  const url = new URL('/connect/apps', issuer);
  if (after) url.searchParams.set('after', after);
  for (const id of appIds ?? []) url.searchParams.append('app_id', id);
  const response = await transport(
    new Request(url, {
      headers: { accept: 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'manual',
      cache: 'no-store',
      signal,
    }),
  );
  if (
    response.status !== 200 ||
    response.redirected ||
    response.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json'
  ) {
    await response.body?.cancel();
    unavailable();
  }
  const body = rawJson(await boundedBytes(response, 48 * 1024));
  if (
    signal.aborted ||
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).length !== 2 ||
    !('apps' in body) ||
    !('next' in body)
  )
    unavailable();
  const { apps, next } = body;
  if (!Array.isArray(apps) || apps.length > (appIds?.length ?? 20) || !apps.every(validDirectoryApp)) unavailable();
  if (next !== null && (appIds || !isDirectoryAppId(next) || next <= (after ?? ''))) unavailable();
  let previous = after ?? '';
  let index = -1;
  for (const { app_id } of apps) {
    if (appIds) {
      const current = appIds.indexOf(app_id);
      if (current <= index) unavailable();
      index = current;
    } else {
      if (app_id <= previous || (next !== null && app_id > next)) unavailable();
      previous = app_id;
    }
  }
  return { issuer, apps, next };
}
