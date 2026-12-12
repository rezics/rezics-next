// Authored regressions; original acceptance execution is deferred to integration custody.
import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement, StrictMode, useSyncExternalStore } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import type { DirectoryWorkspace, Command } from '../src/features/contexts/model';
import type { EntityPickerProps } from '@rezics/ui/entity-picker';

const readerA = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10';
const readerB = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11';
const csrf = 'AAAAAAAAAAAAAAAAAAAAAA';
const signedIn = (subject = readerA) => ({ state: 'signed-in' as const, subject, csrfToken: csrf });
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
type Mode = 'directory' | 'create' | 'detail' | 'mutation' | 'search' | 'choice';
type Delivery = 'success' | 'failure' | 'throw';
type Gate = {
  mode: Mode;
  entered: ReturnType<typeof deferred<void>>;
  delivery: ReturnType<typeof deferred<Delivery>>;
  token?: string;
};
let nextGate: Gate | undefined;
let directoryResult: DirectoryWorkspace | undefined;
function hold(mode: Mode, token?: string) {
  const gate: Gate = { mode, entered: deferred<void>(), delivery: deferred<Delivery>(), ...(token ? { token } : {}) };
  nextGate = gate;
  return gate;
}
let serverReader = readerA;
let currentRequest: Request;
let preparing: ReturnType<typeof deferred<void>> | undefined;
const envelopes: { mode: Mode; method: string; data: unknown; headers: Headers }[] = [];
const searchNativeCalls: { headers: Record<string, string>; query: { q: string } }[] = [];
const choiceCalls: { id: string; context: string; headers: Headers; fetch: RequestInit }[] = [];
const choiceId = '018f1234-5678-7000-8000-000000000022';
let choiceResponse: 'ready' | 'denied' | 'redirect' | 'subject' | 'context' | 'unlabelled' = 'ready';
function choiceSubject({ id }: { id: string }) {
  return {
    async get({ query, headers, fetch }: { query: { context: string }; headers: HeadersInit; fetch: RequestInit }) {
      choiceCalls.push({ id, context: query.context, headers: new Headers(headers), fetch });
      return {
        status: choiceResponse === 'denied' ? 403 : choiceResponse === 'redirect' ? 308 : 200,
        data: {
          subject: {
            id: choiceResponse === 'subject' ? readerB : id,
            context: choiceResponse === 'context' ? readerB : query.context,
            type: 'test:work',
            labels: choiceResponse === 'unlabelled' ? {} : { en: 'Current title', ja: 'こころ' },
            statements: {},
          },
          related: { private: 'Do not return this field' },
        },
      };
    },
  };
}
const { contextFixture, fixtureId } = await import('../src/features/contexts/fixtures');
let fixture = contextFixture();
mock.module('cloudflare:workers', () => ({
  env: {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'website',
    WEBSITE_CLIENT_KEY: '{}',
    SITE_ORIGINS: 'https://site.test',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => {
          const waiting = preparing;
          preparing = undefined;
          if (waiting) await waiting.promise;
          return { status: 'active', subject: serverReader, accessToken: 'context-fixture', csrfToken: csrf };
        },
      }),
    },
  },
}));
mock.module('@tanstack/react-start/server', () => ({ ...start, getRequest: () => currentRequest }));
mock.module('@tanstack/react-start', () => ({
  ...start,
  createServerFn: (options: { method: string }) => {
    let validate: ((data: unknown) => unknown) | undefined;
    const chain = {
      validator(next: typeof validate) {
        validate = next;
        return chain;
      },
      handler(handler: (input: { data: unknown }) => Promise<unknown>) {
        return async (input: { data?: Record<string, unknown>; headers?: HeadersInit } = {}) => {
          const mode: Mode = input.data?.operation
            ? 'mutation'
            : input.data?.text
              ? 'search'
              : input.data?.context
                ? 'choice'
                : input.data?.id
                  ? 'detail'
                  : input.data
                    ? 'directory'
                    : 'create';
          const headers = new Headers(input.headers);
          envelopes.push({ mode, method: options.method, data: structuredClone(input.data), headers });
          headers.set('cookie', `__Host-rezics_session=${'a'.repeat(43)}`);
          headers.set('origin', 'https://site.test');
          currentRequest = new Request('https://site.test/_server/context', { method: options.method, headers });
          const gate = nextGate?.mode === mode ? nextGate : undefined;
          if (gate) nextGate = undefined;
          const result = await handler({ data: validate ? validate(input.data) : input.data });
          if (!gate) return mode === 'directory' && directoryResult ? directoryResult : result;
          gate.entered.resolve();
          const delivery = await gate.delivery.promise;
          if (delivery === 'throw') throw new Error('Late Context transport failure');
          if (delivery === 'failure')
            return mode === 'directory'
              ? { page: { kind: 'denied' }, creation: { kind: 'denied' } }
              : { kind: 'denied' };
          return gate.token && result && typeof result === 'object' ? { ...result, session: gate.token } : result;
        };
      },
    };
    return chain;
  },
}));
mock.module('../src/kernel/client', () => ({
  requestLocale: () => 'en',
  kernelClient: () =>
    new Proxy(fixture.client, {
      get(target, key, receiver) {
        if (key === 'subjects')
          return Object.assign(choiceSubject, {
            $suggest: {
              get: async (options: (typeof searchNativeCalls)[number]) => {
                searchNativeCalls.push(options);
                return {
                  status: 200,
                  data: {
                    subjects: [
                      {
                        id: fixtureId,
                        type: 'test:work',
                        labels: { en: 'Private target' },
                        facts: {},
                        summary: null,
                      },
                    ],
                    as_of: '2026-01-01T00:00:00.000Z',
                  },
                  error: null,
                };
              },
            },
          });
        return Reflect.get(target, key, receiver);
      },
    }),
}));
mock.module('../src/subject/definitions', () => ({
  readRelease: async () => ({ types: { 'test:work': { labels: { en: 'Work' } } } }),
}));
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/my/contexts' });
const globals = {
  window,
  scrollTo: window.scrollTo.bind(window),
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLSelectElement: window.HTMLSelectElement,
  Element: window.Element,
  Node: window.Node,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { createRoot } = await import('react-dom/client');
const { ContextSession } = await import('../src/features/contexts/session');
const actions = await import('../src/features/contexts/actions');
const { sessionQuery } = await import('../src/session/query');
const { m } = await import('../src/paraglide/messages.js');
const { getLocale } = await import('../src/paraglide/runtime.js');
const o = { locale: 'en' as const };
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
async function until(predicate: () => boolean) {
  for (let turn = 0; turn < 80; turn++) {
    if (predicate()) return;
    await flush();
  }
  throw new Error('Context condition did not settle');
}
function button(host: HTMLElement, text: string) {
  const found = [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === text);
  if (!found) throw new Error(`Missing button: ${text}`);
  return found;
}
function retained(node: Element, event: string): (input: unknown) => void {
  const key = Object.keys(node).find((key) => key.startsWith('__reactProps'));
  if (!key) throw new Error('Missing React event props');
  return (node as unknown as Record<string, Record<string, (input: unknown) => void>>)[key]![event]!;
}
function pickerProps(host: HTMLElement): EntityPickerProps {
  const node = host.querySelector('[data-slot="entity-picker"]')!;
  const key = Object.keys(node).find((key) => key.startsWith('__reactFiber'))!;
  type Fiber = { memoizedProps?: Partial<EntityPickerProps>; return?: Fiber };
  let fiber = (node as unknown as Record<string, Fiber>)[key];
  while (fiber && typeof fiber.memoizedProps?.search !== 'function') fiber = fiber.return;
  if (!fiber?.memoizedProps?.search) throw new Error('Missing production Context target callback');
  return fiber.memoizedProps as EntityPickerProps;
}
async function mount(mode: Exclude<Mode, 'mutation' | 'search' | 'choice'>, strict = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, signedIn());
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const props =
    mode === 'detail'
      ? { mode, id: fixtureId }
      : mode === 'directory'
        ? { mode, input: { deleted: false, limit: 20 } }
        : { mode };
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(strict ? StrictMode : 'div', null, createElement(ContextSession, props)),
      ),
    ),
  );
  return {
    client,
    host: host as unknown as HTMLElement,
    dispose: async () => {
      await act(async () => root.unmount());
      client.clear();
      host.remove();
    },
  };
}
function replace(client: QueryClient, kind: 'same' | 'aba' | 'error' | 'remove') {
  if (kind === 'error')
    client
      .getQueryCache()
      .find({ queryKey: sessionQuery.queryKey })!
      .setState({ status: 'error', error: new Error('session failed') });
  else if (kind === 'remove') client.removeQueries({ queryKey: sessionQuery.queryKey });
  else {
    if (kind === 'aba') client.setQueryData(sessionQuery.queryKey, signedIn(readerB));
    client.setQueryData(sessionQuery.queryKey, signedIn());
  }
}
afterAll(async () => {
  mock.restore();
  await window.happyDOM.abort();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('original prepared Context reader must match before any native directory, creation, detail, target search or mutation I/O', async () => {
  for (const mode of ['directory', 'create', 'detail', 'mutation', 'search', 'choice'] as const) {
    fixture = contextFixture();
    serverReader = readerA;
    const waiting = deferred<void>();
    preparing = waiting;
    const headers = { 'X-Context-Reader': readerA, 'X-CSRF-Token': csrf };
    const command: Command = {
      operation: 'create',
      key: crypto.randomUUID(),
      labels: { en: 'Original private draft' },
    };
    const running =
      mode === 'directory'
        ? actions.readContextDirectory({ data: { deleted: false, limit: 20 }, headers })
        : mode === 'create'
          ? actions.readContextCreation({ headers })
          : mode === 'detail'
            ? actions.readContextWorkspace({ data: { id: fixtureId }, headers })
            : mode === 'search'
              ? actions.readContextTargets({ data: { text: 'Private', locale: 'en' }, headers })
              : mode === 'choice'
                ? actions.readContextSubjectChoice({ data: { id: choiceId, context: fixtureId, locale: 'en' }, headers })
                : actions.changeContextWorkspace({ data: command, headers });
    serverReader = readerB;
    waiting.resolve();
    const result = await running;
    expect(fixture.calls).toHaveLength(0);
    expect(searchNativeCalls).toHaveLength(0);
    expect(choiceCalls).toHaveLength(0);
    expect(JSON.stringify(result)).not.toContain('Readers');
    expect(
      mode === 'directory' ? (result as { page: { kind: string } }).page.kind : (result as { kind: string }).kind,
    ).toBe('signed-out');
  }
  serverReader = readerA;
  envelopes.length = 0;
});

test('the return read uses one exact authenticated Context, refusing other identities and withheld labels', async () => {
  const data = { id: choiceId, context: fixtureId, locale: 'ja', session: 'private-continuation' };
  const headers = { 'X-Context-Reader': readerA, 'X-CSRF-Token': csrf };
  try {
    for (const response of ['ready', 'denied', 'redirect', 'subject', 'context', 'unlabelled'] as const) {
      choiceResponse = response;
      choiceCalls.length = 0;
      const result = await actions.readContextSubjectChoice({ data, headers });
      expect(envelopes.at(-1)?.method).toBe('POST');
      expect(choiceCalls).toHaveLength(1);
      const call = choiceCalls[0]!;
      expect(call.id).toBe(choiceId);
      expect(call.context).toBe(fixtureId);
      expect(call.headers.get('authorization')).toBe('Bearer context-fixture');
      expect(call.headers.get('rezics-session-token')).toBe(data.session);
      expect(call.fetch).toMatchObject({ redirect: 'manual', cache: 'no-store' });
      expect(searchNativeCalls).toHaveLength(0);
      expect(result).toEqual(
        response === 'ready'
          ? { kind: 'ready', value: { id: choiceId, context: fixtureId, title: 'こころ', lang: 'ja', type: 'test:work' } }
          : { kind: 'unavailable' },
      );
    }
  } finally {
    choiceResponse = 'ready';
    choiceCalls.length = 0;
    envelopes.length = 0;
  }
});

test('each original directory, creation and detail read retires permanently on same-subject success and batched A-B-A, including late failure and throw', async () => {
  for (const mode of ['directory', 'create', 'detail'] as const) {
    for (const replacement of ['same', 'aba', 'error', 'remove'] as const) {
      for (const delivery of ['success', 'failure', 'throw'] as const) {
        fixture = contextFixture();
        serverReader = readerA;
        const gate = hold(mode, 'old-private-continuation');
        const mounted = await mount(mode);
        await gate.entered.promise;
        const oldKeys = mounted.client
          .getQueryCache()
          .getAll()
          .filter((query) => query.queryKey[0] === 'context-workspace')
          .map((query) => query.queryKey);
        await act(async () => replace(mounted.client, replacement));
        if (replacement === 'error' || replacement === 'remove')
          await act(async () => mounted.client.setQueryData(sessionQuery.queryKey, signedIn()));
        await until(() => envelopes.filter((call) => call.mode === mode).length >= 2);
        await until(() =>
          mounted.client
            .getQueryCache()
            .getAll()
            .some(
              (query) =>
                query.queryKey[0] === 'context-workspace' &&
                query.state.status === 'success' &&
                query.state.fetchStatus === 'idle',
            ),
        );
        const before = mounted.client
          .getQueryCache()
          .getAll()
          .filter((query) => query.queryKey[0] === 'context-workspace')
          .map((query) => [query.queryKey, query.state.data]);
        await act(async () => gate.delivery.resolve(delivery));
        await flush();
        expect(
          mounted.client
            .getQueryCache()
            .getAll()
            .filter((query) => query.queryKey[0] === 'context-workspace')
            .map((query) => [query.queryKey, query.state.data]),
        ).toEqual(before);
        for (const key of oldKeys) expect(mounted.client.getQueryData(key)).toBeUndefined();
        expect(mounted.host.textContent).not.toContain('old-private-continuation');
        expect(JSON.stringify(before.map(([key]) => key))).not.toContain('current-context-session');
        await mounted.dispose();
        envelopes.length = 0;
      }
    }
  }
});

test('retained form and reload callbacks refuse queued old work while the fresh same-subject creation remains usable', async () => {
  fixture = contextFixture();
  const mounted = await mount('create', true);
  await until(() => !button(mounted.host, m.ctxw_create({}, o)).disabled);
  const oldSubmit = retained(mounted.host.querySelector('form')!, 'onSubmit');
  const oldReload = retained(button(mounted.host, m.ctxw_reread({}, o)), 'onClick');
  const otherKey = ['context-workspace', readerA, 'unrelated-visit'];
  mounted.client.setQueryData(otherKey, { private: 'Other owned visit' });
  await act(async () => replace(mounted.client, 'same'));
  await until(() => !button(mounted.host, m.ctxw_create({}, o)).disabled);
  const before = envelopes.length;
  await act(async () => {
    oldSubmit({ preventDefault() {} });
    oldReload({});
  });
  expect(envelopes).toHaveLength(before);
  const input = mounted.host.querySelector('input')!;
  await act(async () => retained(input, 'onChange')({ target: { value: 'Fresh draft' } }));
  await act(async () => retained(mounted.host.querySelector('form')!, 'onSubmit')({ preventDefault() {} }));
  await until(() => mounted.host.textContent?.includes(m.ctxw_confirmed({}, o)) ?? false);
  expect(mounted.client.getQueryData(otherKey)).toEqual({ private: 'Other owned visit' });
  expect(envelopes.at(-1)?.headers.get('X-Context-Reader')).toBe(readerA);
  await mounted.dispose();
  envelopes.length = 0;
});

test('late creation and lifecycle settlement cannot refetch, focus or change a fresh visit, for success, denial and throw', async () => {
  for (const mode of ['create', 'detail'] as const)
    for (const replacement of ['same', 'aba'] as const)
      for (const delivery of ['success', 'failure', 'throw'] as const) {
        fixture = contextFixture();
        const mounted = await mount(mode);
        await until(() =>
          mode === 'create'
            ? !button(mounted.host, m.ctxw_create({}, o)).disabled
            : mounted.host.querySelector('h1') !== null && mounted.host.textContent?.includes('Readers') === true,
        );
        const gate = hold('mutation');
        if (mode === 'create') {
          await act(async () =>
            retained(mounted.host.querySelector('input')!, 'onChange')({ target: { value: 'Retired draft' } }),
          );
          await act(async () => retained(mounted.host.querySelector('form')!, 'onSubmit')({ preventDefault() {} }));
        } else {
          await act(async () => button(mounted.host, m.ctxw_delete({}, o)).click());
          await until(() => window.document.querySelector('[role="alertdialog"]') !== null);
          const confirm = [...window.document.querySelectorAll('button')]
            .filter((node) => node.textContent?.trim() === m.ctxw_delete({}, o))
            .at(-1)!;
          await act(async () => confirm.click());
        }
        await gate.entered.promise;
        await act(async () => replace(mounted.client, replacement));
        await until(() =>
          mounted.client
            .getQueryCache()
            .getAll()
            .some(
              (query) =>
                query.queryKey[0] === 'context-workspace' &&
                query.state.status === 'success' &&
                query.state.fetchStatus === 'idle',
            ),
        );
        const before = envelopes.length;
        const content = mounted.host.innerHTML;
        const focus = window.document.activeElement;
        await act(async () => gate.delivery.resolve(delivery));
        await flush();
        expect(envelopes).toHaveLength(before);
        expect(mounted.host.innerHTML).toBe(content);
        expect(window.document.activeElement).toBe(focus);
        await mounted.dispose();
        envelopes.length = 0;
      }
});

test('a cancelled detail read cannot overwrite the continuation used by the following read or immutable lifecycle retry', async () => {
  fixture = contextFixture('unknown');
  const mounted = await mount('detail');
  await until(() => mounted.host.textContent?.includes('Readers') ?? false);
  const gate = hold('detail', 'cancelled-read-token');
  await act(async () => button(mounted.host, m.ctxw_reread({}, o)).click());
  await gate.entered.promise;
  await act(async () =>
    mounted.client.cancelQueries({ predicate: (query) => query.queryKey[0] === 'context-workspace' }),
  );
  await act(async () => gate.delivery.resolve('success'));
  await flush();
  await act(async () => button(mounted.host, m.ctxw_reread({}, o)).click());
  await flush();
  const latest = envelopes.filter((call) => call.mode === 'detail').at(-1)!;
  expect(latest.method).toBe('POST');
  expect(latest.data).toMatchObject({ session: 'current-context-session' });
  expect(JSON.stringify(latest.data)).not.toContain('cancelled-read-token');
  await act(async () => button(mounted.host, m.ctxw_delete({}, o)).click());
  await until(() => window.document.querySelector('[role="alertdialog"]') !== null);
  await act(async () =>
    [...window.document.querySelectorAll('button')]
      .filter((node) => node.textContent?.trim() === m.ctxw_delete({}, o))
      .at(-1)!
      .click(),
  );
  await until(() => mounted.host.textContent?.includes(m.ctxw_unknown({}, o)) ?? false);
  await act(async () => button(mounted.host, m.ctxw_retry_same({}, o)).click());
  await until(() => mounted.host.textContent?.includes(m.ctxw_confirmed({}, o)) ?? false);
  const writes = envelopes.filter((call) => call.mode === 'mutation');
  expect(writes).toHaveLength(2);
  expect(writes[0]!.data).toEqual(writes[1]!.data);
  expect(writes[0]!.data).toMatchObject({ operation: 'delete', id: fixtureId, session: 'current-context-session' });
  await mounted.dispose();
  envelopes.length = 0;
});

test('a mutation queued behind cancellation refuses transport after its original admission is replaced', async () => {
  fixture = contextFixture();
  const mounted = await mount('create');
  await until(() => !button(mounted.host, m.ctxw_create({}, o)).disabled);
  await act(async () =>
    retained(mounted.host.querySelector('input')!, 'onChange')({ target: { value: 'Queued private draft' } }),
  );
  const cancelled = deferred<void>();
  const originalCancel = mounted.client.cancelQueries.bind(mounted.client);
  let queued = false;
  mounted.client.cancelQueries = ((...args: Parameters<typeof originalCancel>) => {
    const result = originalCancel(...args);
    if (queued) return result;
    queued = true;
    return result.then(() => cancelled.promise);
  }) as typeof mounted.client.cancelQueries;
  await act(async () => retained(mounted.host.querySelector('form')!, 'onSubmit')({ preventDefault() {} }));
  expect(queued).toBe(true);
  await act(async () => replace(mounted.client, 'same'));
  await act(async () => cancelled.resolve());
  await flush();
  expect(envelopes.filter((call) => call.mode === 'mutation')).toHaveLength(0);
  expect(mounted.host.querySelector('input')!.value).toBe('');
  expect(button(mounted.host, m.ctxw_create({}, o)).disabled).toBe(false);
  await mounted.dispose();
  envelopes.length = 0;
});

test('late refresh success, denial, throw and finally leave the new admission UI and focus alone', async () => {
  for (const mode of ['create', 'detail'] as const)
    for (const delivery of ['success', 'failure', 'throw'] as const) {
      fixture = contextFixture();
      const mounted = await mount(mode);
      await until(() =>
        mode === 'create'
          ? !button(mounted.host, m.ctxw_create({}, o)).disabled
          : !!mounted.host.querySelector('[data-slot="entity-picker"]'),
      );
      const gate = hold(mode);
      await act(async () => button(mounted.host, m.ctxw_reread({}, o)).click());
      await gate.entered.promise;
      await act(async () => replace(mounted.client, 'aba'));
      await until(() =>
        mounted.client
          .getQueryCache()
          .getAll()
          .some(
            (query) =>
              query.queryKey[0] === 'context-workspace' &&
              query.state.status === 'success' &&
              query.state.fetchStatus === 'idle',
          ),
      );
      const before = mounted.host.innerHTML;
      const focus = window.document.activeElement;
      await act(async () => gate.delivery.resolve(delivery));
      await flush();
      expect(mounted.host.innerHTML).toBe(before);
      expect(window.document.activeElement).toBe(focus);
      await mounted.dispose();
      envelopes.length = 0;
    }
});

test('original target searches and retained selection callbacks refuse queued work and late success, denial and throw', async () => {
  for (const replacement of ['same', 'aba'] as const)
    for (const delivery of ['success', 'failure', 'throw'] as const) {
      fixture = contextFixture();
      const mounted = await mount('detail');
      await until(() => !!mounted.host.querySelector('[data-slot="entity-picker"]'));
      const old = pickerProps(mounted.host);
      const gate = hold('search');
      const running = old.search('Private', new AbortController().signal).then(
        () => 'settled',
        () => 'retired',
      );
      await gate.entered.promise;
      await act(async () => replace(mounted.client, replacement));
      await until(() => !!mounted.host.querySelector('[data-slot="entity-picker"]'));
      const before = envelopes.length;
      expect(
        await old.search('Queued', new AbortController().signal).then(
          () => 'settled',
          () => 'retired',
        ),
      ).toBe('retired');
      expect(envelopes).toHaveLength(before);
      await act(async () => gate.delivery.resolve(delivery));
      expect(await running).toBe('retired');
      await act(async () =>
        old.onValueChange?.([{ id: fixtureId, title: 'Retired selection', types: [], typeLabel: '', cover: null }]),
      );
      expect(mounted.host.textContent).not.toContain('Retired selection');
      const fresh = pickerProps(mounted.host);
      const results = await fresh.search('Private', new AbortController().signal);
      expect(results[0]?.title).toBe('Private target');
      expect(searchNativeCalls.at(-1)?.headers.authorization).toBe('Bearer context-fixture');
      await act(async () => fresh.onValueChange?.([...results]));
      const review = mounted.host.querySelector<HTMLAnchorElement>('a[href*="/context-review?"]')!;
      const target = new URL(review.href);
      expect(target.pathname).toContain(`/${getLocale()}/subjects/${fixtureId}/`);
      expect(target.search).toBe(`?context=${fixtureId}`);
      const open = retained(review, 'onClick');
      await act(async () => replace(mounted.client, replacement));
      let prevented = false;
      open({ currentTarget: review, preventDefault: () => (prevented = true) });
      expect(prevented).toBe(true);
      await until(() => !!mounted.host.querySelector('[data-slot="entity-picker"]'));
      expect(mounted.host.querySelector('a[href*="/context-review?"]')).toBeNull();
      await mounted.dispose();
      envelopes.length = 0;
      searchNativeCalls.length = 0;
    }
});

test('the chooser return requires the exact review entry and the original session admission', async () => {
  const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useLocation } =
    await import('@tanstack/react-router');
  const { ContextAdmissions } = await import('../src/features/contexts/lifetime');
  const { directoryScopeFor } = await import('../src/features/contexts/directory-return');
  const { ContextSubjectReturn, openSubjectReview } = await import('../src/features/contexts/subject-return');
  fixture = contextFixture('read-only');
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, signedIn());
  const admissions = new ContextAdmissions(client);
  const locale = getLocale();
  const detail = `/${locale}/my/contexts/${fixtureId}`;
  const subject = choiceId;
  const review = `/${locale}/subjects/${subject}/kokoro/context-review?context=${fixtureId}`;
  let eligible = true;
  function Review() {
    const admission = useSyncExternalStore(admissions.subscribe, admissions.snapshot);
    const location = useLocation();
    if (location.publicHref === detail) return <ContextSession mode="detail" id={fixtureId} />;
    if (!eligible || !admission || location.publicHref !== review) return null;
    return (
      <ContextSubjectReturn
        scope={directoryScopeFor(admission)}
        locale={locale}
        context={fixtureId}
        subject={subject}
        live={() => admissions.current(admission)}
      />
    );
  }
  const parent = createRootRoute();
  const route = createRoute({ getParentRoute: () => parent, path: '$', component: Review });
  const router = createRouter({
    routeTree: parent.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [review] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => router.load());
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      ),
    );
    expect(host.querySelector('a')).toBeNull();
    for (const replacement of ['same', 'aba', 'entry'] as const) {
      await act(async () => router.navigate({ href: detail }));
      const scope = directoryScopeFor(admissions.snapshot()!);
      await act(async () => openSubjectReview(router, scope, detail, subject, review, true));
      await until(() => !!host.querySelector(`a[href="${detail}"]`));
      const link = host.querySelector(`a[href="${detail}"]`)!;
      expect(link.getAttribute('href')).toBe(detail);
      const back = retained(link, 'onClick');
      if (replacement === 'entry') {
        await act(async () => router.navigate({ href: `/${locale}/my/contexts` }));
        await act(async () => router.navigate({ href: review }));
      } else await act(async () => replace(client, replacement));
      expect(host.querySelector('a')).toBeNull();
      let prevented = false;
      back({ currentTarget: link, preventDefault: () => (prevented = true) });
      expect(prevented).toBe(true);
      expect(router.history.location.href).toBe(review);
    }
    expect(choiceCalls).toHaveLength(0);
    await act(async () => router.navigate({ href: detail }));
    const hasPicker = () => !!host.querySelector('[data-slot="entity-picker"]');
    await until(hasPicker);
    for (const outcome of ['unconfirmed', 'ready', 'input', 'choice', 'aba', 'failure', 'throw'] as const) {
      eligible = outcome !== 'unconfirmed';
      const scope = directoryScopeFor(admissions.snapshot()!);
      await act(async () => openSubjectReview(router, scope, detail, subject, review, true));
      expect(!!host.querySelector(`a[href="${detail}"]`)).toBe(eligible);
      const gate = eligible ? hold('choice') : undefined;
      await act(async () => router.history.back());
      await until(hasPicker);
      if (!gate) {
        expect(choiceCalls).toHaveLength(0);
        expect(pickerProps(host).value).toEqual([]);
        continue;
      }
      await until(() => choiceCalls.length === 1);
      expect(choiceCalls[0]?.headers.get('rezics-session-token')).toBe('current-context-session');
      expect(choiceCalls[0]?.context).toBe(fixtureId);
      expect(choiceCalls[0]?.id).toBe(subject);
      expect(pickerProps(host).value).toEqual([]);
      expect(host.querySelector('a[href*="/context-review?"]')).toBeNull();
      if (outcome === 'input') {
        const picker = host.querySelector('[data-slot="entity-picker"]')!;
        await act(async () => retained(picker.closest('section')!, 'onInputCapture')({}));
      } else if (outcome === 'choice') {
        await act(async () =>
          pickerProps(host).onValueChange?.([
            { id: readerB, title: 'Another subject', types: [], typeLabel: '', cover: null },
          ]),
        );
      } else if (outcome === 'aba') await act(async () => replace(client, 'aba'));
      await act(async () => gate.delivery.resolve(outcome === 'failure' || outcome === 'throw' ? outcome : 'success'));
      await until(hasPicker);
      await flush();
      expect(pickerProps(host).value?.map((item) => item.id)).toEqual(
        outcome === 'ready' ? [subject] : outcome === 'choice' ? [readerB] : [],
      );
      expect(choiceCalls).toHaveLength(1);
      expect(searchNativeCalls).toHaveLength(0);
      choiceCalls.length = 0;
    }
  } finally {
    nextGate = undefined;
    choiceCalls.length = 0;
    envelopes.length = 0;
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});

