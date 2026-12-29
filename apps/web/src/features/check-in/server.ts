import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { checkInRealmId, checkInSubjectId } from './scope-address';

export type CheckInScope = { kind: 'global' } | { kind: 'realm'; realmId: string };
type CheckIn = { day: string; checkedIn: boolean };
type CheckInXp = {
  progress: { version: 1; totalXp: number; level: number; nextLevelXp: number | null };
  task: { id: 'catalogue_adoption' | 'realm_publication'; completed: boolean };
};
type ReadFailure = { kind: 'denied' | 'unavailable' };
export type CheckInRead = ({ kind: 'ready'; xp: CheckInXp | null; xpUnavailable: boolean } & CheckIn) | ReadFailure;
export type CheckInXpActivity = { day: string; xpDelta: number } & (
  | { kind: 'award' }
  | { kind: 'correction'; reason: 'source_withdrawn' | 'eligibility_corrected' }
);
export type CheckInXpHistory = { kind: 'ready'; rows: CheckInXpActivity[] } | ReadFailure;
export type CheckInAction = { kind: 'check-in' } | { kind: 'claim'; subjectId: string };
export type CheckInResult = { kind: 'complete' | 'ineligible' } | ReadFailure;
type CheckInRealm = { id: string; name: string; summary?: string };
export type CheckInRealmRead = { kind: 'ready'; realm: CheckInRealm } | ReadFailure;
export type CheckInRealms =
  | { kind: 'ready'; realms: CheckInRealm[]; next: string | null }
  | { kind: 'restart' }
  | ReadFailure;

const readDeadline = 2_000;
const writeDeadline = 5_000;

// Compare only the excerpt the picker can show, from the same projection as the name.
function realmChoice(id: string, name: string, description: string): CheckInRealm {
  const text = description?.trim().replace(/\s+/gu, ' ');
  if (!text) return { id, name };
  const units = Array.from(text);
  return { id, name, summary: units.length > 80 ? units.slice(0, 80).join('') + '…' : text };
}

function fields(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid check-in request');
  return value as Record<string, unknown>;
}

function parseViewer(value: unknown): { subject: string; scope: CheckInScope } {
  const input = fields(value);
  const { subject } = input;
  const scope = fields(input.scope);
  if (typeof subject !== 'string' || !subject || subject.length > 256) throw new Error('Invalid check-in viewer');
  if (scope.kind === 'global') return { subject, scope: { kind: 'global' } };
  const realmId = checkInRealmId(scope.realmId);
  if (scope.kind === 'realm' && realmId) return { subject, scope: { kind: 'realm', realmId } };
  throw new Error('Invalid check-in scope');
}

async function authorize(expected: string, write = false) {
  setResponseHeader('cache-control', 'private, no-store');
  setResponseHeader('x-robots-tag', 'noindex, nofollow');
  const request = getRequest();
  const { env } = await import('cloudflare:workers');
  const { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } = await import('../../session/request');
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  if (sessionSubject(request) !== expected) return null;
  if (write) {
    const csrf = requestCsrfToken(request);
    if (!csrf || request.headers.get('X-CSRF-Token') !== csrf) return null;
  }
  const credential = viewerCredential(request);
  return credential ? { credential, signal: request.signal } : null;
}

// Nested Eden routes are callable proxies. Keep selection synchronous so await cannot invoke their then property.
function scopeClient({ checkIn }: KernelClient, scope: CheckInScope) {
  return scope.kind === 'global' ? checkIn.global : checkIn.realms({ realmId: scope.realmId });
}

function failure(status: number): ReadFailure {
  return { kind: status === 401 || status === 403 || status === 404 ? 'denied' : 'unavailable' };
}

