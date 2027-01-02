import type { PageQuery, PageReceipt, PageResultFor } from '@rezics/blog';
import { type KernelFailure, isPlatformClosedError } from '@rezics/client';
import { blogClient, BlogClientError, type BlogClient } from '@rezics/client/blog';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { kernelClient, type SessionEnv } from '../../kernel/client';
import { directKernelFetch } from '../../kernel/direct-fetch';
import { readWithin } from '../../kernel/read-deadline';
import { routedIdSchema } from '../../kernel/routed-id';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { prepareReaderSession, requestCsrfToken } from '../../session/request';
import { csrfTokenMatches } from '../../session/csrf';

const reader = v.pipe(v.string(), v.nonEmpty(), v.maxLength(128));
const locale = v.picklist(locales);
const readInput = v.strictObject({ locale, subject: v.nullable(reader), query: v.record(v.string(), v.string()) });
const writeInput = v.strictObject({
  locale,
  subject: reader,
  key: v.pipe(v.string(), v.regex(/^[\x20-\x7e]{1,255}$/)),
  action: v.union([
    v.strictObject({ command: v.string() }),
    v.strictObject({ pageId: routedIdSchema(), following: v.boolean(), subscribed: v.boolean() }),
  ]),
});

function refused(status: number) {
  return new BlogClientError({ kind: 'http', status, retryAfter: null });
}

async function authorizedClient(request: Request, locale: Locale, subject: string) {
  const { env } = await import('cloudflare:workers');
  const access = await prepareReaderSession(request, env as Partial<SessionEnv>, subject);
  if (access.kind !== 'ready') throw refused(access.kind === 'denied' ? 403 : 503);
  // A different session for the same account cannot inherit this tab's pending work.
  if (!csrfTokenMatches(requestCsrfToken(request) ?? undefined, request.headers.get('x-csrf-token')))
    throw refused(403);
  return blogClient(kernelClient(locale, access.authorization, directKernelFetch));
}

// Keep the recursive document in the SDK's JSON wire format. Only decoded Kernel failures cross the boundary.
async function respond(call: () => Promise<unknown>) {
  setResponseHeader('cache-control', 'private, no-store');
  try {
    return { ok: true, json: JSON.stringify(await call()) } as const;
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    const failure: KernelFailure =
      error instanceof BlogClientError ? error.failure : { kind: 'transport', status: null, retryAfter: null };
    return { ok: false, json: JSON.stringify(failure) } as const;
  }
}

const readPage = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof readInput>) => v.parse(readInput, input))
  .handler(({ data }) =>
    respond(async () => {
      const { PageQuerySchema } = await import('@rezics/blog');
      const { Value } = await import('typebox/value');
      const { subject, locale, query } = data;
      if (!Value.Check(PageQuerySchema, query)) throw refused(400);
      const request = getRequest();
      if (!subject && !['page', 'entries', 'entry', 'comments'].includes(query.op)) throw refused(401);
      const api = subject
        ? await authorizedClient(request, locale, subject)
        : blogClient(kernelClient(locale, undefined, directKernelFetch));
      return readWithin((signal) => api.read(query, signal), request.signal, 10_000);
    }),
  );

const changePage = createServerFn({ method: 'POST' })
  .validator((input: v.InferInput<typeof writeInput>) => v.parse(writeInput, input))
  .handler(({ data }) =>
    respond(async () => {
      const request = getRequest();
      const api = await authorizedClient(request, data.locale, data.subject);
      const { action, subject, key } = data;
      if (!('command' in action))
        return api.setFollow(subject, action.pageId, action.following, action.subscribed, key, request.signal);
      const { PageCommandSchema } = await import('@rezics/blog');
      const { Value } = await import('typebox/value');
      let command: unknown;
      try {
        command = JSON.parse(action.command);
      } catch {
        throw refused(400);
      }
      if (!Value.Check(PageCommandSchema, command)) throw refused(400);
      return api.change(subject, command, key, request.signal);
    }),
  );

function unpack<T>(result: Awaited<ReturnType<typeof respond>>): T {
  if (!result.ok) throw new BlogClientError(JSON.parse(result.json) as KernelFailure);
  return JSON.parse(result.json) as T;
}

/** Capture the mounted observation, never its bearer. Retire pending results along with their reader. */
export function websiteBlogClient(
  locale: Locale,
  subject: string | null,
  current: () => boolean,
  csrf: () => string | null,
): BlogClient {
  function headers(): Record<string, string> {
    if (!current()) throw refused(403);
    if (!subject) return {};
    const token = csrf();
    if (!token) throw refused(403);
    return { 'X-CSRF-Token': token };
  }
  async function write(
    accountId: string,
    action: v.InferInput<typeof writeInput>['action'],
    key: string,
    signal?: AbortSignal,
  ) {
    if (!subject || accountId !== subject) throw refused(403);
    const result = await changePage({
      data: { locale, subject, action, key },
      headers: headers(),
      ...(signal ? { signal } : {}),
    });
    signal?.throwIfAborted();
    if (!current()) throw refused(403);
    return unpack<PageReceipt>(result);
  }
  return {
    async read<Q extends PageQuery>(query: Q, signal?: AbortSignal): Promise<PageResultFor<Q['op']>> {
      const result = await readPage({
        data: { locale, subject, query: { ...query } },
        headers: headers(),
        ...(signal ? { signal } : {}),
      });
      signal?.throwIfAborted();
      if (!current()) throw refused(403);
      return unpack<PageResultFor<Q['op']>>(result);
    },
    async change(accountId, command, key, signal) {
      return write(accountId, { command: JSON.stringify(command) }, key, signal);
    },
    setFollow(accountId, pageId, following, subscribed, key, signal) {
      return write(accountId, { pageId, following, subscribed }, key, signal);
    },
  };
}
