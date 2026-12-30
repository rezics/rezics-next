import { click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import { activityMessages } from '../src/activity-messages';
import { loadActivity, type Activity } from '../src/activity-read';
import { SecurityActivity } from '../src/activity-view';

mountedSuite();

const at = '2026-11-15T09:10:11.000Z';
const signIn = { kind: 'sign_in', at } as const;
const copy = activityMessages('en');
const revision = '6c750333-e31a-4a7a-8326-cb1a19e7d925';
const nextRevision = '06cbe3a7-9827-494d-aa10-be31e8536734';

test('an unsupported or overlong activity response cannot become an empty or partial history', async () => {
  const original = globalThis.fetch;
  let events: unknown[] = [];
  globalThis.fetch = (async () =>
    Response.json({
      account_id: 'current',
      events,
      revision: events.length ? revision : null,
      unreviewed: events.length > 0,
    })) as typeof fetch;
  const read = () => loadActivity(new AbortController().signal);
  try {
    const ready = { kind: 'ready', accountId: 'current', revision, unreviewed: true };
    expect(await read()).toEqual({ ...ready, events: [], revision: null, unreviewed: false });
    const earlier = { ...signIn, at: '2026-11-15T09:10:10.000Z' };
    const connected = { kind: 'app_connected', at };
    events = [signIn, connected, earlier];
    expect(await read()).toEqual({ ...ready, events });
    events = [earlier, signIn];
    expect(await read()).toEqual({ kind: 'unavailable' });
    events = Array(20).fill(signIn);
    expect(await read()).toEqual({ ...ready, events });
    events.push(signIn);
    expect(await read()).toEqual({ kind: 'unavailable' });
    for (const invalid of [
      { ...signIn, kind: 'other' },
      { ...signIn, at: '2026-02-31T00:00:00.000Z' },
      { ...signIn, account_id: 'a different account' },
    ]) {
      events = [signIn, invalid];
      expect(await read()).toEqual({ kind: 'unavailable' });
    }
    for (const invalid of [
      { events: [], revision: null, unreviewed: true },
      { events: [signIn], revision: null, unreviewed: false },
      { events: [signIn], revision: 'untrusted', unreviewed: true },
      { events: [signIn], revision, unreviewed: true, extra: true },
    ]) {
      globalThis.fetch = (async () => Response.json({ account_id: 'current', ...invalid })) as typeof fetch;
      expect(await read()).toEqual({ kind: 'unavailable' });
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('a cached return hides the old account and ignores the delayed history from its refresh', async () => {
  const initial: Activity = {
    kind: 'ready',
    accountId: 'retired-owner',
    revision,
    unreviewed: true,
    events: [signIn, { kind: 'passkey_added', at }],
  };
  const pending = Promise.withResolvers<Activity>();
  const signals: AbortSignal[] = [];
  await render(
    <SecurityActivity
      source={async (signal) => {
        signals.push(signal);
        if (signals.length === 1) return initial;
        if (signals.length === 2) return pending.promise;
        return { kind: 'ready', accountId: 'current-owner', events: [], revision: null, unreviewed: false };
      }}
    />,
  );
  expect([...host.querySelectorAll('time')].map((time) => time.getAttribute('datetime'))).toEqual([at, at]);
  expect(host.querySelector('a[href="/security#passkeys"]')).not.toBeNull();
  await click(m.auth_inventory_reload());
  expect(text()).toContain(copy.passkey_added);
  await tick(() => {
    window.dispatchEvent(new Event('pagehide'));
    expect(text()).not.toContain('retired-owner');
    expect(text()).not.toContain(copy.passkey_added);
    expect(host.querySelector('a[href="/security#passkeys"]')).toBeNull();
  });
  expect(signals[1]?.aborted).toBe(true);
  const show = new Event('pageshow');
  Object.defineProperty(show, 'persisted', { value: true });
  await tick(() => {
    window.dispatchEvent(show);
  });
  await tick(() => pending.resolve(initial));
  expect(text()).toContain('current-owner');
  expect(text()).toContain(copy.empty);
  expect(text()).not.toContain(copy.markReviewed);
  expect(host.querySelector('time')).toBeNull();
  expect(signals.length).toBe(3);
});

test('only a click acknowledges the displayed account and revision, with a fresh read required after conflict', async () => {
  const original = globalThis.fetch;
  const first = { account_id: 'first-account', revision };
  const next = { account_id: 'next-account', revision: nextRevision };
  const responses = [
    Response.json({ ...first, events: [signIn], unreviewed: true }),
    Response.json({ code: 'stale_review' }, { status: 409 }),
    Response.json({ ...next, events: [{ kind: 'passkey_added', at }], unreviewed: true }),
    Response.json({ ...next, unreviewed: false }),
  ];
  const calls: unknown[] = [];
  globalThis.fetch = (async (path, init) => {
    calls.push([path, init?.method, JSON.parse(String(init?.body))]);
    return responses.shift()!;
  }) as typeof fetch;
  const read = ['/security-activity', 'POST', {}];
  const review = '/security-activity/review';
  try {
    await render(<SecurityActivity />);
    expect(calls).toEqual([read]);
    expect(host.querySelector('code')?.closest('details')).toBeNull();
    expect(host.querySelector('code')?.textContent).toBe(first.account_id);
    expect(text()).toContain(copy.unreviewed);
    await click(copy.markReviewed);
    expect(calls).toEqual([read, [review, 'POST', first]]);
    expect(text()).toContain(copy.changed);
    expect(text()).not.toContain(first.account_id);
    expect(text()).not.toContain(copy.markReviewed);
    await click(m.auth_inventory_reload());
    expect(text()).toContain(copy.passkey_added);
    expect(host.querySelector('code')?.textContent).toBe(next.account_id);
    await click(copy.markReviewed);
    expect(calls).toEqual([read, [review, 'POST', first], read, [review, 'POST', next]]);
    expect(text()).toContain(copy.reviewed);
    expect(text()).not.toContain(copy.markReviewed);
  } finally {
    globalThis.fetch = original;
  }
});

test('another account or revision and uncertain replies cannot mark the displayed activity reviewed', async () => {
  const original = globalThis.fetch;
  const acknowledgement = { account_id: 'current', revision, unreviewed: false };
  const replies = [
    { ...acknowledgement, account_id: 'another' },
    { ...acknowledgement, revision: nextRevision },
    { ...acknowledgement, extra: true },
    { ...acknowledgement, unreviewed: true },
    null,
  ];
  let attempts = 0;
  globalThis.fetch = (async () => {
    const reply = replies[attempts++];
    if (!reply) throw new Error('Response lost');
    return Response.json(reply);
  }) as typeof fetch;
  let reads = 0;
  try {
    await render(
      <SecurityActivity
        source={async () => {
          reads++;
          return { kind: 'ready', accountId: 'current', revision, events: [signIn], unreviewed: true };
        }}
      />,
    );
    for (let index = 0; index < replies.length; index++) {
      if (index) await click(m.auth_inventory_reload());
      await click(copy.markReviewed);
      expect(attempts).toBe(index + 1);
      expect(reads).toBe(index + 1);
      expect(text()).toContain(copy.unconfirmed);
      expect(text()).not.toContain(copy.reviewed);
      expect(text()).not.toContain(copy.markReviewed);
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('a delayed success cannot mark a replacement account reviewed', async () => {
  const result = Promise.withResolvers<'reviewed'>();
  const page = (accountId: string, revision: string) => (
    <SecurityActivity
      source={async () => ({ kind: 'ready', accountId, revision, events: [signIn], unreviewed: true })}
      review={() => result.promise}
    />
  );
  await render(page('previous-account', revision));
  await click(copy.markReviewed);
  await render(page('replacement-account', nextRevision));
  await tick(() => result.resolve('reviewed'));
  expect(text()).toContain('replacement-account');
  expect(text()).toContain(copy.markReviewed);
  expect(text()).not.toContain(copy.reviewed);
});