function requestFailure(error: unknown): ReadFailure {
  return { kind: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
}

export async function readCheckInMembership(
  client: KernelClient,
  realmId: string,
  signal: AbortSignal,
): Promise<CheckInRealmRead> {
  try {
    const result = await readWithin(
      (fetchSignal) =>
        client.realms({ realmId }).presentation.get({ fetch: { signal: fetchSignal, cache: 'no-store' } }),
      signal,
      readDeadline,
    );
    if (result.error || !result.data) return failure(result.status);
    const { community } = result.data;
    if (community.realmId !== realmId || community.join.membership !== 'member') return { kind: 'denied' };
    return { kind: 'ready', realm: realmChoice(realmId, community.name, community.description) };
  } catch (error) {
    return requestFailure(error);
  }
}

export async function readCheckInScope(
  client: KernelClient,
  scope: CheckInScope,
  signal: AbortSignal,
): Promise<CheckInRead> {
  if (scope.kind === 'realm') {
    const membership = await readCheckInMembership(client, scope.realmId, signal);
    if (membership.kind !== 'ready') return membership;
  }
  const route = scopeClient(client, scope);
  // A failed XP read cannot hide independent attendance.
  const xpRead = readWithin(
    async (fetchSignal) => {
      if (scope.kind === 'realm') {
        const exposure = await client.platform.exposure.get({ fetch: { signal: fetchSignal, cache: 'no-store' } });
        if (exposure.error || !exposure.data) return failure(exposure.status);
        if (!exposure.data.admitted.includes('checkin_realm_xp')) return { kind: 'denied' as const };
      }
      const xp = await route.xp.get({ fetch: { signal: fetchSignal } });
      return xp.error || !xp.data ? failure(xp.status) : { kind: 'ready' as const, data: xp.data };
    },
    signal,
    readDeadline,
  ).catch(requestFailure);
  const base = await readWithin((fetchSignal) => route.get({ fetch: { signal: fetchSignal } }), signal, readDeadline);
  if (base.error || !base.data) return failure(base.status);
  const xp = await xpRead;
  return {
    kind: 'ready',
    ...base.data,
    xp: xp.kind === 'ready' ? xp.data : null,
    xpUnavailable: xp.kind === 'unavailable',
  };
}

export async function submitCheckInScope(
  client: KernelClient,
  scope: CheckInScope,
  action: CheckInAction,
  signal: AbortSignal,
): Promise<CheckInResult> {
  if (scope.kind === 'realm') {
    const membership = await readCheckInMembership(client, scope.realmId, signal);
    if (membership.kind !== 'ready') return membership;
  }
  const route = scopeClient(client, scope);
  try {
    return await readWithin(
      async (fetchSignal) => {
        const fetch = { signal: fetchSignal };
        const result =
          action.kind === 'check-in'
            ? await route.post({ kind: 'check-in' }, { fetch })
            : await route.xp.post({ subjectId: action.subjectId }, { fetch });
        if (!result.error && result.data) return { kind: 'complete' };
        return result.status === 422 ? { kind: 'ineligible' } : failure(result.status);
      },
      signal,
      writeDeadline,
    );
  } catch (error) {
    return requestFailure(error);
  }
}

export async function readCheckInScopeXpHistory(
  client: KernelClient,
  scope: CheckInScope,
  signal: AbortSignal,
): Promise<CheckInXpHistory> {
  if (scope.kind === 'realm') {
    const membership = await readCheckInMembership(client, scope.realmId, signal);
    if (membership.kind !== 'ready') return membership;
  }
  const route = scopeClient(client, scope);
  try {
    const result = await readWithin(
      (fetchSignal) => route.xp.history.get({ fetch: { signal: fetchSignal } }),
      signal,
      readDeadline,
    );
    if (result.error || !result.data) return failure(result.status);
    const rows: CheckInXpActivity[] = result.data.rows.map(({ day, xpDelta, ...activity }) =>
      activity.kind === 'correction'
        ? { day, xpDelta, kind: 'correction', reason: activity.reason }
        : { day, xpDelta, kind: 'award' },
    );
    return { kind: 'ready', rows };
  } catch (error) {
    return requestFailure(error);
  }
}

export const readCheckIn = createServerFn({ method: 'GET' })
  .validator(parseViewer)
  .handler(async ({ data }): Promise<CheckInRead> => {
    try {
      const reader = await authorize(data.subject);
      if (!reader) return { kind: 'denied' };
      const { kernelClient } = await import('../../kernel/client');
      return await readCheckInScope(kernelClient(undefined, reader.credential), data.scope, reader.signal);
    } catch (error) {
      return requestFailure(error);
    }
  });

export const readCheckInXpHistory = createServerFn({ method: 'GET' })
  .validator(parseViewer)
  .handler(async ({ data }): Promise<CheckInXpHistory> => {
    try {
      const reader = await authorize(data.subject);
      if (!reader) return { kind: 'denied' };
      const { kernelClient } = await import('../../kernel/client');
      return await readCheckInScopeXpHistory(kernelClient(undefined, reader.credential), data.scope, reader.signal);
    } catch (error) {
      return requestFailure(error);
    }
  });

export const submitCheckIn = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const input = fields(value);
    const action = fields(input.action);
    if (action.kind === 'check-in') return { ...parseViewer(input), action: { kind: 'check-in' } as const };
    const subjectId = typeof action.subjectId === 'string' && checkInSubjectId(action.subjectId);
    if (action.kind === 'claim' && subjectId) {
      return { ...parseViewer(input), action: { kind: 'claim', subjectId } as const };
    }
    throw new Error('Invalid check-in action');
  })
  .handler(async ({ data }): Promise<CheckInResult> => {
    try {
      const writer = await authorize(data.subject, true);
      if (!writer) return { kind: 'denied' };
      const { kernelClient } = await import('../../kernel/client');
      return await submitCheckInScope(
        kernelClient(undefined, writer.credential),
        data.scope,
        data.action,
        writer.signal,
      );
    } catch (error) {
      return requestFailure(error);
    }
  });

