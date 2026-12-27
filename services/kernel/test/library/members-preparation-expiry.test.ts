import { expect, test } from 'bun:test';
import { expireOrderedPreparations } from '../../src/library/members-preparation-expiry.ts';

function row(id: number) {
  return {
    route: id,
    ownerAccountId: `private-owner-${id}`,
    collectionId: `private-collection-${id}`,
    episodeId: `private-episode-${id}`,
    epoch: id + 1,
  };
}

test('a full fenced priority page cannot strand later owners or pass their identities back to the scheduler', async () => {
  const blocked = Array.from({ length: 4 }, (_, i) => row(i));
  const visited = new Set<number>();
  const deadline = Date.now() + 5000;
  for (let tick = 0; tick < 16; tick++) {
    const cutoff = new Date(Date.UTC(2030, 0, 1) + tick * 600_000).toISOString();
    const result = await expireOrderedPreparations(
      cutoff,
      deadline,
      async ({ start }) => {
        // One later eligible owner in each of the sixteen address ranges.
        const id = 4 + Number.parseInt(start[0]!, 16);
        return [...blocked, row(id)];
      },
      async (owner, until) => {
        expect(until).toBeLessThanOrEqual(deadline);
        if (owner.route >= blocked.length) visited.add(owner.epoch);
      },
    );
    expect(result).toBeUndefined();
  }
  expect(visited.size).toBe(16);
});

test('a private discovery or owner failure is redacted and other owners still get their turn', async () => {
  const calls: number[] = [];
  for (const discoveryFailure of [true, false]) {
    const pending = expireOrderedPreparations(
      '2030-01-01T00:00:00Z',
      Date.now() + 5000,
      async () => {
        if (discoveryFailure) throw new Error(row(1).ownerAccountId);
        return [row(1), row(2)];
      },
      async (owner) => {
        calls.push(owner.route);
        if (owner.route === 1) throw new Error(owner.episodeId);
      },
    );
    const error = await pending.catch((reason: Error) => reason);
    expect(error).toBeInstanceOf(Error);
    if (error) {
      expect(error.stack).not.toContain('private-');
      expect(error.cause).toBeUndefined();
      expect(JSON.stringify(error)).not.toContain('private-');
    }
  }
  expect(calls).toEqual([1, 2]);
});
