import { expect, mock, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { bundledRelease } from '@rezics/definitions/bundled';
import * as start from '../.storybook/react-start';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { searchSessionOwner } from '../src/search/search-session-owner';
import { searchLoaderDeps } from '../src/search/search-params';

const work = '0193b000-0000-7000-8000-000000000001';
const csrfToken = 'b'.repeat(22);
let subject: string | null = null;
let request: Request;
mock.module('@tanstack/react-start', () => ({
  ...start,
  createIsomorphicFn: () => ({ server: (run: unknown) => ({ client: () => run }) }),
}));
mock.module('@tanstack/react-start/server', () => ({ ...start, getRequest: () => request }));
mock.module('../src/subject/definitions', () => ({ readRelease: async () => bundledRelease }));
mock.module('cloudflare:workers', () => ({
  env: {
    KERNEL_ORIGIN: 'https://kernel.test',
    SITE_ORIGINS: 'https://site.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'openid subject:read',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'unused',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => ({
        credential: async () => ({ status: 'active', subject, accessToken: 'test-' + subject, csrfToken }),
      }),
    },
  },
}));

const { readRefinement } = await import('../src/search/refinement/server');
const { readSearchResults } = await import('../src/search/search-query-options');

test('Work-scoped options, results and full Search facets use the same verified reader', async () => {
  const client = new QueryClient();
  const original = globalThis.fetch;
  const calls: { operation: string; authorization: string | null; filter: unknown }[] = [];
  let refuseOptions = false;
  globalThis.fetch = (async (url, init) => {
    const input = new Request(url, init);
    const body = (await input.json()) as { filter: unknown; facets: { property: string }[] };
    const operation = new URL(input.url).pathname;
    calls.push({ operation, authorization: input.headers.get('authorization'), filter: body.filter });
    if (operation.endsWith(':search'))
      return Response.json({
        ...discoveryExample,
        hits: [],
        next: null,
        applicability: { type: 'all', statement: 'all' },
      });
    if (refuseOptions) return Response.json({ code: 'platform_closed' }, { status: 403 });
    return Response.json({
      as_of: discoveryExample.as_of,
      facets: body.facets.map(({ property }) => ({ property, values: [], next: null })),
    });
  }) as typeof fetch;
  const state = searchLoaderDeps({ type: 'bf:Instance', 'f.schema:exampleOfWork': work });
  function current(method: string) {
    request = new Request('https://site.test/en/search', {
      method,
      headers: {
        Origin: 'https://site.test',
        ...(subject && { cookie: `__Host-rezics_session=${'a'.repeat(43)}`, 'X-CSRF-Token': csrfToken }),
      },
    });
  }
  async function visit(reader: string) {
    current('POST');
    const options = await readRefinement({
      data: {
        locale: 'en',
        reader,
        query: '',
        conditions: { type: 'bf:Instance', facetValues: state.facets },
        facets: [{ property: 'schema:inLanguage', size: 20 }],
      },
    });
    current('GET');
    const page = await readSearchResults('en', state, reader, client, request.signal, { standalone: true });
    return { options, page };
  }
  const signedIn = searchSessionOwner({ state: 'signed-in', subject: 'one' })!;
  const signedOut = searchSessionOwner({ state: 'signed-out', subject: null })!;
  try {
    for (const account of [null, 'one']) {
      subject = account;
      const { options, page } = await visit(account ? signedIn : signedOut);
      expect(options.status).toBe('ready');
      expect(page.recovery?.status).toBe('ready');
      expect(calls.splice(0)).toEqual(
        ['facets', 'search', 'facets'].map((operation) => ({
          operation: '/v1/subjects:' + operation,
          authorization: account ? 'Bearer test-one' : null,
          filter: {
            and: [{ type: { in: ['bf:Instance'] } }, { statement: { property: 'schema:exampleOfWork', in: [work] } }],
          },
        })),
      );
    }
    subject = 'two';
    for (const old of [signedIn, signedOut]) {
      const stale = await visit(old);
      expect(stale.options).toMatchObject({ status: 'restart', httpStatus: 401 });
      expect(stale.page.recovery?.status).toBe('session');
    }
    expect(calls).toEqual([]);
    subject = 'one';
    refuseOptions = true;
    const revoked = await visit(signedIn);
    expect(revoked.options.status).toBe('refused');
    expect(revoked.page.recovery?.status).toBe('closed');
    expect(revoked.page.discovery).toBeUndefined();
    expect(revoked.page.refinement).toBeUndefined();
  } finally {
    globalThis.fetch = original;
    client.clear();
  }
});
