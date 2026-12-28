import { pageUrl } from '../agent/page';
import { changed, errorText, isLocal, isServer } from './library';
import type { ResearchNote } from './note-library';
import { edit, readLibrary, workspace, type Item, type Layout, type Library, type Site, type Workspace } from './store';
import {
  assertWorkspaceTab,
  createWorkspaceTab,
  currentWorkspaceTab,
  isMember,
  readMembership,
  requireMember,
  TabAlreadyOpened,
} from './tabMembership';

type Tab = chrome.tabs.Tab;
type NoteLink = Pick<ResearchNote, 'id' | 'name' | 'body' | 'updated'> & { kind: 'note' };
export type LayoutItem = Item | NoteLink;
export type Target = LayoutItem | Tab;
export const layoutLimit = 16;

export function supportsSplit() {
  // The Android implementation rejects splitWithTabId even with the extension feature enabled.
  return typeof globalThis.chrome?.tabs?.createSplit === 'function' && !/Android/i.test(navigator.userAgent);
}

export function canSplit(tab: Tab) {
  if (
    !supportsSplit() ||
    tab.incognito ||
    tab.id == null ||
    tab.id < 0 ||
    tab.pendingUrl ||
    !tab.url ||
    (tab.splitViewId ?? -1) >= 0
  )
    return false;
  const url = URL.parse(tab.url);
  if (!url || url.username || url.password) return false;
  if (url.protocol === 'https:' || url.protocol === 'http:') return true;
  return (
    /^#(?:item|note)=[a-f\d-]{36}$/.test(url.hash) &&
    tab.url ===
      chrome.runtime.getURL(
        'index.html' + (url.search === '?review' && url.hash.startsWith('#item=') ? '?review' : '') + url.hash,
      )
  );
}

// A layout stores only opaque IDs. Exclude ambiguous IDs so list order cannot redirect an existing layout.
export function layoutItems(space: Workspace) {
  const items = new Map<string, LayoutItem>();
  const seen = new Set<string>();
  function add(item: LayoutItem) {
    if (!/^[a-f\d-]{36}$/.test(item.id)) return;
    if (seen.has(item.id)) {
      items.delete(item.id);
      return;
    }
    seen.add(item.id);
    if (item.kind === 'note' || (item.kind === 'site' ? !!pageUrl(item.url) : isLocal(item) || isServer(item)))
      items.set(item.id, item);
  }
  for (const item of space.items) add(item);
  for (const { id, name, body, updated } of space.notes ?? []) add({ id, name, body, updated, kind: 'note' });
  return items;
}

export function currentSpace(data: Library, space: Workspace, layout?: Layout) {
  const current = workspace(data, space.id);
  if (data.current !== space.id || current.name !== space.name)
    throw new Error('Your workspace changed. Review it again.');
  if (layout && JSON.stringify(current.layouts?.find((l) => l.id === layout.id)) !== JSON.stringify(layout))
    throw new Error('This layout changed in another tab. Reopen it to review the changes.');
  return current;
}

export function checkItems(current: Workspace, items: LayoutItem[]) {
  const available = layoutItems(current);
  for (const item of items) {
    const latest = available.get(item.id);
    if (item.kind === 'note') {
      if (
        latest?.kind !== 'note' ||
        latest.updated !== item.updated ||
        latest.name !== item.name ||
        latest.body !== item.body
      )
        throw new Error('A research note changed or was removed. Review the destinations again.');
    } else if (latest?.kind === 'note' || changed(item, latest)) {
      throw new Error('A link changed or was removed. Review the destinations again.');
    }
  }
}

export function validOrder(ids: string[]) {
  return ids.length >= 2 && ids.length <= layoutLimit && new Set(ids).size === ids.length;
}

function writeLayout(current: Workspace, name: string, items: LayoutItem[], split: boolean, original?: Layout) {
  const layouts = (current.layouts ??= []);
  const itemIds = items.map((item) => item.id);
  if (!name || name.length > 60) throw new Error('Enter a layout name of up to 60 characters.');
  if (layouts.some((l) => l.id !== original?.id && l.name.toLowerCase() === name.toLowerCase()))
    throw new Error('Choose a different layout name.');
  if (!validOrder(itemIds)) throw new Error('Choose 2–16 different items.');
  checkItems(current, items);
  const layout = { id: original?.id ?? crypto.randomUUID(), name, itemIds, split };
  if (original) layouts[layouts.findIndex((l) => l.id === original.id)] = layout;
  else layouts.push(layout);
}

