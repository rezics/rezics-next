import { createScriptPanel } from '@rezics/browser-sdk';
import world from '@rezics/browser-sdk/world.js?raw';
import { authorize, type SiteMessage } from './authorization';
import {
  catalogueChanged,
  editCatalogue,
  unusedSites,
  withoutLostSites,
  type Catalogue,
  type ManagerCommand,
  type ManagerState,
} from './catalogue';
import { examples } from './examples';
import { sameRelease } from './release';
import { discardOldData, invoke, requests, writeInbox } from './requests';

// The worker is the only writer. Serialize grant changes, SDK requests and storage read/modify/write.
let serial = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>) {
  const result = serial.then(operation);
  serial = result.then(
    () => {},
    () => {},
  );
  return result;
}

let current: Catalogue | undefined;
async function load(): Promise<Catalogue> {
  if (current) return current;
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const { catalogue } = await chrome.storage.local.get<{ catalogue?: Catalogue }>('catalogue');
  const book: Catalogue = catalogue ?? { installed: [], releases: [], revision: crypto.randomUUID() };
  // A bundled update can add a version. Never replace an installed file under the same identity.
  const additions = examples.filter((item) => !book.releases.some((saved) => sameRelease(item, saved)));
  if (additions.length) {
    book.revision = crypto.randomUUID();
    book.releases.push(...additions);
    await chrome.storage.local.set({ catalogue: book });
  }
  current = book;
  return book;
}

async function store(before: Catalogue, book: Catalogue) {
  if (before === book) return;
  await chrome.storage.local.set({ catalogue: book });
  current = book;
  await discardOldData(before, book);
  const origins = unusedSites(before, book);
  if (origins.length) await chrome.permissions.remove({ origins });
}

const policy = "script-src 'none'; connect-src 'none'; object-src 'none'; worker-src 'none'";
async function reconcile(book: Catalogue, inspectOnly = false): Promise<ManagerState> {
  let registered: chrome.userScripts.RegisteredUserScript[];
  try {
    registered = await chrome.userScripts.getScripts();
  } catch {
    return { book, available: false, failed: [] };
  }
  const active = book.installed.filter((item) => item.enabled);
  if (inspectOnly) {
    const running = new Set(registered.map(({ id }) => id));
    return {
      book,
      available: true,
      failed: active.filter((item) => !running.has(item.channel)).map((item) => item.packageId),
    };
  }
  const ids = new Set(active.map((item) => item.channel));
  const stale = registered.filter(({ id }) => !ids.has(id)).map(({ id }) => id);
  if (stale.length) await chrome.userScripts.unregister({ ids: stale });
  for (const { worldId } of await chrome.userScripts.getWorldConfigurations()) {
    if (worldId && !ids.has(worldId)) await chrome.userScripts.resetWorldConfiguration(worldId);
  }
  const failed: string[] = [];
  for (const entry of active) {
    if (registered.some(({ id }) => id === entry.channel)) continue;
    try {
      await chrome.userScripts.configureWorld({ worldId: entry.channel, messaging: true, csp: policy });
      const boot = `void chrome.runtime.sendMessage({bootstrap:${JSON.stringify(entry.bootstrap)}});`;
      await chrome.userScripts.register([
        {
          id: entry.channel,
          worldId: entry.channel,
          world: 'USER_SCRIPT',
          matches: entry.sites,
          runAt: 'document_idle',
          allFrames: false,
          js: [{ code: boot }],
        },
      ]);
    } catch {
      failed.push(entry.packageId);
    }
  }
  return { book, available: true, failed };
}

async function manage(command: ManagerCommand) {
  const before = await load();
  if (command.type === 'status') return reconcile(before, true);
  const granted = await chrome.permissions.getAll();
  const book = withoutLostSites(before, granted.origins ?? []);
  await store(before, book);
  if (command.type === 'dismiss') {
    await writeInbox((await requests()).filter((request) => request.id !== command.id));
  }
  if (command.type === 'edit') {
    const { edit } = command;
    try {
      if (book.revision !== command.revision) throw new Error(catalogueChanged);
      const next = editCatalogue(book, edit);
      if (edit.type === 'apply' && edit.sites.some((site) => !granted.origins?.includes(site)))
        throw new Error('Site access changed. Review your selection again.');
      await store(book, next);
      return await reconcile(next);
    } catch (error) {
      if (edit.type === 'apply') {
        const claimed = new Set(current?.installed.flatMap((entry) => entry.sites));
        const origins = edit.sites.filter((site) => !claimed.has(site) && granted.origins?.includes(site));
        if (origins.length) await chrome.permissions.remove({ origins });
      }
      throw error;
    }
  }
  return reconcile(book);
}

async function onSite(message: SiteMessage, sender: chrome.runtime.MessageSender) {
  const access = authorize(await load(), message, sender);
  if (!access || !(await chrome.permissions.contains({ origins: [access.site] })))
    throw new Error('Access changed. Reload the page.');
  const { entry, release, origin, target } = access;
  const registrations = await chrome.userScripts.getScripts({ ids: [entry.channel] });
  if (!registrations.length) throw new Error('Script permission is paused.');
  if (!access.launch) return invoke(entry, release, origin, message.action!, message.input, message.value);
  const settings = { name: release.name, grants: release.grants, channel: entry.channel };
  const sdk = `(() => {
    const settings = ${JSON.stringify(settings)};
    const controls = (${createScriptPanel.toString()})(settings.name);
    ${world}
  })();`;
  // Target the exact requesting document, even if the tab navigates before Chrome handles execute().
  await chrome.userScripts.execute({
    target,
    worldId: entry.channel,
    world: 'USER_SCRIPT',
    js: [{ code: sdk }, { code: release.source + '\n;void 0;' }],
  });
}

function respond(task: Promise<unknown>, send: (reply: unknown) => void) {
  void task.then(
    (value) => send({ ok: true, value }),
    (error) => send({ ok: false, error: error instanceof Error ? error.message : 'Request failed.' }),
  );
  return true;
}
chrome.runtime.onUserScriptMessage.addListener((message: SiteMessage, sender, send) => {
  if (sender.id !== chrome.runtime.id) return false;
  return respond(
    enqueue(() => onSite(message, sender)),
    send,
  );
});
chrome.runtime.onMessage.addListener((command: ManagerCommand, sender, send) => {
  if (sender.id !== chrome.runtime.id || sender.url?.split('#')[0] !== chrome.runtime.getURL('index.html'))
    return false;
  return respond(
    enqueue(() => manage(command)),
    send,
  );
});

function refresh() {
  void enqueue(() => manage({ type: 'load' })).catch(() => chrome.action.setBadgeText({ text: '!' }));
}
chrome.runtime.onInstalled.addListener(refresh);
chrome.runtime.onStartup.addListener(refresh);
chrome.permissions.onRemoved.addListener(refresh);
chrome.action.onClicked.addListener(() => {
  void chrome.runtime.openOptionsPage();
});
