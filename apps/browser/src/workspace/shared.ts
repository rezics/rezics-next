import {
  delivery,
  describe,
  disconnected,
  managerPages,
  project,
  received,
  transferPage,
  validateSnapshot,
  vaultId,
  vaultPage,
  type Delivery,
  type Destination,
  type Snapshot,
} from '@rezics/browser-contract/workspace';
import { edit, readLibrary, workspace, type Site, type Server, type Shared, type Workspace } from './store';

export function importedItems(resources: Destination[]): (Site | Server)[] {
  return resources.map((resource) => {
    const id = crypto.randomUUID();
    if (resource.kind === 'site') {
      const url = new URL(resource.origin);
      return { id, name: url.host, kind: 'site', url: url.href };
    }
    return { id, name: resource.host, kind: resource.kind, host: resource.host, port: resource.port };
  });
}

export function follow(space: Workspace, name: string, id: string, snapshot: Snapshot, active: () => boolean) {
  const items = importedItems(validateSnapshot(snapshot).resources);
  return edit((data) => {
    const current = workspace(data, space.id);
    if (!active() || current.name !== space.name || data.current !== space.id)
      throw new Error('The workspace changed or your approval expired. Start again.');
    const sources = (current.following ??= []);
    if (
      !name ||
      name.length > 60 ||
      sources.some((source) => source.name.toLowerCase() === name.toLowerCase()) ||
      data.spaces.some((s) => s.following?.some((source) => source.id === id))
    )
      throw new Error('Choose a different list name and start again.');
    sources.push({ id, name, items, updated: Date.now() });
  });
}

export function unfollow(spaceId: string, id: string) {
  return edit((data) => {
    const current = workspace(data, spaceId);
    current.following = current.following?.filter((source) => source.id !== id);
  });
}

// Retain a tab's ID only if its exact destination is unchanged. A restored
// server tab must never inherit a different address from a shared update.
function replacement(source: Shared, snapshot: Snapshot) {
  const existing = new Map<string, Site | Server>();
  for (const item of source.items) {
    const resource = project(item);
    if (resource) existing.set(describe(resource), item);
  }
  return snapshot.resources.map((resource) => existing.get(describe(resource)) ?? importedItems([resource])[0]);
}

async function deliver(message: Delivery) {
  const { link, action } = message;
  if (action === 'check') {
    const data = await readLibrary();
    return data.spaces.some((s) => s.following?.some((source) => source.id === link)) ? received : disconnected;
  }
  let accepted = false;
  await edit((data) => {
    const space = data.spaces.find((s) => s.following?.some((source) => source.id === link));
    const source = space?.following?.find((entry) => entry.id === link);
    if (!space || !source) return false;
    if (action === 'stop') space.following = space.following?.filter((entry) => entry !== source);
    else if (action === 'pause' || action === 'replace') {
      const items = message.action === 'replace' ? replacement(source, message.snapshot) : [];
      source.items = items;
      source.updated = Date.now();
    } else return false;
    accepted = true;
  });
  return accepted ? received : disconnected;
}

const vaultDocuments = new Set([
  ...managerPages,
  transferPage('save'),
  transferPage('update'),
  transferPage('import'),
  transferPage('follow'),
]);

function fromManager(sender: chrome.runtime.MessageSender) {
  const tab = sender.tab;
  if (
    sender.id !== vaultId ||
    sender.origin !== 'chrome-extension://' + vaultId ||
    sender.frameId !== 0 ||
    !sender.documentId ||
    tab?.incognito !== false ||
    !tab.active ||
    tab.pendingUrl ||
    !vaultDocuments.has(sender.url ?? '')
  )
    return false;
  // Chromium retains the document's initial fragment in sender.url after
  // pushState. Only the live tab URL tells us that the review has ended.
  if (managerPages.includes(tab.url ?? '')) return true;
  return sender.url === vaultPage && (tab.url === 'chrome://vault/' || tab.url === 'chrome://password-manager/');
}

export function receiveUpdates(ready: Promise<void>) {
  chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
    if (!fromManager(sender)) return;
    const update = delivery(message);
    // Only a user-initiated exchange in the requesting tab may start a subscription.
    if (!update || update.action === 'start') return;
    ready.then(() => deliver(update)).then(reply, () => reply(null));
    return true;
  });
}
