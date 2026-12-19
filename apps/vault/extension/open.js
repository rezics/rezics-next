// The toolbar grants access to one tab. Keep only its document identity until the manager claims it.
let opening;
let pending;
const manager = chrome.runtime.getURL('index.html');

function revoke(tabId) {
  if (opening?.tabId === tabId) opening = undefined;
  if (pending?.tabId === tabId) pending = undefined;
}
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading' || change.url !== undefined || change.discarded) revoke(tabId);
});
chrome.tabs.onRemoved.addListener(revoke);
chrome.tabs.onReplaced.addListener((_, removed) => revoke(removed));

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    message !== 'claim-vault-target' ||
    sender.id !== chrome.runtime.id ||
    sender.url !== manager ||
    sender.frameId !== 0
  )
    return;
  reply(pending ?? null);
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

chrome.action.onClicked.addListener(async (tab) => {
  const attempt = { tabId: tab.id };
  opening = attempt;
  pending = undefined;
  // Restricted pages still open the manager, without a fill target.
  const target = await capture(tab).catch(() => undefined);
  if (opening !== attempt) return;
  opening = undefined;
  pending = target ?? { unavailable: true };
  await chrome.runtime.openOptionsPage();
  // A newly opened manager also calls claim on startup in case its listener is not installed yet.
  if (pending) await chrome.runtime.sendMessage('vault-target-ready').catch(() => {});
});
