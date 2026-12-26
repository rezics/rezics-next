import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act } from 'react';
import { Window } from 'happy-dom';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import {
  LibraryApplicationContext,
  type LibraryApplication,
  type RecoveryObservation,
} from '../src/library/application';
import { hostedBookHref } from '../src/books/reader/address';
import { rememberSavedChapter, savedChapterExit, savedChapterOrigin } from '../src/library/hosted-checkpoint-return';
import type { HostedCheckpointRead, HostedCheckpointResult } from '../src/library/hosted-checkpoint-source';
import { m } from '../src/paraglide/messages.js';
import type { Locale } from '../src/paraglide/runtime.js';

const address = '/en/library/continue';
const window = new Window({ url: `https://site.test${address}` });
const restoreDomGlobals = installDomGlobals({
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
afterAll(async () => {
  await window.happyDOM.close();
  restoreDomGlobals();
});

const reads: {
  data: Parameters<HostedCheckpointRead>[0];
  signal: AbortSignal;
  complete: (result: HostedCheckpointResult) => void;
}[] = [];
mock.module('../src/library/hosted-checkpoint-read', () => ({
  checkLibraryHostedChapter: () => {
    throw new Error('Paging must never check a particular chapter');
  },
  readLibraryHostedCheckpoints: ({
    data,
    signal,
  }: {
    data: Parameters<HostedCheckpointRead>[0];
    signal: AbortSignal;
  }) => new Promise<HostedCheckpointResult>((complete) => reads.push({ data, signal, complete })),
}));
const { createRoot } = await import('react-dom/client');
const { HostedCheckpointBooks } = await import('../src/library/hosted-checkpoint-books');
const page = (nextCursor: string | null): HostedCheckpointResult => ({ state: 'loaded', items: [], nextCursor });
const next = m.library_next_page();
const previous = m.library_continue_previous_window();
const retry = m.library_hosted_retry();
const newest = m.library_continue_address_newest();

async function mount() {
  reads.length = 0;
  let observation: RecoveryObservation = { identity: {}, subject: 'reader-a', csrfToken: 'token' };
  const listeners = new Set<() => void>();
  const application = {
    useSession: () => ({ state: 'signed-in', subject: observation.subject, csrfToken: observation.csrfToken }),
    recoveryObservation: () => ({
      read: () => observation,
      subscribe: (notify) => {
        listeners.add(notify);
        return () => listeners.delete(notify);
      },
    }),
  } satisfies Pick<LibraryApplication, 'useSession' | 'recoveryObservation'>;
  const history = createMemoryHistory({ initialEntries: [address] });
  const router = createRouter({ history, routeTree: createRootRoute() });
  const client = new QueryClient();
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const user = userEvent.setup({ document: window.document as unknown as Document });
  const render = (locale: Locale) =>
    act(async () =>
      root.render(
        <RouterContextProvider router={router}>
          <QueryClientProvider client={client}>
            <LibraryApplicationContext value={application as LibraryApplication}>
              <HostedCheckpointBooks locale={locale} bookHref={hostedBookHref} />
              <button type="button">Outside Books</button>
            </LibraryApplicationContext>
          </QueryClientProvider>
        </RouterContextProvider>,
      ),
    );
  await render('en');
  return {
    history,
    router,
    render,
    section: host.querySelector('section')!,
    outside: host.querySelector('main > button')!,
    button(label: string) {
      const control = Array.from(host.querySelectorAll('section button')).find((node) => node.textContent === label);
      if (!control) throw new Error(`Missing Books button: ${label}`);
      return control;
    },
    tap: (key: string) => act(async () => user.keyboard(key)),
    tab: () => act(async () => user.tab()),
    pointer: (button: NonNullable<ReturnType<typeof host.querySelector>>) =>
      act(async () => user.click(button as unknown as Element)),
    replaceReader(subject: string) {
      return act(async () => {
        observation = { ...observation, subject, identity: {} };
        for (const notify of listeners) notify();
      });
    },
    takeRead(cursor?: string) {
      const read = reads.shift();
      expect(read).toBeDefined();
      expect(read?.data.cursor).toBe(cursor);
      return read!;
    },
    async close() {
      await act(async () => root.unmount());
      history.destroy();
      client.clear();
      host.remove();
    },
  };
}

async function finish(read: (typeof reads)[number], result: HostedCheckpointResult) {
  await act(async () => read.complete(result));
}

test('Continue uses the pinned localized link for a same-tab read and leaves modified activation native', async () => {
  const ui = await mount();
  const navigate = spyOn(ui.router, 'navigate').mockResolvedValue(undefined);
  const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
  try {
    await finish(ui.takeRead(), {
      state: 'loaded',
      nextCursor: null,
      items: [
        {
          title: 'Chapter 7',
          activityAt: '2026-11-12T10:00:00Z',
          availability: 'available',
          subjectId: id(1),
          revision: '2',
          catalogueId: id(2),
          publicationRevisionId: id(3),
          occurrenceId: id(4),
          bodyLanguage: 'zh-Hant',
          targetDocumentId: id(5),
          targetRevisionId: id(6),
          targetSha256: 'a'.repeat(64),
        },
      ],
    });
    const link = ui.section.querySelector('a')!;
    const href = link.getAttribute('href')!;
    expect(href).toStartWith(`/en/books/${id(2)}/read?`);
    expect(href).toContain(`bodyDocument=${id(5)}`);
    expect(href).toContain('bodyLanguage=zh-Hant');
    expect(navigate).not.toHaveBeenCalled();
    const activation = (ctrlKey: boolean) =>
      new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey });
    const modified = activation(true);
    // Record the handler's decision, then keep the test window from following the link.
    let prevented: boolean | undefined;
    const stop = (event: typeof modified) => {
      prevented = event.defaultPrevented;
      event.preventDefault();
    };
    window.document.addEventListener('click', stop, { once: true });
    link.dispatchEvent(modified);
    expect(prevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    const sameTab = activation(false);
    link.dispatchEvent(sameTab);
    expect(sameTab.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({ href });
    await ui.replaceReader('reader-b');
    expect(ui.section.querySelector('a')).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  } finally {
    navigate.mockRestore();
    await ui.close();
  }
});

test('a detour through play and another language keeps the private shelf return only for the same book and reader', () => {
  const history = createMemoryHistory({ initialEntries: ['/en/books'] });
  const router = createRouter({ history, routeTree: createRootRoute() });
  const client = new QueryClient();
  const chapter = '/en/books/ledger/read?subject=harbor&release=first';
  const play = chapter.replace('/read?', '/play?');
  const page = { cursor: 'private-window', path: [null] };
  const enter = () => {
    rememberSavedChapter(router, chapter, {
      key: history.location.state.__TSR_key!,
      current: (cache, language, viewer) => cache === client && language === 'en' && viewer === 'reader-a',
      subjectId: 'harbor',
      preview: 'books',
      page,
    });
    history.push(chapter);
  };
  const exit = (viewer = 'reader-a') => savedChapterExit(router, client, 'en', viewer, 'harbor');
  enter();
  history.push(play);
  history.replace(play + '&language=fr');
  history.push(chapter + '&view=contents');
  expect(exit('reader-b')).toBeUndefined();
  expect(exit()?.preview).toBe('books');
  exit()!.go();
  expect(history.location.href).toBe('/en/books');
  expect(savedChapterOrigin(router)?.page).toEqual(page);

  for (const away of [play.replace('harbor', 'another'), play.replace('ledger', 'another')]) {
    enter();
    history.push(away);
    history.push(chapter);
    expect(exit()).toBeUndefined();
    history.go(-3);
  }
});

test('keyboard paging keeps Books focus through loading and at both ends of the cursor trail', async () => {
  const ui = await mount();
  try {
    await finish(ui.takeRead(), page('second+/=='));
    ui.button(next).focus();
    await ui.tap('{Enter}');
    expect(ui.section.getAttribute('aria-busy')).toBe('true');
    expect(window.document.activeElement).toBe(ui.section);
    await finish(ui.takeRead('second+/=='), page('third'));
    expect(window.document.activeElement).toBe(ui.button(next));
    await ui.tap(' ');
    await finish(ui.takeRead('third'), page(null));
    expect(window.document.activeElement).toBe(ui.button(previous));
    await ui.tap('{Enter}');
    await finish(ui.takeRead('second+/=='), page('third'));
    expect(window.document.activeElement).toBe(ui.button(previous));
    await ui.tap('{Enter}');
    await finish(ui.takeRead(), page('second+/=='));
    expect(window.document.activeElement).toBe(ui.button(next));
    expect(ui.history.location.href).toBe(address);
  } finally {
    await ui.close();
  }
});

test('keyboard failure and repeated Retry stay actionable, including stale-window recovery', async () => {
  const ui = await mount();
  try {
    await finish(ui.takeRead(), page('second'));
    ui.button(next).focus();
    await ui.tap('{Enter}');
    await finish(ui.takeRead('second'), { state: 'unavailable' });
    expect(window.document.activeElement).toBe(ui.button(retry));
    await ui.tap('{Enter}');
    await finish(ui.takeRead('second'), { state: 'unavailable' });
    expect(window.document.activeElement).toBe(ui.button(retry));
    await ui.tap(' ');
    expect(window.document.activeElement).toBe(ui.section);
    await finish(ui.takeRead('second'), page(null));
    expect(window.document.activeElement).toBe(ui.button(previous));
    await ui.tap('{Enter}');
    await finish(ui.takeRead(), { state: 'stale' });
    expect(window.document.activeElement).toBe(ui.button(newest));
    await ui.tap('{Enter}');
    await finish(ui.takeRead(), page('second'));
    expect(window.document.activeElement).toBe(ui.button(next));
  } finally {
    await ui.close();
  }
});

for (const change of ['pointer', 'tab away', 'reader', 'authorization', 'locale', 'route'] as const) {
  test(`a pending Books read respects ${change}`, async () => {
    const ui = await mount();
    try {
      await finish(ui.takeRead(), page('second'));
      const control = ui.button(next);
      control.focus();
      if (change === 'pointer') await ui.pointer(control);
      else await ui.tap('{Enter}');
      const old = ui.takeRead('second');
      if (change === 'tab away') {
        await ui.tab();
        expect(window.document.activeElement).toBe(ui.outside);
        ui.section.focus();
      }
      if (change === 'reader') await ui.replaceReader('reader-b');
      if (change === 'authorization') await ui.replaceReader('reader-a');
      if (change === 'locale') await ui.render('zh-Hant');
      if (change === 'route') {
        ui.history.push(`${address}?cursor=entry-window`);
        ui.history.back();
      }
      if (change === 'reader' || change === 'authorization' || change === 'locale') {
        expect(old.signal.aborted).toBe(true);
        const fresh = ui.takeRead();
        expect(fresh.data.viewer).toBe(change === 'reader' ? 'reader-b' : 'reader-a');
        expect(fresh.data.locale).toBe(change === 'locale' ? 'zh-Hant' : 'en');
        await finish(fresh, page('fresh'));
      }
      const remainingFocus = window.document.activeElement;
      expect(remainingFocus).toBe(change === 'pointer' ? window.document.body : ui.section);
      await finish(old, { state: 'unavailable' });
      expect(window.document.activeElement).toBe(remainingFocus);
    } finally {
      await ui.close();
    }
  });
}
