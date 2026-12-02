import type { KernelClient } from '@rezics/client';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { SessionEnv } from '../session/client';
import { csrfTokenMatches } from '../session/csrf';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';
import { messagingId, type Message, type Page } from './model';
import type { MessagingDeliveryPage } from './realtime';

type DeliveryRead = { after: string | null; wait: boolean };
type Result<T> = { kind: 'ready'; data: T } | { kind: 'closed' | 'denied' | 'invalid' | 'unavailable' };
type NativeResult<T> = { status: number; data: T | null; error: { value: unknown } | null };
type FetchOptions = { fetch: { signal: AbortSignal } };
type DeliveryRoutes = {
  changes: {
    get(
      options: FetchOptions & { query: { after?: string; wait: 'true' | 'false' } },
    ): Promise<NativeResult<MessagingDeliveryPage>>;
  };
  notificationPreference: {
    put(body: { enabled: boolean }, options: FetchOptions): Promise<NativeResult<{ enabled: boolean }>>;
  };
};

/** Use the mounted delivery contract while the whole-Kernel declarations are being refreshed. */
function deliveryRoutes(client: KernelClient): DeliveryRoutes {
  return (client as unknown as { messaging: DeliveryRoutes }).messaging;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Messaging delivery input');
  return value as Record<string, unknown>;
}

function subjectOf(envelope: Record<string, unknown>): string {
  const { subject } = envelope;
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 256)
    throw new Error('Invalid Messaging delivery subject');
  return subject;
}

function readInput(value: unknown) {
  const envelope = record(value);
  const { after, wait } = envelope;
  if (
    (after !== null && (typeof after !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(after))) ||
    typeof wait !== 'boolean'
  )
    throw new Error('Invalid Messaging delivery cursor');
  return { subject: subjectOf(envelope), after, wait };
}

function preferenceInput(value: unknown) {
  const envelope = record(value);
  if (typeof envelope.enabled !== 'boolean') throw new Error('Invalid Messaging notification preference');
  return { subject: subjectOf(envelope), enabled: envelope.enabled };
}

function recoveryInput(value: unknown) {
  const envelope = record(value);
  const conversationId = messagingId(envelope.conversationId);
  const after = messagingId(envelope.after);
  if (!conversationId || !after) throw new Error('Invalid Messaging recovery anchor');
  return { subject: subjectOf(envelope), conversationId, after };
}

function result<T>(native: NativeResult<T>): Result<T> {
  if (!native.error && native.data !== null) return { kind: 'ready', data: native.data };
  if (native.status === 401 || isPlatformClosedProblem(native.status, native.error?.value)) return { kind: 'closed' };
  if (native.status === 403 || native.status === 404) return { kind: 'denied' };
  if (native.status === 400 || native.status === 422) return { kind: 'invalid' };
  return { kind: 'unavailable' };
}

const withMessagingSession = createServerOnlyFn(
  async <T>(
    expected: string,
    run: (client: KernelClient, signal: AbortSignal) => Promise<Result<T>>,
  ): Promise<Result<T>> => {
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } = await import('../session/request');
    const { kernelClient } = await import('../kernel/client');
    const { readWithin } = await import('../kernel/read-deadline');
    const { MediaProblem } = await import('../media/kernel');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return { kind: 'closed' };
      const authorization = viewerCredential(request);
      if (
        sessionSubject(request) !== expected ||
        !authorization ||
        !csrfTokenMatches(requestCsrfToken(request) ?? undefined, request.headers.get('X-CSRF-Token'))
      )
        return { kind: 'closed' };
      return await readWithin((signal) => run(kernelClient(undefined, authorization), signal), request.signal, 5_000);
    } catch (error) {
      if (isPlatformClosedError(error) || (error instanceof MediaProblem && error.problem.status === 403))
        return { kind: 'closed' };
      return { kind: 'unavailable' };
    }
  },
);

const readChanges = createServerFn({ method: 'GET' })
  .validator(readInput)
  .handler(({ data }): Promise<Result<MessagingDeliveryPage>> =>
    withMessagingSession(data.subject, async (client, signal) =>
      result(
        await deliveryRoutes(client).changes.get({
          query: {
            ...(data.after === null ? {} : { after: data.after }),
            wait: data.wait ? 'true' : 'false',
          },
          fetch: { signal },
        }),
      ),
    ),
  );

const writePreference = createServerFn({ method: 'POST' })
  .validator(preferenceInput)
  .handler(({ data }) =>
    withMessagingSession(data.subject, async (client, signal) =>
      result(await deliveryRoutes(client).notificationPreference.put({ enabled: data.enabled }, { fetch: { signal } })),
    ),
  );

const readRecoveryHistory = createServerFn({ method: 'GET' })
  .validator(recoveryInput)
  .handler(({ data }): Promise<Result<Page<Message>>> =>
    withMessagingSession(data.subject, async (client, signal) => {
      const native = result(
        await client.messaging.conversations({ conversationId: data.conversationId }).messages.get({
          query: { after: data.after },
          fetch: { signal },
        }),
      );
      return native.kind === 'ready'
        ? { kind: 'ready', data: { items: native.data.items, next: native.data.nextCursor } }
        : native;
    }),
  );

export function browserMessagingDeliveryPort(subject: string, csrfToken: string) {
  const headers = { 'X-CSRF-Token': csrfToken };
  return {
    read(input: DeliveryRead, signal: AbortSignal) {
      return readChanges({ data: { subject, ...input }, headers, signal });
    },
    setNotificationPreference(enabled: boolean, signal: AbortSignal) {
      return writePreference({ data: { subject, enabled }, headers, signal });
    },
    recoverHistory(conversationId: string, after: string, signal: AbortSignal) {
      return readRecoveryHistory({ data: { subject, conversationId, after }, headers, signal });
    },
  };
}
