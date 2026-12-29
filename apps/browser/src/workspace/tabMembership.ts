import { key, readLibrary, workspace, type Library } from './store';

// Chromium may reuse tab ids after a restart. Only keep the ids together for
// the lifetime of this browser session, never addresses or a list to reopen.
export const membershipKey = 'workspaceTabs';
type Membership = Record<number, string>;

export async function readMembership(): Promise<Membership> {
  if (!chrome.storage.session) return {};
  const data = await chrome.storage.session.get<{ [membershipKey]?: Membership }>(membershipKey);
  return data[membershipKey] ?? {};
}

// Share the library lock with rename, switch and removal. The map covers all
// windows, so a refresh of one window must never prune another window's tabs.
function editMembership(change: (owners: Membership) => boolean | Promise<boolean>) {
  return navigator.locks.request(key, async () => {
    const owners = await readMembership();
    if (await change(owners)) await chrome.storage.session.set({ [membershipKey]: owners });
  });
}

function owner(data: Library, owners: Membership, id: number) {
  return data.spaces.find((s) => s.id === owners[id])?.id ?? data.spaces[0]!.id;
}

export function isMember(data: Library, owners: Membership, spaceId: string, tab: chrome.tabs.Tab) {
  return tab.id != null && tab.incognito === false && owner(data, owners, tab.id) === spaceId;
}

export function requireMember(data: Library, owners: Membership, spaceId: string, tab: chrome.tabs.Tab) {
  if (!isMember(data, owners, spaceId, tab)) throw new Error('This tab or workspace changed. Choose the tab again.');
}

export function assertWorkspaceTab(spaceId: string, tab: chrome.tabs.Tab) {
  return navigator.locks.request(key, async () => {
    const data = await readLibrary();
    if (data.current !== spaceId) throw new Error('Your workspace changed. Review it again.');
    requireMember(data, await readMembership(), spaceId, tab);
  });
}

export function sameWorkspaceTab(
  current: chrome.tabs.Tab,
  reviewed: chrome.tabs.Tab,
): current is chrome.tabs.Tab & { id: number } {
  return (
    current.id != null &&
    current.id === reviewed.id &&
    !current.incognito &&
    current.windowId === reviewed.windowId &&
    current.url === reviewed.url &&
    current.pendingUrl === reviewed.pendingUrl
  );
}

export async function currentWorkspaceTab(spaceId: string, reviewed: chrome.tabs.Tab) {
  if (reviewed.id == null) throw new Error('This tab closed. Choose another tab.');
  await assertWorkspaceTab(spaceId, reviewed);
  const current = await chrome.tabs.get(reviewed.id).catch(() => undefined);
  if (!current || !sameWorkspaceTab(current, reviewed)) throw new Error('This tab changed or closed. Choose it again.');
  return current;
}

export async function returnToTab(spaceId: string, reviewed: chrome.tabs.Tab) {
  const current = await currentWorkspaceTab(spaceId, reviewed);
  return chrome.tabs.update(current.id, { active: true });
}

export function moveWorkspaceTab(tab: chrome.tabs.Tab, from: string, to: string, currentSpace: string) {
  return editMembership(async (owners) => {
    const data = await readLibrary();
    if (data.current !== currentSpace) throw new Error('Your workspace changed. Review it again.');
    workspace(data, to);
    const tabs = await chrome.tabs.query({ windowId: tab.windowId });
    const current = tabs.find((t) => t.id === tab.id);
    if (!current || current.splitViewId !== tab.splitViewId)
      throw new Error('This tab was closed, moved or split. Choose it again.');
    // A native split is a single destination. Keep both panes on the same list.
    const members =
      (current.splitViewId ?? -1) < 0 ? [current] : tabs.filter((t) => t.splitViewId === current.splitViewId);
    for (const member of members) {
      requireMember(data, owners, from, member);
      owners[member.id!] = to;
    }
    return true;
  });
}

export function forgetWorkspaceTabs(spaceId: string) {
  return editMembership((owners) => {
    const ids = Object.keys(owners)
      .map(Number)
      .filter((id) => owners[id] === spaceId);
    for (const id of ids) delete owners[id];
    return ids.length > 0;
  });
}

export function assignWorkspaceTab(spaceId: string, tab: chrome.tabs.Tab) {
  if (tab.id == null || tab.incognito || !chrome.storage.session) return;
  const id = tab.id;
  return editMembership(async (owners) => {
    if (owners[id] === spaceId) return false;
    workspace(await readLibrary(), spaceId);
    owners[id] = spaceId;
    return true;
  });
}

export class TabAlreadyOpened extends Error {
  constructor() {
    super('Tab opened, but its workspace could not be saved. Find it in the browser tab strip.');
  }
}

export async function createWorkspaceTab(spaceId: string, properties: chrome.tabs.CreateProperties) {
  const tab = await chrome.tabs.create(properties);
  try {
    await assignWorkspaceTab(spaceId, tab);
  } catch {
    // Creation has already contacted the destination. A batch must not retry it.
    throw new TabAlreadyOpened();
  }
  return tab;
}

// New links from an assigned tab follow their opener. Tabs created elsewhere
// remain unassigned. No Workspace document needs to stay alive for these events.
export function registerTabMembership() {
  if (!chrome.storage.session) return;
  function transfer(id: number, next?: number, keep = false) {
    void editMembership((owners) => {
      const space = owners[id];
      if (!space || (keep && next != null && owners[next])) return false;
      if (next != null) owners[next] ??= space;
      if (!keep) delete owners[id];
      return true;
    }).catch(() => {
      // A live query also excludes closed ids, even after a failed cleanup.
    });
  }
  chrome.tabs.onCreated.addListener((tab) => {
    if (tab.id == null || tab.incognito) return;
    if (tab.openerTabId != null) return transfer(tab.openerTabId, tab.id, true);
    // Chromium can dispatch onCreated before it attaches the opener id.
    const id = tab.id;
    void chrome.tabs.get(id).then(
      (created) => {
        if (created.openerTabId != null && !created.incognito) transfer(created.openerTabId, id, true);
      },
      () => {},
    );
  });
  chrome.tabs.onReplaced.addListener((added, removed) => transfer(removed, added));
  chrome.tabs.onRemoved.addListener((id) => transfer(id));
}
