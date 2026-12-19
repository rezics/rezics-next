import { click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import { activityMessages } from '../src/activity-messages';
import { loadActivity, type Activity } from '../src/activity-read';
import { SecurityActivity } from '../src/activity-view';

mountedSuite();

const at = '2026-11-15T09:10:11.000Z';
const signIn = { kind: 'sign_in', at } as const;
const copy = activityMessages('en');

test('an unsupported or overlong activity response cannot become an empty or partial history', async () => {
  const original = globalThis.fetch;
  let events: unknown[] = [];
  globalThis.fetch = (async () => Response.json({ account_id: 'current', events })) as typeof fetch;
  const read = () => loadActivity(new AbortController().signal);
  try {
    expect(await read()).toEqual({ kind: 'ready', accountId: 'current', events: [] });
    const earlier = { ...signIn, at: '2026-11-15T09:10:10.000Z' };
    const connected = { kind: 'app_connected', at };
    events = [signIn, connected, earlier];
    expect(await read()).toEqual({ kind: 'ready', accountId: 'current', events });
    events = [earlier, signIn];
    expect(await read()).toEqual({ kind: 'unavailable' });
    events = Array(20).fill(signIn);
    expect(await read()).toEqual({ kind: 'ready', accountId: 'current', events });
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
  } finally {
    globalThis.fetch = original;
  }
});

test('a cached return hides the old account and ignores the delayed history from its refresh', async () => {
  const initial: Activity = {
    kind: 'ready',
    accountId: 'retired-owner',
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
        return { kind: 'ready', accountId: 'current-owner', events: [] };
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
  expect(host.querySelector('time')).toBeNull();
  expect(signals.length).toBe(3);
});
