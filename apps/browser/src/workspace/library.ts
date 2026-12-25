import { useEffect, useState } from 'react';
import { address, isProtocol, protocols } from '../remote/catalog';
import { importedItems } from './shared';
import { createWorkspaceTab, forgetWorkspaceTabs } from './tabMembership';
import {
  additions,
  project,
  validateSnapshot,
  vaultPage,
  vaultTabTitles,
  type Destination,
  type Snapshot,
} from '@rezics/browser-contract/workspace';
import {
  edit,
  initial,
  key,
  readLibrary,
  workspace,
  writeSpace,
  type Item,
  type Library,
  type Local,
  type Server,
  type Workspace,
} from './store';
export { readLibrary, type Item, type Local, type Server, type Site, type Workflow, type Workspace } from './store';

export const isLocal = (item: Item): item is Local => item.kind === 'directory' || item.kind === 'file';
export const isServer = (item: Item): item is Server => isProtocol(item.kind);
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'This action could not be completed.');
export type Run = (action: () => Promise<unknown>) => void;

export function useLibrary() {
  const [library, setLibrary] = useState<Library>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!globalThis.chrome?.storage?.local) {
      setError('Open a new tab in REZICS Browser to use the workspace.');
      return;
    }
    let updated = false;
    function changed(changes: Record<string, chrome.storage.StorageChange>) {
      if (!changes[key]) return;
      updated = true;
      setLibrary((changes[key].newValue as Library | undefined) ?? initial);
    }
    chrome.storage.local.onChanged.addListener(changed);
    readLibrary()
      .then((data) => {
        if (!updated) setLibrary(data);
      })
      .catch((e) => setError(errorText(e)));
    return () => chrome.storage.local.onChanged.removeListener(changed);
  }, []);
  return { library, error };
}

export function selectSpace(id: string) {
  return edit((data) => {
    data.current = workspace(data, id).id;
  });
}

export function saveWorkflow(spaceId: string, name: string, questions: string[]) {
  const steps = questions.map((question) => question.trim());
  return edit((data) => {
    const space = workspace(data, spaceId);
    const workflows = (space.workflows ??= []);
    if (
      !name ||
      name.length > 80 ||
      steps.length < 1 ||
      steps.length > 6 ||
      steps.some((step) => !step || step.length > 2000)
    )
      throw new Error('Check the name and questions.');
    if (workflows.length >= 32) throw new Error('Remove a workflow before saving another.');
    if (workflows.some((w) => w.name.toLowerCase() === name.toLowerCase()))
      throw new Error('Choose an unused workflow name.');
    workflows.push({ id: crypto.randomUUID(), name, questions: steps });
  });
}

export function removeWorkflow(spaceId: string, id: string) {
  return edit((data) => {
    const space = workspace(data, spaceId);
    space.workflows = space.workflows?.filter((w) => w.id !== id);
  });
}

export function saveSpace(name: string, original?: Workspace) {
  return writeSpace(name, original);
}

export function importSpace(name: string, snapshot: Snapshot) {
  return writeSpace(name.trim(), undefined, importedItems(validateSnapshot(snapshot).resources));
}

export function missingDestinations(space: Workspace, snapshot: Snapshot) {
  const known = space.items.map(project).filter((item): item is Destination => !!item);
  return additions(known, validateSnapshot(snapshot).resources);
}

export function addDestinations(space: Workspace, snapshot: Snapshot) {
  const reviewed = missingDestinations(space, snapshot);
  return edit((data) => {
    const current = workspace(data, space.id);
    const missing = missingDestinations(current, snapshot);
    if (
      space.name !== current.name ||
      data.current !== space.id ||
      !missing.length ||
      JSON.stringify(missing) !== JSON.stringify(reviewed)
    )
      throw new Error('Your workspace changed. Review its destinations again.');
    current.items.push(...importedItems(missing));
  });
}

// Editors keep the snapshot the user saw. Recheck it under the same lock as the write.
export function changed(original: Workspace | Item, current?: Workspace | Item) {
  return JSON.stringify(original) !== JSON.stringify(current);
}

export async function removeSpace(original: Workspace) {
  const { id } = original;
  const handles: string[] = [];
  await edit((data) => {
    if (data.spaces.length === 1) throw new Error('Create another workspace first.');
    if (changed(original, workspace(data, id)))
      throw new Error('This workspace changed. Review it again before removing it.');
    handles.push(
      ...workspace(data, id)
        .items.filter(isLocal)
        .map((item) => item.id),
    );
    data.spaces = data.spaces.filter((s) => s.id !== id);
    if (id === data.current) data.current = data.spaces[0].id;
  });
  // Removed ids also fall back to the first workspace on every live read.
  await forgetWorkspaceTabs(id).catch(() => {});
  if (handles.length) await withHandles((store) => handles.forEach((id) => store.delete(id)));
}

