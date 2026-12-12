import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { installPostReadingDom } from '../../tests/post-reading-dom';

test('private server functions bind session, epoch and CSRF before calling the manuscript API', async () => {
  const dom = installPostReadingDom();
  const start = await import('../../.storybook/react-start');
  const restore = start.prepareStoryServerRequests();
  start.setStoryRequestContext({ visitor: 'Signed In', url: 'https://site.test/en/studio' });
  const csrf = start.storySessionCsrfToken();
  const accountId = '00000000-0000-8000-8000-001000000001';
  const catalogueId = '00000000-0000-8000-8000-001000000002';
  const revisionId = '00000000-0000-8000-8000-001000000003';
  const expectedViewer = { accountId, authnEpoch: 4 };
  const input = {
    expectedViewer,
    catalogueId,
    expectedRevisionId: revisionId,
    visibility: 'draft',
    idempotencyKey: crypto.randomUUID(),
    locale: 'en',
  } as const;
  const signal = new AbortController().signal;
  const cache: string[] = [];
  const calls: Request[] = [];
  let epoch = expectedViewer.authnEpoch;
  const credential = async () => ({
    status: 'active',
    subject: accountId,
    csrfToken: csrf,
    accessToken: `fixture.${btoa(JSON.stringify({ sub: accountId, authn_epoch: epoch }))}.fixture`,
  });
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'test',
    SITE_ORIGINS: 'https://site.test',
    WEBSITE_CLIENT_ID: 'test',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: { idFromName: (id: string) => id, get: () => ({ credential }) },
  };
  mock.module('cloudflare:workers', () => ({ env }));
  mock.module('@tanstack/react-start', () => start);
  mock.module('@tanstack/react-start/server', () => ({
    ...start,
    setResponseHeader(name: string, value: string) {
      if (name === 'cache-control') cache.push(value);
    },
  }));
  mock.module('../kernel/client', () => ({
    hasKernelOrigin: () => true,
    kernelClient: (_locale: string, authorization: string) =>
      createKernelClient('https://kernel.test', {
        headers: { authorization },
        fetch: Object.assign(
          async (...args: Parameters<typeof fetch>) => {
            const request = new Request(...args);
            calls.push(request);
            return Response.json(
              request.method === 'GET'
                ? { items: [], nextCursor: null }
                : {
                    catalogueId,
                    documentId: catalogueId,
                    revisionId: '00000000-0000-8000-8000-001000000004',
                    sha256: 'a'.repeat(64),
                  },
            );
          },
          { preconnect: () => {} },
        ),
      }),
  }));
  try {
    const { manuscriptNative } = await import('./manuscript-actions');
    const denied = { ok: false, error: { kind: 'denied' } };
    const list = { expectedViewer, catalogueId, cursor: null, locale: 'en' } as const;
    expect(await manuscriptNative.setVisibility(input, signal, 'wrong')).toMatchObject(denied);
    epoch++;
    expect(await manuscriptNative.setVisibility(input, signal, csrf)).toMatchObject(denied);
    expect(await manuscriptNative.listDocuments(list, signal)).toMatchObject(denied);
    epoch--;
    expect(
      await manuscriptNative.listDocuments(
        { ...list, expectedViewer: { ...expectedViewer, accountId: catalogueId } },
        signal,
      ),
    ).toMatchObject(denied);
    expect(calls).toHaveLength(0);
    expect(await manuscriptNative.setVisibility(input, signal, csrf)).toMatchObject({ ok: true });
    expect(await manuscriptNative.listDocuments(list, signal)).toMatchObject({ ok: true });
    expect(calls.map((request) => request.method)).toEqual(['PUT', 'GET']);
    expect(calls.every((request) => request.headers.has('authorization') && !request.headers.has('x-csrf-token'))).toBe(
      true,
    );
    expect(cache).toEqual(Array(6).fill('private, no-store'));
  } finally {
    restore();
    await dom.restore();
  }
});
