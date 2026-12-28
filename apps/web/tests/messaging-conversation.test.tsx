import { expect, test } from 'bun:test';
import { act } from 'react';
import type { ChatHistoryProps } from '../src/messaging/conversation';
import { installPostReadingDom } from './post-reading-dom';

test('a lost decision response requires a status read and never replays the decision', async () => {
  const dom = installPostReadingDom();
  const { createRoot } = await import('react-dom/client');
  const { MessagingRequest, messagingRequestCopy } = await import('../src/messaging/directory');
  const copy = messagingRequestCopy();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const decisions: string[] = [];
  let reads = 0;
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label);
  try {
    await act(async () => {
      root.render(
        <MessagingRequest
          conversation={{
            id: 'private-conversation',
            membershipId: 'current-membership',
            kind: 'direct',
            title: 'Sam',
            membership: 'invited',
            ownerAccountId: null,
            updatedAt: '2026-11-30T11:00:00Z',
            unreadCount: 0,
            readThroughMessageId: null,
            canSend: false,
            canReadHistory: false,
            requestBody: 'Can we compare notes?',
          }}
          resolve={async (decision) => {
            decisions.push(decision);
            return decisions.length > 1;
          }}
          checkStatus={async () => ++reads > 1}
        />,
      );
    });
    expect(host.textContent).toContain('Can we compare notes?');
    await act(async () => button(copy.decline)!.click());
    expect(decisions).toEqual(['reject']);
    expect(reads).toBe(0);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(copy.uncertain);
    expect(host.textContent).not.toContain('Can we compare notes?');
    expect(button(copy.accept)).toBeUndefined();
    expect(button(copy.decline)).toBeUndefined();
    await act(async () => button(copy.check)!.click());
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(copy.checkFailed);
    expect(button(copy.accept)).toBeUndefined();
    expect(button(copy.decline)).toBeUndefined();
    await act(async () => button(copy.check)!.click());
    expect(reads).toBe(2);
    expect(decisions).toEqual(['reject']);
    expect(host.textContent).toContain('Can we compare notes?');
    await act(async () => button(copy.accept)!.click());
    await act(async () => button(copy.check)!.click());
    expect(decisions).toEqual(['reject', 'accept']);
    expect(button(copy.accept)).toBeUndefined();
    expect(button(copy.decline)).toBeUndefined();
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.textContent).not.toContain('current-membership');
  } finally {
    await act(async () => root.unmount());
    await dom.restore();
  }
});

test('a deep conversation directory advances, retries and refreshes without replaying its prefix', async () => {
  const dom = installPostReadingDom();
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { useMessagingWindow } = await import('../src/messaging/window');
  const cache = new QueryClient();
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const calls: (string | null)[] = [];
  let fail = false;
  function Directory() {
    const pages = useMessagingWindow(['messaging', 'visit', 'list'], async (cursor) => {
      calls.push(cursor);
      const index = Number(cursor);
      if (fail) return { kind: 'unavailable' as const };
      return { kind: 'ready' as const, data: { items: [index], next: index === 6 ? null : String(index + 1) } };
    });
    reader = pages;
    return null;
  }
  let reader: ReturnType<typeof useMessagingWindow<{ items: number[]; next: string | null }>>;
  const rows = () => reader.data.flatMap((page) => page.items);
  const settle = async (matches: () => boolean) => {
    for (let i = 0; i < 50 && !matches(); i++)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
    expect(matches()).toBe(true);
  };
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={cache}>
          <Directory />
        </QueryClientProvider>,
      ),
    );
    await settle(() => rows().length === 1);
    for (let page = 1; page <= 5; page++) {
      await act(async () => reader.more());
      await settle(() => rows().at(-1) === page);
    }
    expect(rows()).toEqual([2, 3, 4, 5]);
    fail = true;
    await act(async () => reader.more());
    await settle(() => reader.olderError);
    expect(rows()).toEqual([2, 3, 4, 5]);
    fail = false;
    await act(async () => reader.more());
    await settle(() => !reader.hasMore);
    expect(rows()).toEqual([3, 4, 5, 6]);
    calls.length = 0;
    await act(async () => {
      await reader.refresh();
    });
    expect(calls).toEqual(['3', '4', '5', '6']);
    await act(async () => reader.returns!.newer!());
    await settle(() => rows()[0] === 2);
    await act(async () => reader.returns!.latest());
    await settle(() => rows()[0] === 0);
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    await dom.restore();
  }
});

