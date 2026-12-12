import { createServerFn } from '@tanstack/react-start';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  isAtlasDefinition,
  isAtlasReference,
  type AtlasCommand,
  type AtlasDetail,
  type AtlasList,
  type AtlasQuery,
  type AtlasResult,
  type AtlasSelection,
} from '@rezics/document/atlas';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { browserSessionOwner, cachedBrowserSession } from '../reader/lifetime/index';
import { gallerySearch } from './address';
export { atlasListHref, atlasNewHref, atlasHref } from './address';

export type AtlasReaderIdentity = { locale: string; expectedReader: string | null };
type Detail = AtlasSelection & { before?: number; published?: boolean };
type Lookup = { request: 'list'; query: AtlasQuery } | { request: 'detail'; selection: Detail };
type Change = { command: AtlasCommand; key: string };
export type AtlasResponse = { status: number; data: unknown };
export type Remote<T> = {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  data: T | null;
  retry: () => void;
};
function reply(r: { data: unknown; status: number }): AtlasResponse {
  return { status: r.status, data: r.status === 200 ? r.data : null };
}
const read = createServerFn({ method: 'GET', strict: false })
  .validator((input: AtlasReaderIdentity & Lookup) => {
    if (input?.request === 'list' && input.query && typeof input.query === 'object') {
      const query = gallerySearch(input.query);
      if (!('invalid' in query)) return { ...input, query };
    }
    if (input?.request === 'detail' && input.selection) {
      const { id, revision, before, published } = input.selection;
      if (
        isAtlasReference({ id, ...(revision !== undefined ? { revision } : {}) }) &&
        (before === undefined || (Number.isSafeInteger(before) && before > 0 && before <= 2147483647)) &&
        (published === undefined || typeof published === 'boolean')
      )
        return input;
    }
    throw new Error('Invalid atlas lookup');
  })
  .handler(async ({ data }): Promise<AtlasResponse> => {
    const { atlasClient } = await import('./session.server');
    const access = await atlasClient(data);
    if (!access) return { status: 401, data: null };
    const { client, signal } = access;
    const fetch = { signal, cache: 'no-store' as const };
    if (data.request === 'list') return reply(await client.atlases.get({ query: data.query, fetch }));
    const { id, revision, before, published } = data.selection;
    const query = {
      ...(revision ? { revision } : {}),
      ...(before ? { before } : {}),
      ...(published ? { published: '1' as const } : {}),
    };
    return reply(await client.atlases({ id }).get({ query, fetch }));
  });

const change = createServerFn({ method: 'POST', strict: false })
  .validator((input: AtlasReaderIdentity & Change) => {
    if (!input?.expectedReader || !input.command || typeof input.key !== 'string' || !/^[a-f0-9-]{36}$/.test(input.key))
      throw new Error('Invalid Atlas change');
    return input;
  })
  .handler(async ({ data }): Promise<AtlasResponse> => {
    const { atlasClient } = await import('./session.server');
    const access = await atlasClient(data);
    if (!access) return { status: 401, data: null };
    const { client, signal } = access;
    return reply(
      await client.atlases.post(data.command as Parameters<typeof client.atlases.post>[0], {
        headers: { 'idempotency-key': JSON.stringify(data.key) },
        fetch: { signal },
      }),
    );
  });

function atlasSession(owner: ReturnType<typeof browserSessionOwner.getSnapshot>, mounted: boolean) {
  const session = owner.client ? cachedBrowserSession(owner.client) : null;
  const signed = session?.state === 'signed-in' ? session : null;
  const reader = signed?.subject ?? null;
  const locale = getLocale();
  return {
    reader,
    identity: JSON.stringify([owner.revision, reader, locale]),
    csrf: signed?.csrfToken,
    who: { locale, expectedReader: reader },
    ready: mounted && session?.state !== 'unknown',
  };
}
export function currentAtlasSession() {
  return atlasSession(browserSessionOwner.getSnapshot(), typeof window !== 'undefined');
}
const mounted = () => true;
const hydrating = () => false;
export function useAtlasSession() {
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const active = useSyncExternalStore(browserSessionOwner.subscribe, mounted, hydrating);
  const { reader, identity, csrf, ready } = atlasSession(owner, active);
  return { reader, identity, writable: !!reader && !!csrf, ready };
}