export const readCheckInRealm = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const { subject, realmId } = fields(value);
    const id = checkInRealmId(realmId);
    if (typeof subject !== 'string' || !subject || subject.length > 256 || !id)
      throw new Error('Invalid Realm check-in reader');
    return { subject, realmId: id };
  })
  .handler(async ({ data }): Promise<CheckInRealmRead> => {
    try {
      const reader = await authorize(data.subject);
      if (!reader) return { kind: 'denied' };
      const { kernelClient } = await import('../../kernel/client');
      return await readCheckInMembership(kernelClient(undefined, reader.credential), data.realmId, reader.signal);
    } catch (error) {
      return requestFailure(error);
    }
  });

export const readCheckInRealms = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const { subject, cursor } = fields(value);
    if (typeof subject !== 'string' || !subject || subject.length > 256) throw new Error('Invalid check-in viewer');
    if (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 4096)) {
      throw new Error('Invalid Realm cursor');
    }
    return { subject, cursor };
  })
  .handler(async ({ data }): Promise<CheckInRealms> => {
    try {
      const reader = await authorize(data.subject);
      if (!reader) return { kind: 'denied' };
      const { kernelClient } = await import('../../kernel/client');
      const client = kernelClient(undefined, reader.credential);
      const query = data.cursor ? { cursor: data.cursor } : {};
      const page = await readWithin(
        (signal) => client.me.realms.get({ query, fetch: { signal } }),
        reader.signal,
        readDeadline,
      );
      if (page.error || !page.data) {
        if (data.cursor && (page.status === 400 || page.status === 409)) return { kind: 'restart' };
        return failure(page.status);
      }
      const realms = new Map<string, CheckInRealm>();
      for (const item of page.data.items) {
        const id = item.realmId;
        if (!realms.has(id)) realms.set(id, realmChoice(id, item.name, item.current.description));
      }
      return { kind: 'ready', realms: [...realms.values()], next: page.data.next };
    } catch {
      return { kind: 'unavailable' };
    }
  });
