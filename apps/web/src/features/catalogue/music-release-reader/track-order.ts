import type { RefObject } from 'react';
import type { AlbumEditionRequest } from '../music-reader';
import { m } from '../../../paraglide/messages.js';
import { spoilerLevel } from '../../pages/shared';
import { musicListingPlacement } from '../music-listing-row';
import { encodedBytes } from '../release-fidelity/encoding';
import type { MusicReleaseAddress } from './model';
import type { PressingPage } from './pressing';

export type Pressing = {
  name: string;
  label: string;
  membership: string;
  address: MusicReleaseAddress;
  retire: () => void;
  position: AlbumEditionRequest;
  opener: RefObject<HTMLButtonElement | null>;
};

export type Entry = {
  address: MusicReleaseAddress;
  title: string;
  statement: string;
  target: string;
  recording?: string;
  alternate?: string;
  placement: string;
  identity: string;
  position: string;
  named: boolean;
};

export type Listing = {
  entries: Entry[];
  cursors: string[];
  next: string | null;
  bytes: number;
  pendingIndex: boolean;
  incomplete: boolean;
  limited: boolean;
  total?: number;
};
export const startListing: Listing = {
  entries: [],
  cursors: [],
  next: null,
  bytes: 0,
  pendingIndex: false,
  incomplete: false,
  limited: false,
};

export function listingEntry(
  row: PressingPage['rows'][number],
  page: PressingPage,
  pageNumber: number,
  locale: string,
): Entry {
  const statement = row.statement!;
  const summary = row.summary!;
  const text = (id: string) =>
    statement.qualifiers.flatMap((part) =>
      part.property.id === id &&
      part.property.data_type === 'string' &&
      part.value.type === 'value' &&
      typeof part.value.content === 'string' &&
      part.value.content.trim()
        ? [part.value.content.trim()]
        : [],
    );
  const names = text('wdt:P1932');
  const position = text('schema:position').join(' / ');
  const placement = musicListingPlacement(row, page, locale);
  const identity =
    placement || m.music_listing_entry({ number: page.rows.indexOf(row) + 1 }, { locale: locale as never });
  const sourcePage = m.subject_connections_page_status({ page: pageNumber }, { locale: locale as never });
  const named = !!(names.length || summary.label?.value.trim());
  return {
    placement,
    target: summary.id,
    ...(names.length && summary.label?.value.trim() ? { alternate: summary.label.value.trim() } : {}),
    address: page.address,
    statement: row.statementId,
    ...(summary.type === 'schema:MusicRecording' ? { recording: summary.id } : {}),
    title:
      names.join(' / ') || summary.label?.value.trim() || m.subject_value_unlabelled({}, { locale: locale as never }),
    named,
    identity: position ? identity : sourcePage + ' · ' + identity,
    position,
  };
}

// Only supplied values participate. Page and fallback row numbers are navigation aids.
export function trackMatcher(query: string, locale: string) {
  // Keep “Disc 2” together. A 2 in another field, or the 2 in 21, cannot supply it.
  const fold = (value: string) =>
    value.normalize('NFKC').toLocaleLowerCase(locale).trim().replace(/\d+/gu, ' $& ').replace(/\s+/gu, ' ');
  const phrase = fold(query);
  return (entry: Entry) =>
    [entry.named ? entry.title : undefined, entry.alternate, entry.placement].some(
      (value) => !!value && fold(value).includes(phrase),
    );
}

