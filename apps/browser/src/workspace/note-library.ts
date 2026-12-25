import { address, protocols } from '../remote/catalog';
import { changed, isServer, openItem, siteLabel } from './library';
import { edit, readLibrary, workspace, type Item } from './store';

export type ResearchNote = {
  id: string;
  name: string;
  body: string;
  references: string[];
  updated: number;
};

export function describeLink(item: Item) {
  if (item.kind === 'site') return siteLabel(item.url);
  if (isServer(item)) return protocols[item.kind].title + ' · ' + address(item);
  return item.kind === 'directory' ? 'Local folder' : 'Local file';
}

export async function openReference(spaceId: string, item: Item) {
  const space = workspace(await readLibrary(), spaceId);
  const current = space.items.find((link) => link.id === item.id);
  if (!current || changed(item, current)) throw new Error('This link changed. Check the current reference.');
  await openItem(current);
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
) {
  const name = draft.name.trim();
  if (!name) throw new Error('Enter a note title.');
  const id = original?.id ?? crypto.randomUUID();
  await edit((data) => {
    const space = workspace(data, spaceId);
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
