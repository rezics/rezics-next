import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, type ReactNode } from 'react';
import { ContentItem } from '@rezics/ui/content-item';
import * as start from '../.storybook/react-start';
import type { ChangeReactionInput, ReactionFailure, ReactionSnapshot } from '../src/threads/reaction-request';

// Gate only the existing transports. The card, queue, session observer and readback owner remain installed.
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const browser = new Window({ url: 'https://site.test/en/' });
const globals = {
  window: browser,
  location: browser.location,
  document: browser.document,
  navigator: browser.navigator,
  HTMLElement: browser.HTMLElement,
  HTMLButtonElement: browser.HTMLButtonElement,
  HTMLInputElement: browser.HTMLInputElement,
  Element: browser.Element,
  Node: browser.Node,
  Document: browser.Document,
  ShadowRoot: browser.ShadowRoot,
  DocumentFragment: browser.DocumentFragment,
  MutationObserver: browser.MutationObserver,
  ResizeObserver: browser.ResizeObserver,
  getComputedStyle: browser.getComputedStyle.bind(browser),
  requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
  cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
type Write = ReturnType<typeof deferred<{ ok: true } | ReactionFailure>> & {
  data: ChangeReactionInput;
  headers: Headers;
};
const writes: Write[] = [];
const reads: ReturnType<typeof deferred<ReactionSnapshot | ReactionFailure>>[] = [];
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/threads/reactions', () => ({
  changeReaction: ({ data, headers }: { data: ChangeReactionInput; headers: HeadersInit }) => {
    const write = { ...deferred<{ ok: true } | ReactionFailure>(), data, headers: new Headers(headers) };
    writes.push(write);
    return write.promise;
  },
  readReaction: () => {
    const read = deferred<ReactionSnapshot | ReactionFailure>();
    reads.push(read);
    return read.promise;
  },
}));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { FeedActionBar } = await import('../src/features/feed/action-bar');
const { HomeFeed } = await import('../src/features/pages/home-feed');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
type Props = import('../src/features/feed/action-bar').FeedActionBarProps;
type FeedItem = import('../src/features/pages/home-feed-read').FeedItem;
const host = browser.document.createElement('div');
browser.document.body.append(host);
let root: ReturnType<typeof createRoot>;
let client: InstanceType<typeof QueryClient>;
const viewer = (token = 'csrf-one') => ({ state: 'signed-in', subject: 'reader-one', csrfToken: token });
const props = (): Props => ({
  locale: 'en',
  title: 'A discussion',
  href: '/en/threads/thread/reading',
  signedIn: true,
  reaction: { target: { kind: 'thread', id: 'thread' }, counts: { upvote: 8, downvote: 2 }, value: null },
  reply: { href: '/en/threads/thread/reading#reply' },
  library: { href: '/en/subjects/work/book?slot=collections' },
});
async function paint(node: ReactNode) {
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  });
}
async function click(node: Element | null) {
  expect(node).not.toBeNull();
  await act(async () => {
    (node as HTMLElement).click();
  });
}
const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (node) =>
      node.getAttribute('aria-label') === label ||
      node.getAttribute('aria-label')?.startsWith(`${label} `) === true ||
      node.textContent === label,
  ) ?? null;
const score = () => host.querySelector('[data-slot="vote-control"] output')?.textContent;
const settle = async (index = 0) => {
  await act(async () => {
    writes[index]!.resolve({ ok: true });
  });
  await act(async () => {
    reads.at(-1)!.resolve({ ok: true, counts: { upvote: 12, downvote: 3 }, value: writes[index]!.data.kind });
  });
};
beforeEach(() => {
  writes.length = 0;
  reads.length = 0;
  setLocale('en', { reload: false });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], viewer());
  root = createRoot(host as unknown as HTMLElement);
  Object.defineProperty(browser.navigator, 'share', { configurable: true, value: undefined });
  Object.defineProperty(browser.navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
});
afterAll(async () => {
  mock.restore();
  await browser.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('a focused card destination survives action admission without transferring focus to a different destination', async () => {
  const render = (href: string, pending: boolean) => (
    <ol>
      <FeedActionBar
        {...props()}
        href={href}
        reactionStatus={pending ? 'unavailable' : undefined}
        renderCard={(menu, actions) => <ContentItem title="Discussion" href={href} menu={menu} actions={actions} />}
      />
    </ol>
  );
  const link = () => host.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]')!;
  await paint(render('/en/threads/discussion', true));
  const original = link();
  original.focus();
  await paint(render('/en/threads/discussion', false));
  expect(link()).toBe(original);
  expect(document.activeElement).toBe(link());
  await paint(render('/en/threads/another-discussion', false));
  expect(document.activeElement).not.toBe(link());
});

test('confirming a signed-out session preserves the public card menu trigger and its focus', async () => {
  client.removeQueries({ queryKey: ['session'] });
  const renderCard: Props['renderCard'] = (menu) => <div>{menu}</div>;
  const href = '/en/subjects/book';
  await paint(
    <FeedActionBar
      locale="en"
      href={href}
      publicShareHref={href}
      title="Book"
      signedIn={false}
      renderCard={renderCard}
    />,
  );
  const trigger = button(m.report_more())!;
  trigger.focus();
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  });
  expect(button(m.report_more())).toBe(trigger);
  expect(document.activeElement).toBe(trigger);
  await paint(
    <FeedActionBar locale="en" href={href} publicShareHref={href} title="Book" signedIn renderCard={renderCard} />,
  );
  expect(button(m.report_more())).not.toBe(trigger);
});

