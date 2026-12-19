import {
  captureSource,
  clip,
  readTemplate,
  sourceAddress,
  visitPage,
  type PageCommand,
  type Quote,
} from '@rezics/web-clipper';

const changed = 'The source tab changed. Open Connect from the intended tab and try again.';
const denied = 'Open Connect from the toolbar on this page to allow access. Browser and store pages cannot be clipped.';

async function currentTab(tabId?: number) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined || (tabId !== undefined && tab.id !== tabId) || tab.pendingUrl) throw Error(changed);
  if (!tab.url) throw Error(denied);
  return { windowId: tab.windowId, tabId: tab.id, url: captureSource(tab.url) };
}

async function visit(command: PageCommand, tabId?: number, source?: string) {
  const tab = await currentTab(tabId);
  if (source && sourceAddress(tab.url) !== source)
    throw Error('Open the saved source address first, then choose Find passage.');
  let retired = false;
  function retire(info: { windowId: number }) {
    if (info.windowId === tab.windowId) retired = true;
  }
  function update(id: number, change: { url?: string; status?: string }) {
    if (id === tab.tabId && (change.url || change.status === 'loading')) retired = true;
  }
  chrome.tabs.onActivated.addListener(retire);
  chrome.tabs.onUpdated.addListener(update);
  try {
    const [frame] = await chrome.scripting
      .executeScript({
        target: { tabId: tab.tabId, frameIds: [0] },
        world: 'ISOLATED',
        func: visitPage,
        args: [command, tab.url.href] as [PageCommand, string],
      })
      .catch(() => {
        throw Error(denied);
      });
    const current = await currentTab(tab.tabId);
    if (retired || current.url.href !== tab.url.href || frame?.frameId !== 0) throw Error(changed);
    const result = await frame.result;
    if (!result) throw Error(denied);
    if (result.kind === 'error') throw Error(result.message);
    return { result, address: tab.url.href };
  } finally {
    chrome.tabs.onActivated.removeListener(retire);
    chrome.tabs.onUpdated.removeListener(update);
  }
}

export async function readPage(command: Exclude<PageCommand, { kind: 'pick' | 'find' }>, tabId?: number) {
  if (command.kind === 'template') command = { kind: 'template', template: readTemplate(command.template) };
  const { result, address } = await visit(command, tabId);
  if (result.kind !== 'reading') throw Error(changed);
  return clip(result, address, new Date().toISOString());
}

export async function pickField(tabId?: number) {
  const { result } = await visit({ kind: 'pick' }, tabId);
  if (result.kind !== 'picked') throw Error(changed);
  return result;
}

export async function locate(source: string, quote: Quote) {
  const { result } = await visit({ kind: 'find', quote }, undefined, source);
  if (result.kind !== 'found') throw Error(changed);
}
