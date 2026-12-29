import { afterAll, expect, mock, test } from 'bun:test';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import * as start from '../.storybook/react-start';

const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const identity = { id: accountId, kind: 'actor', handle: 'rowan', state: 'active' };
const published = { ...identity, publicViews: { collections: true } };
const hidden = { ...identity, publicViews: { collections: false } };
const credentialIfFresh = mock(async () => ({ status: 'active', subject: accountId, accessToken: 'fixture' }));
const env = {
  AUTH_ISSUER: 'https://auth.test',
  API_RESOURCE: 'https://kernel.test',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'web',
  WEBSITE_CLIENT_KEY: 'unused',
  SESSIONS: { idFromName: (id: string) => id, get: () => ({ credentialIfFresh }) },
};

const controller = new AbortController();
const request = new Request('https://site.test/en/library/records', {
  headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  signal: controller.signal,
});
const reads: Request[] = [];
let identities: unknown[] = [identity];
let profiles: unknown[] = [published];
let retire = false;

mock.module('cloudflare:workers', () => ({ env }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({ ...start, getRequest: () => request }));
const native = await import('../src/kernel/client');
mock.module('../src/kernel/client', () => ({
  ...native,
  kernelClient: (_locale?: string, authorization?: string) =>
    createKernelClient(env.API_RESOURCE, {
      headers: authorization ? { authorization } : {},
      fetch: async (input, init) => {
        const read = new Request(input, init);
        reads.push(read);
        const byId = new URL(read.url).searchParams.has('ids');
        if (retire && byId) controller.abort();
        return Response.json(
          { accounts: byId ? identities : profiles, next: null },
          {
            headers: { [SESSION_HEADER]: 'unrelated' },
          },
        );
      },
    }),
}));
afterAll(() => mock.restore());
const { loadRecordOwner, readMyProfileCollections } = await import('../src/library/record-entries-server');

test('Records resolves the public handle without credentials and distinguishes only the owner’s disabled switch', async () => {
  const link = () => loadRecordOwner({ data: { accountId } });
  const own = () => readMyProfileCollections({ data: accountId });
  const pair = [`?ids=${accountId}`, '?handle=rowan'];
  expect(await link()).toBe('rowan');
  expect(credentialIfFresh).not.toHaveBeenCalled();
  profiles = [hidden];
  expect(await own()).toBe(false);
  expect(credentialIfFresh).toHaveBeenCalledTimes(1);
  expect(await readMyProfileCollections({ data: other })).toBeNull();
  expect(reads.map((read) => new URL(read.url).search)).toEqual([...pair, ...pair]);
  for (const read of reads) {
    expect(read.method).toBe('GET');
    expect(new URL(read.url).pathname).toBe('/v1/accounts');
    expect(read.cache).toBe('no-store');
    expect(read.redirect).toBe('manual');
    for (const header of ['authorization', 'cookie', SESSION_HEADER]) expect(read.headers.has(header)).toBe(false);
  }

  // An ID response cannot grant publication, even if it includes an unexpected profile flag.
  identities = [published];
  expect(await link()).toBeNull();
  identities = [identity];
  for (const stale of [
    [identity],
    [{ ...published, publicViews: { collections: 'false' } }],
    [{ ...published, id: other }],
    [{ ...published, handle: 'renamed' }],
    [{ ...published, movedTo: 'renamed' }],
    [{ ...published, state: 'deleted' }],
    [published, published],
  ]) {
    profiles = stale;
    expect(await own()).toBeNull();
  }

  reads.length = 0;
  profiles = [published];
  identities = [identity, identity];
  expect(await link()).toBeNull();
  identities = [identity];
  retire = true;
  expect(await link()).toBeNull();
  expect(reads.map((read) => new URL(read.url).search)).toEqual([pair[0], pair[0]]);
});
