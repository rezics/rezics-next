import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createRedisPresenceStore } from '../../src/presence/redis.ts';

// Called only by the isolated development-stack fixture, after its Redis has answered PING.
export async function exerciseRedisPresence(url: string) {
  const reader = createRedisPresenceStore(url);
  const writer = createRedisPresenceStore(url);
  const accountId = randomUUID();
  const first = randomUUID();
  const second = randomUUID();
  const channel = 'reply:' + randomUUID();
  const realm = 'realm:' + randomUUID();
  const recent = 'recent:' + accountId;
  const events: string[] = [];
  const unsubscribe = reader.subscribe((key) => events.push(key));
  async function barrier() {
    // subscribe() is deliberately asynchronous. A private marker orders this reader's observations.
    const deadline = performance.now() + 3_000;
    const marker = 'inbox:' + randomUUID();
    while (performance.now() < deadline && !events.includes(marker)) {
      await writer.publish([marker]);
      await Bun.sleep(20);
    }
    expect(events).toContain(marker);
  }
  const snapshot = () =>
    reader.snapshot([
      { channel, mode: 'sample' },
      { channel: realm, mode: 'count' },
      { channel: recent, mode: 'exists' },
    ]);
  const pulse = (clientId: string, sequence: number, version = 0) => ({
    accountId,
    clientId,
    sequence,
    version,
    leases: [channel, realm, recent].map((channel) => ({ channel, ttlMs: 30_000 })),
  });
  try {
    await barrier();
    await Promise.all([writer.replace(pulse(first, 1)), reader.replace(pulse(second, 1))]);
    const onePerson = [
      { count: 1, accountIds: [accountId] },
      { count: 1, accountIds: [] },
      { count: 1, accountIds: [] },
    ];
    expect(await snapshot()).toEqual(onePerson);
    await writer.replace(pulse(first, 3));
    await writer.replace({ ...pulse(first, 2), leases: [] });
    await reader.replace({ ...pulse(second, 2), leases: [] });
    expect(await snapshot()).toEqual(onePerson);
    await writer.replace({ ...pulse(first, 4), leases: [] });
    await reader.replace(pulse(first, 3));
    expect((await snapshot()).map((row) => row.count)).toEqual([0, 0, 1]);
    await barrier();
    expect(events.filter((key) => key === channel)).toHaveLength(2);
    expect(events).not.toContain(realm);

    await writer.replace(pulse(second, 3));
    await reader.revoke(accountId, 1);
    await writer.replace(pulse(second, 4));
    expect((await snapshot()).map((row) => row.count)).toEqual([0, 0, 0]);
    await barrier();
    events.length = 0;
    await writer.replace({ ...pulse(first, 5, 1), leases: [{ channel, ttlMs: 1_000 }] });
    await reader.revoke(accountId, 1);
    expect((await snapshot())[0]?.accountIds).toEqual([accountId]);
    // Neither client leaves. The deadline must wake the observer on its own, even with two sweepers.
    const deadline = performance.now() + 5_000;
    while (performance.now() < deadline && events.filter((key) => key === channel).length < 2) await Bun.sleep(30);
    expect(events.filter((key) => key === channel)).toHaveLength(2);
    expect((await snapshot())[0]?.accountIds).toEqual([]);
    expect(await writer.spend(accountId, 1, 30)).toBe(0);
    expect(await reader.spend(accountId, 1, 30)).toBeGreaterThan(0);
  } finally {
    unsubscribe();
    reader.close();
    writer.close();
  }
}
