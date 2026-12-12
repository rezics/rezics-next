import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { QueryClient } from '@tanstack/react-query';
import { act, createElement, type ChangeEvent, type ReactNode } from 'react';
import type { OwnedCollection } from '../src/settings/preferences';
import { CollectionPrivacyEditor } from '../src/settings/collection-privacy-recovery';
import { m } from '../src/paraglide/messages.js';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';
import { performanceAmbientTree } from './performance-ambient';

const settingsAmbient = createBrowserSettingsAmbient();

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/settings' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  ShadowRoot: window.ShadowRoot,
  Document: window.Document,
  NodeFilter: window.NodeFilter,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Event: window.Event,
  Element: window.Element,
  Node: window.Node,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { createRoot } = await import('react-dom/client');

mock.module('../src/kernel/exposure', () => ({ useOperation: () => true }));
mock.module('cloudflare:workers', () => ({ env: {} }));
const session = await import('../src/session/query');
mock.module('../src/session/query', () => ({
  ...session,
  sessionQuery: { queryKey: ['session'] },
  exposureQuery: { queryKey: ['exposure'] },
  sessionCsrfToken: () => 'test-token',
  useSession: () => ({ state: 'signed-in', csrfToken: 'test-token' }),
}));
const selectModule = { ...(await import('@rezics/ui/shadcn/select')) };
mock.module('@rezics/ui/shadcn/select', () => ({
  ...selectModule,
  // Exercise the row's option labels, admission and edit callback without a positioned popup.
  Select: ({
    items,
    disabled,
    value,
    onValueChange,
  }: {
    items: { value: string; label: string }[];
    disabled: boolean;
    value: string;
    onValueChange: (value: string) => void;
  }) =>
    createElement(
      'select',
      {
        disabled,
        value,
        onChange: (event: ChangeEvent<HTMLSelectElement>) => onValueChange(event.currentTarget.value),
      },
      items.map((item) => createElement('option', { key: item.value, value: item.value }, item.label)),
    ),
}));
const { CollectionRow, CollectionPrivacyView } = await import('../src/settings/collection-privacy');
const { SettingsSessionOwner } = await import('../src/settings/settings-session-owner');

afterAll(async () => {
  mock.module('@rezics/ui/shadcn/select', () => selectModule);
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function mounted(content: ReactNode, run: (host: HTMLDivElement) => Promise<void> | void) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(performanceAmbientTree(content));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await run(host);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}

const privateCurated: OwnedCollection = {
  id: 'private-curated',
  title: 'Private reading',
  kind: 'curated',
  membershipKind: 'curated',
  visibility: 'private',
  revision: 7,
  allowedVisibilityActions: ['unlisted'],
};
const builtin: OwnedCollection = {
  id: 'builtin-everything',
  title: 'Everything',
  kind: 'builtin',
  membershipKind: 'dynamic',
  builtinKind: 'everything',
  builtin: { kind: 'everything' },
  visibility: 'private',
  revision: null,
  allowedVisibilityActions: [],
};
const io = {
  save: async () => ({ ok: false as const, reason: 'unavailable' as const }),
  read: async () => ({ ok: false as const, reason: 'unavailable' as const }),
};

test('visibility options follow native advice and logical built-ins remain read-only', async () => {
  await mounted(createElement(CollectionRow, { collection: privateCurated, io }), async (host) => {
    const select = host.querySelector('select')!;
    expect(select.value).toBe('private');
    expect([...select.options].map((option) => option.value)).toEqual(['private', 'unlisted']);
  });
  await mounted(createElement(CollectionRow, { collection: builtin, io }), (host) => {
    const select = host.querySelector('select')!;
    expect(select.disabled).toBe(true);
    expect(select.value).toBe('private');
  });
});

test('current owner advice remains usable when the retry target already matches', () => {
  const current = {
    ...privateCurated,
    visibility: 'public' as const,
    allowedVisibilityActions: ['private', 'unlisted'] as const,
  };
  const editor = new CollectionPrivacyEditor(current, io, settingsAmbient);
  expect(editor.hasCurrentUpdateAdvice()).toBe(true);
  editor.receive({ ...current, allowedVisibilityActions: [] });
  expect(editor.hasCurrentUpdateAdvice()).toBe(false);
  editor.dispose();
});

test('a retired viewer cannot restore its old credential after A to B to A', () => {
  const client = new QueryClient();
  const queryKey = ['session'];
  const accountA = { state: 'signed-in', subject: 'account-a', csrfToken: 'test-token' };
  client.setQueryData(queryKey, accountA);
  const owner = new SettingsSessionOwner(client, 'test-token', 'account-a');
  expect(owner.credential()).toBe('test-token');

  client.setQueryData(queryKey, { state: 'signed-in', subject: 'account-b', csrfToken: 'other-token' });
  expect(owner.credential()).toBeNull();
  client.setQueryData(queryKey, accountA);
  expect(owner.credential()).toBeNull();
  client.clear();
});

test('review keeps a retained unsupported visibility labelled and offers Use current', async () => {
  const current = {
    ...privateCurated,
    visibility: 'public' as const,
    revision: 8,
    allowedVisibilityActions: ['private'] as const,
  };
  await mounted(
    createElement(CollectionRow, {
      collection: privateCurated,
      io: {
        save: async () => ({ ok: false as const, reason: 'conflict' as const }),
        read: async () => ({ ok: true as const, value: current }),
      },
    }),
    async (host) => {
      await act(async () => {
        const select = host.querySelector('select')!;
        select.value = 'unlisted';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await act(async () => {
        [...host.querySelectorAll('button')]
          .find((button) => button.textContent?.trim() === m.settings_privacy_reload_row())!
          .click();
        for (let index = 0; index < 8; index++) await Promise.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(host.textContent).toContain(m.settings_privacy_review_title());
      const draft = m.rwcollectionprivacy_draft({ visibility: m.settings_privacy_unlisted() });
      expect(host.textContent).toContain(draft);
      expect(host.textContent).toContain(m.settings_privacy_current({ visibility: m.settings_privacy_public() }));
      const select = host.querySelector('select')!;
      expect(select.value).toBe('unlisted');
      expect(select.selectedOptions[0]?.textContent).toBe(
        m.settings_privacy_unsupported_choice({ visibility: m.settings_privacy_unlisted() }),
      );
      const save = [...host.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === m.settings_privacy_save_choice(),
      );
      expect(save).toBeDefined();
      expect(save?.disabled).toBe(true);
      const discard = [...host.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === m.settings_privacy_use_current(),
      );
      expect(discard?.disabled).toBe(false);
      await act(async () => discard!.click());
      expect(select.value).toBe('public');
      expect(host.textContent).not.toContain(draft);
      expect(host.textContent).not.toContain(m.settings_saved());
    },
  );
});

test('both rendered list recovery controls honor a failed continuation wait', async () => {
  const reads: (string | null)[] = [];
  await mounted(
    createElement(CollectionPrivacyView, {
      io,
      read: async (cursor) => {
        reads.push(cursor);
        return reads.length === 1
          ? { ok: true, value: { collections: [privateCurated], next: 'next' } }
          : { ok: false, reason: 'unavailable', failure: { status: 503, retryAfter: '60' } };
      },
    }),
    async (host) => {
      const button = (name: string) =>
        [...host.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === name);
      await act(async () => {
        button(m.settings_privacy_load_more())!.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(reads).toEqual([null, 'next']);
      expect(button(m.settings_retry())?.disabled).toBe(true);
      expect(button(m.settings_privacy_refresh_list())?.disabled).toBe(true);
    },
  );
});