test('public Share keeps focus while a session replacement retires its pending clipboard receipt', async () => {
  client.removeQueries({ queryKey: ['session'] });
  const copy = deferred<void>();
  Object.defineProperty(browser.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => copy.promise },
  });
  const href = '/en/subjects/book';
  await paint(
    <FeedActionBar
      locale="en"
      href={href}
      publicShareHref={href}
      title="Book"
      signedIn={false}
      renderCard={(menu, actions) => (
        <div>
          {menu}
          {actions}
        </div>
      )}
    />,
  );
  const share = button(m.thread_reading_share()) as HTMLButtonElement;
  await click(share);
  expect(share.getAttribute('aria-busy')).toBe('true');
  const trigger = button(m.report_more())!;
  trigger.focus();
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  });
  expect(button(m.thread_reading_share())).toBe(share);
  expect(share.disabled).toBe(false);
  expect(document.activeElement).toBe(trigger);
  share.focus();
  await act(async () => copy.resolve());
  expect(document.activeElement).toBe(share);
  expect(host.textContent).not.toContain(m.report_copy_success());
});

test('a public reaction link retains focus until the card admits a signed-in caller', async () => {
  client.removeQueries({ queryKey: ['session'] });
  const card = props();
  const upvote = () => host.querySelector<HTMLAnchorElement>('[data-slot="vote-control"] a');
  await paint(<FeedActionBar {...card} signedIn={false} publicShareHref={card.href} />);
  const link = upvote()!;
  expect(link.getAttribute('href')).toBe('/auth/sign-in?return_to=%2Fen%2Fthreads%2Fthread%2Freading');
  link.focus();
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  });
  expect(upvote()).toBe(link);
  expect(document.activeElement).toBe(link);
  await act(async () => {
    client.setQueryData(['session'], viewer());
  });
  expect(upvote()).toBe(link);
  expect(writes).toHaveLength(0);
  await paint(<FeedActionBar {...card} signedIn publicShareHref={card.href} />);
  expect(upvote()).toBeNull();
  await click(button(m.reaction_upvote()));
  expect(writes).toHaveLength(1);
  await settle();
});

test('one-slot votes update immediately, settle from actual counts, and revert a refused replacement', async () => {
  await paint(<FeedActionBar {...props()} />);
  expect(score()).toBe('6');
  expect(writes).toHaveLength(0);
  expect(reads).toHaveLength(0);
  await click(button(m.reaction_upvote()));
  expect(score()).toBe('7');
  expect(writes).toHaveLength(1);
  expect(reads).toHaveLength(0);
  expect(writes[0]!.data.expectedReader).toBe('reader-one');
  expect(writes[0]!.headers.get('idempotency-key')).toMatch(/^[a-f0-9-]{36}$/);
  await settle();
  expect(score()).toBe('9');
  await click(button(m.reaction_downvote()));
  expect(score()).toBe('7');
  await act(async () => {
    writes[1]!.resolve({ ok: false, reason: 'forbidden' });
  });
  expect(score()).toBe('9');
  expect(host.textContent).toContain(m.reaction_forbidden());
  expect(reads).toHaveLength(1);
});

