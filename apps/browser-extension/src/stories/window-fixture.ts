import { key, type Library } from '../../../browser/src/workspace/store';

import { vaultPage, workspacePage } from '../../../../packages/browser-contract/src/workspace';
import { research, researchTabs } from './research-window';

export let reviseReadingList: (() => Promise<void>) | undefined;

export function changes<T>() {
  const listeners = new Set<(data: T) => void>();
  return {
    addListener: (listener: (data: T) => void) => listeners.add(listener),
    removeListener: (listener: (data: T) => void) => listeners.delete(listener),
    emit: (data: T) => listeners.forEach((listener) => listener(data)),
  };
}

// Only the preview frame gets this temporary window. Keep file pickers, permissions,
// web search and the updater offline even when a reviewer leaves the Home section.
export function windowFixture(
  failOnce: boolean,
  receipt: (message: string) => void,
  selection: boolean,
  access?: 'review' | 'retry',
  desk = false,
  {
    panel,
    busy,
    activate,
    restarted,
  }: { panel?: boolean; busy?: boolean; activate?: (id: number) => void; restarted?: boolean } = {},
) {
  let library: Library = {
    current: 'personal',
    spaces: [
      {
        id: 'personal',
        name: 'Personal',
        items: [
          { id: 'mail', name: 'Studio mail', kind: 'site', url: 'https://mail.example.invalid/' },
          { id: 'books', name: 'Reading list', kind: 'site', url: 'https://books.example.invalid/summer' },
        ],
      },
      { id: 'studio', name: 'Studio', items: [] },
    ],
  };
  if (desk) {
    library.current = research.id;
    library.spaces.unshift(structuredClone(research));
  }
  type PreviewTab = (typeof researchTabs)[number] & {
    splitViewId?: number;
    pinned?: boolean;
    discarded?: boolean;
    lastAccessed?: number;
  };
  const tabs: PreviewTab[] = desk
    ? structuredClone(researchTabs)
    : [
        { id: 1, title: 'Sign in to Studio', url: 'https://mail.example.invalid/sign-in', groupId: -1 },
        { id: 2, title: 'Summer catalogue', url: 'https://books.example.invalid/summer', groupId: -1 },
      ];
  if (selection) {
    tabs.push(
      {
        id: 3,
        title: 'Ferry timetable',
        url: 'https://harbor.example.invalid/ferries?visit=morning#weekend',
        groupId: -1,
      },
      {
        id: 4,
        title: 'Ferry timetable · evening',
        url: 'https://harbor.example.invalid/ferries?visit=evening',
        groupId: -1,
      },
      { id: 5, title: 'Settings', url: 'chrome://settings/', groupId: -1 },
    );
    library.spaces[0]!.items.push({
      kind: 'site',
      id: 'maps',
      name: 'Route map',
      url: 'https://harbor.example.invalid/map',
    });
  }
  if (busy) {
    const labels = ['Water quality', 'Sighting report', 'Flight paths', 'Shoreline change', 'Wetland survey'];
    for (let id = 5; id <= 101; id++)
      tabs.push({
        id,
        title: id === 94 || id === 95 ? 'Bridge count' : labels[id % labels.length] + ' · Station ' + (id - 4),
        groupId: -1,
        url:
          id === 94 || id === 95
            ? 'https://archive.example.invalid/surveys/estuary?station=' + (id - 4)
            : 'https://archive.example.invalid/stations/' + (id - 4),
        lastAccessed: id,
      });
  }
  if (restarted) tabs.length = 0;
  const session: Record<string, unknown> = desk && !restarted ? { workspaceTabs: { 4: 'personal' } } : {};
  const onSessionChange = changes<Record<string, { newValue: unknown }>>();
  let next = tabs.length + 1;
  let split = 0;
  let accessed = tabs.length;
  function pair(first: PreviewTab, second: PreviewTab) {
    first.splitViewId = second.splitViewId = ++split;
    onUpdated.emit(second.id);
    return split;
  }
  const live = (tab: (typeof tabs)[number], index = tabs.indexOf(tab)) => ({
    status: 'complete',
    lastAccessed: tabs.length - index,
    active: panel && tab.id === 1,
    windowId: 11,
    incognito: false,
    pinned: false,
    splitViewId: -1,
    index,
    ...structuredClone(tab),
  });
  const onUpdated = changes<number>();
  const onChanged = changes<Record<string, { newValue: Library }>>();
  const unavailable = async () => {
    throw new Error('This action needs the installed browser.');
  };
  const grants = new Set(
    access ? ['https://books.example.invalid/*', 'https://archive.harbor.example.invalid/*', 'http://127.0.0.1/*'] : [],
  );
  const removed = changes<{ origins: string[] }>();
  let refuse = access === 'retry';
  const chrome = {
    storage: {
      session: {
        onChanged: onSessionChange,
        async get(name: string) {
          return { [name]: structuredClone(session[name]) };
        },
        async set(values: Record<string, unknown>) {
          Object.assign(session, structuredClone(values));
          onSessionChange.emit(
            Object.fromEntries(Object.entries(values).map(([key, newValue]) => [key, { newValue }])),
          );
        },
      },
      local: {
        onChanged,
        async get(name: string) {
          if (name !== key) return unavailable();
          return { [key]: structuredClone(library) };
        },
        async set(values: Record<string, Library>) {
          if (!values[key]) return unavailable();
          library = structuredClone(values[key]);
          onChanged.emit({ [key]: { newValue: library } });
        },
      },
    },
    permissions: {
      onAdded: changes(),
      onRemoved: removed,
      getAll: async () => ({ origins: [...grants] }),
      async remove({ origins }: { origins: string[] }) {
        if (refuse) {
          refuse = false;
          return false;
        }
        const revoked = origins.filter((origin) => grants.delete(origin));
        if (revoked.length) removed.emit({ origins: revoked });
        return revoked.length > 0;
      },
      contains: async ({ origins }: { origins: string[] }) => origins.every((origin) => grants.has(origin)),
      request: async () => false,
    },
    runtime: { getContexts: async () => [], getURL: (path: string) => new URL(path, workspacePage).href },
    search: { query: unavailable },
    tabs: {
      getCurrent: async () => ({ id: 0, windowId: 11, incognito: false }),
      query: async () => tabs.map(live),
      async get(id: number) {
        const tab = tabs.find((entry) => entry.id === id);
        if (!tab) return unavailable();
        return live(tab);
      },
      onUpdated,
      onRemoved: changes(),
      onDetached: changes(),
      async move(id: number, { index }: { index: number }) {
        const at = tabs.findIndex((tab) => tab.id === id);
        if (at < 0) return unavailable();
        const [tab] = tabs.splice(at, 1);
        tabs.splice(index, 0, tab!);
        onUpdated.emit(id);
        return live(tab!);
      },
      async discard(id: number) {
        const tab = tabs.find((t) => t.id === id);
        if (!tab) return unavailable();
        tab.discarded = true;
        onUpdated.emit(id);
        return live(tab);
      },
      async createSplit(ids: number[]) {
        const a = tabs.find((t) => t.id === ids[0]);
        const b = tabs.find((t) => t.id === ids[1]);
        if (!a || !b || Math.abs(tabs.indexOf(a) - tabs.indexOf(b)) !== 1) return unavailable();
        return pair(a, b);
      },
      async unsplit(id: number) {
        for (const tab of tabs) if (tab.splitViewId === id) delete tab.splitViewId;
        onUpdated.emit(0);
      },
      async create({
        url,
        active,
        splitWithTabId,
        index,
      }: {
        url: string;
        active?: boolean;
        splitWithTabId?: number;
        index?: number;
      }) {
        if (failOnce) {
          failOnce = false;
          if (url.startsWith(vaultPage)) throw Error('Vault could not open. Try again.');
          return unavailable();
        }
        const parsed = new URL(url);
        let title =
          library.spaces.flatMap((s) => s.items).find((item) => item.kind === 'site' && item.url === url)?.name ??
          parsed.host;
        if (url.startsWith(workspacePage)) {
          const id = parsed.hash.split('=')[1];
          const items = library.spaces.flatMap((space) => [...space.items, ...(space.notes ?? [])]);
          title = items.find((item) => item.id === id)?.name ?? 'Workspace';
        } else if (url.startsWith(vaultPage)) {
          title =
            parsed.hash === '#authenticator'
              ? 'Authenticator · REZICS Vault'
              : parsed.hash === '#account'
                ? 'REZICS Account'
                : 'REZICS Vault';
        }
        const tab: PreviewTab = { id: next++, title, url, groupId: -1 };
        const other = tabs.find((t) => t.id === splitWithTabId);
        if (other) {
          tabs.splice(index ?? tabs.indexOf(other) + 1, 0, tab);
          pair(other, tab);
        } else tabs.push(tab);
        onUpdated.emit(tab.id);
        if (active !== false) {
          if (activate) activate(tab.id);
          else receipt('Opened ' + tab.title);
        }
        return live(tab);
      },
      async update(id: number, change: { active?: boolean; pinned?: boolean }) {
        const tab = tabs.find((t) => t.id === id);
        if (!tab) return unavailable();
        if (change.active) {
          tab.discarded = false;
          tab.lastAccessed = ++accessed;
          if (activate) activate(tab.id);
          else receipt('Returned to ' + tab.title);
        } else Object.assign(tab, change);
        onUpdated.emit(id);
        return live(tab);
      },
      async remove(id: number) {
        const index = tabs.findIndex((t) => t.id === id);
        const [removed] = index === -1 ? [] : tabs.splice(index, 1);
        if (removed?.splitViewId != null) await chrome.tabs.unsplit(removed.splitViewId);
        onUpdated.emit(id);
      },
    },
  };
  const original = ['chrome', 'showOpenFilePicker', 'showDirectoryPicker'].map((name) => ({
    name,
    descriptor: Object.getOwnPropertyDescriptor(window, name),
  }));
  reviseReadingList = async () => {
    const next = structuredClone(library);
    next.spaces[0]!.items[1] = {
      id: 'books',
      kind: 'site',
      name: 'Winter catalogue',
      url: 'https://books.example.invalid/winter',
    };
    await chrome.storage.local.set({ [key]: next });
  };
  const title = document.title;
  Object.assign(window, { chrome, showOpenFilePicker: unavailable, showDirectoryPicker: unavailable });
  return () => {
    for (const { name, descriptor } of original) {
      if (descriptor) Object.defineProperty(window, name, descriptor);
      else Reflect.deleteProperty(window, name);
    }
    reviseReadingList = undefined;
    document.title = title;
  };
}
