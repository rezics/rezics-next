import { readingChallengeLimit, validReadingChallenge, type ChallengeSelection } from '@rezics/operations/resource';
import * as v from 'valibot';
import { SyncCapacityError } from '../../../../account-sync';

const id = v.pipe(v.string(), v.uuid());
const selection = v.pipe(
  v.strictObject({
    collectionId: id,
    members: v.pipe(v.array(id), v.maxLength(readingChallengeLimit)),
    minimum: v.number(),
    anchor: v.exactOptional(id),
    title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  }),
  v.check((row) => validReadingChallenge(row) && (!row.anchor || row.members.includes(row.anchor))),
);
export type SavedChallenge = v.InferOutput<typeof selection>;

export const challengeId = (row: ChallengeSelection) => 'challenge_' + row.collectionId + '_' + (row.anchor ?? 'mine');
const key = (owner: string | null) => 'rezics:reading-challenges:1:' + (owner ?? 'device');
const maximum = 12;

export function challengeOf(value: unknown) {
  return v.parse(selection, value);
}

export function readChallenges(owner: string | null) {
  const raw = localStorage.getItem(key(owner));
  if (raw === null) return [];
  if (raw.length > 48_000) throw new Error('Invalid challenge shelf');
  const rows = v.parse(v.pipe(v.array(selection), v.maxLength(maximum)), JSON.parse(raw));
  if (new Set(rows.map(challengeId)).size !== rows.length) throw new Error('Duplicate challenge');
  return rows;
}

/** Called under the reading shelf lock for both account edits and sync. */
export function writeChallenge(owner: string | null, id: string, expected: string | null, next: SavedChallenge | null) {
  const rows = readChallenges(owner);
  const current = rows.find((row) => challengeId(row) === id);
  if ((current ? JSON.stringify(current) : null) !== expected || (next && challengeId(next) !== id)) return false;
  const keep = rows.filter((row) => challengeId(row) !== id);
  if (next) {
    if (keep.length >= maximum) throw new SyncCapacityError();
    keep.push(challengeOf(next));
  }
  if (keep.length) localStorage.setItem(key(owner), JSON.stringify(keep));
  else localStorage.removeItem(key(owner));
  return true;
}
