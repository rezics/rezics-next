import { ficLinkFile } from '@rezics/operations/fic-source';
import { readingLocale } from './capture/reading-locale';
import type { Conversation } from '@rezics/document/conversation';

export const studioAccessDeclined = 'Site access declined. Retry or cancel and export JSON for manual import.';

const origin: string = import.meta.env.REZICS_WEB_ORIGIN;
export const ficImport = origin && origin + '/' + readingLocale + '/collections?view=fic&task=transfer';

// These two functions run only in an isolated world. Do not capture module state.
function ready(url: string, field: string) {
  return location.href === url && !!document.querySelector(`input[type=file][data-rezics-import="${field}"]:enabled`);
}
function deliver(url: string, field: string, raw: string) {
  if (location.href !== url) return false;
  const input = document.querySelector<HTMLInputElement>(`input[type=file][data-rezics-import="${field}"]:enabled`);
  if (!input) return false;
  const data = new DataTransfer();
  data.items.add(new File([raw], 'reviewed.json', { type: 'application/json' }));
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

export function sendToStudio(record: Conversation) {
  return sendReviewedFile(origin + '/en/studio/conversations?create=1', 'ready', record);
}

export async function sendToFic(source: string, current: () => Promise<boolean>) {
  const file = ficLinkFile(source);
  if (!file || !ficImport) throw new Error('Invalid Fic link');
  return sendReviewedFile(ficImport, 'fic', file, current);
}

async function sendReviewedFile(
  destination: string,
  field: 'ready' | 'fic',
  record: object,
  current?: () => Promise<boolean>,
) {
  const web = new URL(origin);
  if (!(await chrome.permissions.request({ origins: [web.protocol + '//' + web.hostname + '/*'] })))
    throw new Error(studioAccessDeclined);
  if (current && !(await current())) throw new Error('Source changed');
  const { id } = await chrome.tabs.create({ url: destination, active: false });
  if (id === undefined) throw new Error('Could not open import.');
  // Never leave a pending transfer in storage or follow a login redirect with private material.
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const tab = await chrome.tabs.get(id);
    if (tab.status !== 'complete') continue;
    if (tab.url !== destination) break;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: id },
      func: ready,
      args: [destination, field],
    });
    if (!result?.result || !result.documentId) continue;
    if (current && !(await current())) throw new Error('Source changed');
    const [sent] = await chrome.scripting.executeScript({
      target: { tabId: id, documentIds: [result.documentId] },
      func: deliver,
      args: [destination, field, JSON.stringify(record)],
    });
    if (sent?.result) {
      await chrome.tabs.update(id, { active: true });
      return;
    }
    break;
  }
  if (!current || (await current())) await chrome.tabs.update(id, { active: true });
  if (field === 'fic') throw new Error('Fic import was not ready.');
  throw new Error('Studio was not ready. Sign in, then retry, or import the JSON file manually.');
}