export function saveLayout(space: Workspace, name: string, items: LayoutItem[], split: boolean, original?: Layout) {
  return edit((data) => writeLayout(currentSpace(data, space, original), name, items, split, original));
}

// Import only a reviewed set of public destinations. Never use a remote identifier as a local link.
export function copySiteLayout(
  space: Workspace,
  name: string,
  sites: Pick<Site, 'name' | 'url'>[],
  split: boolean,
  signal: AbortSignal,
) {
  return edit((data) => {
    signal.throwIfAborted();
    const current = currentSpace(data, space);
    const items = sites.map(({ name, url }) => {
      const saved = current.items.find((item) => item.kind === 'site' && item.url === url && item.name === name);
      if (saved) return saved;
      const site = { kind: 'site' as const, id: crypto.randomUUID(), name, url };
      current.items.push(site);
      return site;
    });
    writeLayout(current, name, items, split);
  });
}

type LayoutTab = {
  tabId: number;
  windowId: number;
  index: number;
  splitViewId?: number;
  item: LayoutItem;
  pin: boolean;
};

// Keep the exact address or skip the tab. Dropping a query can reopen a different source.
export function layoutTabs(space: Workspace, tabs: Tab[]) {
  const available = layoutItems(space);
  const sites = new Map<string, Item>();
  for (const item of available.values()) {
    if (item.kind === 'site' && !sites.has(item.url)) sites.set(item.url, item);
  }
  const seen = new Set<string>();
  const choices: LayoutTab[] = [];
  for (const tab of tabs.toSorted((a, b) => a.index - b.index)) {
    const { id, url, index, windowId, splitViewId } = tab;
    if (id == null || id < 0 || tab.incognito !== false || tab.pendingUrl || tab.discarded || tab.status !== 'complete')
      continue;
    if (!url || seen.has(url)) continue;
    const note = available.get(noteId(tab) ?? '');
    const saved = note?.kind === 'note' ? note : sites.get(url);
    if (!saved && pageUrl(url)?.href !== url) continue;
    const item: LayoutItem = saved ?? {
      kind: 'site',
      id: crypto.randomUUID(),
      name: new URL(url).host.slice(0, 120),
      url,
    };
    choices.push({ tabId: id, windowId, index, splitViewId, item, pin: !saved });
    seen.add(url);
  }
  return choices;
}

export function saveTabLayout(space: Workspace, name: string, selected: LayoutTab[], split: boolean) {
  return edit(async (data) => {
    const current = currentSpace(data, space);
    const self = await chrome.tabs.getCurrent();
    if (self?.incognito !== false) throw new Error('Use a regular browser window.');
    const [owners, tabs] = await Promise.all([readMembership(), chrome.tabs.query({ windowId: self.windowId })]);
    const ids = new Set(selected.map((source) => source.tabId));
    const live = tabs.filter((tab) => tab.id !== self.id && tab.id != null && ids.has(tab.id));
    for (const tab of live) requireMember(data, owners, space.id, tab);
    const latest = layoutTabs(current, live);
    const items = selected.map((source, i) => {
      const tab = latest[i];
      if (
        !tab ||
        tab.tabId !== source.tabId ||
        tab.windowId !== source.windowId ||
        tab.pin !== source.pin ||
        (tab.pin ? destination(tab.item) !== destination(source.item) : tab.item.id !== source.item.id)
      )
        throw new Error('A tab or saved link changed. Cancel and review the open tabs again.');
      if (tab.pin && tab.item.kind === 'site') {
        current.items.push(tab.item);
        return tab.item;
      }
      return source.item;
    });
    writeLayout(current, name, items, split);
  });
}

export function removeLayout(space: Workspace, layout: Layout) {
  return edit((data) => {
    const current = currentSpace(data, space, layout);
    current.layouts = current.layouts?.filter((l) => l.id !== layout.id);
  });
}

