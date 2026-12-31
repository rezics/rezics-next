import { expect, mock, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { interactiveBodyLimit } from '@rezics/operations/interactive-post';
import { interactiveRequest } from '../src/interactive/transport/index.ts';
import { isInteractiveAction } from '../src/interactive/transport/origin.ts';
import { openInteractive } from '../src/interactive/transport/output.ts';
import { renderInteractive } from '../src/interactive/transport/renderer.ts';
import type { InteractiveEnv } from '../src/interactive/transport/tickets.ts';
import { securityHeaders } from '../src/security/headers.ts';
import type { SessionEnv } from '../src/session/client.ts';
import { randomId, SESSION_COOKIE } from '../src/session/cookies.ts';
import { newCsrfToken } from '../src/session/csrf.ts';
import { prepareSession } from '../src/session/request.ts';
import type { InteractiveTicket } from '../src/session/store.ts';

mock.module('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      readonly ctx: unknown,
      readonly env: unknown,
    ) {}
  },
}));
const { SessionStore } = await import('../src/session/store.ts');

const site = 'https://www.example.co.uk';
const renderer = 'https://run.example.net';
const action = renderer + '/launch';
const origins = {
  SITE_ORIGINS: site,
  INTERACTIVE_RENDERER_ORIGIN: renderer,
  KERNEL_ORIGIN: 'https://api.example.co.uk',
};
const id = '0193ca00-0000-7000-8000-000000000021';
const target = { purpose: 'read', threadId: id, postId: id, revisionId: id };
const script = 'document.body.textContent=42';
const html = '<!doctype html><script>' + script + '</script>';
const hash = (text: string) => createHash('sha256').update(text);
const decision = {
  packageVersionId: id,
  key: 'i/22/0193ca00-0000-7000-8000-000000000022',
  byteCount: html.length,
  sha256: hash(html).digest('hex'),
  scriptHashes: [hash(script).digest('base64')],
  styleHashes: [hash('body{}').digest('base64')],
};

function form(ticket: string, headers: Record<string, string> = {}, url = action) {
  return new Request(url, {
    method: 'POST',
    headers: {
      origin: site,
      'sec-fetch-site': 'cross-site',
      'sec-fetch-dest': 'iframe',
      'sec-fetch-mode': 'navigate',
      'content-type': 'application/x-www-form-urlencoded',
      ...headers,
    },
    body: 'ticket=' + ticket,
  });
}

test('only an isolated destination can enter both routed app directives', () => {
  const policy = (origin: string, kind: 'app' | 'standalone' = 'app', sites = site) =>
    securityHeaders(new Request(site + '/en/'), 'nonce', '', false, kind, {
      ...origins,
      SITE_ORIGINS: sites,
      INTERACTIVE_RENDERER_ORIGIN: origin,
    })
      .get('content-security-policy')!
      .split('; ')
      .filter((entry) => entry.includes('/launch'));
  expect(policy(renderer)).toEqual([
    'frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com/embed/ ' + action,
    "form-action 'self' " + action,
  ]);
  expect(policy(renderer, 'standalone')).toEqual([]);
  expect(policy(renderer, 'app', site + ',https://blogs.example.net')).toEqual([]);
  for (const invalid of [
    '',
    'https://cdn.example.co.uk',
    'https://example.co.uk',
    renderer + '/',
    renderer + ':3000',
    'http://run.example.net',
    'https://user:password@run.example.net',
  ])
    expect(policy(invalid)).toEqual([]);
  expect(isInteractiveAction('http://localhost:3000/launch', 'http://127.0.0.1:3000')).toBe(true);
  expect(isInteractiveAction('http://127.0.0.1:3001/launch', 'http://127.0.0.1:3000')).toBe(false);
});

