import type { Edit, Entry, LabelKind, LibraryFilter, Organization, OrganizationChange, Scope, View } from './client';
import { identifier } from './content';

export type Label = {
  item: string;
  type: LabelKind;
  title: string;
  filter?: LibraryFilter;
  versions?: string[];
};
export type Place = {
  folder?: string;
  tags: Set<string>;
  favorite: boolean;
  conflict?: (string | undefined)[];
};
type Row = { item: string; id: string; title: string; data: Organization };

function records(view: View, scope: Scope) {
  const records = new Map<string, Row[]>();
  for (const entry of scope === 'shared' ? view.heads : (view.personal ?? [])) {
    const { item, id, value } = entry;
    const data = value.organization;
    if (
      entry.deleted ||
      entry.invalid ||
      entry.redacted ||
      entry.destroyed ||
      !data ||
      data.vault !== view.directory.id
    )
      continue;
    let key = item;
    if (data.type === 'location' || data.type === 'favorite') key = data.type + '/' + data.target;
    if (data.type === 'membership') key = data.tag + '/' + data.target;
    const rows = records.get(key) ?? [];
    rows.push({ item, id, title: value.title, data });
    records.set(key, rows);
  }
  return records;
}

export function organization(view: View, scope: Scope = 'personal') {
  const labels = new Map<string, Label>();
  const places = new Map<string, Place>();
  const rows = records(view, scope);
  const readable = new Set(view.heads.filter(liveItem).map((e) => e.item));
  for (const [item, versions] of rows) {
    const live = versions.find(({ data }) => !('target' in data) && !data.removed);
    if (!live || 'target' in live.data || readable.has(item)) continue;
    const { title, data } = live;
    labels.set(item, {
      item,
      title,
      type: data.type,
      filter: data.type === 'filter' ? data.filter : undefined,
      versions:
        versions.length > 1
          ? versions.map((v) => ('removed' in v.data && v.data.removed ? 'Deleted' : v.title))
          : undefined,
    });
  }
  for (const versions of rows.values()) {
    const first = versions[0]!.data;
    if (!('target' in first)) continue;
    const { target } = first;
    if (!readable.has(target) && (first.type !== 'location' || labels.get(target)?.type !== 'folder')) continue;
    const place: Place = places.get(target) ?? { tags: new Set(), favorite: false };
    places.set(target, place);
    if (first.type === 'location') {
      const parents = new Set(versions.map(({ data }) => (data.type === 'location' ? data.folder : undefined)));
      if (parents.size > 1 || (first.folder && labels.get(first.folder)?.type !== 'folder'))
        place.conflict = [...parents];
      else place.folder = first.folder;
    } else if (versions.some(({ data }) => 'active' in data && data.active)) {
      // Concurrent adds survive a removal that never observed them.
      if (first.type === 'favorite') place.favorite = true;
      else if (labels.get(first.tag)?.type === 'tag') place.tags.add(first.tag);
    }
  }

  // Locally valid moves on different devices can form a cycle. Surface every
  // participating location at the root, retaining the proposed edges for repair.
  const seen = new Set<string>();
  for (const id of labels.keys()) {
    let parent: string | undefined = id;
    const path = new Set<string>();
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      path.add(parent);
      parent = places.get(parent)?.folder;
    }
    if (!parent || !path.has(parent)) continue;
    while (parent && path.delete(parent)) {
      const p: Place = places.get(parent)!;
      p.conflict = [p.folder];
      parent = p.folder;
      delete p.folder;
    }
  }
  return { labels, places };
}
export type OrganizationView = ReturnType<typeof organization>;

// A grouped method follows the login for site and authenticator lookup until
// the user gives the method a location, including an explicit move to root.
export function itemFolder(org: OrganizationView, row: Pick<Entry, 'item' | 'value'>) {
  const place = org.places.get(row.item);
  if (place && ('folder' in place || place.conflict)) return place.folder;
  return row.value.account ? org.places.get(row.value.account)?.folder : undefined;
}

export function liveItem(entry: Entry) {
  return !entry.deleted && !entry.invalid && !entry.destroyed && !entry.redacted && entry.value.kind !== 'organization';
}

