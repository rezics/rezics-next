import { errorText } from './library';
import { noteRecord, validateNoteText, type NoteText, type ResearchNote } from './note-library';
import { edit, readLibrary, workspace, type Library, type Workspace } from './store';

const format = 'rezics-browser-notes-v1';
export const noteFileLimit = 128;
const byteLimit = 2 * 1024 ** 2;
const tooLarge = 'A notes backup can hold up to 2 MiB. Export smaller groups of notes.';
const unsupported = 'Choose a Browser notes backup (.json). Plain text is for reading only.';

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

export async function downloadNotes(space: Workspace, selected: ResearchNote[], backup: boolean, signal: AbortSignal) {
  checkCount(selected.length);
  const current = reviewedSpace(await readLibrary(), space);
  signal.throwIfAborted();
  const revisions = new Map(current.notes?.map((note) => [note.id, note.updated]));
  if (selected.some((note) => revisions.get(note.id) !== note.updated))
    throw new Error('A selected note changed or was removed. Close and select the saved notes again.');

  // Only project the two reviewed text fields, even if the local note gains new properties.
  const notes = selected.map(checkText);
  const file = backup
    ? new Blob([JSON.stringify({ format, notes }, null, 2)], { type: 'application/json' })
    : new Blob([notes.map(({ name, body }) => (name ? name + '\n\n' : '') + body).join('\n\n────────\n\n')], {
        type: 'text/plain;charset=utf-8',
      });
  if (backup && file.size > byteLimit) throw new Error(tooLarge);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = backup ? 'browser-notes.json' : 'browser-notes.txt';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

type IncomingNote = NoteText & { restoredFrom: string };

export async function readNoteFile(file: File): Promise<IncomingNote[]> {
  if (file.size > byteLimit) throw new Error(tooLarge);
  const bytes = await file.arrayBuffer();
  let data: { format?: unknown; notes?: unknown } | null;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('Unreadable file. ' + unsupported);
  }
  if (data?.format !== format || !Array.isArray(data.notes) || Object.keys(data).length !== 2)
    throw new Error('Unsupported file. ' + unsupported);
  checkCount(data.notes.length);
  const notes = data.notes.map((entry: unknown, index: number) => {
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

  // Bind repeats to the reviewed text and file position, never a supplied ID or a title.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(notes)));
  const fileId = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return notes.map((note, index) => ({ ...note, restoredFrom: fileId + ':' + index }));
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

export function restoreNotes(
  space: Workspace,
  reviewed: ReturnType<typeof reviewNotes>,
  selected: Set<number>,
  signal: AbortSignal,
) {
  checkCount(selected.size);
  return edit((data) => {
    signal.throwIfAborted();
    const current = reviewedSpace(data, space);
    const latest = reviewNotes(current, reviewed);
    if (latest.some((note, index) => note.duplicate !== reviewed[index].duplicate))
      throw new Error('Notes in this workspace changed. Choose the file again to review matches.');
    const notes = (current.notes ??= []);
    const now = Date.now();
    for (const [index, note] of reviewed.entries()) {
      if (selected.has(index)) notes.push({ ...noteRecord(note, now), restoredFrom: note.restoredFrom });
    }
  });
}
