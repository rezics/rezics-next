import { describeLink, errorText } from './library';
import { noteMatch } from './note-library';
import {
  checkItems,
  currentSpace,
  destination,
  layoutItems,
  layoutLimit,
  regularWindow,
  validOrder,
  type LayoutItem,
} from './pairing';
import { readLibrary, type Layout, type Workspace } from './store';
import { createWorkspaceTab, isMember, readMembership, TabAlreadyOpened } from './tabMembership';

export type SavedTab = {
  layout: Layout;
  slot: number;
  item?: LayoutItem;
  address?: string;
  searchText: string;
  copies: number;
  open: number[];
};

async function scopedWindow(space: Workspace, windowId?: number) {
  const self = await regularWindow();
  if (windowId != null && self.windowId !== windowId) throw new Error('Your window changed. Review the tabs again.');
  const [data, owners, tabs] = await Promise.all([
    readLibrary(),
    readMembership(),
    chrome.tabs.query({ windowId: self.windowId }),
  ]);
  const current = currentSpace(data, space);
  const live = tabs.filter((tab) => tab.windowId === self.windowId && isMember(data, owners, space.id, tab));
  return { current, live, data, windowId: self.windowId };
}

// A note editor is itself one of the destinations. Count it without reading its unsaved text.
export async function readSavedTabs(space: Workspace) {
  const { current, live, windowId } = await scopedWindow(space);
  const items = layoutItems(current);
  const open = new Map<string, number[]>();
  for (const tab of live) {
    const url = tab.pendingUrl || tab.url;
    if (!url) continue;
    if (!open.has(url)) open.set(url, []);
    open.get(url)!.push(tab.index + 1);
  }
  const destinations = new Map<string, { address: string; searchText: string }>();
  const counts = new Map<string, number>();
  const entries: SavedTab[] = [];
  for (const layout of current.layouts ?? []) {
    if (!validOrder(layout.itemIds)) continue;
    layout.itemIds.forEach((id, index) => {
      const item = items.get(id);
      if (item && !destinations.has(id)) {
        const detail = item.kind === 'note' ? item.body : item.kind === 'site' ? item.url : describeLink(item);
        destinations.set(id, { address: destination(item), searchText: (item.name + ' ' + detail).toLowerCase() });
      }
      const { address, searchText = '' } = destinations.get(id) ?? {};
      if (address) counts.set(address, (counts.get(address) ?? 0) + 1);
      entries.push({
        layout,
        slot: index + 1,
        item,
        address,
        searchText,
        copies: 0,
        open: address ? (open.get(address) ?? []) : [],
      });
    });
  }
  for (const entry of entries) entry.copies = counts.get(entry.address ?? '') ?? 0;
  return { space: current, windowId, entries };
}

export type SavedTabsIndex = Awaited<ReturnType<typeof readSavedTabs>>;

// Every word must match this position. Two separate tabs in one layout cannot supply half a hit each.
export function savedTabsPage(index: SavedTabsIndex, query: string, start = 0) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  // A long saved note can occur in many layouts. Search its body once per word.
  const hits = new Map<string, boolean[]>();
  const matches = index.entries.filter(({ layout, searchText, item }) => {
    const name = layout.name.toLowerCase();
    if (item && !hits.has(item.id))
      hits.set(
        item.id,
        words.map((word) => searchText.includes(word)),
      );
    const itemHits = item && hits.get(item.id);
    return words.every((word, i) => name.includes(word) || itemHits?.[i]);
  });
  const page = matches.slice(start, start + layoutLimit).map((entry) => {
    const note = entry.item;
    const word =
      note?.kind === 'note' &&
      words.find((w) => !entry.layout.name.toLowerCase().includes(w) && !note.name.toLowerCase().includes(w));
    return { entry, excerpt: word && note?.kind === 'note' ? noteMatch(note, word) : undefined };
  });
  const end = start + page.length;
  return { page, total: matches.length, next: end < matches.length ? end : undefined };
}

type Created = { entry: SavedTab; id?: number };
export type TabReceipt = { created: Created[]; remaining: SavedTab[]; error?: string };

export async function openSavedTabs(index: SavedTabsIndex, selected: SavedTab[]): Promise<TabReceipt> {
  const choices = new Set(selected);
  const rows = index.entries.filter((entry) => choices.has(entry));
  if (
    !rows.length ||
    rows.length > layoutLimit ||
    rows.length !== selected.length ||
    rows.some((row) => !row.item || !row.address || row.open.length) ||
    new Set(rows.map((row) => row.address)).size !== rows.length
  )
    throw new Error('Choose 1–16 different destinations that are not already open.');

  const created: Created[] = [];
  for (const entry of rows) {
    try {
      const { data, current, live } = await scopedWindow(index.space, index.windowId);
      // Refuse a stale selection before the first creation. Check each later choice again in turn.
      const verify = created.length ? [entry] : rows;
      checkItems(
        current,
        verify.map((row) => row.item!),
      );
      for (const row of verify) {
        currentSpace(data, index.space, row.layout);
        if (row.layout.itemIds[row.slot - 1] !== row.item!.id || destination(row.item!) !== row.address)
          throw new Error('A saved tab changed. Review the tabs again.');
        if (live.some((tab) => (tab.pendingUrl || tab.url) === row.address))
          throw new Error('This destination is now open. Check your tabs before continuing.');
      }
      const tab = await createWorkspaceTab(current.id, {
        windowId: index.windowId,
        url: entry.address!,
        active: false,
      });
      created.push({ entry, id: tab.id });
      if (tab.id == null) throw new Error('The browser did not return a tab number. Check your tabs.');
    } catch (error) {
      // An assignment failure follows creation. Never put that destination back in the retry set.
      if (error instanceof TabAlreadyOpened) created.push({ entry });
      return { created, remaining: rows.slice(created.length), error: errorText(error) };
    }
  }
  return { created, remaining: [] };
}

export type TabStatus = { state: 'missing' } | { state: 'changed' | 'loading' | 'created'; position: number };

// A created tab may still show an error page. Keep redirected addresses out of the result.
export async function checkSavedTabs(index: SavedTabsIndex, receipt: TabReceipt) {
  const { live } = await scopedWindow(index.space, index.windowId);
  return receipt.created.map(({ entry, id }): TabStatus => {
    const tab = id == null ? undefined : live.find((t) => t.id === id);
    if (!tab) return { state: 'missing' };
    const address = tab.pendingUrl || tab.url;
    const position = tab.index + 1;
    if (!address) return { state: 'missing' };
    if (address !== entry.address) return { position, state: 'changed' };
    return { position, state: tab.pendingUrl || tab.status === 'loading' ? 'loading' : 'created' };
  });
}

export function remainingSavedTabs(index: SavedTabsIndex, receipt: TabReceipt) {
  return index.entries.filter(
    (entry) =>
      entry.item &&
      !entry.open.length &&
      receipt.remaining.some(
        (previous) =>
          previous.layout.id === entry.layout.id &&
          previous.slot === entry.slot &&
          previous.item?.id === entry.item?.id &&
          previous.address === entry.address &&
          JSON.stringify(previous.layout) === JSON.stringify(entry.layout) &&
          JSON.stringify(previous.item) === JSON.stringify(entry.item),
      ),
  );
}
