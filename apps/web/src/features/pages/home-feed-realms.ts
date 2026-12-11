import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { locales } from '../../paraglide/runtime.js';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../kernel/platform-closed';

type NativeRealm = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['realms']>['get']>>['data']>['realm'];
export type HomeRealm = Pick<NativeRealm, 'realmId' | 'title' | 'address' | 'headRevisionId'>;
export type HomeRealmRequest = { address: string; realmId?: never } | { realmId: string; address?: never };
export type HomeRealmResult =
  | { status: 'ready'; realm: HomeRealm }
  | { status: 'invalid' | 'unavailable' | 'not_found' | 'denied' | 'auth' | 'closed'; realmId?: string };
export type HomeRealmReader = (input: HomeRealmRequest, signal: AbortSignal) => Promise<HomeRealmResult>;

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
  const options = {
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
      const resolved = await client.realmAddresses({ address: input.address }).get(options);
      if (resolved.status !== 200 || resolved.error || !resolved.data)
        return failure(resolved.status, resolved.error?.value);
      realmId = homeFeedId(resolved.data.realmId);
      if (!realmId) return { status: 'unavailable' };
    }
    if (signal?.aborted) return { status: 'unavailable', ...(realmId ? { realmId } : {}) };
    const result = await client.realms({ realmId }).get(options);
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
      },
    };
  } catch (error) {
    // A failed point read still invalidates a selection identified by address resolution.
    return { status: isPlatformClosedError(error) ? 'closed' : 'unavailable', ...(realmId ? { realmId } : {}) };
  }
}

/** Accept a changed address or Realm head as a different selection observation. */
export function homeRealmGeneration(realm: HomeRealm): string {
  return JSON.stringify([realm.realmId, realm.headRevisionId, realm.address]);
}

type Snapshot = {
  status: HomeRealmResult['status'] | 'idle' | 'loading';
  selected?: HomeRealm | undefined;
  candidate?: HomeRealm | undefined;
  available: boolean;
  changed: boolean;
};
/** One reviewed result and one selection. All lookup/point work belongs to a cancellable local generation. */
export function createHomeRealmSelection(
  read: HomeRealmReader,
  onSelection: (realm: HomeRealm | undefined, available: boolean) => void,
) {
  let snapshot: Snapshot = { status: 'idle', available: true, changed: false };
  let generation = 0;
  let pending: AbortController | undefined;
  let attempted: HomeRealmRequest | undefined;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const retire = () => {
    generation++;
    pending?.abort();
    pending = undefined;
  };
  const load = async (input: HomeRealmRequest) => {
    retire();
    attempted = input;
    const current = generation;
    const controller = new AbortController();
    pending = controller;
    const refreshing = input.realmId !== undefined && snapshot.selected?.realmId === input.realmId;
    snapshot = { ...snapshot, candidate: undefined, status: 'loading', ...(refreshing ? { available: false } : {}) };
    if (refreshing) onSelection(snapshot.selected, false);
    emit();
    let result: HomeRealmResult;
    try {
      result = await read(input, controller.signal);
    } catch {
      result = { status: 'unavailable' };
    }
    if (generation !== current) return;
    pending = undefined;
    const observedSelected =
      snapshot.selected &&
      (result.status === 'ready'
        ? result.realm.realmId === snapshot.selected.realmId
        : result.realmId === snapshot.selected.realmId);
    if (refreshing || observedSelected) {
      if (result.status === 'ready') {
        const changed = homeRealmGeneration(snapshot.selected!) !== homeRealmGeneration(result.realm);
        snapshot = { status: 'ready', selected: result.realm, available: true, changed };
      } else snapshot = { ...snapshot, status: result.status, available: false };
      onSelection(snapshot.selected, snapshot.available);
    } else
      snapshot = {
        ...snapshot,
        status: result.status,
        candidate: result.status === 'ready' ? result.realm : undefined,
      };
    emit();
  };
  return {
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async restore(realmId?: string): Promise<HomeRealmResult | undefined> {
      retire();
      attempted = realmId ? { realmId } : undefined;
      if (!realmId) {
        snapshot = { status: 'idle', available: true, changed: false };
        emit();
        return;
      }
      const current = generation;
      const controller = new AbortController();
      pending = controller;
      snapshot = { status: 'loading', available: false, changed: false };
      emit();
      let result: HomeRealmResult;
      try {
        result = await read({ realmId }, controller.signal);
      } catch {
        result = { status: 'unavailable', realmId };
      }
      if (generation !== current || controller.signal.aborted) return;
      if (result.status === 'ready' && result.realm.realmId !== realmId) result = { status: 'unavailable', realmId };
      pending = undefined;
      snapshot =
        result.status === 'ready'
          ? { status: 'ready', selected: result.realm, available: true, changed: false }
          : { status: result.status, available: false, changed: false };
      emit();
      return result;
    },
    retire: () => {
      retire();
      snapshot = {
        ...snapshot,
        candidate: undefined,
        status: snapshot.selected && !snapshot.available ? 'unavailable' : 'idle',
      };
      emit();
    },
    lookup: (value: string, origin: string) => {
      let address: string;
      try {
        address = homeRealmAddress(value, origin);
      } catch {
        retire();
        attempted = undefined;
        snapshot = { ...snapshot, candidate: undefined, status: 'invalid' };
        emit();
        return;
      }
      return load({ address });
    },
    select: () => {
      if (!snapshot.candidate || snapshot.status !== 'ready') return;
      retire();
      snapshot = { status: 'ready', selected: snapshot.candidate, available: true, changed: false };
      onSelection(snapshot.selected, true);
      emit();
    },
    refresh: () => (snapshot.selected ? load({ realmId: snapshot.selected.realmId }) : undefined),
    retry: () => (attempted ? load(attempted) : undefined),
    clear: () => {
      retire();
      attempted = undefined;
      snapshot = { status: 'idle', available: true, changed: false };
      onSelection(undefined, true);
      emit();
    },
  };
}