test('reaction names expose exact localized operands and the signed score', async () => {
  const count = 1234567890123;
  await paint(
    <FeedActionBar
      {...props()}
      locale="de"
      reaction={{
        ...props().reaction!,
        counts: { upvote: count, downvote: count + 7, like: count },
      }}
    />,
  );
  const exact = new Intl.NumberFormat('de').format(count);
  const compact = new Intl.NumberFormat('de', { notation: 'compact' }).format(count);
  expect(
    host.querySelector(
      `[data-slot="reaction-chip"][aria-label="${m.reaction_like({}, { locale: 'de' })} ${compact} (${exact})"]`,
    ),
  ).not.toBeNull();
  expect(
    host.querySelector(
      `[data-slot="vote-control"] button[aria-label="${m.reaction_upvote({}, { locale: 'de' })} ${exact}"]`,
    ),
  ).not.toBeNull();
  expect(host.querySelector('[data-slot="vote-control"] output')?.getAttribute('aria-label')).toBe(
    new Intl.NumberFormat('de').format(-7),
  );
});

test('lower-bound reply counts retain the plus sign, exact operand, and reply destination', async () => {
  const value = 987654321012;
  const replyHref = '/en/threads/thread/reading#reply';
  await paint(<FeedActionBar {...props()} replyCount={{ kind: 'lower-bound', value }} reply={{ href: replyHref }} />);
  const action = host.querySelector<HTMLAnchorElement>('[data-slot="feed-reply-action"]');
  const exact = new Intl.NumberFormat('en').format(value);
  const compact = new Intl.NumberFormat('en', { notation: 'compact' }).format(value);
  expect(action?.getAttribute('aria-label')).toBe(`${m.feed_action_reply()} ${exact}+`);
  expect(action?.textContent).toContain(`${compact}+`);
  expect(action?.getAttribute('href')).toBe(replyHref);

  const invalidCounts = [
    -1,
    Number.MAX_SAFE_INTEGER + 1,
    { kind: 'exact' as const, value: -1 },
    { kind: 'lower-bound' as const, value: Number.MAX_SAFE_INTEGER + 1 },
    { kind: 'unsupported', value: 0 } as never,
  ];
  for (const replyCount of invalidCounts) {
    await paint(<FeedActionBar {...props()} replyCount={replyCount} />);
    const unavailable = host.querySelector<HTMLAnchorElement>('[data-slot="feed-reply-action"]');
    expect(unavailable?.getAttribute('aria-label')).toBe(m.feed_action_reply());
    expect(unavailable?.getAttribute('href')).toBe(replyHref);
  }
});

test('reply counts distinguish zero from unavailable and retain the exact reply destination', async () => {
  await paint(<FeedActionBar {...props()} replyCount={0} />);
  let action = host.querySelector<HTMLAnchorElement>('[data-slot="feed-reply-action"]');
  expect(action?.getAttribute('aria-label')).toBe(`${m.feed_action_reply()} 0`);
  expect(action?.textContent).toContain('0');
  expect(action?.getAttribute('href')).toBe('/en/threads/thread/reading#reply');

  await paint(<FeedActionBar {...props()} replyCount={987654321012} />);
  action = host.querySelector<HTMLAnchorElement>('[data-slot="feed-reply-action"]');
  expect(action?.getAttribute('aria-label')).toBe(
    `${m.feed_action_reply()} ${new Intl.NumberFormat('en').format(987654321012)}`,
  );
  expect(action?.getAttribute('href')).toBe('/en/threads/thread/reading#reply');
  expect(action?.textContent).toContain(new Intl.NumberFormat('en', { notation: 'compact' }).format(987654321012));

  await paint(<FeedActionBar {...props()} />);
  action = host.querySelector<HTMLAnchorElement>('[data-slot="feed-reply-action"]');
  expect(action?.getAttribute('aria-label')).toBe(m.feed_action_reply());
  expect(action?.textContent).not.toContain('0');
  expect(action?.getAttribute('href')).toBe('/en/threads/thread/reading#reply');
});

test('compact actions retain their names and copy feedback keeps the share control reusable', async () => {
  const copy = deferred<void>();
  Object.defineProperty(browser.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => copy.promise },
  });
  await paint(<FeedActionBar {...props()} plain />);
  expect(button(m.reaction_react())).not.toBeNull();
  const share = button(m.thread_reading_share()) as HTMLButtonElement;
  await click(share);
  expect(share.disabled).toBe(true);
  expect(share.getAttribute('aria-busy')).toBe('true');
  await act(async () => copy.resolve());
  expect(host.textContent).toContain(m.report_copy_success());
  expect(button(m.thread_reading_share())).toBe(share);
  expect(share.disabled).toBe(false);
  expect(writes).toHaveLength(0);
  expect(reads).toHaveLength(0);
});

