import { pageButton, type PageTarget } from './support/visited-page';
import { afterAll, mock } from 'bun:test';
import type { OwnDraftEntry, OwnDraftIdentity } from '../src/threads/own-drafts/model';
import { act, createElement, type ReactNode } from 'react';
import { m } from '../src/paraglide/messages.js';
import { fromMarkdown, fromPlainText, type DocumentSnapshot } from '@rezics/document';

export const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
export const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
export const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
export const identity: OwnDraftIdentity = {
  accountId,
  authnEpoch: 2,
  callerEpoch: 'caller-1',
  locale: 'en',
  source: 'content',
  address: '/drafts',
};
export function row(overrides: Partial<OwnDraftEntry> = {}): OwnDraftEntry {
  return {
    id: postId,
    threadId,
    firstPostId: postId,
    revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
    authorId: accountId,
    kind: 'discussion',
    documentKind: 'opening',
    title: 'A bounded server draft',
    savedAt: '2026-10-28T09:42:00.000Z',
    licence: 'LicenseRef-rezics-terms',
    language: 'en',
    subjectIds: [],
    mediaIds: [],
    board: { id: 'board-1', title: 'Board', realmId: null },
    actions: {
      resume: `/v1/accounts/${accountId}/drafts/${postId}?threadId=${threadId}`,
      edit: `/v1/posts/${postId}/revisions`,
      publish: `/v1/posts/${postId}/revisions`,
      erase: `/v1/posts/${postId}`,
    },
    ...overrides,
  };
}

export function selected(entry: OwnDraftEntry = row(), text = 'Selected server body', revision = entry.revisionId) {
  return {
    revision,
    post: {
      id: entry.id,
      threadId: entry.threadId,
      parentId: null,
      body: fromPlainText(text, 'blocks') as DocumentSnapshot,
      mediaIds: entry.mediaIds,
    },
  };
}

export function footnoteDocument(label: string, definition: string): DocumentSnapshot {
  return fromMarkdown(`A supplied reference.[^${label}]\n\n[^${label}]: ${definition}`, 'blocks');
}

// The mounted browser shell supplies commands; no Cloudflare runtime is involved.
mock.module('cloudflare:workers', () => ({ env: {} }));

// Bind the browser before the semantic rendering preload captures the portal environment.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/drafts' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  NodeFilter: window.NodeFilter,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  ShadowRoot: window.ShadowRoot,
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  HTMLSelectElement: window.HTMLSelectElement,
  HTMLAnchorElement: window.HTMLAnchorElement,
  scrollTo: window.scrollTo.bind(window),
  Element: window.Element,
  Node: window.Node,
  HTMLFormElement: window.HTMLFormElement,
  HTMLButtonElement: window.HTMLButtonElement,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = Object.fromEntries(
  Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, value });
const mounts = new Set<() => Promise<void>>();
afterAll(async () => {
  for (const close of mounts) await close();
  for (const [key, descriptor] of Object.entries(previous)) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  await window.happyDOM.close();
});

/** Let one visible, zero-delay read run after a committed receipt. */
export async function nextDraftRead() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

export async function mountOwnDrafts() {
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { sessionQuery } = await import('../src/session/query');
  const { OwnDraftsPage } = await import('../src/threads/own-drafts/page');
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: accountId, csrfToken: 'fixture-csrf' });
  async function close() {
    if (!mounts.delete(close)) return;
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
  mounts.add(close);
  return {
    host,
    window,
    client,
    async render(props: Parameters<typeof OwnDraftsPage>[0]) {
      await this.renderComponent(createElement(OwnDraftsPage, props));
    },
    async renderComponent(element: ReactNode) {
      await act(async () => root.render(createElement(QueryClientProvider, { client }, element)));
    },
    async move(target: PageTarget) {
      const button = pageButton(host, target);
      if (!button) throw new Error('Missing draft page ' + target);
      await act(async () => button.click());
    },
    async click(label: string) {
      const button = [...window.document.querySelectorAll('button')].find(
        (node) => node.getAttribute('aria-label') === label || node.textContent?.trim() === label,
      );
      if (!button) throw new Error(`Missing own-drafts button: ${label}`);
      await act(async () => button.click());
      // Wait only while the lazy editor's fallback is mounted.
      const loading = () =>
        [...host.querySelectorAll('[role="status"]')].some((node) => node.textContent === m.curation_loading_editor());
      const end = performance.now() + 2_000;
      while (loading() && performance.now() < end) {
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
      if (loading()) throw new Error('Draft editor did not mount');
    },
    close,
  };
}
