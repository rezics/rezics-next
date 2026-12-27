import type { Connection } from '../remote/catalog';
import { pageUrl } from '../agent/page';

type Saved = { id: string; name: string };
export type LinkFolder = Saved & { parent?: string; collapsed?: boolean };
type Link = Saved & { folderId?: string };
export type Site = Link & { kind: 'site'; url: string };
export type Server = Link & Connection;
export type Local = Link & { kind: 'file' | 'directory' };
export type Item = Site | Server | Local;
export type Workflow = Saved & { questions: string[] };
export type Shared = Saved & { items: (Site | Server)[]; updated: number };
export type Layout = Saved & { itemIds: string[]; split: boolean };
export type Workspace = Saved & {
  items: Item[];
  folders?: LinkFolder[];
  layouts?: Layout[];
  workflows?: Workflow[];
  following?: Shared[];
  notes?: import('./note-library').ResearchNote[];
};
export type Library = { current: string; spaces: Workspace[] };

export const key = 'workspaceLibrary';
export const initial: Library = { current: 'personal', spaces: [{ id: 'personal', name: 'Personal', items: [] }] };

export async function readLibrary(): Promise<Library> {
  return (await chrome.storage.local.get<{ [key]?: Library }>(key))[key] ?? structuredClone(initial);
}

// Every new tab can edit the same profile. Apply changes to the latest copy under one lock.
export function edit(change: (data: Library) => void | false | Promise<void>) {
  return navigator.locks.request(key, async () => {
    const data = await readLibrary();
    if ((await change(data)) === false) return;
    await chrome.storage.local.set({ [key]: data });
  });
}

export function workspace(data: Library, id: string) {
  const found = data.spaces.find((s) => s.id === id);
  if (!found) throw new Error('This workspace was removed in another tab.');
  return found;
}

function checkName(data: Library, name: string, id?: string) {
  if (!name || name.length > 60) throw new Error('Enter a workspace name of up to 60 characters.');
  if (data.spaces.some((s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== id))
    throw new Error('That workspace name is already in use.');
}

export function writeSpace(name: string, original?: Workspace, items: Item[] = []) {
  return edit((data) => {
    checkName(data, name, original?.id);
    if (original) {
      const current = workspace(data, original.id);
      if (current.name !== original.name) throw new Error('This workspace was renamed. Reopen Rename to try again.');
      current.name = name;
    } else {
      data.current = crypto.randomUUID();
      data.spaces.push({ id: data.current, name, items });
    }
  });
}

export function sourceLinks(values: unknown): string[] {
  const invalid = new Error('Use 1–16 distinct HTTPS links without credentials, queries or fragments.');
  if (!Array.isArray(values) || !values.length || values.length > 16) throw invalid;
  const links = Array.from(values, (value) => {
    const url = pageUrl(value);
    if (!url) throw invalid;
    return url.href;
  });
  if (new Set(links).size !== links.length) throw invalid;
  return links;
}

// Unlike switching to a workspace, saving sources leaves every open tab in place.
// The caller rechecks approval after waiting for the lock and the latest profile.
export function saveSources(name: string, links: string[], beforeCommit: () => void) {
  const items: Site[] = sourceLinks(links).map((url) => {
    const { host, pathname } = new URL(url);
    const label = pathname === '/' ? host : host + pathname;
    return { id: crypto.randomUUID(), kind: 'site', name: label.slice(0, 120), url };
  });
  return edit((data) => {
    checkName(data, name);
    data.spaces.push({ id: crypto.randomUUID(), name, items });
    beforeCommit();
  });
}