test('a replacement action visit keeps its own in-flight copy when an older copy completes', async () => {
  const previous = deferred<void>();
  const current = deferred<void>();
  let calls = 0;
  Object.defineProperty(browser.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => (calls++ === 0 ? previous : current).promise },
  });
  const share = () => button(m.thread_reading_share()) as HTMLButtonElement;
  await paint(<FeedActionBar {...props()} />);
  await click(share());
  await act(async () => {
    client.setQueryData(['session'], viewer('replacement'));
  });
  expect(share().disabled).toBe(false);
  await click(share());
  await act(async () => previous.resolve());
  expect(share().disabled).toBe(true);
  expect(host.textContent).not.toContain(m.report_copy_success());
  await act(async () => current.resolve());
  expect(share().disabled).toBe(false);
  expect(host.textContent).toContain(m.report_copy_success());
  expect(calls).toBe(2);
});

test('unknown writes retain the exact current-visit key and reconcile once on explicit retry', async () => {
  await paint(<FeedActionBar {...props()} />);
  await click(button(m.reaction_downvote()));
  await act(async () => {
    writes[0]!.resolve({ ok: false, reason: 'unavailable' });
  });
  expect(score()).toBe('6');
  expect(reads).toHaveLength(0);
  await click(button(m.editorial_retry()));
  expect(writes[1]!.headers.get('idempotency-key')).toBe(writes[0]!.headers.get('idempotency-key'));
  await settle(1);
  expect(score()).toBe('9');
  expect(reads).toHaveLength(1);
});

test.each([1, 10, 20])(
  '%i admitted rows mount without reads; one click owns one write and one readback',
  async (count) => {
    await paint(
      <>
        {Array.from({ length: count }, (_, i) => (
          <FeedActionBar
            key={i}
            {...props()}
            reaction={{ ...props().reaction!, target: { kind: 'post', id: `post-${i}` } }}
          />
        ))}
      </>,
    );
    expect(writes).toHaveLength(0);
    expect(reads).toHaveLength(0);
    await click(button(m.reaction_upvote()));
    await settle();
    expect(writes).toHaveLength(1);
    expect(reads).toHaveLength(1);
  },
);

test('away/back and source retirement suppress late receipts and discard old optimistic state', async () => {
  let sourceCurrent = true;
  const source = { key: 'page-one', isCurrent: () => sourceCurrent };
  const initial = props();
  await paint(<FeedActionBar {...initial} origin={source} />);
  await click(button(m.reaction_upvote()));
  expect(score()).toBe('7');
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    client.setQueryData(['session'], viewer());
  });
  expect(score()).toBe('6');
  await act(async () => {
    writes[0]!.resolve({ ok: true });
  });
  expect(reads).toHaveLength(0);
  expect(score()).toBe('6');
  await click(button(m.reaction_downvote()));
  sourceCurrent = false;
  await paint(<FeedActionBar {...initial} origin={{ key: 'page-two', isCurrent: () => true }} />);
  await act(async () => {
    writes[1]!.resolve({ ok: true });
  });
  expect(reads).toHaveLength(0);
  expect(score()).toBe('6');
});

test('signed-out votes, reply, Library and overflow participation lead to localized sign-in', async () => {
  await paint(<FeedActionBar {...props()} signedIn={false} locale="de" />);
  const signIn = '/auth/sign-in?return_to=%2Fen%2Fthreads%2Fthread%2Freading';
  expect(host.querySelector('a[aria-label]')?.getAttribute('href')).toBe(signIn);
  expect(
    [...host.querySelectorAll('a')].filter((a) => a.getAttribute('href') === signIn).length,
  ).toBeGreaterThanOrEqual(4);
  expect(button(m.report_action())).toBeNull();
  expect(writes).toHaveLength(0);
  expect(reads).toHaveLength(0);
});

