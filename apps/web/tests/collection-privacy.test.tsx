import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { QueryClient } from '@tanstack/react-query';
import { act, createElement, type ReactNode } from 'react';
import type { OwnedCollection } from '../src/settings/preferences';
import { CollectionPrivacyEditor } from '../src/settings/collection-privacy-recovery';
import { m } from '../src/paraglide/messages.js';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';
import { chooseSelect, selectOptions, selectTrigger } from './support/select';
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
const { CollectionRow, CollectionPrivacyView } = await import('../src/settings/collection-privacy');
const { SettingsSessionOwner } = await import('../src/settings/settings-session-owner');

afterAll(async () => {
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

test('a Collection link remains independent of admitted visibility choices and read-only rows', async () => {
  const transport = { save: mock(io.save), read: mock(io.read) };
  await mounted(<CollectionRow collection={privateCurated} io={transport} />, async (host) => {
    const link = host.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/en/collections/private-curated');
    expect(link.textContent).toContain(privateCurated.title);
    const trigger = selectTrigger(host);
    expect(link.contains(trigger)).toBe(false);
    expect(trigger.textContent).toBe(m.settings_privacy_private());
    expect(trigger.getAttribute('aria-describedby')?.split(' ')).toContain(link.id);
    const choices = await selectOptions(trigger);
    expect(choices.map((choice) => choice.getAttribute('aria-label'))).toEqual([
      m.settings_privacy_private(),
      m.settings_privacy_unlisted(),
    ]);
    expect(choices[1]!.textContent).toContain(m.settings_privacy_unlisted_text());
  });
  await mounted(<CollectionRow collection={builtin} io={transport} />, (host) => {
    expect(host.querySelector('[role=combobox]')).toBeNull();
    expect(host.textContent).toContain(m.settings_privacy_current({ visibility: m.settings_privacy_private() }));
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/en/collections/builtin-everything');
  });
  expect(transport.read).not.toHaveBeenCalled();
  expect(transport.save).not.toHaveBeenCalled();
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
      await chooseSelect(selectTrigger(host), m.settings_privacy_unlisted());
      await act(async () => {
        [...host.querySelectorAll('button')]
          .find((button) => button.textContent?.trim() === m.settings_privacy_reload_row())!
          .click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(host.textContent).toContain(m.settings_privacy_review_title());
      const draft = m.rwcollectionprivacy_draft({ visibility: m.settings_privacy_unlisted() });
      expect(host.textContent).toContain(draft);
      expect(host.textContent).toContain(m.settings_privacy_current({ visibility: m.settings_privacy_public() }));
      expect(selectTrigger(host).textContent).toBe(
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
      expect(selectTrigger(host).textContent).toBe(m.settings_privacy_public());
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
