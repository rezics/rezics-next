import { installDomGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { act, useState } from 'react';
import * as start from '../.storybook/react-start';
import type { OwnMediaEraseResult } from '../src/media/own-inventory/actions';
import type { OwnMediaEraseIntent } from '../src/media/own-inventory/inventory';
import type { OwnMediaInventoryEntry } from '../src/media/own-inventory/wire';
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const entry = (id: string): OwnMediaInventoryEntry => ({
  id,
  purpose: 'post-image',
  state: 'available',
  declaredMediaType: 'image/png',
  actualMediaType: null,
  declaredByteCount: 24,
  actualByteCount: 24,
  createdAt: '2026-10-01T00:00:00Z',
  claimedAt: null,
  collectionPending: false,
  takenDown: false,
  container: null,
  actions: {
    read: { operationId: 'media.authorize_download', variants: ['original'], recheckAtUse: true },
    remove: { operationId: 'media.erase' },
    resume: null,
    retry: null,
  },
});

async function mount() {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/library/media' });
  const globals = {
    window,
    scrollTo: window.scrollTo.bind(window),
    ...Object.fromEntries(
      [
        'document',
        'navigator',
        'HTMLElement',
        'Element',
        'Node',
        'Document',
        'DocumentFragment',
        'MutationObserver',
      ].map((key) => [key, Reflect.get(window, key)]),
    ),
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const restoreDomGlobals = installDomGlobals(globals);
  const { createRoot } = await import('react-dom/client');
  const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
  const { OwnMediaInventoryWorkspace } = await import('../src/media/own-inventory/page');
  const { setLocale } = await import('../src/paraglide/runtime');
  setLocale('en', { reload: false });
  const host = window.document.createElement('div') as unknown as HTMLDivElement;
  window.document.body.append(host);
  const root = createRoot(host);
  let finish!: (result: OwnMediaEraseResult) => void;
  const calls: OwnMediaEraseIntent[] = [];
  let refreshes = 0;
  let current = true;
  const originalSender = async ({ data }: { data: OwnMediaEraseIntent }) => {
    calls.push(data);
    return new Promise<OwnMediaEraseResult>((resolve) => {
      finish = resolve;
    });
  };
  const props = {
    state: 'ready' as const,
    page: { availability: 'available' as const, entries: [entry('A'), entry('B')], nextCursor: 'opaque-next' },
    cursor: 'opaque-current',
    subject: 'viewer',
    locale: 'en',
    viewKey: 'visit',
    isCurrent: () => current,
    onRefresh: async () => {
      refreshes++;
    },
    onErase: originalSender,
  };
  let redraw!: () => void;
  function View() {
    const [, update] = useState(0);
    redraw = () => update((value) => value + 1);
    return <OwnMediaInventoryWorkspace {...props} />;
  }
  const router = createRouter({
    routeTree: createRootRoute({ component: View }),
    history: createMemoryHistory({ initialEntries: ['/library/media'] }),
  });
  await act(async () => {
    root.render(<RouterProvider router={router} />);
  });
  const render = async () =>
    act(async () => {
      redraw();
    });
  const buttons = () => Array.from(host.querySelectorAll('button'));
  const button = (text: string) => buttons().find((b) => b.textContent === text)!;
  const click = async (target: HTMLElement) =>
    act(async () => {
      target.click();
    });
  const select = (index: number) =>
    click(host.querySelectorAll<HTMLButtonElement>('li h2 button[aria-expanded]')[index]!);
  const begin = async () => {
    await select(0);
    await click(button('Remove this media'));
    await act(async () => {
      const confirm = button('Confirm removal');
      confirm.click();
      // Reentrant movement before React publishes the sending episode.
      host.querySelector<HTMLAnchorElement>('a[href*="cursor="]')!.click();
      confirm.click();
    });
  };
  return {
    host,
    props,
    calls,
    button,
    click,
    select,
    begin,
    render,
    refreshes: () => refreshes,
    location: () => router.state.location.href,
    next: () => host.querySelector<HTMLAnchorElement>('a[href*="cursor="]')!,
    retire: () => {
      current = false;
    },
    finish: async (result: OwnMediaEraseResult) =>
      act(async () => {
        finish(result);
      }),
    close: async () => {
      await act(async () => root.unmount());
      window.happyDOM.abort();
      restoreDomGlobals();
    },
  };
}

test('browsing during removal keeps the original sender and exact uncertain command; acknowledgement refreshes', async () => {
  const h = await mount();
  try {
    await h.begin();
    const original = h.calls[0]!;
    expect(h.location()).toBe('/library/media');
    expect(h.next().getAttribute('aria-disabled')).toBe('true');
    expect(h.host.textContent).toContain('You cannot change pages');
    await h.select(1);
    await h.click(h.button('Remove this media'));
    expect(h.calls).toHaveLength(1);
    await h.finish('uncertain');
    await h.click(h.next());
    expect(h.location()).toBe('/library/media');
    expect(h.next().getAttribute('aria-disabled')).toBe('true');
    expect(h.host.querySelector('[role="alert"]')?.textContent).toContain('A');
    expect(h.host.querySelector('[role="alert"]')?.textContent).toContain('Removal is not confirmed');
    await h.click(h.button('Return to original media'));
    expect(h.button('Remove this media').disabled).toBe(true);
    h.props.onErase = async () => {
      throw new Error('replacement sender must not run');
    };
    await h.render();
    const retry = h.button('Retry the same removal');
    await act(async () => {
      retry.click();
      retry.click();
    });
    expect(h.calls).toHaveLength(2);
    expect(h.calls[1]).toBe(original);
    expect(original).toMatchObject({ mediaId: 'A', viewer: 'viewer', source: 'media.own/v1' });
    expect(original.idempotencyKey).toBeTruthy();
    await h.select(1);
    await h.finish('acknowledged');
    expect(h.refreshes()).toBe(1);
    expect(h.next().getAttribute('aria-disabled')).toBe('false');
    expect(h.host.querySelector('[role="status"]')?.textContent).toContain('A');
    expect(h.props.page.nextCursor).toBe('opaque-next');
    expect(h.host.querySelector('a[href="/media/B/original"]')).not.toBeNull();
  } finally {
    await h.close();
  }
});

test('missing rows, withdrawn advice and retired authority withhold the retained recovery', async () => {
  for (const withdrawal of ['row', 'advice', 'authority', 'viewer', 'read']) {
    const h = await mount();
    try {
      await h.begin();
      await h.finish('uncertain');
      if (withdrawal === 'row') h.props.page.entries = [entry('B')];
      if (withdrawal === 'advice') h.props.page.entries[0]!.actions.remove = null;
      if (withdrawal === 'authority') h.retire();
      if (withdrawal === 'viewer') h.props.subject = 'replacement';
      if (withdrawal === 'read') h.props.viewKey = 'replacement-read';
      await h.render();
      expect(h.button('Retry the same removal').disabled).toBe(true);
      await h.click(h.button('Retry the same removal'));
      expect(h.calls).toHaveLength(1);
      expect(h.host.textContent).toContain('Recovery is withheld');
    } finally {
      await h.close();
    }
  }
});

test('inspection identifies the file and Cancel returns focus without sending a removal', async () => {
  const h = await mount();
  try {
    h.props.page.entries[0]!.purpose = 'knowledge-image';
    h.props.page.entries[0]!.declaredMediaType = 'image/vnd.example.long-type';
    await h.render();
    const trigger = h.host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(trigger.textContent).toContain('Knowledge document image');
    expect(h.host.querySelector('a[href="/media/A/original"]')).toBeNull();
    await h.select(0);
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    expect(panel.textContent).toContain('image/vnd.example.long-type');
    expect(panel.querySelector('a[href="/media/A/original"]')).not.toBeNull();
    await h.click(h.button('Remove this media'));
    expect(document.activeElement).toBe(h.button('Cancel'));
    expect(h.button('Check image')).toBeUndefined();
    await h.click(h.button('Cancel'));
    expect(document.activeElement).toBe(h.button('Remove this media'));
    await h.select(1);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(panel.isConnected).toBe(false);
    expect(h.calls).toHaveLength(0);
  } finally {
    await h.close();
  }
});

test('a processing Knowledge image can lose editor retry advice independently of the file removal review', async () => {
  const h = await mount();
  try {
    const { m } = await import('../src/paraglide/messages.js');
    const file = h.props.page.entries[0]!;
    file.purpose = 'knowledge-image';
    file.state = 'uploaded';
    file.actions.read = null;
    file.actions.resume = { operationId: 'media.read_reservation', mode: 'processing', requiresOriginalFile: true };
    await h.render();
    await h.select(0);
    expect(h.host.textContent).toContain(m.editor_retry_upload());
    await h.click(h.button(m.own_media_remove()));
    file.actions.resume = null;
    await h.render();
    expect(h.host.textContent).not.toContain(m.editor_retry_upload());
    expect(h.host.textContent).toContain(m.own_media_knowledge_reopen({ knowledge: m.knowledge_navigation_heading() }));
    const confirm = h.button(m.own_media_confirm_remove());
    const description = document.getElementById(confirm.getAttribute('aria-describedby')!)!;
    expect(description.textContent).toContain(m.own_media_knowledge_remove());
    expect(document.activeElement).toBe(h.button(m.own_media_cancel()));
    expect(h.calls).toHaveLength(0);
  } finally {
    await h.close();
  }
});

test('replacing a preview destination drops the previous image without loading its replacement', async () => {
  const h = await mount();
  try {
    const actions = h.props.page.entries[1]!.actions;
    actions.read!.variants = ['original', 'webp-960', 'webp-320'];
    await h.select(1);
    await h.click(h.button('Remove this media'));
    await h.click(h.button('Check image'));
    expect(h.host.querySelector('img')?.getAttribute('src')).toBe('/media/B/webp-320');

    actions.read!.variants = ['webp-960'];
    await h.render();
    expect(h.host.querySelector('img')).toBeNull();
    expect(document.activeElement).toBe(h.button('Cancel'));
    await h.click(h.button('Check image'));
    expect(h.host.querySelector('img')?.getAttribute('src')).toBe('/media/B/webp-960');

    actions.read = null;
    await h.render();
    expect(h.host.querySelector('img, a[href^="/media/"]')).toBeNull();
    expect(h.button('Check image')).toBeUndefined();
    expect(h.button('Confirm removal').disabled).toBe(false);
    await h.click(h.button('Cancel'));
    expect(h.calls).toHaveLength(0);
  } finally {
    await h.close();
  }
});
