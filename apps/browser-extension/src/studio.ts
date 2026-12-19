import type { Conversation } from '@rezics/document/conversation';

export const studioAccessDeclined = 'Site access declined. You can import the downloaded JSON in Studio instead.';

const origin: string = import.meta.env.REZICS_WEB_ORIGIN;
const destination = origin + '/en/studio/conversations?create=1';

// These two functions run only in an isolated world. Do not capture module state.
function ready(url: string) {
  return location.href === url && !!document.querySelector('input[type=file][data-rezics-import="ready"]:enabled');
}
function deliver(url: string, raw: string) {
  if (location.href !== url) return false;
  const input = document.querySelector<HTMLInputElement>('input[type=file][data-rezics-import="ready"]:enabled');
  if (!input) return false;
  const data = new DataTransfer();
  data.items.add(new File([raw], 'reviewed.json', { type: 'application/json' }));
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

export async function sendToStudio(record: Conversation) {
  const web = new URL(origin);
  if (!(await chrome.permissions.request({ origins: [web.protocol + '//' + web.hostname + '/*'] })))
    throw new Error(studioAccessDeclined);
  const { id } = await chrome.tabs.create({ url: destination, active: false });
  if (id === undefined) throw new Error('Could not open Studio.');
  // Never leave a pending transfer in storage or follow a login redirect with private material.
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const tab = await chrome.tabs.get(id);
    if (tab.status !== 'complete') continue;
    if (tab.url !== destination) break;
    const [result] = await chrome.scripting.executeScript({ target: { tabId: id }, func: ready, args: [destination] });
    if (!result?.result || !result.documentId) continue;
    const [sent] = await chrome.scripting.executeScript({
      target: { tabId: id, documentIds: [result.documentId] },
      func: deliver,
      args: [destination, JSON.stringify(record)],
    });
    if (sent?.result) {
      await chrome.tabs.update(id, { active: true });
      return;
    }
    break;
  }
  await chrome.tabs.update(id, { active: true });
  throw new Error('Studio was not ready. Sign in, then retry, or import the JSON file manually.');
}