test('direct visits, unregistered sites and malformed form posts never attempt redemption', async () => {
  const ticket = randomId();
  const open = mock(async () => null);
  for (const request of [
    new Request(action),
    form(ticket, {}, action + '?id=1'),
    form(ticket, { origin: 'https://guest.example.org' }),
    form(ticket, { 'sec-fetch-mode': 'cors' }),
    form(ticket, { 'sec-fetch-dest': 'document' }),
    form(ticket, { 'sec-fetch-site': 'same-site' }),
    form(ticket, { authorization: 'Bearer token' }),
    form(ticket + '&ticket=' + ticket),
    form('!'.repeat(43)),
    form(ticket, { 'content-length': '1000' }),
  ])
    expect((await renderInteractive(request, origins, open)).status).toBe(404);
  expect(open).not.toHaveBeenCalled();
  const refused = await renderInteractive(form(ticket), origins, open);
  expect(refused.status).toBe(404);
  const body = await refused.text();
  expect(body).toContain('rezics.interactive.failed');
  expect(body).not.toContain(ticket);
  const signal = body.split('<script>')[1]!.split('</script>')[0]!;
  expect(refused.headers.get('content-security-policy')).toContain("'sha256-" + hash(signal).digest('base64') + "'");
});

// Execute the real ticket transaction. The fake storage serializes transactions on the same object.
function sessionFixture() {
  const cookie = randomId();
  const csrfToken = newCsrfToken();
  const current = {
    kind: 'session',
    subject: 'reader',
    accessToken: 'first',
    csrfToken,
    expiresAt: Date.now() + 300_000,
    accessExpiresAt: Date.now() + 300_000,
  };
  const session = new Map<string, unknown>([['record', current]]);
  const records = new Map<string, InteractiveTicket>();
  const stores = new Map<string, InstanceType<typeof SessionStore>>();
  const objectId = (name: string) => hash(name).digest('hex');
  const env: SessionEnv & InteractiveEnv = {
    ...origins,
    AUTH_ISSUER: 'https://auth.example.co.uk',
    WEBSITE_CLIENT_ID: 'website',
    WEBSITE_CLIENT_KEY: 'fixture',
    API_RESOURCE: origins.KERNEL_ORIGIN,
    WEBSITE_SCOPES: 'openid',
    SESSIONS: {
      idFromName: objectId,
      idFromString: (id: string) => id,
      get(name: string) {
        const issuing = name === objectId(cookie);
        if (!stores.has(name)) {
          let settled = Promise.resolve();
          const transaction = {
            get: (key: string) => (issuing ? session.get(key) : records.get(name)),
            put: (key: string, value: InteractiveTicket) =>
              issuing ? session.set(key, value) : records.set(name, value),
            delete: () => records.delete(name),
            setAlarm() {},
            deleteAlarm() {},
          };
          const storage = {
            ...transaction,
            transaction<T>(run: (store: typeof transaction) => Promise<T>) {
              const result = settled.then(() => run(transaction));
              settled = result.then(
                () => undefined,
                () => undefined,
              );
              return result;
            },
          };
          stores.set(name, new SessionStore({ storage } as unknown as DurableObjectState, env));
        }
        return stores.get(name)!;
      },
    } as unknown as SessionEnv['SESSIONS'],
  };
  const launch = async () => {
    const request = new Request(site + '/media/interactive/launch', {
      method: 'POST',
      headers: {
        origin: site,
        'content-type': 'application/json',
        cookie: SESSION_COOKIE + '=' + cookie,
        'x-csrf-token': csrfToken,
      },
      body: JSON.stringify(target),
    });
    await prepareSession(request, env, { interactiveLaunch: true });
    const response = await interactiveRequest(request, env);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const proof = (await response.json()) as { ticket: string };
    expect(proof).toEqual({ ticket: expect.stringMatching(/^[a-zA-Z0-9_-]{43}$/), action });
    expect(JSON.stringify([...records.values()])).not.toContain(cookie);
    return proof.ticket;
  };
  const run = (ticket: string) => renderInteractive(form(ticket), env, (...args) => openInteractive(env, ...args));
  const issuing = env.SESSIONS.get(env.SESSIONS.idFromName(cookie));
  return { env, records, current, launch, run, session, issuing };
}

test('session replacement retires issued tickets even when Account still permits the previous credential', async () => {
  const { issuing, launch, run } = sessionFixture();
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(decision));
  try {
    const ticket = await launch();
    await issuing.retireInteractiveTickets();
    expect((await issuing.credential()).status).toBe('active');
    expect((await run(ticket)).status).toBe(404);
    await expect(launch()).rejects.toMatchObject({ problem: { status: 403 } });
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    fetch.mockRestore();
  }
});