test('native share does not copy on success or cancellation; clipboard failure offers the admitted URL', async () => {
  const native: ShareData[] = [];
  const copies: string[] = [];
  Object.defineProperty(browser.navigator, 'share', {
    configurable: true,
    value: async (data: ShareData) => {
      native.push(data);
    },
  });
  Object.defineProperty(browser.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (url: string) => {
        copies.push(url);
        throw new Error('denied');
      },
    },
  });
  await paint(<FeedActionBar {...props()} />);
  await click(button(m.thread_reading_share()));
  expect(native[0]?.url).toBe('https://site.test/en/threads/thread/reading');
  expect(copies).toHaveLength(0);
  Object.defineProperty(browser.navigator, 'share', {
    configurable: true,
    value: async () => {
      throw new DOMException('cancelled', 'AbortError');
    },
  });
  await click(button(m.thread_reading_share()));
  expect(copies).toHaveLength(0);
  Object.defineProperty(browser.navigator, 'share', { configurable: true, value: undefined });
  await click(button(m.thread_reading_share()));
  expect(host.textContent).toContain(m.report_copy_recovery_description());
  expect(host.querySelector('input')?.value).toBe('https://site.test/en/threads/thread/reading');
  expect(host.textContent).not.toContain(m.report_copy_success());
  await click(button(m.report_copy_recovery_close()));
  expect(browser.document.activeElement).toBe(button(m.thread_reading_share()));
  expect(writes).toHaveLength(0);
  expect(reads).toHaveLength(0);
});

test('Home uses actual FeedResults action slots, retains Continue and never invents feed scores', async () => {
  const content: FeedItem = {
    id: 'activity',
    occurredAt: null,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: 4660, id: 'thread' },
    summary: { id: 'thread', title: 'A discussion', kind: 'discussion', createdAt: '2026-11-03T00:00:00Z' },
    destination: { kind: 'thread', id: 'thread', title: 'A discussion' },
  };
  const work: FeedItem = {
    id: 'continue',
    occurredAt: null,
    source: 'continue',
    key: { owner: 'semantic', kind: 'book', route: 1, id: 'work' },
    summary: {
      id: 'work',
      type: 'book',
      types: ['book'],
      creativeWork: true,
      label: { value: 'A book', language: 'en' },
      cover: null,
    },
    destination: { kind: 'subject', id: 'work', title: 'A book' },
    continue: { subjectId: 'work', state: null, lastActivityAt: '2026-11-03T00:00:00Z', activeProgressSession: null },
  };
  await paint(
    <HomeFeed
      locale="en"
      signedIn
      verification={{ sitekey: 'prepared-key', scriptUrl: 'https://verify.example/script' }}
      result={{
        state: 'ready',
        page: {
          feedItems: [content, work],
          next: null,
          asOf: '2026-11-03T00:00:00Z',
          sources: { discovery: 'not_requested', following: 'ready', continue: 'ready' },
        },
      }}
    />,
  );
  expect(host.querySelectorAll('[data-slot="feed-action-bar"]')).toHaveLength(2);
  expect(host.querySelectorAll('[data-slot="vote-unavailable"]')).toHaveLength(1);
  expect(host.querySelectorAll('[data-slot="vote-control"] button:disabled')).toHaveLength(2);
  expect(host.querySelector('[data-slot="vote-control"] output')?.textContent).toBe('—');
  for (const row of host.querySelectorAll('[data-feed-id]')) {
    expect(row.querySelectorAll('[data-content-item-slot="menu"] button')).toHaveLength(1);
    expect(row.querySelector('[data-slot="feed-action-bar"] button[aria-label="More actions"]')).toBeNull();
  }
  expect(host.querySelector('a[href="/en/library/progress?subjectId=work"]')).not.toBeNull();
  expect(
    [...host.querySelectorAll('a')].some(
      (a) => a.textContent?.includes(m.feed_action_library()) && a.getAttribute('href')?.endsWith('?slot=collections'),
    ),
  ).toBe(true);
  expect(writes).toHaveLength(0);
  expect(reads).toHaveLength(0);
  // The installed report/copy owner receives the row address, not Home's current pathname.
  const copied: string[] = [];
  Object.defineProperty(browser.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (url: string) => {
        copied.push(url);
      },
    },
  });
  expect(button(m.report_action())).toBeNull();
  await click(button(m.report_more()));
  const menuItems = [...browser.document.querySelectorAll('[role="menuitem"]')];
  expect(menuItems.some((node) => node.textContent?.includes(m.report_action()))).toBe(true);
  await click(menuItems.find((node) => node.textContent?.includes(m.report_copy())) ?? null);
  expect(copied).toHaveLength(1);
  expect(copied[0]).toContain('/en/threads/thread/');
  expect(copied[0]).not.toBe('https://site.test/en/');
});
