const actions = [
  ['selection', 'Clip selection', ['selection']],
  ['citation', 'Prepare citation', ['selection', 'page']],
  ['article', 'Read article', ['page']],
  ['template', 'Create a site template', ['page']],
  ['saved', 'Open saved clips', ['page']],
];

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  for (const [id, title, contexts] of actions) {
    chrome.contextMenus.create({ id, title, contexts, documentUrlPatterns: ['https://*/*', 'http://*/*'] });
  }
});

// The panel requests the content itself after review. A menu event never persists the selection.
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id || info.frameId || !actions.some(([id]) => id === info.menuItemId)) return;
  const windowId = tab.windowId;
  void chrome.sidePanel.open({ windowId });
  void chrome.storage.session.set({
    ['capture-' + windowId]: { action: info.menuItemId, tabId: tab.id, time: Date.now() },
  });
});