/** A new viewer or resource retires the old result in render, before a new read can start. */
export function useAtlasRemote<T, Q>(
  query: Q | null,
  fetch: (q: Q, who: AtlasReaderIdentity, signal: AbortSignal) => Promise<AtlasResponse>,
): Remote<T> {
  const session = useAtlasSession();
  const [nonce, bump] = useState(0);
  const retry = useCallback(() => bump((n) => n + 1), []);
  const wire = query === null ? null : JSON.stringify(query);
  const key = JSON.stringify([session.identity, wire, nonce]);
  const [result, set] = useState<{ key: string; value: Omit<Remote<T>, 'retry'> } | null>(null);
  const active = session.ready && wire !== null;
  if (result && result.key !== key) set(null);
  useEffect(() => {
    if (!active || wire === null) {
      set(null);
      return;
    }
    const owner = currentAtlasSession();
    if (owner.identity !== session.identity) return;
    const controller = new AbortController();
    const commit = (value: Omit<Remote<T>, 'retry'>) => {
      if (!controller.signal.aborted && owner.identity === currentAtlasSession().identity) set({ key, value });
    };
    void fetch(JSON.parse(wire) as Q, owner.who, controller.signal)
      .then(({ data, status }) => {
        if (status === 200 && data) commit({ status: 'ready', data: data as T });
        else commit({ status: [401, 403, 404, 410].includes(status) ? 'unavailable' : 'error', data: null });
      })
      .catch(() => commit({ status: 'error', data: null }));
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) retry();
    };
    window.addEventListener('pageshow', restore);
    return () => {
      controller.abort();
      window.removeEventListener('pageshow', restore);
    };
  }, [key, wire, active, session.identity, fetch, retry]);
  if (!active || result?.key !== key) return { status: wire === null ? 'idle' : 'loading', data: null, retry };
  return { ...result.value, retry };
}
const fetchList = (query: AtlasQuery, who: AtlasReaderIdentity, signal: AbortSignal) =>
  read({ data: { request: 'list', query, ...who }, signal });
async function fetchAtlas(selection: Detail, who: AtlasReaderIdentity, signal: AbortSignal) {
  const result = await read({ data: { request: 'detail', selection, ...who }, signal });
  const d = result.data as AtlasDetail | null;
  if (
    result.status === 200 &&
    (!d ||
      d.id !== selection.id ||
      (selection.revision !== undefined && d.revision !== selection.revision) ||
      !isAtlasDefinition(d.definition))
  )
    return { status: 502, data: null };
  return result;
}
export function useAtlasList(query: AtlasQuery | null) {
  return useAtlasRemote<AtlasList, AtlasQuery>(query, fetchList);
}
export function useAtlasDetail(selection: Detail | null) {
  return useAtlasRemote<AtlasDetail, Detail>(selection, fetchAtlas);
}

function commandError(status: number) {
  if (status === 409) return m.atlas_core_conflict();
  if ([401, 403, 404, 410].includes(status)) return m.atlas_core_denied();
  if ([400, 413, 422].includes(status)) return m.atlas_core_invalid();
  return m.atlas_core_failed();
}
export function useAtlasCommand() {
  const { identity } = useAtlasSession();
  const [state, set] = useState({ identity, busy: false, error: null as string | null });
  const last = useRef<{ fingerprint: string; key: string } | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
      last.current = null;
    },
    [identity],
  );
  const submit = useCallback(
    async (command: AtlasCommand): Promise<AtlasResult | null> => {
      const from = currentAtlasSession();
      if (active.current || from.identity !== identity) return null;
      if (!from.reader || !from.csrf) {
        set({ identity, busy: false, error: commandError(401) });
        return null;
      }
      const fingerprint = JSON.stringify([identity, command]);
      const key = last.current?.fingerprint === fingerprint ? last.current.key : crypto.randomUUID();
      last.current = { fingerprint, key };
      const attempt = new AbortController();
      active.current = attempt;
      set({ identity, busy: true, error: null });
      try {
        const response = await change({
          data: { ...from.who, command, key },
          headers: { 'X-CSRF-Token': from.csrf },
          signal: attempt.signal,
        });
        if (attempt.signal.aborted || identity !== currentAtlasSession().identity) return null;
        if (response.status === 200 && response.data) {
          last.current = null;
          set({ identity, busy: false, error: null });
          return response.data as AtlasResult;
        }
        set({ identity, busy: false, error: commandError(response.status) });
      } catch {
        if (!attempt.signal.aborted && identity === currentAtlasSession().identity)
          set({ identity, busy: false, error: commandError(503) });
      } finally {
        if (active.current === attempt) active.current = null;
      }
      return null;
    },
    [identity],
  );
  return {
    submit,
    busy: state.identity === identity && state.busy,
    error: state.identity === identity ? state.error : null,
  };
}
