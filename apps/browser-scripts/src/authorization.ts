import type { Grant } from '@rezics/browser-sdk';
import type { Catalogue } from './catalogue';
import { sameRelease } from './release';

export type SiteMessage = {
  channel?: string;
  bootstrap?: string;
  action?: Grant;
  input?: unknown;
  value?: unknown;
};

/** A random launch key is present only in the registered loader. SDK calls use a separate channel. */
export function authorize(book: Catalogue, message: SiteMessage, sender: chrome.runtime.MessageSender) {
  if (
    !message ||
    typeof message !== 'object' ||
    !sender.documentId ||
    sender.tab?.id === undefined ||
    sender.frameId !== 0 ||
    !sender.url ||
    !sender.origin ||
    new URL(sender.url).origin !== sender.origin
  )
    return;
  const site = sender.origin + '/*';
  const entry = book.installed.find(
    (item) =>
      item.enabled &&
      item.sites.includes(site) &&
      (item.bootstrap === message.bootstrap || item.channel === message.channel),
  );
  if (!entry) return;
  const release = book.releases.find((item) => sameRelease(entry, item));
  if (!release || !release.sites.includes(site)) return;
  const launch = entry.bootstrap === message.bootstrap;
  if (!launch && (!message.action || !release.grants.includes(message.action))) return;
  return {
    release,
    entry,
    launch,
    site,
    origin: sender.origin,
    target: { tabId: sender.tab.id, documentIds: [sender.documentId] },
  };
}
