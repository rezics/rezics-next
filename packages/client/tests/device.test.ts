import { expect, test } from 'bun:test';
import {
  createLibraryDeviceClient,
  createPersonalAgentClient,
  deviceAccess,
  validPersonalAgentGrant,
} from '../src/device.ts';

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
  const clock = {
    now: () => now,
    wait: async (ms: number, signal: AbortSignal) => {
      signal.throwIfAborted();
      now += ms;
    },
  };
  return {
    client: createLibraryDeviceClient(issuer, catalog, fetcher, clock),
    personal: createPersonalAgentClient(issuer, catalog, fetcher, clock),
    requests,
  };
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
    client_id: 'rezics-library',
    resource: 'https://api.rezics.test',
    scope: scopes,
  });
  for (const { form } of requests.slice(1)) {
    expect(form).toEqual({
      client_id: 'rezics-library',
      resource: 'https://api.rezics.test',
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: deviceCode,
    });
  }
  await access.revoke();
  expect(requests.at(-1)).toMatchObject({
    path: '/revoke',
    form: {
      client_id: 'rezics-library',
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
  expect(() => createLibraryDeviceClient(undefined, catalog)).toThrow('configure both endpoints');
  expect(() => createLibraryDeviceClient(issuer, 'https://elsewhere.example')).toThrow('configure both endpoints');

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

const issuedAt = Math.floor(Date.now() / 1000);
const approval = {
  account_id: '01943db0-5926-7405-8a5a-44c14ef38863',
  grant_id: 'a'.repeat(43),
  scope: 'agent_memos:create agent_memos:read',
  access_token: 'e30.' + Buffer.from(JSON.stringify({ iat: issuedAt })).toString('base64url') + '.fixture',
  token_type: 'DPoP',
  expires_in: 300,
  refresh_token: 'fixture.' + 'b'.repeat(43),
  refresh_expires_in: 3_600,
  agent_lifetime: 'session',
  approval_expires_at: issuedAt + 28_800,
};

test('personal and Library grants stay separate through approval, reduction, rotation and revocation', async () => {
  const renewal = {
    ...approval,
    scope: 'agent_memos:read',
    refresh_token: 'fixture.' + 'c'.repeat(43),
    refresh_expires_in: 7_200,
  };
  const { client, personal, requests } = fixture(
    Response.json(offer),
    Response.json(approval),
    Response.json(renewal),
    new Response(null),
  );
  const signal = new AbortController().signal;
  const requested = ['agent_memos:read', 'agent_memos:create'];
  await expect(client.approveDevice('Desk', requested, () => {}, signal)).rejects.toThrow();
  await expect(personal.approveDevice('Desk', scopes.split(' '), () => {}, signal)).rejects.toThrow();
  await expect(personal.approveDevice('', requested, () => {}, signal)).rejects.toThrow();
  expect(requests).toHaveLength(0);

  const { grant } = await personal.approveDevice('Desk', requested, () => {}, signal);
  expect(requests[0]?.form).toEqual({
    client_id: 'rezics-personal-agent',
    resource: 'https://api.rezics.test',
    device_name: 'Desk',
    scope: requested.join(' '),
  });
  expect(grant).toMatchObject({ lifetime: 'session', approvedUntil: approval.approval_expires_at * 1000 });
  expect(validPersonalAgentGrant({ ...grant, clientId: 'rezics-library' })).toBe(false);
  expect(validPersonalAgentGrant({ ...grant, approvedUntil: undefined })).toBe(false);
  await expect(client.renewDevice(grant)).rejects.toThrow();
  await expect(client.revoke(grant)).rejects.toThrow();
  expect(requests).toHaveLength(2);

  const { grant: reduced } = await personal.renewDevice(grant);
  expect(reduced.scopes).toEqual(['agent_memos:read']);
  expect(reduced.refreshUntil).toBe(grant.refreshUntil);
  await personal.revoke(reduced);
  expect(requests.map(({ form }) => form.client_id)).toEqual(Array(4).fill('rezics-personal-agent'));
  expect(requests[2]?.form.refresh_token).toBe(approval.refresh_token);
  expect(requests[3]?.form.token).toBe(renewal.refresh_token);
});

test('personal approval requires an explicit browser lifetime and rejects broader scopes or deadlines', async () => {
  const readOnly = { ...approval, scope: 'agent_memos:read' };
  for (const reply of [
    approval,
    { ...readOnly, agent_lifetime: undefined },
    { ...readOnly, agent_lifetime: 'once' },
    { ...readOnly, approval_expires_at: undefined },
    { ...readOnly, approval_expires_at: approval.approval_expires_at + 1 },
    { ...readOnly, refresh_expires_in: 28_801 },
    {
      ...readOnly,
      agent_lifetime: 'extended',
      refresh_expires_in: 2_592_001,
      approval_expires_at: approval.approval_expires_at + 3_000_000,
    },
  ]) {
    const { personal, requests } = fixture(Response.json(offer), Response.json(reply), new Response(null));
    await expect(
      personal.approveDevice('Desk', ['agent_memos:read'], () => {}, new AbortController().signal),
    ).rejects.toThrow('invalid device session');
    expect(requests.at(-1)).toMatchObject({
      path: '/revoke',
      form: { token_type_hint: 'refresh_token', token: approval.refresh_token },
    });
  }
});

test('only the extended idle deadline slides and rotations cannot change the browser decision', async () => {
  const extended = {
    ...approval,
    agent_lifetime: 'extended',
    approval_expires_at: issuedAt + 7_776_000,
  };
  const renewal = { ...extended, refresh_token: 'fixture.' + 'd'.repeat(43), refresh_expires_in: 2_592_000 };
  const open = async (first: typeof approval, next: typeof approval) => {
    const { personal } = fixture(Response.json(offer), Response.json(first), Response.json(next));
    const { grant } = await personal.approveDevice(
      'Desk',
      first.scope.split(' '),
      () => {},
      new AbortController().signal,
    );
    return { grant, personal };
  };
  const { grant, personal } = await open(extended, renewal);
  const { grant: renewed } = await personal.renewDevice(grant);
  expect(renewed.refreshUntil).toBeGreaterThan(grant.refreshUntil);
  expect(renewed.approvedUntil).toBe(grant.approvedUntil);
  for (const change of [{ agent_lifetime: 'day' }, { approval_expires_at: approval.approval_expires_at - 1 }]) {
    const pair = await open(approval, { ...approval, refresh_token: renewal.refresh_token, ...change });
    await expect(pair.personal.renewDevice(pair.grant)).rejects.toThrow('invalid device session');
  }
});

test('signed fetch drops explicit cookies and refuses credentials in a URL or a non-API path', async () => {
  const { personal } = fixture(Response.json(offer), Response.json(approval));
  const { grant, token } = await personal.approveDevice(
    'Desk',
    approval.scope.split(' '),
    () => {},
    new AbortController().signal,
  );
  const sent: Request[] = [];
  const signed = deviceAccess(catalog, token, grant.key).signedFetch((async (input, init) => {
    sent.push(new Request(input, init));
    return new Response(null);
  }) as typeof fetch);
  await expect(signed('http://user@127.0.0.1:3300/v1/openapi.json')).rejects.toThrow('Untrusted');
  await expect(signed(catalog + '/v1/../token')).rejects.toThrow('Untrusted');
  await signed(new Request(catalog + '/v1/openapi.json', { headers: { Cookie: 'fixture' } }));
  expect(sent).toHaveLength(1);
  expect(sent[0]?.headers.has('cookie')).toBe(false);
  expect(sent[0]?.headers.get('authorization')).toBe('DPoP ' + token);
});
