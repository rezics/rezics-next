import type { Instance } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createRezicsShelf } from './rezics-shelf';

const issuer = 'http://127.0.0.1:3210';
const catalogUrl = 'http://127.0.0.1:3310/v1';
const verificationUri = issuer + '/device';
const subjectId = '018943aa-abcd-4abc-9abc-0123456789ab';
const token = 'synthetic.library.access';
const scopes = 'library_entry:list progress_session:list';
const offer = {
  verification_uri: verificationUri,
  device_code: 'synthetic_device_code_123456789012345',
  user_code: 'XW98-AK24',
  expires_in: 90,
};
const grant = { token_type: 'DPoP', access_token: token, scope: scopes, expires_in: 300 };
const instances: Instance[] = [
  { id: 'one', name: 'Local copy', kind: 'local', subjectId },
  { id: 'two', name: 'Second copy', kind: 'visual-novel', subjectId: subjectId.toUpperCase() },
  { id: 'three', name: 'Unlinked', kind: 'local' },
];
const title = { subjectId, subject: { id: subjectId, label: { value: 'Title' } } };
const response = (body: unknown, status = 200) => Response.json(body, { status });

function setup(replies: (Response | ((signal: AbortSignal) => Promise<Response>))[], endpoint = catalogUrl) {
  let now = 0;
  const external = mock(async (_uri: string) => {});
  const local = mock(async () => instances);
  const requests: { url: URL; init: RequestInit }[] = [];
  const resume = Promise.withResolvers<void>();
  const fetcher = Object.assign(
    async (input: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      requests.push({ url, init });
      const reply = replies.shift();
      if (!reply) throw new Error('Unexpected fetch');
      return typeof reply === 'function' ? reply(init.signal!) : reply;
    },
    { preconnect: fetch.preconnect },
  );
  const bridge = createRezicsShelf(
    { issuer, catalogUrl: endpoint, locale: 'en', fetcher, openExternal: external },
    local,
    {
      now: () => now,
      wait: async (ms, signal) => {
        signal.throwIfAborted();
        await Promise.race([
          resume.promise,
          new Promise<never>((_, reject) => {
            signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
          }),
        ]);
        now += ms;
      },
    },
  );
  return { ...bridge, external, requests, local, resume: resume.resolve };
}

test('one explicit approval reads one permitted page, exposes just matched IDs and keeps continuation in main', async () => {
  const { handlers, requests, external, resume } = setup([
    response(offer),
    response(grant),
    response({ libraryEntries: [title], next: 'private-continuation' }),
    response(offer),
    response(grant),
    response({ code: 'stale_cursor' }, 409),
  ]);
  const id = randomUUID();
  expect(requests).toHaveLength(0);
  const shown = await handlers.beginRezicsShelf(id, 'video-games');
  expect(shown).toEqual({ status: 'waiting', userCode: offer.user_code, verificationUri });
  expect(external).not.toHaveBeenCalled();
  await handlers.openRezicsShelfVerification(id);
  expect(external).toHaveBeenCalledWith(verificationUri);
  const finished = handlers.finishRezicsShelf(id);
  await expect(handlers.finishRezicsShelf(id)).rejects.toThrow('unavailable');
  await expect(handlers.beginRezicsShelf(randomUUID(), 'visual-novels')).rejects.toThrow('Cancel');
  resume();
  const page = await finished;
  expect(page).toEqual({
    status: 'ready',
    hasNext: true,
    entries: [{ subjectId, title: 'Title', installationIds: ['one', 'two'] }],
  });
  expect(requests.map(({ url }) => url.pathname)).toEqual(['/device_authorization', '/token', '/v1/libraryEntries']);
  expect((requests[0]!.init.body as URLSearchParams).get('scope')).toBe(scopes);
  const read = requests[2]!;
  expect(read.url.searchParams.get('type')).toBe('schema:VideoGame');
  expect(read.init.redirect).toBe('error');
  expect(read.init.cache).toBe('no-store');
  expect(new Headers(read.init.headers).get('authorization')).toBe('DPoP ' + token);
  for (const value of [token, offer.device_code, 'private-continuation', 'Local copy']) {
    expect(JSON.stringify([shown, page])).not.toContain(value);
  }
  await expect(handlers.openRezicsShelfVerification(id)).rejects.toThrow('no longer available');
  const next = randomUUID();
  await expect(handlers.beginRezicsShelf(next, 'visual-novels', id)).rejects.toThrow('first shelf page');
  await handlers.beginRezicsShelf(next, 'video-games', id);
  expect((await handlers.finishRezicsShelf(next)).status).toBe('stale-cursor');
  expect(requests[5]?.url.searchParams.get('cursor')).toBe('private-continuation');
  expect(requests.filter(({ url }) => url.pathname === '/device_authorization')).toHaveLength(2);
  expect(requests.some(({ url }) => url.pathname === '/revoke')).toBe(false);
});

test('rejects forged inputs, endpoint mismatches and verification URLs before any browser handoff', async () => {
  const id = randomUUID();
  const { handlers, requests, external } = setup([
    response({ ...offer, verification_uri: verificationUri + '?code=' + offer.device_code }),
  ]);
  await expect(handlers.beginRezicsShelf('invalid', 'video-games')).rejects.toThrow();
  await expect(handlers.beginRezicsShelf(id, { kind: 'video-games' })).rejects.toThrow();
  await expect(handlers.beginRezicsShelf(id, 'video-games', randomUUID())).rejects.toThrow();
  await expect(handlers.beginRezicsShelf(id, 'video-games', undefined, 'credentials')).rejects.toThrow();
  await expect(handlers.openRezicsShelfVerification(id, verificationUri)).rejects.toThrow();
  expect(requests).toHaveLength(0);
  expect(await handlers.beginRezicsShelf(id, 'visual-novels')).toEqual({ status: 'issuer-unavailable' });
  await expect(handlers.openRezicsShelfVerification(id)).rejects.toThrow();
  expect(external).not.toHaveBeenCalled();
  const mismatch = setup([], 'https://example.invalid');
  expect((await mismatch.handlers.beginRezicsShelf(id, 'video-games')).status).toBe('configuration');
  expect(mismatch.requests).toHaveLength(0);
});