test('redemption rechecks the session, exact revision and package before the only permitted object read', async () => {
  const { env, current, launch, run, records, session } = sessionFixture();
  let admitted: typeof decision | null = decision;
  let payload = html;
  let measured: ArrayBuffer | undefined;
  const requests: Request[] = [];
  const storage = mock(async (_key: string) => ({
    body: new Response(payload).body,
    size: payload.length,
    checksums: { sha256: measured },
    customMetadata: { sha256: decision.sha256 },
  }));
  env.MEDIA = { get: storage } as unknown as Pick<R2Bucket, 'get'>;
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    requests.push(new Request(input, init));
    return admitted ? Response.json(admitted) : Response.json({ code: 'not_found' }, { status: 404 });
  });
  try {
    const expired = await launch();
    for (const record of records.values()) record.expiresAt = 0;
    expect((await run(expired)).status).toBe(404);
    const ended = await launch();
    session.delete('record');
    expect((await run(ended)).status).toBe(404);
    expect(requests).toHaveLength(2);
    session.set('record', current);
    const denied = await launch();
    admitted = null;
    expect((await run(denied)).status).toBe(404);
    admitted = decision;
    expect((await run(denied)).status).toBe(404);
    expect(requests).toHaveLength(4);
    const replaced = await launch();
    admitted = { ...decision, packageVersionId: '0193ca00-0000-7000-8000-000000000023' };
    expect((await run(replaced)).status).toBe(404);
    expect(storage).not.toHaveBeenCalled();

    admitted = decision;
    payload = html.replace('42', '43');
    expect((await run(await launch())).status).toBe(404);
    payload = html;
    measured = new ArrayBuffer(32);
    expect((await run(await launch())).status).toBe(404);
    measured = undefined;
    const ticket = await launch();
    current.accessToken = 'refreshed';
    const replies = await Promise.all([run(ticket), run(ticket)]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 404]);
    expect(records.size).toBe(0);
    expect(storage.mock.calls).toEqual([[decision.key], [decision.key], [decision.key]]);
    const request = requests.at(-1)!;
    expect(request.url).toBe(origins.KERNEL_ORIGIN + '/v1/interactive-posts/admission');
    expect(request.headers.get('authorization')).toBe('Bearer refreshed');
    expect(request.headers.has('cookie')).toBe(false);
    expect(await request.json()).toEqual(target);
    const reply = replies.find((response) => response.ok)!;
    expect(await reply.text()).toBe(html);
    expect(reply.headers.get('cache-control')).toContain('private, no-store');
    expect(reply.headers.get('referrer-policy')).toBe('no-referrer');
    const csp = reply.headers.get('content-security-policy')!.split('; ');
    expect(csp).toContain('sandbox allow-scripts');
    expect(csp).toContain('frame-ancestors ' + site);
    expect(csp).toContain("script-src 'sha256-" + decision.scriptHashes[0] + "'");
    expect(csp).toContain("style-src 'unsafe-hashes' 'sha256-" + decision.styleHashes[0] + "'");
    expect(csp).toContain("connect-src 'none'");
  } finally {
    fetch.mockRestore();
  }
});

test('the local media port accepts only an exact object read and never receives the user credential', async () => {
  const { env, run, launch } = sessionFixture();
  env.LOCAL_MEDIA_ORIGIN = 'http://127.0.0.1:3100';
  env.LOCAL_MEDIA_TOKEN = 'private-local';
  const reads: Request[] = [];
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.url.startsWith(origins.KERNEL_ORIGIN)) return Response.json(decision);
    reads.push(request);
    return new Response(html, {
      headers: { 'content-type': 'application/octet-stream', 'content-length': String(html.length) },
    });
  });
  try {
    expect(await (await run(await launch())).text()).toBe(html);
    env.LOCAL_MEDIA_ORIGIN = 'https://storage.example.net';
    expect((await run(await launch())).status).toBe(404);
    expect(reads).toHaveLength(1);
    const read = reads[0]!;
    expect(read.url).toBe('http://127.0.0.1:3100/_local/media/' + decision.key);
    expect(read.redirect).toBe('manual');
    expect(read.headers.get('x-interactive-size')).toBe(String(html.length));
    expect(read.headers.get('x-interactive-sha256')).toBe(decision.sha256);
    expect(read.headers.get('x-local-media-key')).toBe('private-local');
    expect(read.headers.has('authorization')).toBe(false);
    expect(read.headers.has('cookie')).toBe(false);
  } finally {
    fetch.mockRestore();
  }
});

