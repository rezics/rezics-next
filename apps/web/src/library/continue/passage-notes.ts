import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';
import { passageBookmarkAddress, samePassageChapter } from '../../books/reader/passage-bookmarks';
import type { PassageRead, PassageResult } from './passage-directory-read';
import { comparisonLabels } from './comparison-reference';
import { noteLimit, noteSync, storedNotes, type NoteChange } from './stored-notes';
import { passageId } from './study-deck';

export const passageNoteLimit = 1200;
export const passageNoteRecord = v.strictObject({
  id: hostedId,
  address: passageBookmarkAddress,
  text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(passageNoteLimit)),
});
export type PassageNoteRecord = v.InferOutput<typeof passageNoteRecord>;
const note = v.strictObject({
  ...passageNoteRecord.entries,
  version: v.pipe(v.string(), v.uuid()),
});
export type PassageNote = v.InferOutput<typeof note>;
export type NotePlace = Pick<PassageNote, 'id' | 'address'>;
export type NoteRequest = (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;

export function noteTarget({ id, address }: NotePlace) {
  const { catalogueId, publicationRevisionId, documentPosition } = address;
  return { id, catalogueId, publicationRevisionId, blockId: documentPosition.blockId };
}
export function noteKey(place: NotePlace) {
  return passageId(noteTarget(place));
}

const notes = v.pipe(
  v.array(note),
  v.maxLength(noteLimit),
  v.check((rows) => new Set(rows.map(noteKey)).size === rows.length),
);

export function passageNotesSync(reader: string) {
  return noteSync<PassageNote>(['passage', reader], notes, noteKey, (row) =>
    [row.text, ...comparisonLabels(noteTarget(row), [])].join(' · '),
  );
}

// Pair keys are strings. Keep single positions out of pair transfers and their quota.
export function passageNotes(
  reader: string,
  signal: AbortSignal,
  change?: NoteChange<PassageNote> | NoteChange<PassageNote>[],
) {
  return storedNotes<PassageNote>(['passage', reader], signal, notes, noteKey, change);
}

// 'open' can also visit a nearby paragraph. Verify the bookmark itself still points here.
export async function checkNote(place: NotePlace, request: NoteRequest, signal: AbortSignal) {
  const target = noteTarget(place);
  const result = await request({ kind: 'open', target }, signal);
  if (result?.state !== 'open') {
    if (result?.state === 'missing' || result?.state === 'withheld' || result?.state === 'denied') return result.state;
    return 'unavailable' as const;
  }
  if (
    !samePassageChapter(place.address, result.address) ||
    !result.position ||
    result.position.bookmark !== target.blockId ||
    result.address.documentPosition.blockId !== target.blockId
  )
    return 'changed' as const;
  return result.position;
}
