import type { Companion } from '@rezics/account-sync/companion';
import { accountNote } from './account-library';
import { errorText } from './library';
import { noteRecord, validateNoteText, type NoteText, type ResearchNote } from './note-library';
import { edit, readLibrary, workspace, type Library, type Workspace } from './store';

const format = 'rezics-browser-notes-v1';
export const noteFileLimit = 128;
const byteLimit = 2 * 1024 ** 2;
const tooLarge = 'A notes backup can hold up to 2 MiB. Export smaller groups of notes.';
const unsupported = 'Choose a UTF-8 text file (.txt) or a Browser notes backup (.json).';

function reviewedSpace(data: Library, space: Workspace) {
  const current = workspace(data, space.id);
  if (data.current !== space.id || current.name !== space.name)
    throw new Error('The workspace changed. Close and start again in the intended workspace.');
  return current;
}

function checkCount(count: number) {
  if (!count || count > noteFileLimit) throw new Error('Choose 1–' + noteFileLimit + ' notes per file.');
}

function checkText({ name, body }: { name: unknown; body: unknown }) {
  if (
    typeof name !== 'string' ||
    typeof body !== 'string' ||
    name.trim() !== name ||
    /[\r\n]/.test(name) ||
    /[\uD800-\uDFFF]/u.test(name) ||
    /[\uD800-\uDFFF]/u.test(body)
  )
    throw new Error('Invalid note title or text.');
  validateNoteText({ name, body });
  return { name, body };
}

// Web Notes treats every line as writing. A Browser title would become an extra paragraph.
export function textFileIssue(body: string) {
  if (!body.trim()) return 'Add text to this note before saving a .txt file, or keep its title in a backup.';
  if (body.includes('\0')) return 'Remove null characters before saving a .txt file, or save a backup.';
}

function readingText(notes: NoteText[]) {
  if (notes.length === 1) {
    const { body } = notes[0];
    const issue = textFileIssue(body);
    if (issue) throw new Error(issue);
    return body;
  }
  return notes.map(({ name, body }) => (name ? name + '\n\n' : '') + body).join('\n\n────────\n\n');
}

export async function downloadNotes(
  space: Workspace,
  selected: ResearchNote[],
  backup: boolean,
  signal: AbortSignal,
  account?: Companion,
) {
  checkCount(selected.length);
  const changed = 'A selected note changed or was removed. Close and select the saved notes again.';
  if (account) {
    if (!account.ready || selected.some((note) => account.items.get(note.id) !== accountNote(note)))
      throw new Error(changed);
  } else {
    const current = reviewedSpace(await readLibrary(), space);
    const revisions = new Map(current.notes?.map((note) => [note.id, note.updated]));
    if (selected.some((note) => revisions.get(note.id) !== note.updated)) throw new Error(changed);
  }
  signal.throwIfAborted();

  // Only project the two reviewed text fields, even if the local note gains new properties.
  const notes = selected.map(checkText);
  const file = backup
    ? new Blob([JSON.stringify({ format, notes }, null, 2)], { type: 'application/json' })
    : new Blob([readingText(notes)], { type: 'text/plain;charset=utf-8' });
  if (backup && file.size > byteLimit) throw new Error(tooLarge);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = backup ? 'browser-notes.json' : notes.length === 1 ? 'browser-note.txt' : 'browser-notes.txt';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return link.download;
}

type IncomingNote = NoteText & { restoredFrom: string };

function readBackup(text: string) {
  let data: { format?: unknown; notes?: unknown } | null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Unreadable backup. Choose the original Browser .json file.');
  }
  if (data?.format !== format || !Array.isArray(data.notes) || Object.keys(data).length !== 2)
    throw new Error('Unsupported file. ' + unsupported);
  checkCount(data.notes.length);
  return data.notes.map((entry: unknown, index: number) => {
    try {
      if (
        !entry ||
        typeof entry !== 'object' ||
        !('name' in entry) ||
        !('body' in entry) ||
        Object.keys(entry).length !== 2
      )
        throw new Error('Expected only a title and text.');
      return checkText(entry);
    } catch (error) {
      throw new Error('Invalid note ' + (index + 1) + '. ' + errorText(error));
    }
  });
}

export async function readNoteFile(file: File) {
  const plain = /\.txt$/i.test(file.name);
  if (!plain && !/\.json$/i.test(file.name)) throw new Error(unsupported);
  if (file.size > byteLimit) throw new Error(plain ? 'Choose a text file up to 2 MiB.' : tooLarge);
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error('Could not open this file. Check that it is still available and choose it again.');
  });
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('Could not read UTF-8 text. Save a copy in UTF-8 and try again.');
  }
  if (plain && text.includes('\0')) throw new Error('Choose a UTF-8 text file without null characters.');
  if (plain && !text.trim()) throw new Error('This file has no writing. Choose a text file with a note in it.');
  // Never interpret a .txt file as a backup or split it on headings or dividers.
  const notes = plain ? [checkText({ name: '', body: text })] : readBackup(text);

  // Bind repeats to the reviewed text and file position, never a supplied ID or a title.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(notes)));
  const fileId = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const entries = notes.map((note, index) => ({ ...note, restoredFrom: fileId + ':' + index }));
  return { plain, entries };
}

export function reviewNotes(space: Workspace, incoming: IncomingNote[]) {
  const positions = new Set(incoming.map((note) => note.restoredFrom));
  const restored = new Set<string>();
  const matches = new Set<string>();
  const textKey = ({ name, body }: NoteText) => JSON.stringify([name, body]);
  for (const note of space.notes ?? []) {
    // Identical siblings in the same backup can be restored separately.
    if (note.restoredFrom && positions.has(note.restoredFrom)) restored.add(note.restoredFrom);
    else matches.add(textKey(note));
  }
  return incoming.map((note) => ({
    ...note,
    duplicate: restored.has(note.restoredFrom)
      ? 'Already imported'
      : matches.has(textKey(note))
        ? 'Matching text in this workspace'
        : '',
  }));
}

export async function restoreNotes(
  space: Workspace,
  reviewed: ReturnType<typeof reviewNotes>,
  selected: Set<number>,
  signal: AbortSignal,
) {
  checkCount(selected.size);
  let copyId: string | undefined;
  await edit((data) => {
    signal.throwIfAborted();
    const current = reviewedSpace(data, space);
    const latest = reviewNotes(current, reviewed);
    if (latest.some((note, index) => note.duplicate !== reviewed[index].duplicate))
      throw new Error('Notes in this workspace changed. Choose the file again to review matches.');
    const notes = (current.notes ??= []);
    const now = Date.now();
    for (const [index, note] of reviewed.entries()) {
      if (!selected.has(index)) continue;
      const copy = noteRecord(note, now);
      notes.push({ ...copy, restoredFrom: note.restoredFrom });
      if (selected.size === 1) copyId = copy.id;
    }
  });
  return copyId;
}
