import * as v from 'valibot';
import { comparisonKey } from './comparison-key';
import { passageId } from './study-deck';

import { comparisonLabels } from './comparison-reference';
import { noteLimit, noteSync, storedNotes, type NoteChange } from './stored-notes';

export { noteLimit };
export const observationLimit = 240;
export const pairRecord = v.strictObject({
  pair: v.pipe(
    v.strictTuple([comparisonKey, comparisonKey]),
    v.check(([a, b]) => passageId(a) !== passageId(b)),
  ),
  text: v.pipe(v.string(), v.trim(), v.maxLength(observationLimit)),
});
export type PairRecord = v.InferOutput<typeof pairRecord>;
const note = v.strictObject({
  ...pairRecord.entries,
  version: v.pipe(v.string(), v.uuid()),
});
export type ComparisonNote = v.InferOutput<typeof note>;

// Order matters when the reader writes about A or B.
export function pairId([a, b]: ComparisonNote['pair']) {
  return JSON.stringify([passageId(a), a.blockId, passageId(b), b.blockId]);
}

const notes = v.pipe(
  v.array(note),
  v.maxLength(noteLimit),
  v.check((rows) => new Set(rows.map(({ pair }) => pairId(pair))).size === rows.length),
);

export function comparisonNotesSync(reader: string) {
  return noteSync<ComparisonNote>(
    reader,
    notes,
    ({ pair }) => pairId(pair),
    ({ text, pair }) =>
      [text, pair.map((target) => comparisonLabels(target, pair).join(' · ')).join(' → ')].filter(Boolean).join(' · '),
  );
}

type Change = NoteChange<ComparisonNote>;

export function comparisonNotes(reader: string, signal: AbortSignal, change?: Change | Change[]) {
  return storedNotes<ComparisonNote>(reader, signal, notes, ({ pair }) => pairId(pair), change);
}
