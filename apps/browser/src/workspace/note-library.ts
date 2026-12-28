import { createWorkspaceTab, TabAlreadyOpened } from './tabMembership';
import { changed, openItem } from './library';
import { edit, workspace, type Site } from './store';
import { checkReferences, noteReferences, sameReference, type Reference } from './note-references';

export type ResearchNote = {
  id: string;
  name: string;
  body: string;
  references: string[];
  updated: number;
  // Local receipt for one position in a notes file. Never follows a copy or an export.
  restoredFrom?: string;
};

export const noteTitleLimit = 160;
const graphemes = new Intl.Segmenter();
export type NoteText = Pick<ResearchNote, 'name' | 'body'>;

export function hasNoteContent({ name, body }: NoteText) {
  return /\S/.test(name) || /\S/.test(body);
}

export function validateNoteText(note: NoteText) {
  if (!hasNoteContent(note)) throw new Error('Write a note or enter a title.');
  if (note.name.length > noteTitleLimit) throw new Error('Use a title of up to ' + noteTitleLimit + ' characters.');
}

export function noteRecord({ name, body }: NoteText, now: number, original?: ResearchNote): ResearchNote {
  validateNoteText({ name, body });
  return {
    id: original?.id ?? crypto.randomUUID(),
    name,
    body,
    references: [],
    updated: Math.max(now, (original?.updated ?? 0) + 1),
    ...(original?.restoredFrom && { restoredFrom: original.restoredFrom }),
  };
}

// Keep the excerpt out of the title field. Use the next text as context when openings repeat.
export function noteDisplay(note: NoteText, limit = 100) {
  const text = note.body.trimStart();
  if (note.name) return { title: note.name, detail: text.slice(0, limit) || 'No text yet' };
  const firstLine = text
    .slice(0, noteTitleLimit + 1)
    .split(/[\r\n\u2028\u2029]/, 1)[0]
    .trimEnd();
  let title = '';
  let count = 0;
  for (const { segment } of graphemes.segment(firstLine)) {
    if (count === 32 || title.length + segment.length > noteTitleLimit) break;
    title += segment;
    count++;
  }
  const more = text.slice(title.length).trimStart().slice(0, limit);
  const clipped = title.length < firstLine.length;
  return {
    title: title ? title.trimEnd() + (clipped ? '…' : '') : 'Untitled',
    detail: more ? 'Untitled · ' + more : 'Untitled',
  };
}

export function noteMatch(note: NoteText, needle: string) {
  const index = note.body.toLowerCase().indexOf(needle);
  if (index < 0) return;
  const excerpt = (index > 20 ? '…' : '') + note.body.slice(Math.max(index - 20, 0), index + 160);
  return note.name ? excerpt : 'Untitled · ' + excerpt;
}

export function openNote(spaceId: string, id: string) {
  return createWorkspaceTab(spaceId, { url: chrome.runtime.getURL('index.html#note=' + id) });
}

export async function openReference(spaceId: string, link: Reference) {
  if (!link.item) throw new Error('This link was removed.');
  await checkReferences(spaceId, [link]);
  try {
    await openItem(link.item, spaceId);
  } catch (error) {
    if (error instanceof TabAlreadyOpened) throw error;
    // A browser navigation error can echo a private query from the full destination.
    throw new Error('Could not open this reference. Check the saved link in the workspace.');
  }
}

export class NoteChanged extends Error {}

function checkRevision(notes: ResearchNote[], original: ResearchNote) {
  const index = notes.findIndex((note) => note.id === original.id);
  if (index < 0) throw new NoteChanged('This note was removed in another tab.');
  if (notes[index].updated !== original.updated)
    throw new NoteChanged('This note changed in another tab. Review it again.');
  return index;
}

export async function saveNote(
  spaceId: string,
  draft: Pick<ResearchNote, 'name' | 'body' | 'references'>,
  original?: ResearchNote,
  review?: { sources: Site[]; signal: AbortSignal } | { create: AbortSignal } | { links: Reference[] },
) {
  const name = draft.name.trim();
  if (review && 'sources' in review && !name) throw new Error('Enter a note title.');
  let id: string;
  await edit((data) => {
    const note = noteRecord({ name, body: draft.body }, Date.now(), original);
    id = note.id;
    const space = workspace(data, spaceId);
    if (review && 'create' in review) {
      review.create.throwIfAborted();
      if (data.current !== spaceId) throw new Error('Return to the original workspace and review the draft.');
    }
    // Answer reviews refer to the exact saved sites shown in the dialog.
    // A different tab can edit the URL without changing the saved link ID.
    if (review && 'sources' in review) {
      review.signal.throwIfAborted();
      if (data.current !== spaceId) throw new Error('Return to the workspace where you reviewed the answer.');
      if (
        review.sources.length !== draft.references.length ||
        review.sources.some(
          (site, i) =>
            site.id !== draft.references[i] ||
            changed(
              site,
              space.items.find((item) => item.id === site.id),
            ),
        )
      )
        throw new Error('A saved source changed before this note could be saved.');
    }
    const notes = (space.notes ??= []);
    const index = original ? checkRevision(notes, original) : notes.length;
    if (review && 'links' in review) {
      const current = noteReferences(space, draft.references);
      if (
        review.links.length !== draft.references.length ||
        review.links.some((link, i) => link.id !== draft.references[i] || !sameReference(link, current.get(link.id)))
      )
        throw new NoteChanged('A reference changed. Cancel and review the note again.');
    }
    // Existing broken references remain visible until explicitly detached. Never substitute by name.
    const known = new Set([...space.items.map((item) => item.id), ...(original?.references ?? [])]);
    if (draft.references.some((id) => !known.has(id)))
      throw new Error('A link was removed. Detach the missing reference before saving.');
    notes[index] = { ...note, references: draft.references };
  });
  return id!;
}

export function removeNote(spaceId: string, original: ResearchNote) {
  return edit((data) => {
    const notes = workspace(data, spaceId).notes ?? [];
    notes.splice(checkRevision(notes, original), 1);
  });
}
