import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';
import { samePassageChapter } from '../../books/reader/passage-bookmarks';
import {
  checkNote,
  noteKey,
  passageNoteRecord,
  type NoteRequest,
  type PassageNote,
  type PassageNoteRecord,
} from './passage-notes';
import { noteLimit } from './stored-notes';

export const checkLimit = 10;
const byteLimit = 2 * 1024 * 1024;
const format = 'https://rezics.com/formats/passage-notes';
const schema = v.strictObject({
  format: v.literal(format),
  version: v.literal(1),
  sourceAccountId: hostedId,
  notes: v.pipe(
    v.array(passageNoteRecord),
    v.minLength(1),
    v.maxLength(noteLimit),
    v.check((rows) => new Set(rows.map(noteKey)).size === rows.length),
  ),
});

export function passageNoteFile(reader: string, selected: PassageNoteRecord[]) {
  const notes = selected.map(({ id, address, text }) => ({ id, address, text }));
  const file = v.parse(schema, { format, version: 1, sourceAccountId: reader, notes });
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  if (blob.size > byteLimit) throw new Error('Passage note file exceeds the size limit');
  return blob;
}

export async function readPassageNoteFile(file: File, reader: string) {
  if (!file.size || file.size > byteLimit) throw new Error('Invalid passage note file size');
  const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
  if (!raw || typeof raw !== 'object' || !('notes' in raw) || !Array.isArray(raw.notes) || raw.notes.length > noteLimit)
    throw new Error('Invalid passage note count');
  const value = v.parse(schema, raw, { abortEarly: true });
  return value.sourceAccountId === reader ? value.notes : undefined;
}

type Position = Awaited<ReturnType<typeof checkNote>>;
export type NoteChoice = {
  key: string;
  number: number;
  entry: PassageNoteRecord;
  local: PassageNote | undefined;
  position?: Position | 'mismatch';
};

export function noteChoices(rows: PassageNote[], incoming?: PassageNoteRecord[]) {
  const byKey = new Map(rows.map((row) => [noteKey(row), row]));
  const choices: NoteChoice[] = [];
  for (const [index, entry] of (incoming ?? rows).entries()) {
    const key = noteKey(entry);
    const local = byKey.get(key);
    if (incoming && local) {
      // The storage key identifies one bookmark, even after the bookmark moves.
      if (
        !samePassageChapter(local.address, entry.address) ||
        local.address.documentPosition.blockId !== entry.address.documentPosition.blockId
      ) {
        choices.push({ key, entry, local, number: index + 1, position: 'mismatch' });
        continue;
      }
      if (local.text === entry.text) continue;
    }
    choices.push({ key, entry, local, number: index + 1 });
  }
  return choices;
}

export function selectionCurrent(rows: PassageNote[], selected: NoteChoice[]) {
  const versions = new Map(rows.map((row) => [noteKey(row), row.version]));
  return selected.every((row) => versions.get(row.key) === row.local?.version);
}

export async function checkPositions(selected: NoteChoice[], request: NoteRequest, signal: AbortSignal) {
  if (!selected.length || selected.length > checkLimit) throw new Error('Invalid passage check count');
  const checked: NoteChoice[] = [];
  for (const choice of selected) {
    if (signal.aborted) return;
    const position = await checkNote(choice.entry, request, signal);
    if (position === 'denied') return 'denied' as const;
    checked.push({ ...choice, position });
  }
  return checked;
}
