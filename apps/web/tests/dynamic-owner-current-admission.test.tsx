import { afterAll, describe, expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import type { SessionEnv } from '../src/session/client';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start/server', () => start);
mock.module('@tanstack/react-start', () => start);
afterAll(() => mock.restore());

const { loadCollectionRule, loadCollectionRuleChoices } = await import('../src/library/collections/editor/rules/collection-rule-read');
const { loadCollectionPublication } = await import('../src/library/collections/editor/publication/collection-publication');
const { collectionRequestVariant, loadEditableCollectionPage } = await import('../src/library/collections/reader/collection-load');

// The contract's acceptance name is deliberately retained as the composed outcome boundary.
describe('Saved dynamic rule creation editing choices and selected publication accept only the actual current admitted owner and originating address lifetime', () => {
  test('actual readers bind new/rule/label and empty/preparing publication provenance with one preparation, refusing mismatches', async () => {
    let preparations = 0;
    const env = {
      AUTH_ISSUER: 'https://auth.test',
      API_RESOURCE: 'https://kernel.test',
      WEBSITE_SCOPES: 'openid',
      WEBSITE_CLIENT_ID: 'web',
      WEBSITE_CLIENT_KEY: 'unused',
      SESSIONS: {
        idFromName: (id: string) => id,
        get: () => ({
          credential: async () => {
            preparations++;
            return { status: 'active', subject: 'bob', accessToken: 'actual-bob', csrfToken: 'B'.repeat(22) };
          },
        }),
      },
    } as unknown as Partial<SessionEnv>;
    const request = () =>
      new Request('https://site.test/read', { headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` } });
    const calls: Request[] = [];
    let preparing = false;
    const native = createKernelClient('https://kernel.test', {
      fetch: async (input, init) => {
        const call = new Request(input, init);
        calls.push(call);
        const path = new URL(call.url).pathname;
        if (path.endsWith('/rule'))
          return Response.json({
            rule: {
              filter: { owner: { label: { id: 'e2222222-2222-4222-8222-222222222222' } } },
              sort: 'id',
              revision: 7,
              collectionRevision: 7,
              releaseDigest: 'bob-private-release',
              sourceGeneration: '12',
            },
          });
        if (path === '/v1/collections/alpha')
          return Response.json({
            collection: {
              id: 'alpha',
              curatorAccountId: 'bob',
              revision: 7,
              membershipKind: 'dynamic',
              title: 'Private',
              visibility: 'private',
              description: null,
            },
          });
        if (path.endsWith('/members'))
          return preparing
            ? Response.json({ preparing: true }, { status: 202 })
            : Response.json({ members: [], next: null });
        if (path === '/v1/libraryLabels') return Response.json({ labels: [], next: null });
        return Response.json({ code: 'semantic_not_ready' }, { status: 503 });
      },
    });
    const fresh = await loadCollectionRule(native, request(), env);
    expect(fresh).toMatchObject({ state: 'new', viewerId: 'bob', address: { collectionId: null } });
    const saved = await loadCollectionRule(native, request(), env, 'alpha');
    expect(saved).toMatchObject({ state: 'ready', viewerId: 'bob', address: { collectionId: 'alpha' } });
    const labels = await loadCollectionRuleChoices(native, request(), env, { q: 'reading', cursor: 'label-cursor' });
    expect(labels).toMatchObject({
      viewerId: 'bob',
      address: { q: 'reading', cursor: 'label-cursor' },
      choices: { labels: { state: 'ready', values: [] } },
    });
    expect(preparations).toBe(3);
    expect(
      Object.fromEntries(
        new URL(calls.findLast((call) => new URL(call.url).pathname === '/v1/libraryLabels')!.url).searchParams,
      ),
    ).toEqual({ limit: '100', q: 'reading', cursor: 'label-cursor' });
    for (const mode of ['empty', 'preparing', 'viewer', 'address', 'editor', 'missing'] as const) {
      preparing = mode === 'preparing';
      const req = request();
      const before = preparations;
      const result = await loadCollectionPublication(req, { id: 'alpha' }, async () => {
        const page = await loadEditableCollectionPage(native, req, env, { id: 'alpha', editor: true });
        if (mode === 'viewer') page.provenance = { ...page.provenance!, viewerId: 'alice' };
        if (mode === 'address') page.provenance = { ...page.provenance!, request: 'wrong-address' };
        if (mode === 'editor')
          page.provenance = { ...page.provenance!, request: collectionRequestVariant({ id: 'alpha', editor: false }) };
        if (mode === 'missing') delete page.provenance;
        return page;
      });
      expect(preparations - before).toBe(1);
      expect(result.source.state).toBe(mode === 'empty' ? 'ready' : mode === 'preparing' ? 'preparing' : 'denied');
      expect(result.viewer?.subject ?? null).toBe(mode === 'empty' || mode === 'preparing' ? 'bob' : null);
    }
    for (const call of calls) expect(call.headers.get('authorization')).toBe('Bearer actual-bob');
  });
});
