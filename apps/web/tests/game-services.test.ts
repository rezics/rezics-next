import { expect, test } from 'bun:test';
import { acknowledge, fiveLights, flip } from '../src/game-saves/five-lights';
import { openGame, previewScores, type GameHost } from '../src/game-saves/game-services';

function device() {
  const files = new Map<string, string>();
  let visit = 0;
  return (profile: string): GameHost => {
    const started = ++visit;
    return {
      profile,
      current: () => visit === started,
      exclusive: async (_, change) => change(),
      storage: {
        getItem: (key) => files.get(key) ?? null,
        setItem: (key, data) => files.set(key, data),
        removeItem: (key) => files.delete(key),
      },
    };
  };
}

test('a lost acknowledgement, reopening and resending preserve one finish and one achievement', async () => {
  const host = device()('guest');
  const game = openGame(fiveLights(), host);
  const opening = flip(null, 1);
  await game.record(opening, null);
  const finish = flip(opening.save, 4);
  const result = await game.record(finish, opening.id);
  expect(result.sent).toBe(0);
  expect(result.unlocked).toEqual(['bright']);
  const deliveries: string[] = [];
  await expect(
    game.replay(async (event) => {
      deliveries.push(event.id);
      expect('save' in event).toBe(false);
      if (event.id === finish.id) throw new Error('interrupted');
      return acknowledge(event);
    }),
  ).rejects.toThrow('interrupted');

  const restored = openGame(fiveLights(), host);
  expect(restored.snapshot().sent).toBe(1);
  await restored.record(finish, opening.id);
  await restored.replay(async (event) => {
    deliveries.push(event.id);
    return acknowledge(event);
  });
  expect(deliveries).toEqual([opening.id, finish.id, finish.id]);
  const replayed = await restored.replay(acknowledge, true);
  expect(replayed).toMatchObject({ sent: 2, unlocked: ['bright'], stats: { wins: 1, points: 9 }, save: finish.save });
  expect(replayed.boards[0]!.entries).toEqual([{ id: finish.id, turn: 2, value: 2 }]);
  expect(await restored.publisherResults()).toBeNull();
  await expect(restored.record({ ...finish, save: opening.save }, opening.id)).rejects.toThrow('conflict');
  await expect(restored.clear(opening.id)).rejects.toThrow('conflict');
});

test('a switch during delivery retires the old profile and never credits its successor', async () => {
  const login = device();
  const first = openGame(fiveLights(), login('first'));
  await first.record(flip(null, 1), null);
  await expect(
    first.replay(async (event) => {
      const next = openGame(fiveLights(), login('second'));
      expect(next.snapshot().save).toBeNull();
      await next.record(flip(null, 4), null);
      return acknowledge(event);
    }),
  ).rejects.toThrow('retired');
  expect(() => first.snapshot()).toThrow('retired');
  expect(openGame(fiveLights(), login('first')).snapshot().sent).toBe(0);
  expect(() => first.snapshot()).toThrow('retired');
});

test('changing preview rules leaves stored scores and publisher results independent', async () => {
  const local = device()('first');
  const rules = fiveLights();
  const host = {
    ...local,
    publisher: async () => ({
      game: rules.game,
      revision: rules.revision,
      profile: local.profile,
      scores: [{ id: 'publisher-1', values: { points: 3, wins: 1, moves: 8 } }],
    }),
  };
  const game = openGame(rules, host);
  const turn = { id: 'a', values: { points: 5, wins: 1, moves: 6 }, save: 'first' };
  await game.record(turn, null);
  const second = await game.record({ ...turn, id: 'b' }, 'a');
  expect(previewScores(fiveLights(9, 'sum'), second.turns).unlocked).toEqual(['bright']);
  expect(game.snapshot().unlocked).toEqual([]);
  expect((await game.publisherResults())?.stats.points).toBe(3);
  await expect(
    openGame(rules, {
      ...host,
      publisher: async () => ({ ...(await host.publisher()), profile: 'second' }),
    }).publisherResults(),
  ).rejects.toThrow('publisher');
});
