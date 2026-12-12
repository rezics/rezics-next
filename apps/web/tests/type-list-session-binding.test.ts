import { expect, mock, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import { newCsrfToken } from '../src/session/csrf';
import { viewerCredential } from '../src/session/request';

test('TypeList prepares a session for each request and only sends its credential to the selected Realm', async () => {
  const id = 'A'.repeat(43);
  const csrfToken = newCsrfToken();
  const active = { status: 'active' as const, subject: 'alice', accessToken: 'alice-token', csrfToken };
  let record: typeof active | { status: 'absent' } | { status: 'unavailable'; csrfToken: string } = active;
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'rezics-website',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: (name: string) => ({ credential: async () => (name === id ? record : { status: 'absent' }) }),
    },
  };
  const request = () =>
    new Request('https://site.test/en/types/book', { headers: { cookie: `__Host-rezics_session=${id}` } });
  let current = request();
  const headers = new Headers();
  const authorizations: (string | null)[] = [];
  const document = {
    root: { props: {} },
    content: [{ type: 'TypeList', props: { id: 'books', types: ['schema:Book'], sort: 'name', limit: 24 } }],
  };
  const post = async (_input: unknown, options: { headers?: HeadersInit }) => {
    authorizations.push(new Headers(options.headers).get('authorization'));
    return { status: 200, data: { document, reads: {} } };
  };

  const client = new QueryClient();
  try {
    mock.module('cloudflare:workers', () => ({ env }));
    mock.module('@tanstack/react-start', () => start);
    mock.module('@tanstack/react-start/server', () => ({
      ...start,
      getRequest: () => current,
      setResponseHeader: (name: string, value: string) => headers.set(name, value),
    }));
    mock.module('../src/kernel/client', () => ({ kernelClient: () => ({ pages: { $read: { post } } }) }));
    const { typeListQuery } = await import('../src/features/pages/type-list-query');
    const selected = JSON.stringify({ subject: 'book', realm: 'reading-room' });
    function read(page: string, expectedReader: string | null) {
      headers.delete('cache-control');
      return client.fetchQuery(
        typeListQuery('en', 'books', page, undefined, {
          state: expectedReader ? 'signed-in' : 'signed-out',
          expectedReader,
          incarnation: 'visit',
          mode: 'current',
        }),
      );
    }

    const completed = current;
    expect(await read(JSON.stringify({ route: '/books' }), 'alice')).toMatchObject({
      kind: 'ready',
      admission: { reader: null },
    });
    expect(viewerCredential(completed)).toBe('Bearer alice-token');
    expect(headers.get('cache-control')).toBe('private, no-store');
    expect(authorizations).toEqual([null]);

    current = request();
    expect(await read(selected, 'alice')).toMatchObject({ kind: 'ready', admission: { reader: 'alice' } });
    expect(headers.get('cache-control')).toBe('private, no-store');
    expect(authorizations).toEqual([null, 'Bearer alice-token']);

    record = { status: 'absent' };
    current = request();
    expect(await read(selected, 'alice')).toMatchObject({ kind: 'admission-mismatch' });
    expect(authorizations).toHaveLength(2);
    current = request();
    expect(await read(selected, null)).toMatchObject({ kind: 'ready', admission: { reader: null } });
    expect(authorizations).toEqual([null, 'Bearer alice-token', null]);
    expect(viewerCredential(completed)).toBe('Bearer alice-token');

    record = { status: 'unavailable', csrfToken };
    current = request();
    await expect(read(selected, 'alice')).rejects.toMatchObject({
      problem: { status: 502, code: 'session_unavailable' },
    });
    expect(viewerCredential(current)).toBeNull();
    expect(authorizations).toHaveLength(3);
  } finally {
    client.clear();
    mock.restore();
  }
});
