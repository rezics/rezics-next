import { useSyncExternalStore } from 'react';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { DocumentSnapshot } from '@rezics/document';
import type { TemplateDefinition } from '@rezics/document/templates';
import type {
  TemplateArchive,
  TemplateCapabilities,
  TemplateCommand,
  TemplateDetail,
  TemplateKind,
  TemplateList,
  TemplateQuery,
  TemplateResult,
  TemplateSelection,
} from '@rezics/document/template-library';
import { getLocale, isLocale } from '../paraglide/runtime.js';
import { browserSessionOwner, cachedBrowserSession } from '../reader/lifetime/index';

type Reader = { locale: string; expectedReader: string | null };
type Read = Reader &
  (
    | { request: 'list'; query: TemplateQuery }
    | { request: 'detail' | 'archive'; selection: TemplateSelection }
    | { request: 'capabilities'; brief: boolean }
  );
type Change = Reader & { command: TemplateCommand; key: string };
type Preview = { definition: TemplateDefinition; inputs?: Record<string, unknown> };
type PreviewResult = { kind: TemplateKind; inputSchema: unknown; body?: DocumentSnapshot };
type Reply = { status: number; data: unknown; code?: string };

export class TemplateError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super('Template request failed (' + status + ')');
  }
}

function checkReader<T extends Reader>(data: T) {
  if (
    !data ||
    !isLocale(data.locale) ||
    (data.expectedReader !== null &&
      (typeof data.expectedReader !== 'string' || !data.expectedReader || data.expectedReader.length > 128))
  )
    throw new Error('Invalid template reader');
  return data;
}

async function clientFor({ locale, expectedReader }: Reader) {
  setResponseHeader('cache-control', 'private, no-store');
  const { kernelClient, prepareSession, viewerCredential } = await import('../kernel/client');
  // The route proxy also exposes a callable "then". Keep it out of promise resolution.
  if (expectedReader === null) return { client: kernelClient(locale) };
  const { env } = await import('cloudflare:workers');
  const { sessionSubject } = await import('../session/request');
  const request = getRequest();
  await prepareSession(request, env);
  const credential = viewerCredential(request);
  if (!credential || sessionSubject(request) !== expectedReader) return null;
  return { client: kernelClient(locale, credential) };
}

function reply(result: { status: number; data: unknown; error?: unknown }): Reply {
  const error = result.error;
  const problem = error && typeof error === 'object' && 'value' in error ? error.value : undefined;
  const code = problem && typeof problem === 'object' && 'code' in problem ? problem.code : null;
  return {
    status: result.status,
    data: result.status === 200 ? result.data : null,
    ...(typeof code === 'string' ? { code } : {}),
  };
}

const read = createServerFn({ method: 'GET', strict: false })
  .validator((input: Read) => {
    checkReader(input);
    if (
      (input.request === 'detail' || input.request === 'archive') &&
      (typeof input.selection?.id !== 'string' ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(input.selection.id))
    )
      throw new Error('Invalid template address');
    if (!['list', 'detail', 'archive', 'capabilities'].includes(input.request))
      throw new Error('Invalid template request');
    return input;
  })
  .handler(async ({ data }): Promise<Reply> => {
    const client = (await clientFor(data))?.client;
    if (!client) return { status: 401, data: null };
    const fetch = { signal: getRequest().signal, cache: 'no-store' as const };
    switch (data.request) {
      case 'capabilities':
        return reply(await client.templates.capabilities.get({ query: data.brief ? { brief: '1' } : {}, fetch }));
      case 'list':
        return reply(await client.templates.get({ query: data.query, fetch }));
      case 'archive': {
        const { id, revision } = data.selection;
        return reply(
          await client.templates({ id }).archive.get({ query: revision === undefined ? {} : { revision }, fetch }),
        );
      }
      case 'detail': {
        const { id, ...query } = data.selection;
        return reply(await client.templates({ id }).get({ query, fetch }));
      }
    }
  });

const change = createServerFn({ method: 'POST', strict: false })
  .validator((input: Change) => {
    checkReader(input);
    if (
      !input.expectedReader ||
      typeof input.key !== 'string' ||
      !/^[A-Za-z0-9._:-]{1,255}$/.test(input.key) ||
      !input.command
    )
      throw new Error('Invalid template change');
    return input;
  })
  .handler(async ({ data }): Promise<Reply> => {
    const client = (await clientFor(data))?.client;
    if (!client) return { status: 401, data: null };
    const headers = { 'idempotency-key': JSON.stringify(data.key) };
    return reply(
      await client.templates.post(data.command as Parameters<typeof client.templates.post>[0], {
        headers,
        fetch: { signal: getRequest().signal },
      }),
    );
  });

