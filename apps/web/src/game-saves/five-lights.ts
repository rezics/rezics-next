import type { Delivery, GameRules, GameTurn, Receipt } from './game-services';

export function fiveLights(target = 8, aggregate: 'best' | 'sum' = 'best', order: 'low' | 'high' = 'low'): GameRules {
  return {
    game: 'five-lights',
    revision: 1,
    stats: [
      { id: 'wins', aggregate: 'sum' },
      { id: 'points', aggregate },
      { id: 'moves', aggregate: 'sum' },
    ],
    achievements: [{ id: 'bright', stat: 'points', target }],
    boards: [{ id: 'finish', stat: 'moves', order, qualify: 'wins' }],
  };
}

export const lamps = [0, 1, 2, 3, 4];
export function loadLights(save: string | null) {
  if (save === null) return { lights: 0, moves: 0 };
  const { lights, moves } = JSON.parse(save);
  if (!Number.isInteger(lights) || lights < 0 || lights > 31 || !Number.isInteger(moves) || moves < 1 || moves > 128)
    throw new Error('save');
  return { lights: Number(lights), moves: Number(moves) };
}

/** Turn a light and its immediate neighbours on or off. All five lit finishes a round. */
export function flip(save: string | null, lamp: number): GameTurn {
  if (!lamps.includes(lamp)) throw new Error('lamp');
  const last = loadLights(save);
  const board = last.lights === 31 ? loadLights(null) : last;
  const lights = board.lights ^ (((1 << lamp) | (2 << lamp) | ((1 << lamp) >> 1)) & 31);
  const moves = board.moves + 1;
  const won = lights === 31;
  return {
    id: crypto.randomUUID(),
    save: JSON.stringify({ lights, moves }),
    values: { wins: Number(won), points: won ? Math.max(1, 11 - moves) : 0, moves: won ? moves : 0 },
  };
}

/** This is a local acknowledgement, never publisher evidence. */
export async function acknowledge({ game, revision, id }: Delivery): Promise<Receipt> {
  return { game, revision, id };
}
