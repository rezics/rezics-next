import { installReactGlobals } from './support/dom-globals.ts';
import { expect, test } from 'bun:test';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EmptyState } from '@rezics/ui/empty-state';
import { FeedResults, type FeedResultsResult, type FeedResultsAvailability } from '../src/features/feed/feed-results';
import { homeFeedRecoveryMessages } from '../src/features/feed/feed-empty-state';
import { HomeFeed } from '../src/features/pages/home-feed';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';
import { m } from '../src/paraglide/messages.js';

const { Window } = await import('happy-dom');
type Row = { id: number; title: string };
const messages = homeFeedRecoveryMessages('en', 'discovery');
const ready = (count = 0, hasNext = false): Extract<FeedResultsResult<Row>, { state: 'ready' }> => ({
  state: 'ready',
  items: Array.from({ length: count }, (_, id) => ({ id, title: `Prepared row ${id}` })),
  hasNext,
  availability: { state: 'complete' },
});
function Results({
  result,
  busy = false,
  retry = () => {},
  restart = () => {},
  next = () => {},
  suppress = false,
}: {
  result: FeedResultsResult<Row>;
  busy?: boolean;
  retry?: () => void;
  restart?: () => void;
  next?: () => void;
  suppress?: boolean;
}) {
  return (
    <FeedResults
      regionLabel="Prepared results"
      itemHeadingLevel={3}
      emptyHeadingLevel={3}
      listAs="ol"
      result={result}
      messages={messages}
      busy={busy}
      suppressResultMessage={suppress}
      getItemKey={(row) => row.id}
      itemPresentation={(row) => ({ title: row.title, actions: <button>Row action {row.id}</button> })}
      onRetry={retry}
      onRestart={restart}
      nextControl={
        result.state === 'ready' && result.hasNext ? <button onClick={next}>Next prepared page</button> : undefined
      }
      emptyActions={<a href="/en/search">Search prepared results</a>}
    />
  );
}
function documentFor(element: React.ReactNode) {
  const browser = new Window();
  browser.document.body.innerHTML = renderToStaticMarkup(element);
  return browser;
}

test('semantic frame keeps live explanation separate from decorative icon and recovery controls', () => {
  const browser = documentFor(
    <EmptyState
      title="Explained state"
      description="Prepared explanation"
      icon={<svg />}
      headingLevel={3}
      role="status"
      actions={<button>Recover</button>}
    />,
  );
  const document = browser.document;
  expect(document.querySelector('h3')?.textContent).toBe('Explained state');
  expect(document.querySelector('[role=status]')?.textContent).toBe('Explained statePrepared explanation');
  expect(document.querySelector('[role=status] button, [role=status] svg')).toBeNull();
  expect(document.querySelector('svg')?.closest('[aria-hidden=true]')).not.toBeNull();
  browser.happyDOM.abort();
  const quiet = documentFor(<EmptyState title="Ordinary list" />);
  expect(quiet.document.querySelector('[role=alert], [role=status]')).toBeNull();
  quiet.happyDOM.abort();
});

