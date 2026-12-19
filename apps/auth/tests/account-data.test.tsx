import { click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import { parseAccountData, type DataCategory, type DataRequest, type DataSource } from '../src/account-data';
import { accountDataMessages } from '../src/account-data-messages';
import { AccountData } from '../src/account-data-view';

mountedSuite();

const t = accountDataMessages('en');
const account_id = 'account-one';
const viewer = { kind: 'ready', accountId: account_id, email: 'reader@example.test' } as const;
const cursor = 'a'.repeat(64);
const at = '2026-12-18T04:00:00.000Z';
const grant = {
  client_id: 'reader',
  display_name: 'Reader',
  granted: ['openid'],
  status: 'current',
  reducible: true,
  pending_reduction: false,
};
function response(category: DataCategory, items: unknown[], next: string | null = null) {
  return {
    file: { format: 'rezics-auth', version: 1, account_id, category, exported_at: at, items, has_more: !!next },
    next,
  };
}
const save = (href: string) =>
  tick(() => {
    const region = host.querySelector(`a[href="${href}"]`)!.closest('[role="listitem"]')!;
    region.querySelector('button')!.click();
  });

test('a blocked permission file cannot advance the scan, and an expired part requires a deliberate restart', async () => {
  const original = globalThis.fetch;
  const calls: DataRequest[] = [];
  const files: { json: string; name: string }[] = [];
  let blocked = true;
  const first = response('connections', [grant], cursor);
  globalThis.fetch = (async (path, init) => {
    if (path === '/account-identity' && init?.body === '{}') return Response.json({ account_id, email: viewer.email });
    if (path !== '/account-data' || init?.method !== 'POST') throw new Error('Unexpected request');
    const body: DataRequest = JSON.parse(String(init.body));
    calls.push(body);
    if (body.cursor) return Response.json({ error: 'invalid_request' }, { status: 400 });
    if (calls.length === 4) return Response.json({ error: 'account_changed' }, { status: 409 });
    return Response.json(first);
  }) as typeof fetch;
  try {
    await render(
      <AccountData
        download={(json, name) => {
          if (blocked) return false;
          files.push({ json, name });
          return true;
        }}
      />,
    );
    expect(calls).toEqual([]);
    await save('/security#connections');
    expect(text()).toContain(t.blocked);
    blocked = false;
    await save('/security#connections');
    const input = { account_id, category: 'connections' };
    expect(calls).toEqual([input, input]);
    expect(files).toEqual([{ json: JSON.stringify(first.file), name: 'rezics-auth-connections-1.json' }]);
    expect(host.innerHTML).not.toContain(cursor);
    await click(t.next(2));
    expect(calls).toEqual([input, input, { ...input, cursor }]);
    expect(text()).toContain(t.expired);
    await click(t.restart);
    expect(calls.at(-1)).toEqual(input);
    expect(text()).toContain(m.auth_login_viewer_changed());
    expect(text()).not.toContain(viewer.email);
    expect(files).toHaveLength(1);
  } finally {
    globalThis.fetch = original;
  }
});

test('a late security file cannot be delivered after leaving or to a different account at browser handoff', async () => {
  const answer = parseAccountData(
    { account_id, category: 'activity' },
    response('activity', [{ kind: 'sign_in', at }]),
  );
  const pending = Promise.withResolvers<Awaited<ReturnType<DataSource>>>();
  let reads = 0;
  let handoffs = 0;
  let accountId = account_id;
  const request: DataSource = async () => (++reads === 1 ? pending.promise : answer);
  await render(
    <AccountData
      identity={async () => ({ ...viewer, accountId })}
      request={request}
      download={() => {
        handoffs++;
        return true;
      }}
    />,
  );
  await save('/activity');
  await tick(() => {
    window.dispatchEvent(new Event('pagehide'));
  });
  expect(text()).not.toContain(viewer.email);
  const show = new Event('pageshow');
  Object.defineProperty(show, 'persisted', { value: true });
  await tick(() => {
    window.dispatchEvent(show);
  });
  await tick(() => pending.resolve(answer));
  expect(text()).toContain(t.interrupted);
  expect(reads).toBe(1);
  accountId = 'account-two';
  await save('/activity');
  expect(text()).toContain(m.auth_login_viewer_changed());
  expect(handoffs).toBe(0);
});

test('a malformed export or a record with extra private fields cannot pass as a complete file', () => {
  const client = {
    app_id: '78a3fcd1-96c1-4a96-b27b-82a5f4df1f25',
    client_id: 'app-02fd1edc-11da-4dae-b904-79c1efb671d3',
    name: 'Reader',
    redirect_uri: 'https://reader.example.com/auth',
    platform: 'web',
    claims: ['profile', 'email'],
    status: 'testing',
    publication: null,
    feedback: null,
  };
  const apps = { account_id, category: 'apps' } as const;
  const registrations = response('apps', [client]);
  expect(parseAccountData(apps, registrations)).toEqual({
    kind: 'ready',
    json: JSON.stringify(registrations.file),
    next: null,
  });
  for (const claims of [null, ['profile', 'profile'], ['email', 'profile'], ['private'], [{ email: viewer.email }]])
    expect(parseAccountData(apps, response('apps', [{ ...client, claims }])).kind).toBe('failed');
  expect(parseAccountData(apps, response('apps', [{ ...client, client_secret: 'unexpected' }])).kind).toBe('failed');
  const activity = { account_id, category: 'activity' } as const;
  const event = { kind: 'sign_in', at };
  const valid = response('activity', [event]);
  expect(parseAccountData(activity, valid).kind).toBe('ready');
  for (const body of [
    { ...valid, file: { ...valid.file, exported_at: '2026-02-31T00:00:00.000Z' } },
    { ...valid, file: { ...valid.file, cursor } },
    response('activity', Array(21).fill(event)),
    response('activity', [event], cursor),
    response('connections', [grant]),
  ])
    expect(parseAccountData(activity, body).kind).toBe('failed');
  const connections = { account_id, category: 'connections' } as const;
  expect(parseAccountData(connections, response('connections', [{ ...grant, native: 'private' }])).kind).toBe('failed');
  expect(parseAccountData(connections, { ...response('connections', [grant]), next: cursor }).kind).toBe('failed');
});
