import { expect, test } from 'bun:test';
import { createFollowCountsDriver } from './support/follow-counts-driver.ts';

test('terminal fences reject older Follow work even while shared erasure is outstanding', async () => {
  const driver = await createFollowCountsDriver();
  try {
    const { follower, target, manager } = await driver.fixture('collection');
    const response = await driver.request(follower.credential, `/v1/follows/${target.targetId}`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': JSON.stringify(crypto.randomUUID()) },
    });
    expect(response.status).toBe(200);
    const old = await driver.capture(follower, target);
    await driver.deliver(old);
    const count = async () => {
      const result = await driver.request(
        manager.credential,
        `/v1/followCounts/${target.targetType}/${target.targetId}`,
      );
      expect(result.status).toBe(200);
      return (await result.json()).followerCount;
    };
    expect(await count()).toBe(1);
    await driver.accountState(follower.accountId, 'deleted');
    await driver.accountSignal(follower.accountId);
    const purge = await driver.purge(follower.accountId);
    expect(purge.pages).toBeGreaterThan(0);
    expect(purge.maxRows).toBeLessThanOrEqual(100);
    const checkFence = async () => {
      const state = await driver.inspect(follower, target);
      expect(state.source).toBeNull();
      expect(state.terminalFences).toContainEqual({ accountId: follower.accountId });
      const relations = state.privatePayloads.map(({ relation }) => relation);
      expect(relations.filter((name) => name.startsWith('library.'))).toEqual([]);
      if (relations.length) expect(purge.complete).toBe(false);
      return relations.length;
    };
    const remaining = await checkFence();
    await driver.deliver(old);
    await driver.accountSignal(follower.accountId);
    expect(await count()).toBe(0);
    expect(await checkFence()).toBeLessThanOrEqual(remaining);
  } finally {
    await driver.close();
  }
}, 240_000);