test('explicit cancellation and window teardown abort only the matching request, including a live shelf read', async () => {
  const genre = '018943aa-abcd-4abc-9abc-0123456789ac';
  const reading = Promise.withResolvers<AbortSignal>();
  const { handlers, abandonRendererRequests, resume, requests } = setup([
    response(offer),
    response(offer),
    response(grant),
    response({ items: [{ id: genre, member: 'visual-novel', labels: { en: 'Visual novel' } }] }),
    async (signal) => {
      reading.resolve(signal);
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
      return response({ libraryEntries: [title], next: 'discard' });
    },
  ]);
  const first = randomUUID();
  await handlers.beginRezicsShelf(first, 'visual-novels');
  const pending = handlers.finishRezicsShelf(first);
  await handlers.cancelRezicsShelf(first);
  expect(await pending).toEqual({ status: 'cancelled' });
  expect(requests).toHaveLength(1);
  const second = randomUUID();
  await handlers.beginRezicsShelf(second, 'visual-novels');
  await handlers.cancelRezicsShelf(first);
  const result = handlers.finishRezicsShelf(second);
  resume();
  const signal = await reading.promise;
  expect(requests.at(-1)?.url.searchParams.get('type')).toBe('schema:VideoGame');
  expect(requests.at(-1)?.url.searchParams.get('genre')).toBe(genre);
  abandonRendererRequests();
  expect(signal.aborted).toBe(true);
  expect(await result).toEqual({ status: 'cancelled' });
  await expect(handlers.beginRezicsShelf(randomUUID(), 'visual-novels', second)).rejects.toThrow();
});

test('issuer denial, expiry, widened scopes and Kernel refusal return safe outcomes', async () => {
  for (const [reply, expected] of [
    [response({ error: 'access_denied' }, 400), 'denied'],
    [response({ error: 'expired_token' }, 400), 'expired'],
    [response({ ...grant, scope: scopes + ' account:read' }), 'issuer-unavailable'],
    [response({ ...grant, expires_in: 301 }), 'issuer-unavailable'],
    [response(grant), 'authorization-required'],
  ] as const) {
    const { handlers, resume, local } = setup([response(offer), reply, response({ message: token }, 401)]);
    const id = randomUUID();
    await handlers.beginRezicsShelf(id, 'video-games');
    resume();
    expect(await handlers.finishRezicsShelf(id)).toEqual({ status: expected });
    expect(local).not.toHaveBeenCalled();
  }
});

test('metadata and local read failures retain approved rows without exposing raw objects', async () => {
  const { handlers, resume, local } = setup([
    response(offer),
    response(grant),
    response({ code: 'semantic_not_ready' }, 503),
    response({ libraryEntries: [{ subjectId, private: token }], next: null }),
  ]);
  local.mockRejectedValueOnce(new Error('Local failure'));
  const id = randomUUID();
  await handlers.beginRezicsShelf(id, 'video-games');
  resume();
  expect(await handlers.finishRezicsShelf(id)).toEqual({
    status: 'ready',
    hasNext: false,
    entries: [{ subjectId, title: null, installationIds: [] }],
    metadataUnavailable: true,
    installationsUnavailable: true,
  });
});

test('one offline desktop interaction connects the real consent bridge, reader and local game navigation', async () => {
  const { withDesktop } = await import('../renderer/desktop-test');
  const { act, createElement } = await import('react');
  await withDesktop(async ({ root, click, text }) => {
    const { RezicsShelf } = await import('../renderer/rezics-shelf');
    const { handlers, external, resume, requests } = setup([
      response(offer),
      response(grant),
      response({ libraryEntries: [title], next: null }),
    ]);
    const openGame = mock((_instance: Instance) => {});
    await act(async () => root.render(createElement(RezicsShelf, { api: handlers, instances, openGame })));
    expect(requests).toHaveLength(0);
    await click('Request access');
    expect(text()).toContain(offer.user_code);
    expect(requests).toHaveLength(1);
    await click('Open verification page');
    expect(external).toHaveBeenCalledWith(verificationUri);
    await act(async () => resume());
    expect(text()).toContain('Title');
    for (const sensitive of [offer.user_code, offer.device_code, token]) expect(text()).not.toContain(sensitive);
    await click('Open Second copy');
    expect(openGame).toHaveBeenCalledWith(instances[1]!);
    expect(requests).toHaveLength(3);
  });
});

test('an abandoned code request cannot publish a late offer or interfere with the next request', async () => {
  const start = Promise.withResolvers<Response>();
  const { handlers, requests } = setup([async () => start.promise, response({ error: 'slow_down' }, 429)]);
  const first = randomUUID();
  const begin = handlers.beginRezicsShelf(first, 'video-games');
  const cancel = handlers.cancelRezicsShelf(first);
  expect(requests[0]!.init.signal!.aborted).toBe(true);
  expect(await handlers.beginRezicsShelf(randomUUID(), 'visual-novels')).toEqual({ status: 'limited' });
  start.resolve(response(offer));
  await cancel;
  expect(await begin).toEqual({ status: 'cancelled' });
  await expect(handlers.openRezicsShelfVerification(first)).rejects.toThrow('no longer available');
  expect(requests).toHaveLength(2);
});
