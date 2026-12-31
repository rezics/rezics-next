import { PERSONAL_AGENT_CLIENT_ID, personalAgentLifetimeSeconds } from '@rezics/auth-contract';
import { proofClockSkewSeconds } from '@rezics/auth-contract/dpop';
import { expect, test } from 'bun:test';
import { calculateJwkThumbprint, decodeProtectedHeader } from 'jose';
import { randomUUID } from 'node:crypto';
import {
  connectPersonalAgent,
  disconnectPersonalAgent,
  resumePersonalAgent,
  type PersonalSessionStore,
} from '../src/personal-agent.ts';

// Local, synthetic issuer responses. Auth and Kernel cover actual token verification together.
function fixture(lifetime: 'once' | 'session' = 'session', issuerOffset = 0) {
  let version = 0;
  let value: unknown = null;
  const store: PersonalSessionStore = {
    load: () => ({ version, value: structuredClone(value) }),
    save(expected, next) {
      if (version !== expected) return false;
      version++;
      value = structuredClone(next);
      return true;
    },
  };
  const accountId = randomUUID();
  const issuer = 'https://auth.rezics.com';
  const origin = 'https://api.rezics.com';
  const permissions = ['agent_memos:create', 'agent_memos:read'];
  const grantId = 'g'.repeat(43);
  const now = () => Math.floor(Date.now() / 1000) + issuerOffset;
  const approvedUntil = now() + personalAgentLifetimeSeconds(lifetime);
  const controller = new AbortController();
  const host = { loseRotation: false, loseRevocation: false, cancelOnReply: false, scope: permissions.join(' ') };
  const requests: string[] = [];
  const calls: string[] = [];
  const secrets: string[] = [];
  let generation = 0;
  const fetcher = (async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const { jwk } = decodeProtectedHeader(headers.get('dpop')!);
    if (url.origin === origin) {
      expect(headers.get('authorization')).toBe('DPoP ' + secrets.at(-1));
      calls.push(url.pathname);
      return Response.json({ ok: true });
    }
    const fields = init?.body as URLSearchParams;
    expect(url.origin).toBe(issuer);
    expect(fields.get('client_id')).toBe(PERSONAL_AGENT_CLIENT_ID);
    requests.push(url.pathname);
    if (url.pathname === '/device_authorization')
      return Response.json({
        verification_uri: issuer + '/device',
        expires_in: 600,
        device_code: 'x'.repeat(43),
        user_code: 'ABCDE-FGHJK',
      });
    if (url.pathname === '/revoke') {
      if (host.loseRevocation) throw new Error('Lost response');
      return new Response(null, { status: 200 });
    }
    expect(url.pathname).toBe('/token');
    if (host.loseRotation) throw new Error('Lost response');
    const payload = {
      iat: now(),
      client_id: PERSONAL_AGENT_CLIENT_ID,
      iss: issuer,
      aud: origin,
      sub: accountId,
      sid: 'private-session',
      scope: host.scope,
      grant_id: grantId,
      cnf: { jkt: await calculateJwkThumbprint(jwk!) },
    };
    const access = 'e30.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.signature';
    const refresh = 'r'.repeat(43) + ++generation;
    secrets.push(refresh, access);
    if (host.cancelOnReply) controller.abort();
    return Response.json({
      token_type: 'DPoP',
      access_token: access,
      scope: host.scope,
      expires_in: 250,
      account_id: accountId,
      grant_id: grantId,
      refresh_token: refresh,
      refresh_expires_in: approvedUntil - now(),
      agent_lifetime: lifetime,
      approval_expires_at: approvedUntil,
    });
  }) as typeof fetch;
  return {
    accountId,
    approvedUntil,
    requests,
    calls,
    secrets,
    host,
    store,
    origin,
    connect: (expected = accountId) =>
      connectPersonalAgent(store, {
        accountId: expected,
        name: 'Desk',
        scopes: permissions,
        fetch: fetcher,
        signal: controller.signal,
        showCode() {},
        timing: { now: () => 0, wait: async () => {} },
      }),
    open: (expected = accountId) => resumePersonalAgent(store, expected, fetcher),
    disconnect: () => disconnectPersonalAgent(store, accountId, fetcher),
  };
}

