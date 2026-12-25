import { edit, workspace, type Item, type LinkFolder, type Workspace } from './store';

export function ancestors(folders: LinkFolder[], id?: string) {
  const path: LinkFolder[] = [];
  while (id) {
    const folder = folders.find((entry) => entry.id === id);
    if (!folder || path.includes(folder)) throw Error('This folder changed. Choose a folder again.');
    path.unshift(folder);
    id = folder.parent;
  }
  return path;
}

export function folderPath(folders: LinkFolder[], id?: string) {
  return ancestors(folders, id)
    .map((folder) => folder.name)
    .join(' / ');
}

function sameFolder(list: LinkFolder[], original: LinkFolder) {
  const folder = list.find((f) => f.id === original.id);
  if (!folder || folder.parent !== original.parent || folder.name !== original.name)
    throw Error('This folder changed. Review it again.');
  return folder;
}

function reveal(space: Workspace, current: Workspace, id?: string) {
  const folders = (current.folders ??= []);
  for (const original of ancestors(space.folders ?? [], id)) sameFolder(folders, original).collapsed = false;
  return folders;
}

export function saveFolder(space: Workspace, name: string, parent?: string, original?: LinkFolder) {
  return edit((data) => {
    const current = workspace(data, space.id);
    const folders = reveal(space, current, parent);
    if (!name || name.length > 80) throw Error('Enter a folder name of up to 80 characters.');
    if (
      folders.some((f) => f.id !== original?.id && f.parent === parent && f.name.toLowerCase() === name.toLowerCase())
    )
      throw Error('Choose a different name in this folder.');
    if (original) {
      const folder = sameFolder(folders, original);
      if (ancestors(folders, parent).includes(folder)) throw Error('Choose a folder outside this branch.');
      Object.assign(folder, { name, parent });
    } else folders.push({ id: crypto.randomUUID(), name, parent });
  });
}

export function setCollapsed(space: Workspace, original: LinkFolder) {
  return edit((data) => {
    sameFolder(workspace(data, space.id).folders ?? [], original).collapsed = !original.collapsed;
  });
}

export function moveLink(space: Workspace, item: Item, target?: string) {
  return edit((data) => {
    const current = workspace(data, space.id);
    const link = current.items.find((entry) => entry.id === item.id);
    if (!link || JSON.stringify(link) !== JSON.stringify(item)) throw Error('This link changed. Review it again.');
    reveal(space, current, target);
    if (target) link.folderId = target;
    else delete link.folderId;
  });
}

// Removing a folder never removes the links in it or changes a local handle.
export function dissolveFolder(space: Workspace, original: LinkFolder) {
  return edit((data) => {
    const current = workspace(data, space.id);
    const folders = current.folders ?? [];
    const folder = sameFolder(folders, original);
    for (const child of folders.filter((entry) => entry.parent === folder.id)) {
      if (
        folders.some(
          (f) => f !== folder && f.parent === folder.parent && f.name.toLowerCase() === child.name.toLowerCase(),
        )
      )
        throw Error('A folder named “' + child.name + '” already exists above. Rename one of them first.');
      child.parent = folder.parent;
    }
    for (const link of current.items) if (link.folderId === folder.id) link.folderId = folder.parent;
    current.folders = folders.filter((entry) => entry !== folder);
  });
}