test('the website proxies only bounded public operations and strips upstream credentials', async () => {
  const calls: Request[] = [];
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push(new Request(input, init));
    return Response.json({}, { headers: { 'set-cookie': 'credential=value' } });
  });
  const post = (operation: string, key = '', body = '{}') =>
    interactiveRequest(
      new Request(site + '/media/interactive/' + operation, {
        method: 'POST',
        body,
        headers: {
          authorization: 'Bearer author',
          'content-type': 'application/json',
          'x-csrf-token': 'private',
          ...(key ? { 'idempotency-key': key } : {}),
        },
      }),
      origins,
    );
  try {
    expect((await post('admission')).status).toBe(404);
    expect((await post('toString')).status).toBe(404);
    expect((await post('append', 'bare')).status).toBe(400);
    expect((await post('append', '"chunk"', ' '.repeat(interactiveBodyLimit('append') + 1))).status).toBe(413);
    const response = await post(
      'append',
      '"chunk"',
      JSON.stringify({ packageVersionId: id, index: 0, sha256: decision.sha256, base64: 'A'.repeat(1_398_102) + '==' }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers.get('idempotency-key')).toBe('"chunk"');
    expect(calls[0]!.headers.has('x-csrf-token')).toBe(false);
    expect(calls[0]!.url).toBe(origins.KERNEL_ORIGIN + '/v1/interactive-posts/append');
  } finally {
    fetch.mockRestore();
  }
});

test('private review covers require the submitted version and return only the verified WebP derivative', async () => {
  const payload = 'RIFF....WEBP';
  const key = 'm/' + id + '/webp-640';
  const expected = { approvalId: id, expectedVersion: 2 };
  const cover = { key, byteCount: payload.length, sha256: hash(payload).digest('hex'), mediaType: 'image/webp' };
  const env = { ...origins, LOCAL_MEDIA_ORIGIN: 'http://127.0.0.1:3100', LOCAL_MEDIA_TOKEN: 'private-local' };
  const admissions: Request[] = [];
  const reads: Request[] = [];
  let allowed = true;
  let selected = key;
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.url.startsWith(origins.KERNEL_ORIGIN)) {
      admissions.push(request);
      return allowed
        ? Response.json({ ...cover, key: selected })
        : Response.json({ code: 'conflict', key }, { status: 409 });
    }
    reads.push(request);
    return new Response(payload, { headers: { 'content-length': String(payload.length) } });
  });
  const preview = (body: unknown) =>
    interactiveRequest(
      new Request(site + '/media/interactive/cover', {
        method: 'POST',
        headers: { origin: site, authorization: 'Bearer reviewer', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      env,
    );
  try {
    expect((await preview({ ...expected, key })).status).toBe(400);
    expect((await preview({ approvalId: id })).status).toBe(400);
    expect(admissions).toHaveLength(0);
    const response = await preview(expected);
    expect(admissions[0]!.url).toBe(origins.KERNEL_ORIGIN + '/v1/interactive-posts/cover');
    expect(await admissions[0]!.json()).toEqual(expected);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(response.headers.get('cache-control')).toContain('private, no-store');
    expect(response.headers.get('content-disposition')).not.toContain(id);
    expect(await response.text()).toBe(payload);
    selected = 'm/' + id + '/original';
    expect((await preview(expected)).status).toBe(502);
    allowed = false;
    const stale = await preview(expected);
    expect(stale.status).toBe(409);
    expect(await stale.text()).not.toContain(key);
    expect(reads).toHaveLength(1);
    expect(reads[0]!.url).toBe(env.LOCAL_MEDIA_ORIGIN + '/_local/media/' + key);
    expect(reads[0]!.headers.get('x-local-media-key')).toBe(env.LOCAL_MEDIA_TOKEN);
    expect(reads[0]!.headers.has('authorization')).toBe(false);
  } finally {
    fetch.mockRestore();
  }
});
