import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { checkInSubjectId } from './address';

export type CheckInScope = { kind: 'global' } | { kind: 'space'; spaceId: string };
type CheckIn = { day: string; checkedIn: boolean };
type CheckInXp = {
  progress: { version: 1; totalXp: number; level: number; nextLevelXp: number | null };
  task: { id: 'catalogue_adoption' | 'space_publication'; completed: boolean };
};
type ReadFailure = { kind: 'denied' | 'unavailable' };
export type CheckInRead = ({ kind: 'ready'; xp: CheckInXp | null; xpUnavailable: boolean } & CheckIn) | ReadFailure;
export type CheckInAction = { kind: 'check-in' } | { kind: 'claim'; subjectId: string };
export type CheckInResult = { kind: 'complete' | 'ineligible' } | ReadFailure;
export type CheckInSpaces =
  | { kind: 'ready'; spaces: { id: string; name: string }[]; next: string | null }
  | { kind: 'restart' }
  | ReadFailure;

const readDeadline = 2_000;
const writeDeadline = 5_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  if (scope.kind === 'space' && typeof scope.spaceId === 'string' && uuid.test(scope.spaceId))
    return { subject, scope: { kind: 'space', spaceId: scope.spaceId } };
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

async function scopeClient(credential: string, scope: CheckInScope) {
  const { kernelClient } = await import('../../kernel/client');
  const { checkIn } = kernelClient(undefined, credential);
  return scope.kind === 'global' ? checkIn.global : checkIn.spaces({ spaceId: scope.spaceId });
}

function failure(status: number): ReadFailure {
  return { kind: status === 401 || status === 403 || status === 404 ? 'denied' : 'unavailable' };
}

export const readCheckIn = createServerFn({ method: 'GET' })
  .validator(parseViewer)
  .handler(async ({ data }): Promise<CheckInRead> => {
    try {
      const reader = await authorize(data.subject);
      if (!reader) return { kind: 'denied' };
      const scope = await scopeClient(reader.credential, data.scope);
      // Each read has its own bounded outcome so a failed XP check cannot hide attendance.
      const xpRead = readWithin((signal) => scope.xp.get({ fetch: { signal } }), reader.signal, readDeadline).catch(
        () => null,
      );
      const base = await readWithin((signal) => scope.get({ fetch: { signal } }), reader.signal, readDeadline);
      if (base.error || !base.data) return failure(base.status);
      const xp = await xpRead;
      return {
        kind: 'ready',
        ...base.data,
        xp: !xp || xp.error || !xp.data ? null : xp.data,
        xpUnavailable: xp === null || ((xp.error != null || !xp.data) && failure(xp.status).kind === 'unavailable'),
      };
    } catch {
      return { kind: 'unavailable' };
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
      const scope = await scopeClient(writer.credential, data.scope);
      return await readWithin(
        async (signal) => {
          const fetch = { signal };
          const result =
            data.action.kind === 'check-in'
              ? await scope.post({ kind: 'check-in' }, { fetch })
              : await scope.xp.post({ subjectId: data.action.subjectId }, { fetch });
          if (!result.error && result.data) return { kind: 'complete' };
          return result.status === 422 ? { kind: 'ineligible' } : failure(result.status);
        },
        writer.signal,
        writeDeadline,
      );
    } catch {
      return { kind: 'unavailable' };
    }
  });

export const readCheckInSpaces = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const { subject, cursor } = fields(value);
    if (typeof subject !== 'string' || !subject || subject.length > 256) throw new Error('Invalid check-in viewer');
    if (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 4096)) {
      throw new Error('Invalid Space cursor');
    }
    return { subject, cursor };
  })
  .handler(async ({ data }): Promise<CheckInSpaces> => {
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
      const spaces = new Map<string, { id: string; name: string }>();
      for (const item of page.data.items) {
        const id = item.current.spaceId;
        if (!spaces.has(id)) spaces.set(id, { id, name: item.name });
      }
      return { kind: 'ready', spaces: [...spaces.values()], next: page.data.next };
    } catch {
      return { kind: 'unavailable' };
    }
  });
