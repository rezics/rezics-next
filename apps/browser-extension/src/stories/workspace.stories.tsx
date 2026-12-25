import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { useEffect } from 'react';
import { Workspace } from '../../../browser/src/workspace/Workspace';
import { useLibrary } from '../../../browser/src/workspace/library';
import { key, type Library } from '../../../browser/src/workspace/store';
import css from '../../../browser/src/workspace/style.css?inline';
import { useRecord } from './record';

function changes<T>() {
  const listeners = new Set<(data: T) => void>();
  return {
    addListener: (listener: (data: T) => void) => listeners.add(listener),
    removeListener: (listener: (data: T) => void) => listeners.delete(listener),
    emit: (data: T) => listeners.forEach((listener) => listener(data)),
  };
}

// Only the preview frame gets this temporary window. Keep file pickers, permissions,
// web search and the updater offline even when a reviewer leaves the Home section.
function windowFixture(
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

// Storybook can dispose before React detaches the tab and storage listeners.
// Keep their window alive until those cleanups finish, even on an immediate remount.
let reviseReadingList: (() => Promise<void>) | undefined;
let restore: (() => void) | undefined;
function WindowPreview({
  retryFirstOpen = false,
  selection = false,
  access,
}: {
  retryFirstOpen?: boolean;
  selection?: boolean;
  access?: 'review' | 'retry';
}) {
  const record = useRecord();
  useEffect(() => {
    restore?.();
    const close = windowFixture(retryFirstOpen, record, selection, access);
    restore = close;
    return () =>
      queueMicrotask(() => {
        if (restore !== close) return;
        close();
        restore = undefined;
      });
  }, [record, retryFirstOpen, selection, access]);
  const { library, error } = useLibrary();
  if (!library) return error;
  const space = library.spaces.find((s) => s.id === library.current)!;
  return (
    <div className="bg-background text-sm text-foreground">
      <style>{css}</style>
      <Workspace key={space.id} space={space} spaces={library.spaces} />
    </div>
  );
}

const meta = {
  title: 'Workspace/New tab',
  component: WindowPreview,
  argTypes: { retryFirstOpen: { control: false }, selection: { control: false } },
  parameters: {
    docs: {
      description: {
        component:
          'The installed Workspace with an in-memory browser window. Open Passwords or search for verification codes. Returning to a destination reuses its tab. Preview actions never open a website or unlock a vault.',
      },
    },
  },
} satisfies Meta<typeof WindowPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const PersonalWindow: Story = {};
export const ReturnToPasswords: Story = {
  play: async ({ canvas, userEvent }) => {
    const passwords = await canvas.findByRole('button', { name: 'Vault passwords' });
    await userEvent.click(passwords);
    await canvas.findByText('REZICS Vault');
    await userEvent.click(canvas.getByRole('button', { name: 'Find in workspace' }));
    await userEvent.keyboard('password manager{Enter}');
    await canvas.findByText(/Returned to REZICS Vault/);
    await expect(canvas.getAllByText('REZICS Vault')).toHaveLength(1);
  },
};
export const RetryVault: Story = {
  args: { retryFirstOpen: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Vault passwords' }));
    await canvas.findByText('Vault could not open. Try again.');
  },
};

export const ChangedInAnotherTab: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Edit Reading list/ }));
    const body = within(canvasElement.ownerDocument.body);
    const form = within(await body.findByRole('dialog'));
    const name = form.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Summer picks');
    await reviseReadingList?.();
    await form.findByText('Winter catalogue');
    await expect(name).toHaveValue('Summer picks');
    await expect(form.getByRole('button', { name: 'Save a copy' })).toBeEnabled();
  },
};

export const SaveTabs: Story = {
  args: { selection: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Save tabs' }));
    const review = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(await review.findByRole('button', { name: 'Select all' }));
    await expect(review.getAllByRole('checkbox')).toHaveLength(2);
    await expect(review.getByRole('button', { name: 'Save links (2)' })).toBeEnabled();
    await expect(review.queryByText(/visit=|#weekend|chrome:|books.example.invalid/)).toBeNull();
  },
};

export const RetryOpeningSites: Story = {
  args: { selection: true, retryFirstOpen: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Open sites' }));
    const review = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(await review.findByRole('button', { name: 'Select all' }));
    await userEvent.click(await review.findByRole('button', { name: 'Open tabs (2)' }));
    await expect(await review.findByText(/Some tabs could not open/)).toBeVisible();
    await expect(review.getAllByRole('checkbox')).toHaveLength(1);
    await expect(review.getByRole('button', { name: 'Open tabs (1)' })).toBeEnabled();
  },
};

export const SiteAccess: Story = {
  args: { access: 'review' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Agents' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Site access · 3' }));
  },
};
export const RetryRevocation: Story = {
  args: { access: 'retry' },
  play: async (context) => {
    await SiteAccess.play!(context);
    const dialog = within(
      await within(context.canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Site access' }),
    );
    await context.userEvent.click(await dialog.findByRole('checkbox', { name: 'https://books.example.invalid' }));
    await context.userEvent.click(dialog.getByRole('checkbox', { name: 'https://archive.harbor.example.invalid' }));
    await context.userEvent.click(dialog.getByRole('button', { name: 'Revoke (2)' }));
    await dialog.findByRole('alert');
    await expect(dialog.getByRole('button', { name: 'Revoke (1)' })).toBeEnabled();
  },
};

export const AndroidSiteReview: Story = {
  name: 'Android · Review a local model request',
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Agents' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Find models' }));
    const review = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Review site access' }),
    );
    await expect(review.getByText('http://127.0.0.1')).toBeVisible();
  },
};