const history: ChatHistoryProps = {
  conversationId: 'thread',
  viewerAccountId: 'reader',
  locale: 'en',
  title: 'Private title',
  messages: [
    { id: 'erased', senderAccountId: null, body: null, createdAt: null },
    {
      id: 'message',
      senderAccountId: 'reader',
      body: 'Private <image> message',
      createdAt: '2026-11-30T11:00:00.000Z',
    },
  ],
  pending: [{ clientMessageId: 'attempt', body: 'Private failed attempt', status: 'failed' }],
  state: 'ready',
};

test('history find follows confirmed body offsets and retires them on redaction or replacement', async () => {
  const dom = installPostReadingDom();
  const { window } = dom;
  const previousObserver = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
  Object.defineProperty(globalThis, 'IntersectionObserver', { configurable: true, value: window.IntersectionObserver });
  const { createRoot } = await import('react-dom/client');
  const { ChatHistory } = await import('../src/messaging/conversation');
  const { m } = await import('../src/paraglide/messages.js');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const options = { locale: history.locale };
  const originalAddress = window.location.href;
  const reads: string[] = [];
  let loads = 0;
  const messages = [
    ...history.messages,
    { id: 'plan', senderAccountId: 'sam', body: '📚 [A+B] and [a+b].', createdAt: null },
  ];
  const render = (changes: Partial<ChatHistoryProps> = {}) =>
    act(async () =>
      root.render(
        <ChatHistory
          {...history}
          messages={messages}
          hasOlder
          onLoadOlder={() => loads++}
          onReadThrough={(id) => reads.push(id)}
          {...changes}
        />,
      ),
    );
  const open = async () => {
    const button = [...host.querySelectorAll('button')].find(
      (element) => element.textContent === m.rwdmfind_label({}, options),
    );
    await act(async () => button!.click());
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('');
    return input;
  };
  const type = (input: HTMLInputElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  try {
    await render();
    const input = await open();
    const plan = host.querySelector('[data-message-id="plan"]')!;
    const enter = (shiftKey = false, isComposing = false) =>
      act(async () => {
        const event = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, shiftKey });
        if (isComposing) Object.defineProperty(event, 'isComposing', { value: true });
        input.dispatchEvent(event);
      });
    const deleted = m.messaging_chat_deleted_message({}, options);
    for (const absent of ['Private failed attempt', 'sam', 'Private title', deleted]) {
      await type(input, absent);
      expect(host.textContent).toContain(m.rwdmfind_empty({}, options));
    }
    await type(input, '[a+b]');
    expect(host.textContent).toContain(m.rwdmfind_count({ count: 2 }, options));
    await enter(false, true);
    expect(host.querySelector('mark')).toBeNull();
    await enter();
    expect(plan.querySelector('mark')?.textContent).toBe('[A+B]');
    await enter(true);
    expect(plan.querySelector('mark')?.textContent).toBe('[a+b]');
    expect(document.activeElement).toBe(input);
    expect(reads).toEqual([]);
    expect(loads).toBe(0);
    expect(window.location.href).toBe(originalAddress);

    await render({ messages: messages.map((row) => (row.id === 'plan' ? { ...row, body: null } : row)) });
    expect(host.querySelector('[data-message-id="plan"]')).toBe(plan);
    expect(host.querySelector('mark')).toBeNull();
    expect(host.textContent).toContain(m.rwdmfind_empty({}, options));
    expect(host.textContent).not.toContain('[A+B]');
    await render();
    expect(host.querySelector('mark')).toBeNull();
    await render({ conversationId: 'other' });
    expect(host.querySelector('input[type="search"]')).toBeNull();
    await type(await open(), 'Private');
    await render({ conversationId: 'other', viewerAccountId: 'other-reader' });
    expect(host.querySelector('input[type="search"]')).toBeNull();
    await open();
    await render({ conversationId: 'other', viewerAccountId: 'other-reader', state: 'unavailable' });
    expect(host.querySelector('input[type="search"]')).toBeNull();
    expect(host.textContent).not.toContain(m.rwdmfind_label({}, options));
  } finally {
    await act(async () => root.unmount());
    if (previousObserver) Object.defineProperty(globalThis, 'IntersectionObserver', previousObserver);
    else Reflect.deleteProperty(globalThis, 'IntersectionObserver');
    await dom.restore();
  }
});

