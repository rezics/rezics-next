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
    expect(erased?.textContent).toContain('Message deleted');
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
