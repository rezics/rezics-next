import { importConversation } from '@rezics/document/conversation-import';
import { documentText, fromMarkdown, fromPlainText } from '@rezics/document';
import { checkedText, proposal, type Request, type Grant } from '@rezics/browser-sdk';
import type { Catalogue, Installation } from './catalogue';
import type { Release } from './release';

export async function requests(): Promise<Request[]> {
  const { inbox } = await chrome.storage.session.get<{ inbox?: Request[] }>('inbox');
  return inbox ?? [];
}

export async function writeInbox(inbox: Request[]) {
  await chrome.storage.session.set({ inbox });
  await chrome.action.setBadgeText({ text: inbox.length ? String(inbox.length) : '' });
}

export async function discardOldData(before: Catalogue, after: Catalogue) {
  const removed = before.installed.filter((item) => !after.installed.some((next) => next.storageId === item.storageId));
  if (removed.length) await chrome.storage.local.remove(removed.map((entry) => entry.storageId));
  const current = new Set(after.installed.map((entry) => entry.channel));
  const inbox = await requests();
  const remaining = inbox.filter((request) => current.has(request.installation));
  if (remaining.length !== inbox.length) await writeInbox(remaining);
}

type Saved = { key: string; value: unknown };
async function storage(id: string, action: Grant, input: unknown, value: unknown) {
  const entries: Saved[] = (await chrome.storage.local.get<Record<string, Saved[]>>(id))[id] ?? [];
  if (action === 'GM.listValues') return entries.map((entry) => entry.key);
  const key = checkedText(input, 100);
  if (action === 'GM.getValue') return entries.find((item) => item.key === key) ?? null;
  const next = entries.filter((item) => item.key !== key);
  if (action === 'GM.setValue') {
    if (value === undefined) throw new Error('Use a JSON value.');
    next.push({ key, value });
    if (new TextEncoder().encode(JSON.stringify(next)).length > 16 * 1024)
      throw new Error('This script has reached its 16 KiB storage limit.');
  }
  await chrome.storage.local.set({ [id]: next });
}

export async function invoke(
  entry: Installation,
  release: Release,
  origin: string,
  action: Grant,
  input: unknown,
  value: unknown,
) {
  switch (action) {
    case 'GM.getValue':
    case 'GM.listValues':
    case 'GM.setValue':
    case 'GM.deleteValue':
      return storage(entry.storageId, action, input, value);
    case 'RZ.conversation':
      return importConversation(checkedText(input));
    case 'RZ.document':
    case 'RZ.convert': {
      const text = checkedText(input);
      return action === 'RZ.document' ? fromPlainText(text) : documentText(fromMarkdown(text));
    }
    default: {
      const request = proposal(action, input);
      const inbox = await requests();
      if (inbox.length >= 20 || inbox.filter((item) => item.installation === entry.channel).length >= 5)
        throw new Error('Review pending requests in REZICS Scripts first.');
      inbox.push({
        ...request,
        name: release.name,
        version: release.version,
        origin,
        id: crypto.randomUUID(),
        installation: entry.channel,
      });
      await writeInbox(inbox);
    }
  }
}
