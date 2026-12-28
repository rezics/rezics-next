import { expect, mock, spyOn, test } from 'bun:test';
import * as start from '../.storybook/react-start';
import { createElement, type ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import {
  creatorStatementFixture,
  paidCreatorStatementFixture,
  routes,
  selectCreatorStatementStory,
} from '../src/kernel/fake/creator-statements';
import type { KernelRecording } from '../src/kernel/fake';

mock.module('@tanstack/react-start', () => ({
  ...start,
  createIsomorphicFn: () => ({ server: (handler: unknown) => ({ client: () => handler }) }),
}));
mock.module('cloudflare:workers', () => ({
  env: {
    KERNEL_ORIGIN: 'https://kernel.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => ({
          status: 'active',
          subject: paidCreatorStatementFixture.creatorAccountId,
          accessToken: 'current-creator',
          csrfToken: 'private-csrf',
        }),
      }),
    },
  },
}));
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () =>
    new Request('https://site.test/en/creator/statements', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    }),
  setResponseHeader: () => {},
}));
const { readCreatorStatementCurrent } = await import('../src/checkout/creator-statements');
const { CreatorStatementPage } = await import('../src/checkout/creator-statement-page');
const { m } = await import('../src/paraglide/messages.js');
const { deLocalizeUrl, localizeUrl } = await import('../src/paraglide/runtime.js');

const laterCursor = 'story-lines-next';
const listFrom = 'story-statements-next';
const statement = (cursor?: string) =>
  readCreatorStatementCurrent({
    data: { id: paidCreatorStatementFixture.id, locale: 'en', from: listFrom, ...(cursor ? { cursor } : {}) },
  });

async function answer(path: string): Promise<KernelRecording | undefined> {
  const route = routes[0]!;
  const url = new URL(path, 'https://kernel.test');
  if (typeof route.path === 'string') return;
  route.path.lastIndex = 0;
  const match = route.path.exec(url.pathname);
  if (!match) return;
  return route.story?.({ request: new Request(url), match, recordings: {} }) ?? undefined;
}

async function html(page: ReactElement): Promise<string> {
  const root = createRootRoute({ component: () => page });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/en'] }),
    rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
  });
  await router.load();
  return renderToString(createElement(RouterProvider, { router }));
}

test('later line stale and empty keep the admitted paid statement while global point refusal stays refused', async () => {
  const transport = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(new Request(input, init).url);
    const recording = await answer(url.pathname + url.search);
    if (!recording) return new Response(null, { status: 404 });
    const { status, ...body } = recording;
    return Response.json(body, { status });
  });
  try {
    selectCreatorStatementStory('stale');
    expect(await answer(`/v1/payoutStatements/${paidCreatorStatementFixture.id}`)).toEqual({
      status: 409,
      code: 'stale_cursor',
    });
    expect(await answer(`/v1/payoutStatements/${paidCreatorStatementFixture.id}/lines?cursor=${laterCursor}`)).toEqual({
      status: 409,
      code: 'stale_cursor',
    });

    selectCreatorStatementStory('later-stale-lines');
    expect(await answer(`/v1/payoutStatements/${paidCreatorStatementFixture.id}`)).toEqual({
      status: 200,
      statement: paidCreatorStatementFixture,
    });
    const firstLines = await answer(`/v1/payoutStatements/${paidCreatorStatementFixture.id}/lines`);
    expect(firstLines).toMatchObject({
      status: 200,
      next: laterCursor,
      lines: [{ balanceTransactionId: 'txn_septemberCharge' }],
    });
    expect(await answer(`/v1/payoutStatements/${paidCreatorStatementFixture.id}/lines?cursor=${laterCursor}`)).toEqual({
      status: 409,
      code: 'stale_cursor',
    });
    const { page: stalePage } = await statement(laterCursor);
    expect(stalePage).toEqual({
      kind: 'ready',
      statement: paidCreatorStatementFixture,
      lines: { kind: 'stale' },
    });
    const staleHtml = await html(
      createElement(CreatorStatementPage, {
        page: stalePage,
        id: paidCreatorStatementFixture.id,
        locale: 'en',
        cursor: laterCursor,
        from: listFrom,
      }),
    );
    expect(staleHtml).toContain(paidCreatorStatementFixture.id);
    expect(staleHtml).toContain(paidCreatorStatementFixture.paidReference);
    expect(staleHtml).toContain('$6.75');
    expect(staleHtml).toContain(m.statements_stale());
    expect(staleHtml).toContain(
      `href="/en/creator/statements/${paidCreatorStatementFixture.id}?from=${encodeURIComponent(listFrom)}"`,
    );
    expect(staleHtml).not.toContain(m.statements_lines_empty());

    selectCreatorStatementStory('later-empty-lines');
    expect(await answer('/v1/payoutStatements')).toMatchObject({
      status: 200,
      payoutStatements: [{ id: creatorStatementFixture.id }, { currency: 'eur' }],
      next: listFrom,
    });
    expect(await answer(`/v1/payoutStatements?cursor=${listFrom}`)).toEqual({
      status: 200,
      payoutStatements: [paidCreatorStatementFixture],
      next: null,
    });
    expect(await answer(`/v1/payoutStatements/${paidCreatorStatementFixture.id}/lines?cursor=${laterCursor}`)).toEqual({
      status: 200,
      lines: [],
      next: null,
    });
    const { page: emptyPage } = await statement(laterCursor);
    expect(emptyPage).toEqual({
      kind: 'ready',
      statement: paidCreatorStatementFixture,
      lines: { kind: 'ready', lines: [], next: null },
    });
    const emptyHtml = await html(
      createElement(CreatorStatementPage, {
        page: emptyPage,
        id: paidCreatorStatementFixture.id,
        locale: 'en',
        cursor: laterCursor,
        from: listFrom,
      }),
    );
    expect(emptyHtml).toContain(paidCreatorStatementFixture.paidReference);
    expect(emptyHtml).toContain('$6.75');
    expect(emptyHtml).toContain(m.statement_line_page_reader_page_empty());
    expect(emptyHtml).toContain(m.statements_lines_empty());
    expect(emptyHtml).not.toContain(m.statement_line_page_reader_first_empty());
    expect(emptyHtml).toContain(
      `href="/en/creator/statements/${paidCreatorStatementFixture.id}?from=${encodeURIComponent(listFrom)}"`,
    );

    selectCreatorStatementStory('lines-unavailable');
    expect((await statement()).page).toEqual({
      kind: 'ready',
      statement: paidCreatorStatementFixture,
      lines: { kind: 'unavailable' },
    });
  } finally {
    transport.mockRestore();
    selectCreatorStatementStory('creator');
  }
});
