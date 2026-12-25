import { currentWorkspaceTab } from './tabMembership';

export function canSleep(tab: chrome.tabs.Tab) {
  return (
    typeof chrome.tabs.discard === 'function' &&
    tab.id != null &&
    tab.active === false &&
    !tab.incognito &&
    !tab.pinned &&
    !tab.audible &&
    !tab.discarded &&
    tab.autoDiscardable !== false &&
    (tab.splitViewId ?? -1) < 0 &&
    tab.status === 'complete' &&
    !tab.pendingUrl &&
    /^https?:\/\//i.test(tab.url ?? '')
  );
}

export async function sleepTab(spaceId: string, reviewed: chrome.tabs.Tab & { id: number }) {
  const current = await currentWorkspaceTab(spaceId, reviewed);
  if (!canSleep(current)) throw new Error('This tab can no longer sleep. Check the tab and try again.');
  // Always pass the reviewed id. Omitting it lets Chromium choose another tab.
  const result = await chrome.tabs.discard(reviewed.id).catch(() => undefined);
  // A successful discard may replace the original tab. onReplaced carries its workspace.
  if (!result?.discarded || result.id == null)
    throw new Error('The browser could not put this tab to sleep. Try again later.');
  return result.id;
}
