import { assistantPage, workspacePage } from '@rezics/browser-contract/workspace';

// A new tab can display chrome://newtab/ regardless of its actual provider.
// Match only our own top-level documents, in the invoking window.
export async function openReaderTab(destination: 'reader' | 'workspace', windowId?: number) {
  const url = destination === 'reader' ? assistantPage : workspacePage;
  const tabs = await chrome.tabs.query(windowId == null ? { currentWindow: true } : { windowId });
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['TAB'],
    frameIds: [0],
    documentUrls: [url],
    incognito: false,
  });
  const existing = tabs.find((tab) => !tab.pendingUrl && contexts.some((frame) => frame.tabId === tab.id));
  if (existing?.id != null) return chrome.tabs.update(existing.id, { active: true });
  return chrome.tabs.create({ windowId, url });
}
