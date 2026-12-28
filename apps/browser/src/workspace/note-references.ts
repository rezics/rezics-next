import { identityPeers, shortenIdentifier } from '@rezics/ui/identifier-text';
import { folderPath } from './folders';
import { changed, describeLink, type Item, type Workspace } from './library';
import { readLibrary, workspace } from './store';

export type Reference = {
  id: string;
  item?: Item;
  name: string;
  detail: string;
  code?: string;
};

function trail(space: Workspace, item: Item) {
  if (!item.folderId) return '';
  try {
    return folderPath(space.folders ?? [], item.folderId);
  } catch {
    return 'Folder unavailable';
  }
}

// Compare the whole workspace before filtering or excluding links already attached to the note.
export function noteReferences(space: Workspace | undefined, attached: string[] = []) {
  const links = new Map<string, Reference>();
  if (space) {
    const paths = new Map<string, string>();
    for (const item of space.items) {
      const folder = item.folderId ?? '';
      if (!paths.has(folder)) paths.set(folder, trail(space, item));
      const detail = [paths.get(folder), describeLink(item)].filter(Boolean).join(' · ');
      links.set(item.id, { id: item.id, item, name: item.name, detail });
    }
  }
  for (const id of attached) {
    if (!links.has(id)) links.set(id, { id, name: 'Removed link', detail: '' });
  }
  const groups = identityPeers(
    [...links.values()],
    (link) => link.id,
    (link) => [link.name, link.detail],
  );
  for (const [id, peers] of groups) links.get(id)!.code = shortenIdentifier(id, peers);
  return links;
}

export function referenceText(link: Reference) {
  return [link.name, link.detail, link.code].filter(Boolean).join(' · ');
}

export function referenceWords(query: string) {
  return query
    .toLowerCase()
    .split(/[\s/]+/)
    .filter(Boolean);
}

export function matchesReference(link: Reference, words: string[]) {
  const label = referenceText(link).toLowerCase();
  return words.every((word) => label.includes(word));
}

export function sameReference(before: Reference, current?: Reference) {
  if (before === current) return true;
  return (
    current?.id === before.id &&
    current.detail === before.detail &&
    (before.item ? !changed(before.item, current.item) : !current.item)
  );
}

// Re-read even when the storage notification for a rename, move or replacement is still in flight.
export async function checkReferences(spaceId: string, choices: Reference[]) {
  const space = workspace(await readLibrary(), spaceId);
  const current = noteReferences(
    space,
    choices.map((link) => link.id),
  );
  if (choices.some((link) => !sameReference(link, current.get(link.id))))
    throw new Error('A link changed. Check the current references and try again.');
}