test('a reader retries the original attempt and reads visible history until their conversation is retired', async () => {
  const dom = installPostReadingDom();
  const { window } = dom;
  const previousObserver = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
  let intersect: ((element: Element) => void) | undefined;
  class ConversationObserver {
    constructor(callback: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
      intersect = (target) => callback([{ target, isIntersecting: true }]);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      intersect = undefined;
    }
  }
  Object.defineProperty(globalThis, 'IntersectionObserver', { configurable: true, value: ConversationObserver });
  let visibility: DocumentVisibilityState = 'hidden';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  const view = document.body.appendChild(document.createElement('div'));
  const { createRoot } = await import('react-dom/client');
  const { ChatHistory } = await import('../src/messaging/conversation');
  const root = createRoot(view);
  const retried: string[] = [];
  const read: string[] = [];
  const onRetryMessage = (id: string) => retried.push(id);
  const onReadThrough = (id: string) => read.push(id);
  async function render(state: ChatHistoryProps['state']) {
    await act(async () =>
      root.render(<ChatHistory {...history} state={state} {...{ onRetryMessage, onReadThrough }} />),
    );
  }
  try {
    await render('ready');
    expect(view.innerHTML).toContain('Private &lt;image&gt; message');
    expect(view.textContent).toContain('Private failed attempt');
    const erased = view.querySelector('[data-message-id="erased"]');
    expect(erased?.textContent).toBe('Message deleted');
    expect(erased?.querySelector('time')).toBeNull();
    const retry = [...view.querySelectorAll('button')].find((button) => button.textContent === 'Retry sending');
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    expect(retried).toEqual(['attempt']);

    const message = view.querySelector('[data-message-id="message"]');
    if (!message || !intersect) throw new Error('The history scroller did not observe the confirmed message.');
    const markVisible = intersect;
    await act(async () => {
      markVisible(message);
      await window.happyDOM.waitUntilComplete();
    });
    expect(read).toEqual([]);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(read).toEqual(['message']);

    for (const state of ['loading', 'error', 'unavailable'] as const) {
      await render(state);
      expect(view.textContent).not.toContain('Private');
      expect(view.textContent).not.toContain('Retry sending');
      expect(view.querySelector('[aria-label="Message history"]')).toBeNull();
    }
    document.dispatchEvent(new Event('visibilitychange'));
    expect(read).toEqual(['message']);
  } finally {
    await act(async () => root.unmount());
    if (previousObserver) Object.defineProperty(globalThis, 'IntersectionObserver', previousObserver);
    else Reflect.deleteProperty(globalThis, 'IntersectionObserver');
    await dom.restore();
  }
});

test('the composer reserves plain Enter for a line break and ignores composition, repeats and unavailable sends', async () => {
  const dom = installPostReadingDom();
  const { createRoot } = await import('react-dom/client');
  const { MessagingComposer } = await import('../src/messaging/conversation');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const sent: string[] = [];
  const render = (body: string, disabled = false) =>
    act(async () => {
      root.render(
        <MessagingComposer
          body={body}
          disabled={disabled}
          maxLength={10}
          onBodyChange={() => {}}
          onSend={(text) => sent.push(text)}
        />,
      );
    });
  const enter = (options: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', ...options });
    if (options.isComposing) Object.defineProperty(event, 'isComposing', { value: true });
    if (options.repeat) Object.defineProperty(event, 'repeat', { value: true });
    host.querySelector('textarea')!.dispatchEvent(event);
    return event.defaultPrevented;
  };
  try {
    await render('  first  ');
    expect(host.querySelector('output')?.textContent).toContain('9 / 10');
    expect(enter({})).toBe(false);
    expect(enter({ ctrlKey: true, isComposing: true })).toBe(false);
    enter({ metaKey: true, repeat: true });
    expect(sent).toEqual([]);
    expect(enter({ ctrlKey: true })).toBe(true);
    expect(sent).toEqual(['first']);
    expect(document.activeElement).toBe(host.querySelector('textarea'));
    await render('  ');
    enter({ metaKey: true });
    await render('blocked', true);
    enter({ ctrlKey: true });
    expect(sent).toEqual(['first']);
  } finally {
    await act(async () => root.unmount());
    await dom.restore();
  }
});