function checkItem(items: Item[], original: Item) {
  const index = items.findIndex((item) => item.id === original.id);
  if (changed(original, items[index])) throw new Error('This link changed in another tab. Review it again.');
  return index;
}

export async function saveItem(spaceId: string, item: Item, original?: Item) {
  if (!item.name) throw new Error('Enter a name.');
  await edit((data) => {
    const { items } = workspace(data, spaceId);
    if (original) {
      const index = checkItem(items, original);
      // Editing a destination or replacing a moved file keeps its spot in the collection.
      items[index] = original.folderId ? { ...item, folderId: original.folderId } : item;
    } else items.push(item);
  });
}

export async function removeItem(spaceId: string, item: Item) {
  await edit((data) => {
    const { items } = workspace(data, spaceId);
    items.splice(checkItem(items, item), 1);
  });
  if (isLocal(item)) await withHandles((store) => store.delete(item.id));
}

// Handles are structured clones. File data and paths never enter extension storage.
function withHandles(operate: (store: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('workspace-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('handles');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction('handles', 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        operate(tx.objectStore('handles'));
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}

export async function getHandle(id: string) {
  let handle: FileSystemHandleUnion | undefined;
  await withHandles((store) => {
    const get = store.get(id);
    get.onsuccess = () => {
      handle = get.result;
    };
  });
  if (!handle) throw new Error('This saved link is unavailable. Choose its location again.');
  return handle;
}

export async function pickLocal(folder: boolean) {
  return folder ? showDirectoryPicker({ mode: 'read' }) : (await showOpenFilePicker())[0];
}

// A replacement has its own opaque ID. Existing viewer URLs cannot gain access to a new selection.
export async function linkLocal(spaceId: string, handle: FileSystemHandleUnion, original?: Local, name = handle.name) {
  if (original && original.kind !== handle.kind) throw new Error('Choose the same kind of link.');
  const item: Local = {
    id: crypto.randomUUID(),
    name,
    kind: handle.kind,
    ...(original?.folderId && { folderId: original.folderId }),
  };
  await withHandles((store) => store.add(handle, item.id));
  try {
    await saveItem(spaceId, item, original);
  } catch (e) {
    await withHandles((store) => store.delete(item.id));
    throw e;
  }
  if (original) await withHandles((store) => store.delete(original.id));
  return item;
}

export async function addLocal(spaceId: string, folder: boolean) {
  const handle = await pickLocal(folder);
  await openItem(await linkLocal(spaceId, handle), spaceId);
}

export function describeLink(item: Item) {
  if (item.kind === 'site') return siteLabel(item.url);
  if (isServer(item)) return protocols[item.kind].title + ' · ' + address(item);
  return item.kind === 'directory' ? 'Local folder' : 'Local file';
}

export function siteLabel(address: string) {
  const url = new URL(address);
  return (url.protocol === 'http:' ? url.origin : url.host) + (url.pathname === '/' ? '' : url.pathname);
}

export function siteUrl(value: string): URL {
  const address = value.trim();
  const invalid = new Error('Enter an HTTP or HTTPS address without sign-in details.');
  if (!address || /[\\\s]/.test(address)) throw invalid;
  if (
    /^[./~]/.test(address) ||
    (/^[a-z][a-z\d+.\-]*:/i.test(address) && !/^https?:\/\//i.test(address) && !/^[^:]+:\d+(?:[/?#]|$)/.test(address))
  )
    throw invalid;
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(address) ? address : 'https://' + address);
  } catch {
    throw invalid;
  }
  if (parsed.username || parsed.password || !/^https?:$/.test(parsed.protocol)) throw invalid;
  return parsed;
}

export async function openItem(item: Item, spaceId: string) {
  const url = item.kind === 'site' ? siteUrl(item.url).href : chrome.runtime.getURL('index.html#item=' + item.id);
  return createWorkspaceTab(spaceId, { url });
}

const vaultAliases = new Set([
  'chrome://vault/',
  'chrome://password-manager/',
  'chrome://rezics-account/',
  'chrome://settings/rezicsAccount',
]);

export async function openVault(destination: keyof typeof vaultTabTitles) {
  const url = destination === 'passwords' ? vaultPage : vaultPage + '#' + destination;
  // Keep the manager's current draft and unlock state. Account and snapshot tabs have separate routes.
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const manager = tabs.find(
    (tab) =>
      !tab.pendingUrl &&
      (tab.url === url || (tab.url && vaultAliases.has(tab.url) && tab.title === vaultTabTitles[destination])),
  );
  if (manager?.id != null) return chrome.tabs.update(manager.id, { active: true });
  return chrome.tabs.create({ url });
}