test('a fresh uncertain create retries the exact original sealed command and key', async () => {
  fixture = contextFixture('unknown');
  const mounted = await mount('create');
  await until(() => !button(mounted.host, m.ctxw_create({}, o)).disabled);
  await act(async () =>
    retained(mounted.host.querySelector('input')!, 'onChange')({ target: { value: 'Original labels' } }),
  );
  await act(async () => retained(mounted.host.querySelector('form')!, 'onSubmit')({ preventDefault() {} }));
  await until(() => mounted.host.textContent?.includes(m.ctxw_unknown({}, o)) ?? false);
  await act(async () => button(mounted.host, m.ctxw_retry_same({}, o)).click());
  await until(() => mounted.host.textContent?.includes(m.ctxw_confirmed({}, o)) ?? false);
  const writes = envelopes.filter((call) => call.mode === 'mutation');
  expect(writes).toHaveLength(2);
  expect(writes[0]!.data).toEqual(writes[1]!.data);
  expect(writes[0]!.data).toMatchObject({ operation: 'create', labels: { en: 'Original labels' } });
  expect(writes[0]!.headers.get('X-CSRF-Token')).toBe(csrf);
  await mounted.dispose();
  envelopes.length = 0;
});

test('directory cursor replacements keep admitted history while query, deleted and private replacement retire it and late focus', async () => {
  const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } =
    await import('@tanstack/react-router');
  const { directoryInput } = await import('../src/features/contexts/model');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, signedIn());
  fixture = contextFixture();
  const supplied = fixture.initialDirectory(directoryInput({}));
  if (supplied.page.kind !== 'ready') throw new Error('Expected fixture directory');
  const page = supplied.page.value;
  const ready = (next: string | null) => {
    directoryResult = { ...supplied, page: { kind: 'ready', value: { ...page, next } } };
  };
  ready('second');
  const parent = createRootRoute();
  const route = createRoute({
    getParentRoute: () => parent,
    path: '/en/my/contexts',
    validateSearch: directoryInput,
    component: () => <ContextSession mode="directory" input={route.useSearch()} />,
  });
  const router = createRouter({
    routeTree: parent.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/en/my/contexts'] }),
  });
  await act(async () => router.load());
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  const link = (label: string) => [...host.querySelectorAll('a')].find((node) => node.textContent?.trim() === label)!;
  const move = async (label: string) => {
    const node = link(label);
    node.focus();
    await act(async () => node.click());
    await flush();
  };
  try {
    await until(() => !!link(m.ctxw_next()));
    ready('third');
    await move(m.ctxw_next());
    await until(() => !!link(m.library_collections_previous()));
    expect(document.activeElement?.tagName).toBe('H1');
    ready(null);
    await move(m.ctxw_next());
    expect(router.state.location.search.cursor).toBe('third');
    directoryResult = { ...supplied, page: { kind: 'stale' } };
    await move(m.library_collections_previous());
    await until(() => host.textContent?.includes(m.ctxw_stale()) === true);
    expect(link(m.library_collections_previous()).getAttribute('href')).toContain('cursor=second');
    ready(null);
    await act(async () => button(host as unknown as HTMLElement, m.prq_retry_page()).click());
    await until(
      () =>
        !!link(m.library_collections_previous()) &&
        !link(m.library_collections_previous()).getAttribute('href')?.includes('cursor='),
    );
    expect(link(m.library_collections_previous()).getAttribute('href')).not.toContain('cursor=');
    await move(m.library_collections_first_page());
    expect(link(m.library_collections_previous())).toBeUndefined();
    for (const replacement of ['query', 'deleted', 'same', 'aba'] as const) {
      ready('second');
      await act(async () => router.navigate({ href: '/en/my/contexts' }));
      // Reload through a fresh selection so the next coordinate is available.
      await act(async () => router.navigate({ href: '/en/my/contexts?query=Readers' }));
      await until(() => !!link(m.ctxw_next()));
      ready(null);
      await move(m.ctxw_next());
      expect(link(m.library_collections_previous())).toBeDefined();
      if (replacement === 'query' || replacement === 'deleted')
        await act(async () =>
          router.navigate({
            href:
              replacement === 'query'
                ? '/en/my/contexts?query=Other&cursor=second'
                : '/en/my/contexts?deleted=true&cursor=second',
          }),
        );
      else await act(async () => replace(client, replacement));
      await flush();
      expect(link(m.library_collections_previous())).toBeUndefined();
    }
    ready('late');
    await act(async () => router.navigate({ href: '/en/my/contexts?query=Late' }));
    await until(() => !!link(m.ctxw_next()));
    const gate = hold('directory');
    await move(m.ctxw_next());
    await gate.entered.promise;
    await act(async () => replace(client, 'aba'));
    await flush();
    const search = host.querySelector('input')!;
    search.focus();
    await act(async () => gate.delivery.resolve('success'));
    await flush();
    expect(document.activeElement).toBe(search);
    expect(link(m.library_collections_previous())).toBeUndefined();
  } finally {
    directoryResult = undefined;
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});