test('a clock difference never adds time to the first approval or its rotation', async () => {
  for (const offset of [-proofClockSkewSeconds, proofClockSkewSeconds]) {
    const f = fixture('once', offset);
    const connected = await f.connect();
    expect(connected.approvedUntil).toBe(f.approvedUntil * 1000);
    expect(connected.expiresAt).toBeLessThanOrEqual(connected.approvedUntil);
    expect(connected.expiresAt).toBeLessThanOrEqual(Date.now() + 300_000);
    const session = await f.open();
    expect(session.approvedUntil).toBe(connected.approvedUntil);
    expect(session.expiresAt).toBeLessThanOrEqual(connected.expiresAt);
    expect(session.isActive()).toBe(true);
  }
});

test('an out-of-window issuer time or cancellation on redemption cleans up the new family', async () => {
  const stale = fixture('session', -proofClockSkewSeconds - 10);
  const cancelled = fixture();
  cancelled.host.cancelOnReply = true;
  for (const f of [stale, cancelled]) {
    await expect(f.connect()).rejects.toThrow('Account Security');
    expect(f.requests).toEqual(['/device_authorization', '/token', '/revoke']);
    expect(f.store.load().value).toBeNull();
  }
});

test('pin the selected account at exchange and renewal, and accept only the narrowed operation set', async () => {
  const f = fixture();
  await expect(f.connect(randomUUID())).rejects.toThrow('different account');
  expect(f.store.load().value).toBeNull();
  expect(f.requests.at(-1)).toBe('/revoke');
  const connected = await f.connect();
  for (const secret of f.secrets) expect(JSON.stringify(connected)).not.toContain(secret);
  expect(JSON.stringify(f.store.load())).not.toContain(f.secrets.at(-1)!);
  const count = f.requests.length;
  await expect(f.open(randomUUID())).rejects.toThrow('different account');
  expect(f.requests).toHaveLength(count);
  f.host.scope = 'agent_memos:read';
  const session = await f.open();
  expect(session.allows('knowledge_memo.search')).toBe(true);
  for (const op of ['account.read_preferences', 'knowledge_memo.create', 'knowledge_memo.trash', 'conversation.list'])
    expect(session.allows(op)).toBe(false);
  await f.disconnect();
  expect(session.isActive()).toBe(false);
  await expect(session.fetch(f.origin + '/v1/openapi.json')).rejects.toThrow();
  expect(f.calls).toEqual([]);
});

test('never retry an ambiguous rotation, and retain the family for revocation until acknowledged', async () => {
  const f = fixture();
  await f.connect();
  f.host.loseRotation = true;
  await expect(f.open()).rejects.toThrow('renewal interrupted');
  f.host.loseRotation = false;
  await expect(f.open()).rejects.toThrow('renewal interrupted');
  expect(f.requests.filter((path) => path === '/token')).toHaveLength(2);
  f.host.loseRevocation = true;
  await expect(f.disconnect()).rejects.toThrow('unconfirmed');
  expect(f.store.load().value).not.toBeNull();
  f.host.loseRevocation = false;
  await f.disconnect();
  expect(f.store.load().value).toBeNull();
});

test('one request survives catalogue discovery and blocks a second host while the first reply is delivered', async () => {
  const f = fixture('once');
  await f.connect();
  const one = await f.open();
  const two = await f.open();
  await one.fetch(f.origin + '/v1/openapi.json');
  await expect(one.fetch('https://other.example/v1/openapi.json')).rejects.toThrow();
  const path = '/v1/accounts/' + f.accountId + '/knowledge/memos';
  const first = one.fetch(f.origin + path);
  await expect(two.fetch(f.origin + path)).rejects.toThrow();
  expect((await first).status).toBe(200);
  expect(one.isActive()).toBe(true);
  expect(one.allows('knowledge_memo.list')).toBe(false);
  expect(two.isActive()).toBe(false);
  expect(f.calls).toEqual(['/v1/openapi.json', path]);
  await expect(f.open()).rejects.toThrow('single request');
});
