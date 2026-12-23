// The toolbar grants access to one tab. Keep only its document identity until the manager claims it.
let opening;
let pending;
const manager = chrome.runtime.getURL('index.html');

function revoke(tabId) {
  if (opening?.tabId === tabId) opening = undefined;
  if (pending?.target.tabId === tabId) pending = undefined;
}
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading' || change.url !== undefined || change.discarded) revoke(tabId);
  if (pending?.managerId === tabId && (change.discarded || (change.url && change.url !== manager))) pending = undefined;
});
function removed(tabId) {
  revoke(tabId);
  if (pending?.managerId === tabId) pending = undefined;
}
chrome.tabs.onRemoved.addListener(removed);
chrome.tabs.onReplaced.addListener((_, old) => removed(old));
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (pending?.windowId === windowId && pending.managerId !== tabId) pending = undefined;
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    message !== 'claim-vault-target' ||
    sender.id !== chrome.runtime.id ||
    sender.url !== manager ||
    sender.frameId !== 0
  )
    return;
  if (
    !pending ||
    !sender.tab?.active ||
    sender.tab.id !== pending.managerId ||
    sender.tab.windowId !== pending.windowId
  ) {
    reply(null);
    return;
  }
  reply(pending.target);
  pending = undefined;
});

async function capture(tab) {
  if (tab.id == null || !tab.url || tab.status !== 'complete' || tab.pendingUrl) return;
  const url = new URL(tab.url);
  if (url.protocol !== 'https:' || url.username || url.password) return;
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [0] },
    world: 'ISOLATED',
    func: () => {
      if (window.top !== window || !window.isSecureContext || location.protocol !== 'https:') return;
      return { origin: location.origin, entry: window.navigation?.currentEntry?.id };
    },
  });
  if (frame?.frameId !== 0 || !frame.documentId || !frame.result?.entry || frame.result.origin !== url.origin) return;
  return {
    tabId: tab.id,
    documentId: frame.documentId,
    entry: frame.result.entry,
    origin: frame.result.origin,
    expires: Date.now() + 120_000,
  };
}

async function showManager(windowId) {
  // Android can open another options tab on each invocation. Desktop can
  // expose chrome://vault/ as the tab URL. Match our actual extension page
  // in the source window so Account and sync tabs stay separate.
  let id;
  if (chrome.runtime.getContexts) {
    const [view] = await chrome.runtime.getContexts({
      contextTypes: ['TAB'],
      documentUrls: [manager],
      frameIds: [0],
      windowIds: [windowId],
    });
    id = view?.tabId;
  } else {
    // Standalone extension on Chromium 106–115.
    const tabs = await chrome.tabs.query({ windowId });
    id = tabs.find((tab) => tab.url === manager && !tab.pendingUrl)?.id;
  }
  if (id != null) return chrome.tabs.update(id, { active: true });
  return chrome.tabs.create({ windowId, url: manager, active: true });
}

chrome.action.onClicked.addListener(async (tab) => {
  const attempt = { tabId: tab.id };
  opening = attempt;
  pending = undefined;
  // Restricted pages still open the manager, without a fill target.
  const target = await capture(tab).catch(() => undefined);
  if (opening !== attempt) return;
  const owner = await showManager(tab.windowId).catch(() => undefined);
  if (opening !== attempt) return;
  opening = undefined;
  if (owner?.id == null || owner.windowId !== tab.windowId) return;
  pending = { managerId: owner.id, windowId: owner.windowId, target: target ?? { unavailable: true } };
  // A new manager also claims on startup if its listener is not installed yet.
  await chrome.runtime.sendMessage('vault-target-ready').catch(() => {});
});