async function checkedTab(space: Workspace, target: Tab) {
  const tab = await chrome.tabs.get(target.id!);
  if (
    tab.url !== target.url ||
    tab.pendingUrl ||
    tab.incognito ||
    tab.windowId !== target.windowId ||
    tab.splitViewId !== target.splitViewId ||
    tab.pinned !== target.pinned ||
    tab.groupId !== target.groupId
  )
    throw new Error('A tab changed. Choose the tabs again.');
  await assertWorkspaceTab(space.id, tab);
  return tab;
}

export async function separate(spaceId: string, tab: Tab) {
  const id = tab.splitViewId;
  if (id == null || id < 0) throw new Error('This split view has already closed.');
  await assertWorkspaceTab(spaceId, tab);
  if ((await chrome.tabs.get(tab.id!)).splitViewId !== id) throw new Error('This split view changed.');
  await chrome.tabs.unsplit(id);
}

function noteId(target: Target) {
  if ('kind' in target) return target.kind === 'note' ? target.id : undefined;
  const id = target.url?.split('#note=')[1];
  if (id && target.url === chrome.runtime.getURL('index.html#note=' + id)) return id;
}

export function compatible(a: Target, b: Target) {
  const note = noteId(a);
  if (note && note === noteId(b)) return false;
  return (
    a.id !== b.id &&
    ('kind' in a || 'kind' in b || (a.windowId === b.windowId && a.pinned === b.pinned && a.groupId === b.groupId))
  );
}

export function destination(item: LayoutItem) {
  if (item.kind === 'note') return chrome.runtime.getURL('index.html#note=' + item.id);
  if (item.kind === 'site') return pageUrl(item.url)!.href;
  return chrome.runtime.getURL('index.html' + (isLocal(item) ? '?review' : '') + '#item=' + item.id);
}

export class PartialOpen extends Error {}

type Match = Pick<Tab, 'index' | 'windowId' | 'discarded' | 'pendingUrl'> & { id: number };

// Use the same destinations as creation. Matching an old URL while a tab is navigating
// away, or dropping the query from a different edition, would hide a missing page.
export function reviewLayout(space: Workspace, layout: Layout, tabs: Tab[]) {
  const items = layoutItems(space);
  const first = new Map<string, number>();
  const matches = new Map<string, Match[]>();
  const rows = layout.itemIds.map((id, index) => {
    const item = items.get(id);
    if (!item) return { item, matches: [], repeat: undefined };
    const url = destination(item);
    const repeat = first.get(url);
    if (repeat === undefined) {
      first.set(url, index + 1);
      matches.set(url, []);
    }
    return { item, repeat, matches: matches.get(url)! };
  });
  let other = 0;
  for (const { id, index, windowId, incognito, pendingUrl, url, discarded } of tabs) {
    if (id == null || id < 0 || incognito !== false) continue;
    const group = matches.get(pendingUrl || url || '');
    if (group) group.push({ id, index, windowId, discarded, pendingUrl });
    else other++;
  }
  const all = rows.flatMap(({ item }) => item?.id ?? []);
  const missing = rows.flatMap(({ item, matches, repeat }) => (item && !matches.length && !repeat ? item.id : []));
  const existing = rows.reduce((count, row) => count + (row.repeat ? 0 : row.matches.length), 0);
  return { space, layout, rows, all, missing, existing, other, windowId: tabs[0]?.windowId };
}

export type LayoutReview = ReturnType<typeof reviewLayout>;

export async function regularWindow() {
  const self = await chrome.tabs.getCurrent();
  if (self?.incognito !== false) throw new Error('Use a regular browser window.');
  return self;
}

async function checkReview(review: LayoutReview, self: Tab, opened: Set<number>) {
  const { space, layout, rows } = review;
  const [data, owners, tabs] = await Promise.all([
    readLibrary(),
    readMembership(),
    chrome.tabs.query({ windowId: self.windowId }),
  ]);
  const current = currentSpace(data, space, layout);
  checkItems(
    current,
    rows.flatMap(({ item }) => item ?? []),
  );
  const live = tabs.filter(
    (tab) =>
      tab.id !== self.id &&
      tab.windowId === self.windowId &&
      isMember(data, owners, space.id, tab) &&
      !opened.has(tab.id!),
  );
  const latest = reviewLayout(current, layout, live);
  if (
    (review.windowId != null && review.windowId !== self.windowId) ||
    !validOrder(layout.itemIds) ||
    rows.length !== latest.rows.length ||
    rows.some((row, index) => {
      const next = latest.rows[index]!;
      return row.item?.id !== next.item?.id || JSON.stringify(row.matches) !== JSON.stringify(next.matches);
    })
  )
    throw new Error('The open tabs or saved items changed. Reopen the layout to review them.');
  return live;
}