test('source status takes priority over empty and sparse pages without initiating reads', () => {
  const originalFetch = globalThis.fetch;
  let reads = 0;
  globalThis.fetch = (() => {
    reads++;
    throw new Error('Unexpected recovery read');
  }) as typeof fetch;
  const cases: [FeedResultsAvailability, boolean, string][] = [
    [{ state: 'complete', sources: { discovery: 'ready', following: 'not_requested' } }, false, 'empty'],
    [{ state: 'complete' }, true, 'sparse'],
    [{ state: 'complete', sources: { continue: 'preparing' } }, true, 'partial'],
    [{ state: 'complete', sources: { following: 'unavailable' } }, false, 'partial'],
    [{ state: 'partial' }, false, 'partial'],
    [{ state: 'unavailable' }, true, 'unavailable'],
  ];
  try {
    for (const [availability, hasNext, expected] of cases) {
      const html = renderToStaticMarkup(<Results result={{ ...ready(0, hasNext), availability }} />);
      expect(html).toContain(`data-feed-empty-state="${expected}"`);
      expect(html).toContain('Search prepared results');
      expect(html.includes('Next prepared page')).toBe(hasNext);
    }
    const list = documentFor(<Results result={{ ...ready(20), availability: { state: 'unavailable' } }} />);
    expect(list.document.querySelectorAll('li button')).toHaveLength(20);
    expect(list.document.querySelector('[role=status]')?.textContent).toBe(messages.partial as string);
    list.happyDOM.abort();
    expect(reads).toBe(0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('empty Home offers destinations for the current stream and filter scope', () => {
  const locale = 'zh-Hant';
  const options = { locale } as const;
  const page = { ...homeFeedStoryPage(locale, true, 'empty'), feedItems: [], next: null };
  for (const [context, heading] of [
    ['discovery', m.home_feed_empty({}, options)],
    ['following', m.home_empty_following_title({}, options)],
    ['filtered', m.home_empty_filtered_title({}, options)],
    ['continuation', m.home_empty_end_title({}, options)],
  ] as const) {
    const stream = context === 'following' ? 'following' : 'home';
    const browser = documentFor(
      <HomeFeed
        result={{ state: 'ready', page }}
        locale={locale}
        signedIn
        stream={stream}
        onSelect={() => {}}
        onRestart={() => {}}
        input={{
          stream,
          ...(context === 'filtered' ? { kind: 'prepared-kind' } : {}),
          ...(context === 'continuation' ? { cursor: 'prepared-cursor' } : {}),
        }}
      />,
    );
    const frame = browser.document.querySelector('[data-slot=empty-state]')!;
    expect(frame.querySelector('h3')?.textContent).toBe(heading);
    expect(frame.querySelector(`a[href="/${locale}/search"]`)).not.toBeNull();
    expect(frame.querySelector('[role=alert]')).toBeNull();
    if (context === 'following') expect(frame.textContent).toContain(m.home_feed_discovery({}, options));
    expect(frame.textContent?.includes(m.home_feed_restart({}, options))).toBe(context === 'continuation');
    browser.happyDOM.abort();
  }
});

test('only exhausted guest discovery opens the localized Book catalogue from its empty state', () => {
  const locale = 'zh-Hant';
  for (const [state, input, expected] of [
    ['empty', {}, true],
    ['sparse', {}, false],
    ['preparing', {}, false],
    ['empty', { kind: 'schema:Book' }, false],
    ['empty', { cursor: 'previous-page' }, false],
  ] as const) {
    const browser = documentFor(
      <HomeFeed
        locale={locale}
        signedOut
        result={{ state: 'ready', page: homeFeedStoryPage(locale, false, state) }}
        input={{ stream: 'home', ...input }}
      />,
    );
    const frame = browser.document.querySelector('[data-slot=empty-state]')!;
    const catalogue = frame.querySelector(`a[href="/${locale}/books?view=catalogue"]`);
    expect(!!catalogue).toBe(expected);
    expect(!!frame.querySelector(`a[href="/${locale}/search"]`)).toBe(!expected);
    browser.happyDOM.abort();
  }
});

test('failed Home requests expose only allowed recovery and return to the localized page', () => {
  const locale = 'de';
  for (const state of [
    'loading',
    'auth',
    'closed',
    'denied',
    'cursor',
    'deadline',
    'request',
    'unavailable',
  ] as const) {
    const browser = documentFor(
      <HomeFeed
        result={{ state, code: 'private-predicate-must-stay-hidden' }}
        locale={locale}
        onRetry={() => {}}
        onRestart={() => {}}
      />,
    );
    const frame = browser.document.querySelector('[data-slot=empty-state]')!;
    expect(frame.querySelector('h3')?.textContent).toBeTruthy();
    expect(frame.textContent).not.toContain('private-predicate');
    if (state === 'auth') {
      const destination = new URL(frame.querySelector('a')!.getAttribute('href')!, 'https://web.test');
      expect(destination.origin).toBe('https://web.test');
      expect(destination.pathname).toBe('/auth/sign-in');
      expect(destination.searchParams.get('return_to')).toBe(`/${locale}`);
    } else if (state === 'closed' || state === 'denied' || state === 'loading') {
      expect(frame.querySelector('button, a')).toBeNull();
    } else {
      const action =
        state === 'cursor' ? m.home_feed_restart({}, { locale }) : m.home_feed_retry_discovery({}, { locale });
      expect(frame.querySelector('button')?.textContent).toBe(action);
    }
    browser.happyDOM.abort();
  }
});

async function surface() {
  const browser = new Window({ url: 'https://rezics.example/en/' });
  const restoreDomGlobals = installReactGlobals(browser, {
    HTMLButtonElement: browser.HTMLButtonElement,
    Document: browser.Document,
    ShadowRoot: browser.ShadowRoot,
    DocumentFragment: browser.DocumentFragment,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
  });
  const { createRoot } = await import('react-dom/client');
  const host = browser.document.createElement('div');
  browser.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  return {
    host,
    root,
    browser,
    async close() {
      await act(async () => root.unmount());
      await browser.happyDOM.close();
      restoreDomGlobals();
    },
  };
}

test('partial refresh keeps rows, caller actions and focus; each explicit retry/next/restart calls its original owner once', async () => {
  const view = await surface();
  let retries = 0,
    next = 0,
    restarts = 0;
  const callbacks = {
    retry: () => {
      retries++;
    },
    next: () => {
      next++;
    },
    restart: () => {
      restarts++;
    },
  };
  const partial = ready(10, true);
  partial.availability = { state: 'partial', sources: { discovery: 'ready', following: 'unavailable' } };
  try {
    await act(async () => view.root.render(<Results result={partial} {...callbacks} />));
    const rowAction = view.host.querySelector<HTMLButtonElement>('li button')!;
    rowAction.focus();
    await act(async () => view.root.render(<Results result={partial} busy {...callbacks} />));
    expect(view.browser.document.activeElement).toBe(rowAction);
    expect(view.host.querySelector('li button')).toBe(rowAction);
    expect(view.host.querySelectorAll('[role=status]')).toHaveLength(1);
    expect(view.host.querySelector('[role=status]')?.textContent).toBe(messages.partial as string);
    expect(view.host.querySelector('[data-slot=empty-state]')).toBeNull();
    const button = (text: string) =>
      [...view.host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === text)!;
    const retryButton = button(messages.retry as string);
    retryButton.focus();
    await act(async () => retryButton.click());
    expect(view.browser.document.activeElement).toBe(retryButton);
    expect(retries + next + restarts).toBe(0);
    await act(async () => view.root.render(<Results result={{ ...partial, items: [] }} {...callbacks} />));
    expect(view.host.querySelector('a[href="/en/search"]')).not.toBeNull();
    await act(async () => button(messages.retry as string).click());
    await act(async () => button('Next prepared page').click());
    expect([retries, next, restarts]).toEqual([1, 1, 0]);
    await act(async () => view.root.render(<Results result={{ state: 'cursor' }} {...callbacks} />));
    await act(async () => button(messages.restart as string).click());
    expect([retries, next, restarts]).toEqual([1, 1, 1]);
    await act(async () => view.root.render(<Results result={ready()} busy {...callbacks} />));
    expect(view.host.querySelector('[data-feed-empty-state=loading]')).not.toBeNull();
    expect(view.host.textContent).not.toContain(m.home_feed_empty());
    await act(async () => view.root.render(<Results result={{ state: 'denied' }} suppress {...callbacks} />));
    expect(view.host.querySelector('[data-slot=empty-state]')).toBeNull();
  } finally {
    await view.close();
  }
});

test('filtered Home recovery opens the existing controls and focuses only on explicit recovery', async () => {
  const view = await surface();
  const page = { ...homeFeedStoryPage('en', true, 'empty'), feedItems: [], next: null };
  try {
    await act(async () =>
      view.root.render(
        <HomeFeed
          result={{ state: 'ready', page }}
          locale="en"
          input={{ stream: 'home', kind: 'prepared-kind' }}
          kindControl={<button>Existing kind control</button>}
        />,
      ),
    );
    const recovery = view.host.querySelector<HTMLButtonElement>('[data-feed-slot=empty-actions] button')!;
    recovery.focus();
    await act(async () => recovery.click());
    expect(view.browser.document.activeElement?.textContent).toBe('Existing kind control');
    expect(view.host.querySelector('[hidden]')).toBeNull();
  } finally {
    await view.close();
  }
});