export function folderPath({ labels, places }: OrganizationView, folder?: string) {
  const path: Label[] = [];
  while (folder) {
    const label = labels.get(folder);
    if (label?.type !== 'folder') break;
    path.push(label);
    folder = places.get(folder)?.folder;
  }
  return path.reverse();
}

export function folderChoices(org: OrganizationView, exclude?: string) {
  const choices = new Map<string, string>();
  for (const { item, type } of org.labels.values()) {
    if (type !== 'folder') continue;
    const path = folderPath(org, item);
    if (path.some((label) => label.item === exclude)) continue;
    choices.set(item, path.map((label) => label.title).join(' / '));
  }
  return new Map([...choices].sort((a, b) => a[1].localeCompare(b[1])));
}

export function organizationEdits(view: View, scope: Scope, changes: OrganizationChange[]): Edit[] {
  const vault = view.directory.id;
  const org = organization(view, scope);
  const rows = records(view, scope);
  const readable = new Set(view.heads.filter(liveItem).map((e) => e.item));
  const edits: Edit[] = [];
  const touched = new Set<string>();
  const invalid = () => Error('The organization changed. Review the latest folders and tags.');
  function write(key: string, title: string, data: Organization, newId: string = crypto.randomUUID()) {
    if (touched.has(key)) throw invalid();
    touched.add(key);
    const parents = new Map<string, string[]>();
    for (const row of rows.get(key) ?? []) {
      if (row.data.type !== data.type) throw invalid();
      const ids = parents.get(row.item) ?? [];
      ids.push(row.id);
      parents.set(row.item, ids);
    }
    // Distinct offline creations of the same edge may have different IDs.
    // A subsequent decision must replace every observed head of each one.
    if (!parents.size) parents.set(newId, []);
    for (const [item, ids] of parents)
      edits.push({ item, parents: ids, value: { kind: 'organization', title, organization: data } });
  }
  const moved = new Set<string>();
  for (const change of changes) {
    if (scope === 'shared' && (change.type === 'favorite' || change.type === 'filter'))
      throw Error('Favorites and filters are personal.');
    if ('item' in change) {
      const { item, removed, type } = change;
      const title = change.title.trim();
      if (!title || !identifier(item) || item === vault || readable.has(item) || (removed && !org.labels.has(item)))
        throw invalid();
      const filter = change.filter;
      if (type === 'filter' && (!filter || (!removed && filter.tag && org.labels.get(filter.tag)?.type !== 'tag')))
        throw invalid();
      if (
        type === 'folder' &&
        removed &&
        [...org.places.values()].some((p) => p.folder === item || p.conflict?.includes(item))
      )
        throw Error('Move the items and subfolders first.');
      write(
        item,
        removed ? 'Removed ' + type : title,
        type === 'filter'
          ? { vault, type, filter: removed ? { category: 'all' } : filter!, removed }
          : { vault, type, removed },
        item,
      );
      if (removed) org.labels.delete(item);
      else org.labels.set(item, { item, title, type, filter });
      continue;
    }
    const { target, type } = change;
    const folder = org.labels.get(target)?.type === 'folder';
    if (!readable.has(target) && !(folder && type === 'location')) throw invalid();
    if (change.type === 'location') {
      if (change.folder && org.labels.get(change.folder)?.type !== 'folder') throw invalid();
      if (folder) moved.add(target);
      org.places.set(target, { tags: new Set(), favorite: false, folder: change.folder });
      write('location/' + target, 'Folder location', { vault, ...change });
    } else if (change.type === 'membership') {
      if (org.labels.get(change.tag)?.type !== 'tag') throw invalid();
      write(change.tag + '/' + target, 'Tag membership', { vault, ...change });
    } else write('favorite/' + target, 'Favorite', { vault, ...change });
  }
  for (const target of moved) {
    const seen = new Set<string>();
    let id: string | undefined = target;
    while (id) {
      if (seen.has(id) || org.places.get(id)?.conflict)
        throw Error('Choose a folder outside this branch or repair its location first.');
      seen.add(id);
      id = org.places.get(id)?.folder;
    }
  }
  return edits;
}