// Keep a compact occurrence index. Source bodies and undisclosed targets never enter it.
export function appendListing(
  old: Listing,
  page: PressingPage,
  threshold: number,
  locale: string,
): Listing | undefined {
  const entries: Entry[] = [];
  const seen = new Set(old.entries.map((entry) => entry.statement));
  const cursors = [...old.cursors, page.address.cursor ?? ''];
  if (page.next && cursors.includes(page.next)) return;
  let incomplete = old.incomplete;
  for (const row of page.rows) {
    const { statement, summary } = row;
    if (!statement || !summary || spoilerLevel(statement) > threshold) {
      incomplete = true;
      continue;
    }
    if (seen.has(row.statementId)) return;
    seen.add(row.statementId);
    entries.push(listingEntry(row, page, cursors.length, locale));
  }

  const bytes = old.bytes + encodedBytes(entries);
  if (bytes > 4 * 1024 * 1024) return { ...old, limited: true };
  const total = page.count?.exact ? page.count.value : old.total;
  if (total !== undefined && old.total !== undefined && total !== old.total) return;
  const all = [...old.entries, ...entries];
  return {
    entries: all,
    cursors,
    next: page.next,
    bytes,
    ...(total !== undefined ? { total } : {}),
    pendingIndex: old.pendingIndex || !page.caughtUp,
    incomplete: incomplete || (!page.next && total !== undefined && all.length !== total),
    limited: !!page.next && cursors.length >= 50,
  };
}

export function settled(list: Listing) {
  return list.cursors.length > 0 && !list.next && !list.pendingIndex && !list.limited && !list.incomplete;
}

type Group = { left: Entry[]; right: Entry[]; collision: boolean };

// One group per recording. Never pair individual occurrences of a repeated recording by ordinal.
export function align(left: Entry[], right: Entry[]) {
  const groups = new Map<string, Group>();
  const labels = [new Map<string, Set<string>>(), new Map<string, Set<string>>()] as const;
  for (const side of [0, 1] as const) {
    for (const entry of side === 0 ? left : right) {
      const key = entry.recording ?? side + ':' + entry.statement;
      const group: Group = groups.get(key) ?? { left: [], right: [], collision: false };
      group[side === 0 ? 'left' : 'right'].push(entry);
      groups.set(key, group);
      if (entry.recording && entry.named) {
        const ids = labels[side].get(entry.title) ?? new Set<string>();
        ids.add(entry.recording);
        labels[side].set(entry.title, ids);
      }
    }
  }
  // Show an unambiguous title collision side by side without counting it as a recording match.
  for (const group of groups.values()) {
    const row = group.left[0];
    if (group.left.length !== 1 || group.right.length || !row?.recording || !row.named) continue;
    const candidates = labels[1].get(row.title);
    if (labels[0].get(row.title)?.size !== 1 || candidates?.size !== 1) continue;
    const [id] = candidates;
    if (!id) continue;
    const other = groups.get(id);
    if (!other || other.left.length || other.right.length !== 1) continue;
    group.right = other.right;
    groups.delete(id);
  }
  return Array.from(groups.values(), (group) => {
    const collision = (row: Entry, others: Map<string, Set<string>>) => {
      const ids = others.get(row.title);
      return !!(row.named && row.recording && ids && (ids.size > 1 || !ids.has(row.recording)));
    };
    group.collision =
      group.left.some((entry) => collision(entry, labels[1])) ||
      group.right.some((entry) => collision(entry, labels[0]));
    const a = group.left[0],
      b = group.right[0];
    const shared = !!(a?.recording && a.recording === b?.recording);
    const repeated = group.left.length > 1 || group.right.length > 1;
    const names = new Set(group.left.filter((entry) => entry.named).map((entry) => entry.title));
    const rightNames = new Set(group.right.filter((entry) => entry.named).map((entry) => entry.title));
    const renamed =
      shared &&
      names.size > 0 &&
      rightNames.size > 0 &&
      (names.size !== rightNames.size || [...names].some((name) => !rightNames.has(name)));
    const moved = shared && !!(a?.position && b?.position && !repeated && a.position !== b.position);
    const changed =
      !shared ||
      repeated ||
      group.collision ||
      renamed ||
      moved ||
      !a?.named ||
      !b?.named ||
      !a.position ||
      !b.position ||
      a.identity !== b.identity;
    return { ...group, shared, repeated, renamed, moved, changed };
  });
}
