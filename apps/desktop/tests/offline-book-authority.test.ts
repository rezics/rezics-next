import { expect, spyOn, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { OfflineBookAuthority } from '../src/offline-book-authority';

const origin = 'https://rezics.test';
type WebsiteCookie = { value: string; expiresAt: number };
const expiresAt = Date.now() + 60 * 60 * 1_000;
const cookieA: WebsiteCookie = { value: 'A'.repeat(43), expiresAt };
const cookieANew: WebsiteCookie = { value: 'N'.repeat(43), expiresAt };
const cookieB: WebsiteCookie = { value: 'B'.repeat(43), expiresAt };
const tempRoot = resolve(import.meta.dirname, '../.temp');
const unavailable = { state: 'unavailable' } as const;

async function withProfile(run: (file: string, profile: string) => Promise<void>) {
  mkdirSync(tempRoot, { recursive: true, mode: 0o700 });
  const profile = mkdtempSync(join(tempRoot, 'book-viewer-'));
  try {
    await run(join(profile, 'viewer.json'), profile);
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
}

function viewer(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(value, {
    status,
    headers: {
      'cache-control': 'private, no-store',
      'x-rezics-book-download-viewer': '1',
      ...headers,
    },
  });
}

const unreachable = async () => {
  throw new Error('net::ERR_CONNECTION_REFUSED');
};

test('persists only the scoped account and cookie digests and recognizes a renewed account', async () => {
  await withProfile(async (bindingFile, profile) => {
    let cookie = cookieA;
    const authority = new OfflineBookAuthority({
      origin,
      bindingFile,
      readCookie: async () => cookie,
      fetchViewer: async (url, signal) => {
        expect(url).toBe(origin + '/_desktop/book-download-viewer');
        expect(signal.aborted).toBe(false);
        return viewer({ state: 'signed-in', subject: 'fixture-alice' });
      },
    });
    const first = await authority.resolve();
    if (first.state !== 'online') throw new Error('Expected a verified Website account.');
    expect(first.owner.origin).toBe(origin);
    expect(first.owner.account).toMatch(/^[0-9a-f]{64}$/u);
    expect(first.fingerprint).toMatch(/^[0-9a-f]{64}$/u);
    expect(first.fingerprint).not.toBe(first.owner.account);
    expect(first.expiresAt).toBe(cookieA.expiresAt);
    expect(await authority.stillCurrent(first)).toBe(true);
    expect(readFileSync(bindingFile, 'utf8')).not.toContain('fixture-alice');
    expect(readFileSync(bindingFile, 'utf8')).not.toContain(cookieA.value);
    expect(readdirSync(profile)).toEqual(['viewer.json']);
    if (process.platform !== 'win32') expect(statSync(bindingFile).mode & 0o777).toBe(0o600);

    cookie = cookieANew;
    authority.invalidate();
    expect(await authority.stillCurrent(first)).toBe(false);
    const renewed = await authority.resolve();
    if (renewed.state !== 'online') throw new Error('Expected the renewed Website account.');
    expect(renewed.owner).toEqual(first.owner);
    expect(renewed.fingerprint).not.toBe(first.fingerprint);
    const cold = (cookie: WebsiteCookie | null, site = origin) =>
      new OfflineBookAuthority({ origin: site, bindingFile, readCookie: async () => cookie, fetchViewer: unreachable });
    expect(await cold(cookieANew).resolve()).toMatchObject({ state: 'offline', owner: first.owner });
    expect(await cold(cookieA).resolve()).toEqual(unavailable);
    expect(await cold(cookieANew, 'https://other.test').resolve()).toEqual(unavailable);
    expect(await cold(null).resolve()).toEqual(unavailable);
  });
});

test('expiration ends an unchanged cookie observation and prevents a new offline launch', async () => {
  await withProfile(async (bindingFile) => {
    const clock = spyOn(Date, 'now').mockReturnValue(cookieA.expiresAt - 1);
    try {
      const options = { origin, bindingFile, readCookie: async () => cookieA };
      const live = new OfflineBookAuthority({
        ...options,
        fetchViewer: async () => viewer({ state: 'signed-in', subject: 'fixture-alice' }),
      });
      const cold = () => new OfflineBookAuthority({ ...options, fetchViewer: unreachable });
      const online = await live.resolve();
      expect(online).toMatchObject({ state: 'online', expiresAt: cookieA.expiresAt });
      const local = cold();
      const offline = await local.resolve();
      expect(offline).toMatchObject({ state: 'offline', expiresAt: cookieA.expiresAt });
      expect(await live.stillCurrent(online)).toBe(true);
      expect(await local.stillCurrent(offline)).toBe(true);

      clock.mockReturnValue(cookieA.expiresAt);
      expect(await live.stillCurrent(online)).toBe(false);
      expect(await local.stillCurrent(offline)).toBe(false);
      expect(await cold().resolve()).toEqual(unavailable);
    } finally {
      clock.mockRestore();
    }
  });
});

test('a pending Website response cannot authorize a cookie that has expired', async () => {
  await withProfile(async (bindingFile) => {
    const clock = spyOn(Date, 'now').mockReturnValue(cookieA.expiresAt - 1);
    try {
      const entered = Promise.withResolvers<void>();
      const delayed = Promise.withResolvers<Response>();
      const authority = new OfflineBookAuthority({
        origin,
        bindingFile,
        readCookie: async () => cookieA,
        fetchViewer: async () => {
          entered.resolve();
          return delayed.promise;
        },
      });
      const pending = authority.resolve();
      await entered.promise;
      clock.mockReturnValue(cookieA.expiresAt);
      delayed.resolve(viewer({ state: 'signed-in', subject: 'fixture-alice' }));
      expect(await pending).toEqual(unavailable);
      expect(existsSync(bindingFile)).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });
});

test('a signed-out response disarms a stale account, and a clean signed-out session can be retained separately', async () => {
  await withProfile(async (bindingFile) => {
    let cookie: WebsiteCookie | null = cookieA;
    let observation = { state: 'signed-in', subject: 'fixture-alice' } as { state: string; subject?: string };
    const options = { origin, bindingFile, readCookie: async () => cookie };
    const live = new OfflineBookAuthority({ ...options, fetchViewer: async () => viewer(observation) });
    const offline = () => new OfflineBookAuthority({ ...options, fetchViewer: unreachable });
    const account = await live.resolve();
    expect(existsSync(bindingFile)).toBe(true);
    observation = { state: 'signed-out' };
    expect(await live.resolve()).toMatchObject({ state: 'online', owner: { origin, account: 'anonymous' } });
    expect(await live.stillCurrent(account)).toBe(false);
    expect(existsSync(bindingFile)).toBe(false);
    expect(await offline().resolve()).toEqual(unavailable);

    cookie = null;
    live.invalidate();
    expect(await live.resolve()).toMatchObject({ state: 'online', fingerprint: null, expiresAt: null });
    expect(await offline().resolve()).toMatchObject({
      state: 'offline',
      owner: { origin, account: 'anonymous' },
      fingerprint: null,
      expiresAt: null,
    });
  });
});

test.each([
  ['HTTP refusal', () => viewer({ state: 'signed-in', subject: 'fixture-alice' }, 403)],
  ['unconfigured Website', () => viewer({ state: 'unavailable' }, 503)],
  [
    'wrong admission marker',
    () =>
      viewer({ state: 'signed-in', subject: 'fixture-alice' }, 200, {
        'x-rezics-book-download-viewer': 'wrong',
      }),
  ],
  ['missing private cache directive', () => viewer({ state: 'signed-out' }, 200, { 'cache-control': 'no-store' })],
  ['oversized response', () => viewer({ state: 'signed-in', subject: 'x'.repeat(1024) })],
  ['unexpected viewer fields', () => viewer({ state: 'signed-in', subject: 'fixture-alice', extra: true })],
  ['TLS failure', () => Promise.reject(new Error('net::ERR_CERT_AUTHORITY_INVALID'))],
  ['redirect failure', () => Promise.reject(new Error('net::ERR_UNSAFE_REDIRECT'))],
  ['control timeout', () => Promise.reject(new DOMException('Timed out', 'TimeoutError'))],
  ['unrecognized transport', () => Promise.reject(new Error('fetch failed: net::ERR_CONNECTION_REFUSED'))],
] as const)('fails closed for %s even when a matching cached account exists', async (_name, fail) => {
  await withProfile(async (bindingFile) => {
    const options = { origin, bindingFile, readCookie: async () => cookieA };
    const initial = new OfflineBookAuthority({
      ...options,
      fetchViewer: async () => viewer({ state: 'signed-in', subject: 'fixture-alice' }),
    });
    expect((await initial.resolve()).state).toBe('online');
    const denied = new OfflineBookAuthority({ ...options, fetchViewer: async () => fail() });
    expect(await denied.resolve()).toEqual(unavailable);
  });
});

test('rejects ambiguous or invalid cookie inputs without requesting a viewer', async () => {
  await withProfile(async (bindingFile) => {
    for (const input of [undefined, { ...cookieA, value: 'malformed' }, { ...cookieA, expiresAt: Infinity }]) {
      let fetched = false;
      const authority = new OfflineBookAuthority({
        origin,
        bindingFile,
        readCookie: async () => input,
        fetchViewer: async () => {
          fetched = true;
          return viewer({ state: 'signed-out' });
        },
      });
      expect(await authority.resolve()).toEqual(unavailable);
      expect(fetched).toBe(false);
    }
  });
});

test('a reachable refusal prevents the preceding owner from returning in a later offline launch', async () => {
  await withProfile(async (bindingFile) => {
    const options = { origin, bindingFile, readCookie: async () => cookieA };
    const initial = new OfflineBookAuthority({
      ...options,
      fetchViewer: async () => viewer({ state: 'signed-in', subject: 'fixture-alice' }),
    });
    expect((await initial.resolve()).state).toBe('online');
    const refused = new OfflineBookAuthority({
      ...options,
      fetchViewer: async () => viewer({ state: 'unavailable' }, 403),
    });
    expect(await refused.resolve()).toEqual(unavailable);
    expect(await new OfflineBookAuthority({ ...options, fetchViewer: unreachable }).resolve()).toEqual(unavailable);
    expect(existsSync(bindingFile)).toBe(false);
  });
});

test('an A/B/A cookie transition retires delayed requests and the preceding A observation', async () => {
  await withProfile(async (bindingFile) => {
    let cookie = cookieA;
    let subject = 'fixture-alice';
    const entered = Promise.withResolvers<void>();
    const delayed = Promise.withResolvers<Response>();
    let defer = false;
    const authority = new OfflineBookAuthority({
      origin,
      bindingFile,
      readCookie: async () => cookie,
      fetchViewer: async () => {
        if (defer) {
          entered.resolve();
          return delayed.promise;
        }
        return viewer({ state: 'signed-in', subject });
      },
    });
    const first = await authority.resolve();
    defer = true;
    const old = authority.resolve();
    await entered.promise;
    defer = false;
    cookie = cookieB;
    subject = 'fixture-bob';
    authority.invalidate();
    const bob = await authority.resolve();
    cookie = cookieA;
    subject = 'fixture-alice';
    authority.invalidate();
    const alice = await authority.resolve();
    delayed.resolve(viewer({ state: 'signed-in', subject: 'stale-response' }));
    expect(await old).toEqual(unavailable);
    expect(await authority.stillCurrent(first)).toBe(false);
    expect(await authority.stillCurrent(bob)).toBe(false);
    expect(await authority.stillCurrent(alice)).toBe(true);
    if (first.state !== 'online' || bob.state !== 'online' || alice.state !== 'online')
      throw new Error('Expected the observed Website sessions.');
    expect(first.owner.account).not.toBe(bob.owner.account);
    expect(first.owner.account).toBe(alice.owner.account);
    expect(JSON.parse(readFileSync(bindingFile, 'utf8')).account).toBe(alice.owner.account);
  });
});