// Validation is stateless. No session, request metadata or private library is passed to the engine.
const preview = createServerFn({ method: 'POST', strict: false })
  .validator((input: Preview & { locale: string }) => {
    if (!input?.definition || !isLocale(input.locale)) throw new Error('Invalid template preview');
    return input;
  })
  .handler(async ({ data }): Promise<Reply> => {
    const { locale, ...request } = data;
    const { client } = (await clientFor({ locale, expectedReader: null }))!;
    return reply(
      await client.templates.$preview.post(request as Parameters<typeof client.templates.$preview.post>[0], {
        fetch: { signal: getRequest().signal },
      }),
    );
  });

function reader() {
  const owner = browserSessionOwner.getSnapshot();
  const session = owner.client ? cachedBrowserSession(owner.client) : null;
  const signedIn = session?.state === 'signed-in' ? session : null;
  const identity = { locale: getLocale(), expectedReader: signedIn?.subject ?? null };
  return { owner, identity, csrfToken: signedIn?.csrfToken };
}

function unpack<T>(response: Reply, from?: ReturnType<typeof reader>): T {
  if (from) {
    const current = reader();
    if (
      from.owner !== current.owner ||
      from.identity.expectedReader !== current.identity.expectedReader ||
      from.identity.locale !== current.identity.locale
    )
      throw new TemplateError(401);
  }
  if (response.status !== 200 || !response.data) throw new TemplateError(response.status, response.code);
  return response.data as T;
}

export async function listTemplates(query: TemplateQuery = {}, signal?: AbortSignal): Promise<TemplateList> {
  const from = reader();
  return unpack(
    await read({ data: { request: 'list', ...from.identity, query }, ...(signal ? { signal } : {}) }),
    from,
  );
}
export async function readTemplate(selection: TemplateSelection, signal?: AbortSignal): Promise<TemplateDetail> {
  const from = reader();
  return unpack(
    await read({ data: { request: 'detail', ...from.identity, selection }, ...(signal ? { signal } : {}) }),
    from,
  );
}
export async function archiveTemplate(selection: TemplateSelection, signal?: AbortSignal): Promise<TemplateArchive> {
  const from = reader();
  if (!from.identity.expectedReader) throw new TemplateError(401);
  return unpack(
    await read({ data: { request: 'archive', ...from.identity, selection }, ...(signal ? { signal } : {}) }),
    from,
  );
}
export async function writeTemplate(
  command: TemplateCommand,
  key: string = crypto.randomUUID(),
  signal?: AbortSignal,
): Promise<TemplateResult> {
  const from = reader();
  if (!from.identity.expectedReader || !from.csrfToken) throw new TemplateError(401);
  return unpack(
    await change({
      data: { ...from.identity, key, command },
      headers: { 'X-CSRF-Token': from.csrfToken },
      ...(signal ? { signal } : {}),
    }),
    from,
  );
}
export async function previewTemplate(
  definition: TemplateDefinition,
  inputs?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<PreviewResult> {
  return unpack(
    await preview({
      data: { locale: getLocale(), definition, ...(inputs ? { inputs } : {}) },
      ...(signal ? { signal } : {}),
    }),
  );
}
export async function templateCapabilities(signal?: AbortSignal, brief = false): Promise<TemplateCapabilities> {
  return unpack(
    await read({
      data: { locale: getLocale(), expectedReader: null, request: 'capabilities', brief },
      ...(signal ? { signal } : {}),
    }),
  );
}

// Shell and detached editor mounts share one public status request, with no definition or user data.
type Mode = TemplateCapabilities['mode'];
let mode: Mode = 'off';
let inFlight = false;
let checkedAt = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();
async function refresh() {
  if (inFlight || document.hidden || Date.now() - checkedAt < 15000) return;
  inFlight = true;
  let next: Mode = 'off';
  try {
    next = (await templateCapabilities(undefined, true)).mode;
  } catch {
    /* An unavailable module has no entry point. */
  } finally {
    checkedAt = Date.now();
    inFlight = false;
  }
  if (next === mode) return;
  mode = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    timer = setInterval(refresh, 60_000);
    void refresh();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    }
  };
}
export function useTemplateMode(): Mode {
  return useSyncExternalStore(
    subscribe,
    () => mode,
    (): Mode => 'off',
  );
}
