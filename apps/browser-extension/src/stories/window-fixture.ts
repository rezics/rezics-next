import { key, type Library } from '../../../browser/src/workspace/store';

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
  const tabs = [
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
    library.spaces[0].items.push({
      kind: 'site',
      id: 'maps',
      name: 'Route map',
      url: 'https://harbor.example.invalid/map',
    });
  }
  let next = tabs.length + 1;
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
    runtime: { getURL: () => 'about:blank' },
    search: { query: unavailable },
    tabs: {
      getCurrent: async () => ({ id: 0 }),
      query: async () => structuredClone(tabs),
      onUpdated,
      onRemoved: changes(),
      onDetached: changes(),
      async create({ url, active }: { url: string; active?: boolean }) {
        if (url === 'about:blank') return unavailable();
        if (!url.startsWith('chrome-extension://')) {
          if (active === false) {
            if (failOnce) {
              failOnce = false;
              return unavailable();
            }
            const tab = { id: next++, title: new URL(url).host, url, groupId: -1 };
            tabs.push(tab);
            onUpdated.emit(tab.id);
            return tab;
          }
          return receipt('Open ' + url);
        }
        if (failOnce) {
          failOnce = false;
          throw Error('Vault could not open. Try again.');
        }
        const hash = new URL(url).hash;
        const title =
          hash === '#authenticator'
            ? 'Authenticator · REZICS Vault'
            : hash === '#account'
              ? 'REZICS Account'
              : 'REZICS Vault';
        const tab = { id: next++, title, url, groupId: -1 };
        tabs.push(tab);
        onUpdated.emit(tab.id);
        receipt('Opened ' + title);
        return tab;
      },
      async update(id: number, change: { active?: boolean; pinned?: boolean }) {
        const tab = tabs.find((t) => t.id === id);
        if (!tab) return unavailable();
        if (change.active) receipt('Returned to ' + tab.title);
        else {
          Object.assign(tab, change);
          onUpdated.emit(id);
        }
      },
      async remove(id: number) {
        const index = tabs.findIndex((t) => t.id === id);
        if (index !== -1) tabs.splice(index, 1);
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
    next.spaces[0].items[1] = {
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
