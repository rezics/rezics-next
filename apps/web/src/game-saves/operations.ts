import {
  ApplicationDataError,
  gameSaveLimits,
  isGameSaveValue,
  type GameSaveRecord,
  type GameSaveValue,
} from '@rezics/client';
import * as v from 'valibot';
import { gameOrigin, gameSlug, type GameRegistration } from './registration';

const target = { game: gameSlug, origin: gameOrigin };
const counter = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2147483647));
const name = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9_-]{1,48}$/));
const change = {
  ...target,
  generation: counter,
  revision: counter,
  key: v.pipe(v.string(), v.regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)),
};
export const gameCommand = v.variant('op', [
  v.strictObject({ op: v.literal('games') }),
  v.strictObject({ op: v.literal('list'), ...target, generation: v.optional(counter) }),
  v.strictObject({ op: v.literal('read'), ...target, generation: counter, name }),
  v.strictObject({
    op: v.literal('write'),
    ...change,
    name,
    data: v.pipe(v.string(), v.maxLength(4 * Math.ceil(gameSaveLimits.bytes / 3))),
  }),
  v.strictObject({ op: v.literal('remove'), ...change, name }),
  v.strictObject({ op: v.literal('clear'), ...change }),
]);
type Command = Exclude<v.InferOutput<typeof gameCommand>, { op: 'games' }>;
type Change = Extract<Command, { key: string }>;

export function resolveGame(games: GameRegistration[], command: Command) {
  // Only the player's Settings surface can inspect and erase a retired registration.
  const management = command.op === 'clear' || (command.op === 'list' && command.generation === undefined);
  return games.find(
    (item) => item.game === command.game && item.origin === command.origin && (!item.retired || management),
  );
}

export function gameSlots(record: GameSaveRecord) {
  const { generation, revision, writable, value } = record;
  const slots = (value?.slots ?? []).map(({ name, data }) => ({
    name,
    bytes: (data.length / 4) * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0),
  }));
  return { generation, revision, writable, slots };
}

function changedValue(command: Change, record: GameSaveRecord): GameSaveValue | null {
  if (!record.writable) throw new ApplicationDataError(403);
  if (record.revision !== command.revision) throw new ApplicationDataError(409);
  if (command.op === 'clear') return null;
  const slots = (record.value?.slots ?? []).filter((slot) => slot.name !== command.name);
  if (command.op === 'write') {
    const slot = { name: command.name, data: command.data };
    if (!isGameSaveValue({ slots: [slot] })) throw new ApplicationDataError(400);
    slots.push(slot);
  }
  if (!slots.length) return null;
  const value = { slots };
  if (!isGameSaveValue(value)) throw new ApplicationDataError(413);
  return value;
}

export async function performGameCommand(
  command: Command,
  record: GameSaveRecord,
  save: (change: {
    generation: number;
    expectedRevision: number;
    key: string;
    value: GameSaveValue | null;
  }) => Promise<{ generation: number; revision: number }>,
) {
  const { generation, revision, value } = record;
  // Clearing all application data invalidates every previous connection, including an empty revision 0.
  if (command.generation !== undefined && command.generation !== generation) throw new ApplicationDataError(403);
  if (command.op === 'list') return gameSlots(record);
  if (command.op === 'read') {
    return { generation, revision, data: value?.slots.find((slot) => slot.name === command.name)?.data ?? null };
  }
  return save({ generation, expectedRevision: revision, key: command.key, value: changedValue(command, record) });
}
