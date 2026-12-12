import { expect, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, type ReactNode } from 'react';
import type { CollectionBrowseRecord } from '../src/library/collection-browser';
import recordedMembers from '../src/kernel/recorded/library-collection-members.json';
import { m } from '../src/paraglide/messages.js';
import { setLocale } from '../src/paraglide/runtime.js';
import { subjectHref } from '../src/subject/subject-href';

test('Collection browser shares item anatomy with honest preview states exact destinations and independent copy controls', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://rezics.example/en', width: 1280, height: 900 });
  window.document.documentElement.lang = 'en';
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLAnchorElement: window.HTMLAnchorElement,
    HTMLDivElement: window.HTMLDivElement,
    SVGElement: window.SVGElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    ShadowRoot: window.ShadowRoot,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    Event: window.Event,
    NodeFilter: window.NodeFilter,
    KeyboardEvent: window.KeyboardEvent,
    FocusEvent: window.FocusEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    CSS: window.CSS,
    scrollTo: window.scrollTo.bind(window),
    matchMedia: window.matchMedia.bind(window),
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { browseCollectionTitle, CollectionBrowseList, CollectionCopyMenu } =
    await import('../src/library/collection-browser');
  const { within, waitFor } = await import('@testing-library/dom');
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document });
  const { createRoot } = await import('react-dom/client');
  const { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } =
    await import('@tanstack/react-router');
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  await router.load();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const show = (node: ReactNode) =>
    act(async () => root.render(<RouterContextProvider router={router}>{node}</RouterContextProvider>));
  // The shared menu imports its panel on first use, then mounts the controls in a portal.
  const chooseCopy = async (trigger: HTMLElement) => {
    const menu = await within(document.body).findByRole('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const copy = within(menu).getByRole('menuitem', { name: m.library_collection_copy() });
    await act(async () => user.click(copy));
    await waitFor(() => {
      expect(within(document.body).queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
  };
  const destinations: string[] = [];
  host.addEventListener('click', (event) => {
    const anchor = event.target instanceof Element && event.target.closest('a');
    if (anchor) {
      destinations.push(anchor.getAttribute('href')!);
      event.preventDefault();
    }
  });
  const collection: CollectionBrowseRecord = {
    id: 'reading-list',
    title: 'A real Collection',
    curator: null,
    visibility: 'private',
    memberCount: 40,
    preview: { state: 'loaded', members: recordedMembers.members.map(({ subject }) => subject) },
  };
  const copied: string[] = [];
  const menuFor = (record: CollectionBrowseRecord) => (
    <CollectionCopyMenu
      title={browseCollectionTitle(record)}
      onCopy={() => {
        copied.push(record.id);
      }}
    />
  );

  try {
    setLocale('en', { reload: false });
    await show(<CollectionBrowseList collections={[collection]} layout="rows" menuFor={menuFor} />);
    const row = host.querySelector<HTMLElement>('[data-collection-row]')!;
    const heading = row.querySelector('h2[data-content-item-slot="title"]')!;
    const primary = row.querySelector('a[data-slot="list-row-link"]')!;
    expect(row.parentElement?.tagName).toBe('UL');
    expect(heading.textContent).toBe(collection.title);
    expect(primary.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(primary.getAttribute('href')).toBe('/collections/reading-list');
    expect(row.querySelectorAll('a')).toHaveLength(1);
    expect(row.querySelectorAll('[data-collection-member-count="40"]')).toHaveLength(1);
    expect(row.querySelectorAll('[data-collection-visibility="private"]')).toHaveLength(1);
    const name = `${m.library_collection_actions()}: ${collection.title}`;
    const trigger = within(row).getByRole('button', { name });
    expect(trigger.getAttribute('aria-label')).toBe(name);
    expect(trigger.closest('[data-content-item-slot="actions"]')).not.toBeNull();
    expect(trigger.closest('a')).toBeNull();
    await act(async () => trigger.focus());
    expect(document.activeElement).toBe(trigger);
    await act(async () => user.keyboard('{Enter}'));
    await chooseCopy(trigger);
    expect(copied).toEqual([collection.id]);
    expect(destinations).toEqual([]);

    const unknown: CollectionBrowseRecord = {
      id: 'logical-liked',
      title: null,
      builtinKind: 'liked',
      curator: null,
      preview: { state: 'unavailable' },
    };
    await show(<CollectionBrowseList collections={[unknown]} layout="rows" readable={false} />);
    const unreadable = host.querySelector('[data-collection-row]')!;
    const signInHref = '/en/auth/sign-in?return_to=%2Fen%2Fcollections%2Flogical-liked';
    expect(unreadable.querySelector('h2')?.textContent).toBe(browseCollectionTitle(unknown));
    expect(unreadable.querySelector('[data-slot="list-row-link"]')?.getAttribute('aria-label')).toBe(
      `${m.account_sign_in()} · ${browseCollectionTitle(unknown)}`,
    );
    expect([...unreadable.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([signInHref]);
    expect(unreadable.querySelector('[data-content-item-slot="trailing"]')?.textContent).toBe(m.account_sign_in());
    expect(unreadable.querySelector('[data-collection-member-count], [data-collection-visibility]')).toBeNull();

    await show(<CollectionBrowseList collections={[collection]} layout="previews" readable={false} />);
    expect(host.querySelector('[data-slot="cover-card"], [data-collection-member-count]')).toBeNull();
    expect(host.querySelector('a')?.getAttribute('href')).toContain('/auth/sign-in?return_to=');

    await show(<CollectionBrowseList collections={[collection]} layout="previews" menuFor={menuFor} />);
    const preview = host.querySelector<HTMLElement>('[data-collection-preview]')!;
    expect(preview.parentElement?.tagName).toBe('UL');
    expect(preview.tagName).toBe('LI');
    expect(preview.querySelector('h2')?.textContent).toBe(collection.title);
    expect(preview.querySelector('[data-slot="list-row-link"]')?.getAttribute('aria-labelledby')).toBe(
      preview.querySelector('h2')?.id,
    );
    expect(preview.querySelector('[data-slot="list-row-link"]')?.getAttribute('href')).toBe(
      '/collections/reading-list',
    );
    expect(preview.querySelectorAll('[data-collection-member-count="40"]')).toHaveLength(1);
    expect(preview.querySelectorAll('[data-collection-visibility="private"]')).toHaveLength(1);
    const subjects = [...preview.querySelectorAll('[data-slot="cover-card"] a')];
    const expectedSubjects = recordedMembers.members
      .slice(0, 3)
      .map(({ subject }) => subjectHref({ id: subject.id, label: subject.label.value }, 'en').href);
    expect(subjects.map((link) => link.getAttribute('href'))).toEqual(expectedSubjects);
    expect(subjects.every((link) => link.closest('[data-slot="list-row-control"]') !== null)).toBe(true);
    expect(preview.querySelector('a a, a button, button a')).toBeNull();
    await act(async () => user.click(subjects[0]!));
    expect(destinations).toEqual([expectedSubjects[0]!]);
    const previewTrigger = within(preview).getByRole('button', { name });
    await act(async () => user.click(previewTrigger));
    await chooseCopy(previewTrigger);
    expect(copied).toEqual([collection.id, collection.id]);
    expect(destinations).toEqual([expectedSubjects[0]!]);

    await show(<CollectionBrowseList collections={[{ ...unknown, coverSource: 'pending' }]} layout="rows" />);
    expect(host.querySelector('[data-collection-cover="pending"] [role="status"]')?.textContent).toBe(
      m.library_collection_preview_preparing(),
    );
    expect(host.querySelector('[data-collection-member-count]')).toBeNull();
    await show(
      <CollectionBrowseList
        collections={[{ ...unknown, memberCount: 0, preview: { state: 'loaded', members: [] } }]}
        layout="previews"
      />,
    );
    expect(host.querySelector('[data-collection-member-count="0"]')?.textContent).toBe(m.library_collection_empty());
    expect(host.querySelector('[role="status"]')).toBeNull();
    await show(
      <CollectionBrowseList
        collections={[{ ...unknown, preview: { state: 'loaded', members: [], emptyConfirmed: true } }]}
        layout="previews"
      />,
    );
    expect(host.textContent).toContain(m.library_collection_preview_no_visible_members());
    expect(host.textContent).not.toContain(m.library_collection_empty());
    expect(host.querySelector('[data-collection-member-count]')).toBeNull();
    await show(
      <CollectionBrowseList
        collections={[{ ...unknown, memberCount: 0, preview: { state: 'preparing' } }]}
        layout="previews"
      />,
    );
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.library_collection_preview_preparing());
    expect(host.textContent).not.toContain(m.library_collection_empty());
    await show(<CollectionBrowseList collections={[{ ...unknown, memberCount: 0 }]} layout="previews" />);
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.library_collection_preview_unavailable());
    expect(host.textContent).not.toContain(m.library_collection_empty());
    await show(
      <CollectionBrowseList
        collections={[{ ...unknown, preview: { state: 'loaded', members: [] } }]}
        layout="previews"
      />,
    );
    expect(host.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.library_collection_preview_unavailable());
    expect(host.textContent).not.toContain(m.library_collection_empty());
  } finally {
    await act(async () => root.unmount());
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});
