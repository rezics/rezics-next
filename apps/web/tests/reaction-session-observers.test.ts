import { expect, spyOn, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { browserObservation, sessionQueryKey } from '../src/reader/lifetime/index';
import { observeReactionSession } from '../src/threads/reaction-session';

test('mounted controls share one session listener and retire together on an equal successful replacement', async () => {
  const client = new QueryClient();
  const reader = { state: 'signed-in', subject: 'reader', csrfToken: 'first' };
  client.setQueryData(sessionQueryKey, reader);
  const subscribe = spyOn(browserObservation(client), 'subscribeCache');
  const controls = Array.from({ length: 20 }, () => observeReactionSession(client));
  const notices = controls.map(() => 0);
  const releases = controls.map((control, i) => control.subscribe(() => notices[i]++));
  try {
    expect(subscribe).toHaveBeenCalledTimes(1);
    client.setQueryData(sessionQueryKey, reader);
    expect(controls.every((control) => control.snapshot() === 1)).toBe(true);
    expect(observeReactionSession(client).snapshot()).toBe(0);
    releases[0]!();
    await Promise.resolve();
    expect(notices).toEqual([0, ...Array(19).fill(1)]);
    client.setQueryData(['session', 'other'], reader);
    await client.invalidateQueries({ queryKey: sessionQueryKey, exact: true, refetchType: 'none' });
    expect(controls.every((control) => control.snapshot() === 1)).toBe(true);
    const independent = observeReactionSession(new QueryClient());
    expect(independent.read()).toBeUndefined();
    expect(independent.snapshot()).toBe(0);
  } finally {
    releases.forEach((release) => release());
    subscribe.mockRestore();
    client.clear();
  }
});

test('reading a synchronous removal before cache publication still notifies the other mounted controls', async () => {
  const client = new QueryClient();
  client.setQueryData(sessionQueryKey, { state: 'signed-out', csrfToken: null });
  const first = observeReactionSession(client);
  const second = observeReactionSession(client);
  const sample = client.getQueryCache().subscribe((event) => {
    if (event.type === 'removed') first.snapshot();
  });
  let revision = 0;
  const stop = second.subscribe(() => {
    revision = second.snapshot();
  });
  try {
    client.removeQueries({ queryKey: sessionQueryKey, exact: true });
    expect(second.healthy()).toBe(false);
    await Promise.resolve();
    expect(revision).toBe(1);
  } finally {
    sample();
    stop();
    client.clear();
  }
});
