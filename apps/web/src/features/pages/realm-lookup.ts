import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { locales } from '../../paraglide/runtime.js';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../kernel/platform-closed';

type NativeRealm = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['realms']>['get']>>['data']>['realm'];
export type HomeRealm = Pick<NativeRealm, 'realmId' | 'title' | 'address' | 'headRevisionId'> & {
  introduction?: string;
};
export type HomeRealmRequest = { address: string; realmId?: never } | { realmId: string; address?: never };
export type HomeRealmResult =
  | { status: 'ready'; realm: HomeRealm }
  | { status: 'invalid' | 'unavailable' | 'not_found' | 'denied' | 'auth' | 'closed'; realmId?: string };
export type HomeRealmReader = (input: HomeRealmRequest, signal: AbortSignal) => Promise<HomeRealmResult>;

/** Community summaries are plain text. Keep the discovery limit even for a full Realm point or membership. */
export function realmIntroduction(summary: unknown): { introduction?: string } {
  if (typeof summary !== 'string' || summary.length > 8192) return {};
  const text = summary.replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, ' ').trim();
  return text ? { introduction: Array.from(text).slice(0, 160).join('') } : {};
}

export function homeFeedId(value: unknown): string | undefined {
  if (value === undefined) return;
  return v.parse(v.pipe(v.string(), v.uuid()), value);
}

/** URL admission only. Native address admission and normalization remain with realmAddresses. */
export function homeRealmAddress(value: string, origin: string): string {
  if (!value || value.length > 2048 || value !== value.trim()) throw new Error('Invalid Realm address');
  if (!value.includes('/') && !value.includes(':') && !/[?#\\]/u.test(value)) return value;
  if (value.includes('\\')) throw new Error('Invalid Realm URL');
  // Check the raw path before URL normalizes dot segments.
  const supplied = /^(?:https?:\/\/[^/?#]+)?(\/[^?#]+)$/iu.exec(value)?.[1];
  const match = supplied
    ? /^\/(?:(?<locale>[a-z-]+)\/)?realms\/by-address\/(?<address>[^/]+)$/iu.exec(supplied)?.groups
    : undefined;
  if (!match?.address || (match.locale && !locales.some((locale) => locale === match.locale)))
    throw new Error('Invalid Realm URL');
  const url = new URL(value, origin);
  if (url.origin !== new URL(origin).origin || url.username || url.password || url.search || url.hash)
    throw new Error('Invalid Realm URL');
  const address = decodeURIComponent(match.address);
  if (!address || /[/\\?#:]/u.test(address)) throw new Error('Invalid Realm address');
  return address;
}

/** <=1 exact resolution +1 point; refresh is exactly one point. Does not hydrate the Realm home or memberships. */
export async function readHomeRealm(
  client: KernelClient,
  input: HomeRealmRequest,
  authorization?: string,
  signal?: AbortSignal,
  options?: { introduction: true },
): Promise<HomeRealmResult> {
  let realmId = input.realmId;
  if (realmId !== undefined) {
    try {
      homeFeedId(realmId);
    } catch {
      return { status: 'invalid' };
    }
  }
  if (signal?.aborted) return { status: 'unavailable', ...(realmId ? { realmId } : {}) };
  const transport = {
    ...(authorization ? { headers: { authorization } } : {}),
    fetch: { cache: 'no-store' as const, redirect: 'manual' as const, ...(signal ? { signal } : {}) },
  };
  const failure = (status: number, body: unknown): HomeRealmResult => ({
    ...(realmId ? { realmId } : {}),
    status: isPlatformClosedProblem(status, body)
      ? 'closed'
      : status === 401
        ? 'auth'
        : status === 403
          ? 'denied'
          : status === 400 || status === 422
            ? 'invalid'
            : status === 404
              ? 'not_found'
              : 'unavailable',
  });
  try {
    if (realmId === undefined) {
      if (typeof input.address !== 'string') return { status: 'invalid' };
      const resolved = await client.realmAddresses({ address: input.address }).get(transport);
      if (resolved.status !== 200 || resolved.error || !resolved.data)
        return failure(resolved.status, resolved.error?.value);
      realmId = homeFeedId(resolved.data.realmId);
      if (!realmId) return { status: 'unavailable' };
    }
    if (signal?.aborted) return { status: 'unavailable', ...(realmId ? { realmId } : {}) };
    const result = await client.realms({ realmId }).get(transport);
    if (result.status !== 200 || result.error || !result.data) return failure(result.status, result.error?.value);
    const realm = result.data.realm;
    if (
      (input.address !== undefined && realm.address !== input.address.toLowerCase()) ||
      realm.realmId !== realmId ||
      realm.state !== 'active' ||
      !homeFeedId(realm.headRevisionId) ||
      !homeFeedId(realm.realmId) ||
      typeof realm.title !== 'string' ||
      (realm.address !== null && typeof realm.address !== 'string')
    )
      return { status: 'unavailable', realmId };
    return {
      status: 'ready',
      realm: {
        realmId: realm.realmId,
        title: realm.title,
        address: realm.address,
        headRevisionId: realm.headRevisionId,
        ...(options?.introduction ? realmIntroduction(realm.summary) : {}),
      },
    };
  } catch (error) {
    // A failed point read still invalidates a selection identified by address resolution.
    return { status: isPlatformClosedError(error) ? 'closed' : 'unavailable', ...(realmId ? { realmId } : {}) };
  }
}
