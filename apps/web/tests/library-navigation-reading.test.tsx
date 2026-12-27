import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, test } from 'bun:test';
import { act } from 'react';
import type { LibraryPinsRead } from '../src/library/workspace/pins-read';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library', width: 1280, height: 900 });
const document = window.document as unknown as Document;
const globals = {
  window,
  document,
  navigator: window.navigator,
  ...Object.fromEntries(
    [
      'HTMLElement',
      'HTMLButtonElement',
      'HTMLInputElement',
      'HTMLAnchorElement',
      'Element',
      'Node',
      'Document',
      'DocumentFragment',
      'MutationObserver',
      'ResizeObserver',
      'Event',
      'MouseEvent',
      'KeyboardEvent',
    ].map((key) => [key, Reflect.get(window, key)]),
  ),
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const restoreDomGlobals = installDomGlobals(globals);
const { createRoot } = await import('react-dom/client');
const { within, waitFor } = await import('@testing-library/dom');
const { default: userEvent } = await import('@testing-library/user-event');
const { LibraryNavigation } = await import('../src/library/workspace/library-nav');
const { m } = await import('../src/paraglide/messages.js');
const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
const originalLocale = getLocale();
const host = document.createElement('main');
document.body.append(host);
let root: ReturnType<typeof createRoot> | undefined;
const currentId = 'current/旅?#';
const prefix = 'Archive reading collection with a long common prefix — international annotated edition — ';
const pins: Extract<LibraryPinsRead, { state: 'loaded' }> = {
  state: 'loaded',
  revision: 7,
  next: 'unread-next-page',
  pins: Array.from({ length: 9 }, (_, index) => {
    const id = index === 8 ? currentId : `pin-${index}`;
    return {
      collectionId: id,
      target:
        index === 5
          ? null
          : {
              id,
              title: index === 2 ? 'UnbrokenTitle'.repeat(24) : `${prefix}${index}`,
              membershipKind: 'curated' as const,
            },
    };
  }),
};
async function frames() {
  await act(
    async () =>
      new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
      }),
  );
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
});
afterAll(() => {
  host.remove();
  setLocale(originalLocale, { reload: false });
  window.happyDOM.abort();
  restoreDomGlobals();
});

