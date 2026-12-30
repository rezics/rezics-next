import { expect, test, vi } from 'bun:test';
import { defaultPresencePreferences, selectPresenceTopics } from '@rezics/operations/presence-policy';
import type { PresenceTopic } from '@rezics/operations/presence';
import type { PresenceReader } from '../../src/presence/ports.ts';
import { leasesFor, readPresence, validSelection } from '../../src/presence/service.ts';
import { presenceStreams } from '../../src/presence/stream.ts';

const reader: PresenceReader = {
  actor: {
    kind: 'account',
    accountId: 'reader',
    clientId: 'web',
    requestedBy: null,
    scopes: ['account:read'],
    authnEpoch: 1,
  },
  signal: new AbortController().signal,
  deadline: Date.now() + 60000,
};

test('a long visible Post window leaves room for Thread and profile summaries', () => {
  const topics: PresenceTopic[] = [];
  for (let i = 0; i < 40; i++) {
    topics.push(
      { kind: 'post.editing', threadId: 't', postId: String(i) },
      { kind: 'thread.replying', threadId: 't', parentId: String(i) },
    );
  }
  topics.push(
    { kind: 'thread.viewing', threadId: 't' },
    { kind: 'thread.replying', threadId: 't' },
    { kind: 'realm.active', realmId: 'r' },
  );
  for (let i = 0; i < 6; i++) topics.push({ kind: 'account', accountId: String(i) });
  const window = selectPresenceTopics(topics);
  expect(validSelection(topics)).toBe(false);
  expect(window).toHaveLength(49);
  expect(validSelection(window)).toBe(true);
  expect(window.at(42)).toEqual({ kind: 'thread.viewing', threadId: 't' });
  expect(validSelection([window[0]!, { kind: 'conversation.typing', conversationId: 'c', membershipId: 'm' }])).toBe(
    false,
  );
});

test('a permitted nested reply renews both scopes independently of viewing statistics', () => {
  const preferences = { ...defaultPresencePreferences(), statistics: false };
  const activities = [
    { kind: 'thread.viewing' as const, threadId: 't' },
    { kind: 'thread.replying' as const, threadId: 't', parentId: 'p' },
    { kind: 'post.editing' as const, threadId: 't', postId: 'private' },
  ];
  const input = { clientId: 'web', sequence: 6, activities };
  const access = [{ realmId: 'r' }, {}, null];
  expect(leasesFor('me', input, access, preferences)).toEqual([
    { channel: 'reply:t', ttlMs: 15000 },
    { channel: 'reply:t:p', ttlMs: 15000 },
  ]);
  expect(leasesFor('me', input, access, { ...preferences, invisible: true })).toEqual([]);
});

test('secret Post and unapproved people do not influence a named count or subscription', async () => {
  const result = await readPresence(
    {
      async snapshot(scopes) {
        expect(scopes).toEqual([
          { channel: 'reply:t', mode: 'sample' },
          { channel: 'view:t', mode: 'count' },
        ]);
        return [
          { count: 91, accountIds: ['reader', 'hidden', 'visible'] },
          { count: 112, accountIds: [] },
        ];
      },
    },
    {
      async read() {
        return [null, {}, { latestPostId: null }];
      },
      async disclose(_, sets) {
        expect(sets[0]?.accountIds).toEqual(['hidden', 'visible']);
        return [[{ accountId: 'visible', name: 'Ari' }]];
      },
    },
    reader,
    [
      { kind: 'thread.replying', threadId: 't', parentId: 'private' },
      { kind: 'thread.replying', threadId: 't' },
      { kind: 'thread.viewing', threadId: 't' },
    ],
  );
  expect(result.snapshot.views).toEqual([
    null,
    { users: [{ accountId: 'visible', name: 'Ari' }], count: 1 },
    { users: [], count: 112, latestPostId: null },
  ]);
  expect([...result.channels].sort()).toEqual(['privacy:visible', 'reply:t', 'thread:t']);
});

test('a wake after lost membership filters the old snapshot, drops the message hint and releases the listener', async () => {
  vi.useFakeTimers();
  try {
    const release = vi.fn();
    const hub = presenceStreams({ subscribe: () => release });
    const stream = hub.open(
      'reader',
      reader.signal,
      {
        channels: new Set(['typing:old', 'privacy:other']),
        messaging: true,
        snapshot: { views: [{ users: [{ accountId: 'other', name: 'Peer' }] }] },
      },
      async () => ({ channels: new Set(), messaging: false, snapshot: { views: [null] } }),
    );
    const body = stream!.body!.getReader();
    const frame = async () => new TextDecoder().decode((await body.read()).value);
    expect(await frame()).toContain('Peer');
    hub.dispatch('message:reader');
    hub.dispatch('privacy:other');
    hub.dispatch('inbox:reader');
    vi.advanceTimersByTime(400);
    expect(await frame()).toBe('data: {"kind":"snapshot","data":{"views":[null]}}\n\n');
    expect(await frame()).toBe('data: {"kind":"inbox"}\n\n');
    await body.cancel();
    expect(release).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
