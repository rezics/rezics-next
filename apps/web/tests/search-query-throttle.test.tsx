import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { CustomFetch } from '@tanstack/react-start';
import { installReactGlobals } from './support/dom-globals';
import * as start from '../.storybook/react-start';

// A Worker refusal happens before the server function. Start throws without returning its headers.
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start/server', () => start);
mock.module('@tanstack/react-start', () => ({
  ...start,
  createServerFn: ({ method = 'GET' } = {}) => ({
    validator() {
      return this;
    },
    handler() {
      return async ({ fetch: send = fetch, signal }: { fetch?: CustomFetch; signal: AbortSignal }) => {
        const response = await send('/_serverFn/search', { method, signal });
        if (!response.ok) throw new Error('Server function refused');
        return response.json();
      };
    },
  }),
}));

test('Back to filtered Search honors a Web 429 before allowing one explicit retry', async () => {
  const { Window } = await import('happy-dom');
  const href = '/en/search?q=ferry&type=schema%3ABookSeries';
  const window = new Window({ url: 'https://site.test' + href });
  const calls: string[] = [];
  const restore = installReactGlobals(window, {
    fetch: async (_url: string, init: RequestInit) => {
      calls.push(init.method!);
      return new Response(null, {
        status: 429,
        headers: { 'Content-Type': 'application/problem+json', 'Retry-After': calls.length === 1 ? '10' : 'invalid' },
      });
    },
  });
  const { createRoot } = await import('react-dom/client');
  const { QueryClient } = await import('@tanstack/react-query');
  const { readSearchResults } = await import('../src/search/search-query-options');
  const { searchLoaderDeps } = await import('../src/search/search-params');
  const { SearchRecovery } = await import('../src/search/search-recovery-view');
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const client = new QueryClient();
  const params = searchLoaderDeps({ q: 'ferry', type: 'schema:BookSeries' });
  const read = () =>
    readSearchResults('en', params, undefined, client, new AbortController().signal, { standalone: true });
  const clock = Date.now;
  const received = clock();
  try {
    Date.now = () => received;
    const page = await read();
    expect(page.queryState).toEqual(params);
    expect(page.result).toBeUndefined();
    let retry: ReturnType<typeof read> | undefined;
    // Reopen the same recovery after the deadline. Display must not recapture the delay or fetch.
    const show = (key: string) =>
      act(async () =>
        root.render(
          <SearchRecovery
            key={key}
            state={page.recovery!}
            locale="en"
            retryHref={href}
            restartHref={href}
            onRetry={() => {
              retry = read();
            }}
          />,
        ),
      );
    await show('waiting');
    const button = () => host.querySelector('button')!;
    expect(button().disabled).toBe(true);
    button().click();
    expect(retry).toBeUndefined();
    expect(page.recovery).toEqual({ status: 'unavailable', retryAt: received + 10_000 });
    Date.now = () => received + 10_000;
    await show('elapsed');
    expect(button().disabled).toBe(false);
    expect(calls).toEqual(['GET']);
    button().click();
    expect((await retry)?.recovery).toEqual({ status: 'unavailable' });
    expect(calls).toEqual(['GET', 'GET']);
  } finally {
    Date.now = clock;
    await act(async () => root.unmount());
    client.clear();
    restore();
  }
});