test.each([390, 1280])(
  'the public reader keeps canonical Collection links and returns focus after dismissal at %ipx',
  async (width) => {
    window.happyDOM.setWindowSize({ width, height: 900 });
    setLocale('en', { reload: false });
    const user = userEvent.setup({ document });
    root = createRoot(host);
    await act(async () =>
      root!.render(
        <LibraryNavigation current={{ collectionId: currentId }} pins={pins} collections={[]} locale="en" />,
      ),
    );
    const trigger = within(host).getByRole('button', {
      name: `${pins.pins[8]!.target!.title} ${m.library_nav_selector()}`,
    });
    trigger.focus();
    await act(async () => user.keyboard('{Enter}'));
    await frames();
    const surface = await within(document.body).findByRole('dialog', { name: m.library_nav_selector() });
    expect(document.querySelectorAll('[data-library-navigation]')).toHaveLength(1);
    const destinations = [...surface.querySelectorAll('a')].map((link) => link.href);
    expect(new Set(destinations).size).toBe(destinations.length);
    expect(
      [...surface.querySelectorAll<HTMLElement>('[data-library-pin]')].map((row) => row.dataset.libraryPin),
    ).toEqual(pins.pins.map((pin) => pin.collectionId));
    for (const pin of pins.pins) {
      const row = [...surface.querySelectorAll<HTMLElement>('[data-library-destination]')].find(
        (row) => row.dataset.libraryDestination === pin.collectionId,
      )!;
      if (pin.target) {
        const link = within(row).getByRole('link', { name: pin.target.title! });
        expect(link.getAttribute('href')).toBe(`/en/collections/${encodeURIComponent(pin.collectionId)}`);
        expect(link.textContent).toBe(pin.target.title);
        expect(link.getAttribute('aria-current')).toBe(pin.collectionId === currentId ? 'page' : null);
      } else {
        expect(row.textContent).toContain(m.library_pin_unavailable());
        expect(row.textContent).toContain(pin.collectionId);
        expect(row.querySelector('a, button, [tabindex]')).toBeNull();
      }
    }
    within(surface).getByRole('link', { name: pins.pins[4]!.target!.title! }).focus();
    await act(async () => user.tab());
    expect(document.activeElement).toBe(within(surface).getByRole('link', { name: pins.pins[6]!.target!.title! }));
    const current = within(surface).getByRole('link', { name: pins.pins[8]!.target!.title! });
    expect(current.closest('details')?.open).toBe(true);
    current.focus();
    await act(async () => user.keyboard('{Escape}'));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(within(document.body).queryByRole('dialog', { name: m.library_nav_selector() })).toBeNull();
    await act(async () => user.click(trigger));
    await frames();
    const reopened = await within(document.body).findByRole('dialog', { name: m.library_nav_selector() });
    await act(async () =>
      root!.render(<LibraryNavigation current={{ collectionId: 'pin-5' }} pins={pins} collections={[]} locale="en" />),
    );
    const unavailableCurrent = reopened.querySelector('[data-library-destination="pin-5"]')!;
    expect(unavailableCurrent.getAttribute('aria-current')).toBe('page');
    expect(unavailableCurrent.getAttribute('aria-disabled')).toBe('true');
    expect(trigger.textContent).toContain(m.library_pin_unavailable());
    expect(reopened.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    // Follow the real href without asking Happy DOM to navigate to another document.
    const destination = within(reopened).getByRole('link', { name: m.library_nav_all_collections() });
    expect(destination.getAttribute('href')).toBe('/en/library/collections');
    destination.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await act(async () => user.click(destination));
    await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
    // A route change owns its new focus. The dismissed selector must not take it back.
    await frames();
    expect(document.activeElement).not.toBe(trigger);
    host.tabIndex = -1;
    host.focus();
    await frames();
    expect(document.activeElement).toBe(host);

    await act(async () => user.click(trigger));
    await frames();
    const samePage = await within(document.body).findByRole('dialog', { name: m.library_nav_selector() });
    const tracked = within(samePage).getByRole('link', { name: m.library_nav_tracked_entries() });
    expect(tracked.getAttribute('href')).toBe('/en/library');
    await act(async () => user.click(tracked));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(within(document.body).queryByRole('dialog')).toBeNull();
    expect(pins.next).toBe('unread-next-page');
  },
);

test.each([390, 1280])(
  'the private rail keeps each source disclosure independent of the active shelf at %ipx',
  async (width) => {
    window.happyDOM.setWindowSize({ width, height: 900 });
    setLocale('en', { reload: false });
    const user = userEvent.setup({ document });
    root = createRoot(host);
    const state = { id: 'reading', membershipKind: 'dynamic', builtinKind: 'state', builtinLabels: { en: 'Reading' } };
    const collections = [...Array.from({ length: 8 }, (_, i) => ({ id: `list-${i}`, title: `List ${i}` })), state];
    const currentHref = '/en/library?type=schema%3ABook&state=planned&cursor=private';
    await act(async () =>
      root!.render(
        <LibraryNavigation
          besideTitle
          current="tracked"
          currentHref={currentHref}
          pins={pins}
          collections={collections}
          locale="en"
        />,
      ),
    );
    const trigger = within(host).queryByRole('button', {
      name: `${m.library_nav_tracked_entries()} ${m.library_nav_selector()}`,
    });
    expect(Boolean(trigger)).toBe(width === 390);
    if (trigger) {
      trigger.focus();
      await act(async () => user.keyboard('{Enter}'));
      await frames();
    }
    const sources = trigger
      ? await within(document.body).findByRole('dialog', { name: m.library_nav_selector() })
      : within(host).getByRole('navigation', { name: m.library_nav_sidebar_label() });
    const rail = within(sources);
    expect(
      rail.getByRole('link', { name: m.library_nav_tracked_entries(), current: 'page' }).getAttribute('href'),
    ).toBe(currentHref);
    expect(document.querySelectorAll('a[href*="cursor=private"]')).toHaveLength(1);
    expect(document.querySelectorAll('a[href="/en/library/collections"]')).toHaveLength(1);

    const morePins = rail.getByText(m.library_workspace_more_pins());
    const moreCollections = rail.getByText(m.library_workspace_more_collections());
    expect(morePins.closest('details')?.open).toBe(false);
    expect(moreCollections.closest('details')?.open).toBe(false);
    await act(async () => user.click(morePins));
    expect(morePins.closest('details')?.open).toBe(true);
    expect(moreCollections.closest('details')?.open).toBe(false);
    const pin = rail.getByRole('link', { name: pins.pins[8]!.target!.title! });
    expect(pin.getAttribute('href')).toBe(
      `/en/collections/${encodeURIComponent(currentId)}?returnTo=%2Fen%2Flibrary%2Fcollections`,
    );
    await act(async () => user.click(moreCollections));
    expect(morePins.closest('details')?.open).toBe(true);
    expect(moreCollections.closest('details')?.open).toBe(true);
    expect(rail.getByRole('link', { name: 'Reading' }).getAttribute('href')).toBe(
      '/en/collections/reading?returnTo=%2Fen%2Flibrary%2Fcollections',
    );
    expect(sources.querySelector('a[href^="/en/library/progress"], a[href^="/en/library/logs"]')).toBeNull();
    if (trigger) {
      await act(async () => user.keyboard('{Escape}'));
      await waitFor(() => expect(document.activeElement).toBe(trigger));
    }
  },
);
