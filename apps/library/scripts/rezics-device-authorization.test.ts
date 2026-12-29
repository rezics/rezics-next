import { expect, test } from 'bun:test';
import { createRezicsDeviceClient } from './rezics-device-authorization';

const deviceCode = 'device_code_for_fixture_only_0123456';
const accessToken = 'fixture.access.token';
const scopes = 'library_entry:list progress_session:list';
const issuer = 'http://127.0.0.1:3200';
const catalog = 'http://127.0.0.1:3300';
const verification = `${issuer}/device`;
const offer = {
  device_code: deviceCode,
  user_code: 'WX98-KM27',
  verification_uri: verification,
  expires_in: 60,
};

function fixture(...replies: (Response | Error)[]) {
  let now = 0;
  const requests: { path: string; at: number; form: Record<string, string>; redirect: RequestRedirect | undefined }[] =
    [];
  const fetcher: typeof fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      requests.push({
        path: new URL(String(input)).pathname,
        at: now,
        form: Object.fromEntries(init?.body as URLSearchParams),
        redirect: init?.redirect,
      });
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      if (!reply) throw new Error('Unexpected OAuth request.');
      return reply;
    },
    { preconnect: fetch.preconnect },
  );
  const client = createRezicsDeviceClient(issuer, catalog, fetcher, {
    now: () => now,
    wait: async (ms, signal) => {
      signal.throwIfAborted();
      now += ms;
    },
  });
  return { client, requests };
}

const oauthError = (error: string, status = 400) => Response.json({ error }, { status });

test('shows the short code, backs off, and revokes only when asked', async () => {
  const { client, requests } = fixture(
    Response.json(offer),
    oauthError('authorization_pending'),
    oauthError('slow_down', 429),
    new Error('socket closed'),
    Response.json({ access_token: accessToken, token_type: 'DPoP', expires_in: 300, scope: scopes }),
    new Response(null, { status: 200 }),
  );
  const codes: string[][] = [];
  const access = await client.authorize((code, url) => codes.push([code, url]), new AbortController().signal);
  const { token } = access;
  expect(token).toBe(accessToken);
  expect(codes).toEqual([[offer.user_code, verification]]);
  expect(requests.map(({ path, at }) => [path, at])).toEqual([
    ['/device_authorization', 0],
    ['/token', 5_000],
    ['/token', 10_000],
    ['/token', 20_000],
    ['/token', 40_000],
  ]);
  expect(requests[0]?.form).toEqual({
    client_id: 'rezics-launcher',
    resource: 'https://api.rezics.test',
    scope: scopes,
  });
  for (const { form } of requests.slice(1)) {
    expect(form).toEqual({
      client_id: 'rezics-launcher',
      resource: 'https://api.rezics.test',
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: deviceCode,
    });
  }
  await access.revoke();
  expect(requests.at(-1)).toMatchObject({
    path: '/revoke',
    form: {
      client_id: 'rezics-launcher',
      resource: 'https://api.rezics.test',
      token,
      token_type_hint: 'access_token',
    },
  });
  expect(requests.every(({ redirect }) => redirect === 'manual')).toBe(true);
});

test('stops immediately on a terminal denial and never polls after local expiry or cancellation', async () => {
  const denied = fixture(Response.json(offer), oauthError('access_denied'));
  const signal = new AbortController().signal;
  await expect(denied.client.authorize(() => {}, signal)).rejects.toThrow('was denied');
  expect(denied.requests).toHaveLength(2);

  const expired = fixture(Response.json({ ...offer, interval: 5, expires_in: 8 }), oauthError('authorization_pending'));
  await expect(expired.client.authorize(() => {}, signal)).rejects.toThrow('device code expired');
  expect(expired.requests).toHaveLength(2);

  const canceled = fixture(Response.json(offer));
  const controller = new AbortController();
  await expect(
    canceled.client.authorize(() => controller.abort(new Error('Stopped.')), controller.signal),
  ).rejects.toThrow('Stopped.');
  expect(canceled.requests).toHaveLength(1);
});

test('keeps mismatched issuer addresses, redirect targets and invalid short codes out of terminal output', async () => {
  expect(() => createRezicsDeviceClient(undefined, catalog)).toThrow('configure both endpoints');
  expect(() => createRezicsDeviceClient(issuer, 'https://elsewhere.example')).toThrow('configure both endpoints');

  const addresses = [
    { ...offer, verification_uri: 'https://elsewhere.example/device' },
    { ...offer, verification_uri: `${verification}?code=${deviceCode}` },
    { ...offer, user_code: 'INVALID\r\n' },
  ];
  for (const malformed of addresses) {
    const { client, requests } = fixture(Response.json(malformed));
    let prompt = false;
    const signal = new AbortController().signal;
    await expect(
      client.authorize(() => {
        prompt = true;
      }, signal),
    ).rejects.toThrow('invalid device authorization offer');
    expect(prompt).toBe(false);
    expect(requests).toHaveLength(1);
  }
});

test('a device exchange refuses a bearer response even with the reviewed scope', async () => {
  const { client } = fixture(
    Response.json(offer),
    Response.json({ access_token: accessToken, token_type: 'Bearer', expires_in: 300, scope: scopes }),
  );
  await expect(client.authorize(() => {}, new AbortController().signal)).rejects.toThrow('invalid device session');
});
