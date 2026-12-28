import type { Entry, LabelKind, LibraryFilter, Scope, View } from '@rezics/vault';
import { folderPath, itemFolder, liveItem, organization, type Label, type OrganizationView } from '@rezics/vault/view';
import { group } from './model';
import { searchIndex } from './item-list';
import { labelHints } from './references';

export type Filter =
  | 'all'
  | 'trash'
  | 'conflicts'
  | 'favorites'
  | 'folders'
  | 'tags'
  | 'filters'
  | 'shared-folders'
  | 'shared-tags'
  | `${LabelKind | 'shared-folder' | 'shared-tag'}:${string}`;

export function pageFor(kind: LabelKind, scope: Scope, id?: string): Filter {
  return ((scope === 'shared' ? 'shared-' : '') + kind + (id ? ':' + id : 's')) as Filter;
}

export function library(view: View) {
  const personal = organization(view);
  const shared = organization(view, 'shared');
  const groups = group(view.heads.filter((e) => !e.value.organization));
  const conflicts = new Set<string>();
  const passkeys = new Set<string>();
  const children = new Map<string, Entry[]>();
  for (const [item, versions] of groups) {
    if (versions.length !== 1) {
      conflicts.add(item);
      continue;
    }
    const entry = versions[0]!;
    const account = entry.value.account;
    if (!account || !liveItem(entry)) continue;
    if (entry.value.kind === 'passkey' && entry.credential) passkeys.add(account);
    const parent = groups.get(account);
    if (parent?.length !== 1 || !liveItem(parent[0]!) || parent[0]!.value.kind !== 'login') continue;
    const rows = children.get(account) ?? [];
    rows.push(entry);
    children.set(account, rows);
  }
  const repairs: { label: Label; scope: Scope }[] = [];
  for (const scope of ['personal', 'shared'] as const) {
    const org = scope === 'personal' ? personal : shared;
    for (const label of org.labels.values()) {
      if (label.versions || org.places.get(label.item)?.conflict) repairs.push({ label, scope });
    }
    for (const [item, place] of org.places) if (place.conflict && groups.has(item)) conflicts.add(item);
  }
  let search: ReturnType<typeof searchIndex> | undefined;
  const words = (row: Entry) => (search ??= searchIndex(groups, personal, shared))(row);
  const labels = { personal: labelHints(personal), shared: labelHints(shared) };
  return { personal, shared, groups, children, conflicts, repairs, passkeys, words, labels };
}
export type Library = ReturnType<typeof library>;

export function location(lib: Library, filter: string) {
  const scope = filter.startsWith('shared-') ? 'shared' : 'personal';
  const [page, id] = filter.replace(/^shared-/, '').split(':');
  const kind = (['folder', 'tag', 'filter'] as const).find((k) => k === page || k + 's' === page);
  const label = id ? lib[scope].labels.get(id) : undefined;
  return { scope, kind, label, index: kind && !id ? kind : undefined } as const;
}

export function hasCode(row: Entry) {
  return liveItem(row) && (row.value.kind === 'totp' || !!row.value.otp);
}

export function inFolder(org: OrganizationView, row: Entry, folder: string) {
  return folderPath(org, itemFolder(org, row)).some((ancestor) => ancestor.item === folder);
}

export function categoryMatches(row: Entry, category: LibraryFilter['category']) {
  const { kind } = row.value;
  switch (category) {
    case 'logins':
      return ['login', 'password', 'website'].includes(kind);
    case 'passkeys':
      return kind === 'passkey';
    case 'authenticators':
      return hasCode(row);
    case 'identities':
      return kind === 'identity';
    case 'developer':
      return ['api', 'ssh', 'key', 'certificate', 'server', 'database'].includes(kind);
    case 'notes':
      return kind === 'note';
    case 'files':
      return kind === 'attachment' || !!row.hasFile;
    default:
      return true;
  }
}

export type Result = { item: string; title: string; entry?: Entry; label?: Label; scope: Scope; count?: number };

// Accept the label as displayed, e.g. “Item 0000001f-15cf”. A bare prefix can
// also be ordinary text. Parse saved and current queries independently.
function itemTerms(query = '') {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const [label, prefix] = terms;
  if (terms.length === 2 && label === 'item' && prefix && /^[a-f\d]{8}[a-f\d-]*$/.test(prefix))
    return [{ term: prefix, idOnly: true }];
  return terms.map((term) => ({ term, idOnly: false }));
}

export function browse(
  lib: Library,
  filter: Filter,
  category: LibraryFilter['category'],
  query: string,
  direction: 'asc' | 'desc',
) {
  const { groups, personal, conflicts, children } = lib;
  const { scope, index, label } = location(lib, filter);
  const org = lib[scope];
  const f = label?.filter;
  const type = f?.category ?? category;
  const terms = [...itemTerms(query), ...itemTerms(f?.query)];
  const matchedPrefixes = new Map<string, string>();
  const results: Result[] = [];
  const counts = new Map<string, number>();
  function count(id?: string) {
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const place of org.places.values()) {
    count(place.folder);
    for (const tag of place.tags) count(tag);
  }
  if (filter === 'conflicts')
    for (const { label, scope } of lib.repairs)
      if (label.title.toLocaleLowerCase().includes(query) || (query.length >= 8 && label.item.startsWith(query)))
        results.push({ label, scope, item: label.item, title: label.title });
  if (index || label?.type === 'folder') {
    for (const candidate of org.labels.values()) {
      const { type, item, title } = candidate;
      if (index ? type !== index : type !== 'folder' || org.places.get(item)?.folder !== label?.item) continue;
      if (!title.toLocaleLowerCase().includes(query) && !(query.length >= 8 && item.startsWith(query))) continue;
      results.push({ item, title, label: candidate, scope, count: counts.get(item) ?? 0 });
    }
  }
  if (!index)
    for (const [item, versions] of groups) {
      if (filter === 'conflicts' && !conflicts.has(item)) continue;
      const mine = personal.places.get(item);
      if ((filter === 'favorites' || f?.favorite) && !mine?.favorite) continue;
      if (f?.tag && !mine?.tags.has(f.tag)) continue;
      if (label?.type === 'tag' && !org.places.get(item)?.tags.has(label.item)) continue;
      if (label?.type === 'folder' && org.places.get(item)?.folder !== label.item) continue;
      const entry = versions.find((row) => {
        if (filter !== 'conflicts' && row.deleted !== (filter === 'trash')) return false;
        if ((f && !liveItem(row)) || !categoryMatches(row, type)) return false;
        if (f?.withoutPasskey && lib.passkeys.has(row.value.account ?? item)) return false;
        if (
          row.value.account &&
          !terms.length &&
          (filter === 'all' || (f && !f.tag && !f.favorite)) &&
          (type === 'all' || type === 'logins') &&
          children.get(row.value.account)?.includes(row)
        )
          return false;
        let prefix = '';
        for (const { term, idOnly } of terms) {
          if (term.length >= 8 && (filter === 'trash' || liveItem(row)) && item.startsWith(term)) {
            if (term.length > prefix.length) prefix = term;
          } else if (idOnly || !lib.words(row).includes(term)) return false;
        }
        if (prefix) matchedPrefixes.set(item, prefix);
        return true;
      });
      if (entry) results.push({ item, title: entry.value.title, entry, scope });
    }
  const order = direction === 'asc' ? 1 : -1;
  results.sort(
    (a, b) =>
      Number(!!b.label) - Number(!!a.label) || order * (a.title.localeCompare(b.title) || a.item.localeCompare(b.item)),
  );
  return { results, counts, matchedPrefixes };
}
