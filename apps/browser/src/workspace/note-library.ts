import { createWorkspaceTab } from './tabMembership';
import { changed, openItem } from './library';
import { edit, readLibrary, workspace, type Item, type Site } from './store';

export type ResearchNote = {
  id: string;
  name: string;
  body: string;
  references: string[];
  updated: number;
};

export function openNote(spaceId: string, id: string) {
  return createWorkspaceTab(spaceId, { url: chrome.runtime.getURL('index.html#note=' + id) });
}

export async function openReference(spaceId: string, item: Item) {
  const space = workspace(await readLibrary(), spaceId);
  const current = space.items.find((link) => link.id === item.id);
  if (!current || changed(item, current)) throw new Error('This link changed. Check the current reference.');
  await openItem(current, spaceId);
}

function checkRevision(notes: ResearchNote[], original: ResearchNote) {
  const index = notes.findIndex((note) => note.id === original.id);
  if (notes[index]?.updated !== original.updated) throw new Error('This note changed in another tab. Review it again.');
  return index;
}

export async function saveNote(
  spaceId: string,
  draft: Pick<ResearchNote, 'name' | 'body' | 'references'>,
  original?: ResearchNote,
  review?: { sources: Site[]; signal: AbortSignal },
) {
  const name = draft.name.trim();
  if (!name) throw new Error('Enter a note title.');
  const id = original?.id ?? crypto.randomUUID();
  await edit((data) => {
    const space = workspace(data, spaceId);
    // Answer reviews refer to the exact saved sites shown in the dialog.
    // A different tab can edit the URL without changing the saved link ID.
    if (review) {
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
        throw new Error('A saved source changed. Close the review and choose references again.');
    }
    const notes = (space.notes ??= []);
    const index = original ? checkRevision(notes, original) : notes.length;
    // Existing broken references remain visible until explicitly detached. Never substitute by name.
    const known = new Set([...space.items.map((item) => item.id), ...(original?.references ?? [])]);
    if (draft.references.some((id) => !known.has(id)))
      throw new Error('A link was removed. Detach the missing reference before saving.');
    notes[index] = {
      id,
      name,
      body: draft.body,
      references: draft.references,
      updated: Math.max(Date.now(), (original?.updated ?? 0) + 1),
    };
  });
  return id;
}

export function removeNote(spaceId: string, original: ResearchNote) {
  return edit((data) => {
    const notes = workspace(data, spaceId).notes ?? [];
    notes.splice(checkRevision(notes, original), 1);
  });
}
