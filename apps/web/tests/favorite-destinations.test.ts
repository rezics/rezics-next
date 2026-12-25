import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { loadSaveDestinationPage } from '../src/favorites/destination-page';
import { privateReaderFingerprint } from '../src/moderation/private-reader-origin';
import type { SessionEnv } from '../src/session/client';

const request = new Request('https://site.example.test/en/zones', {
  headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
});

function session(status: 'active' | 'absent' = 'active'): SessionEnv {
  const store = {
    async credential() {
      return { status, subject: 'owner', accessToken: 'access', csrfToken: 'credential' };
    },
  };
  return {
    AUTH_ISSUER: 'https://auth.example.test',
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'unused',
    SESSIONS: { idFromName: (id: string) => id, get: () => store } as unknown as SessionEnv['SESSIONS'],
  };
}

function native(reply: () => Response) {
  const reads: Request[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      reads.push(new Request(input, init));
      return reply();
    }) as typeof fetch,
  });
  return { client, reads };
}

const owned = { curatorAccountId: 'owner', membershipKind: 'curated', memberCount: 5, title: 'Reading group' };

test('Add to collection uses one native owner page, includes every visibility and returns no Collection contents', async () => {
  const visibility = ['private', 'unlisted', 'public'];
  const { client, reads } = native(() =>
    Response.json({
      collections: [
        ...visibility.map((value) => ({ ...owned, id: value, visibility: value })),
        { ...owned, id: 'other', curatorAccountId: 'elsewhere' },
        { ...owned, id: 'dynamic', membershipKind: 'dynamic' },
        { ...owned, id: 'builtin', builtinKind: 'state' },
        { ...owned, id: 'unknown', membershipKind: undefined },
        { ...owned, id: 'unknown-visibility' },
        { ...owned, id: 'blank', visibility: 'private', title: ' ' },
      ],
      next: 'later',
    }),
  );
  const result = await loadSaveDestinationPage(client, request, session(), 'owner', 'after');
  expect(reads).toHaveLength(1);
  const url = new URL(reads[0]!.url);
  expect(url.pathname).toEqual('/v1/collections');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    curatorAccountId: 'owner',
    view: 'FULL',
    limit: '20',
    cursor: 'after',
  });
  expect(reads[0]!.headers.get('authorization')).toBe('Bearer access');
  expect(result).toEqual({
    state: 'loaded',
    readerOrigin: { subject: 'owner', csrfFingerprint: await privateReaderFingerprint('credential') },
    destinations: [
      ...visibility.map((id) => ({ id, visibility: id, title: owned.title })),
      { id: 'blank', visibility: 'private', title: '' },
    ],
    next: 'later',
  });
});

test('filtered pages keep their continuation, expired cursors restart and a changed reader receives no data', async () => {
  const { client, reads } = native(() =>
    Response.json({ collections: [{ ...owned, id: 'dynamic', membershipKind: 'dynamic' }], next: 'later' }),
  );
  expect(await loadSaveDestinationPage(client, request, session('absent'), 'owner')).toEqual({ state: 'failed' });
  expect(reads).toHaveLength(0);
  expect(await loadSaveDestinationPage(client, request, session(), 'owner')).toMatchObject({
    state: 'loaded',
    destinations: [],
    next: 'later',
  });
  expect(reads).toHaveLength(1);
  expect(await loadSaveDestinationPage(client, request, session(), 'previous-reader')).toEqual({ state: 'failed' });
  const stale = native(() => Response.json({ code: 'stale_cursor' }, { status: 409 }));
  expect(await loadSaveDestinationPage(stale.client, request, session(), 'owner', 'old')).toEqual({ state: 'expired' });
});