export async function focusLayoutTab(review: LayoutReview, id: number) {
  const self = await regularWindow();
  const live = await checkReview(review, self, new Set());
  const tab = live.find((tab) => tab.id === id);
  if (!tab || tab.pendingUrl || !review.rows.some((row) => row.matches.some((match) => match.id === id)))
    throw new Error('Choose an open tab from this layout.');
  await currentWorkspaceTab(review.space.id, { ...tab, id });
  return chrome.tabs.update(id, { active: true });
}

export function selectedLayout(review: LayoutReview, selected: Set<string>) {
  const { layout, rows } = review;
  const items = rows.flatMap(({ item }) => (item && selected.has(item.id) ? [item] : []));
  const split = layout.split && supportsSplit() && layout.itemIds.slice(0, 2).every((id) => selected.has(id));
  return { items, split };
}

export async function openLayout(review: LayoutReview, selected: Set<string>) {
  const { items, split } = selectedLayout(review, selected);
  if (!items.length || items.length !== selected.size) throw new Error('Choose available items from this layout.');
  return openTargets(review.space, items, split, review);
}

// Only a manual split may move live tabs. A layout only creates the selected saved items.
export function splitTargets(space: Workspace, targets: Target[]) {
  return openTargets(space, targets, true);
}

async function openTargets(space: Workspace, targets: Target[], split: boolean, layout?: LayoutReview) {
  const self = await regularWindow();
  if (split && !supportsSplit()) throw new Error('Split view is unavailable. Choose separate tabs.');
  const saved = targets.filter((target): target is LayoutItem => 'kind' in target);
  if (!layout && (targets.length !== 2 || !split || !compatible(targets[0]!, targets[1]!)))
    throw new Error('Choose two different tabs or saved items that can open together.');

  const live = await Promise.all(targets.filter((t): t is Tab => !('kind' in t)).map((t) => checkedTab(space, t)));
  if (live.some((tab) => !canSplit(tab) || tab.windowId !== self.windowId || tab.id === self.id))
    throw new Error('Choose available tabs in this window.');
  const created = new Set<number>();
  const review = async () => {
    if (layout) {
      if (created.size && (await regularWindow()).windowId !== self.windowId)
        throw new Error('Your window changed. Reopen the layout to review it.');
      return checkReview(layout, self, created);
    }
    checkItems(currentSpace(await readLibrary(), space), saved);
  };
  await review();

  let [first, second] = live;
  if (first && second) {
    // Moving the right pane from an earlier index shifts the left pane one place to the left.
    if (second.index !== first.index + 1)
      await chrome.tabs.move(second.id!, { index: second.index < first.index ? first.index : first.index + 1 });
    await chrome.tabs.createSplit([first.id!, second.id!]);
    return chrome.tabs.update(first.id!, { active: true });
  }

  let opened = 0;
  try {
    for (const item of saved) {
      if (opened) await review();
      const properties: chrome.tabs.CreateProperties = {
        windowId: self.windowId,
        active: false,
        url: destination(item),
      };
      if (split && first && opened + live.length === 1) {
        properties.splitWithTabId = first.id;
        // Chromium places the new tab on the right unless given the target's own index.
        if (live.length && 'kind' in targets[0]!) properties.index = first.index;
      }
      const tab = await createWorkspaceTab(space.id, properties);
      opened++;
      if (tab.id == null) throw new Error('The browser did not return a tab.');
      created.add(tab.id);
      if (properties.splitWithTabId != null && (tab.splitViewId ?? -1) < 0)
        throw new Error('The tabs opened separately. Split view is unavailable.');
      first ??= tab;
    }
    if (first) await chrome.tabs.update(first.id!, { active: true });
  } catch (error) {
    if (error instanceof TabAlreadyOpened) opened++;
    if (!opened) throw error;
    throw new PartialOpen(
      'Opened ' +
        opened +
        ' of ' +
        saved.length +
        ' new tabs. ' +
        errorText(error) +
        ' Check the tab strip before opening more.',
    );
  }
}
