import { expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import type { ReplyParentResult } from '../src/threads/reply-parent-read';

test('retrying the off-page reply parent retains the selected disclosure keyboard position', async () => {
  const window = new Window({ url: 'https://site.test/en/thread' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  let unmount = () => {};
  try {
    const { createRoot } = await import('react-dom/client');
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup({ document: window.document as unknown as Document });
    const { ReplyContext, ReplyParentReader } = await import('../src/threads/reply-context');
    const { m } = await import('../src/paraglide/messages.js');
    const reads: ReturnType<typeof Promise.withResolvers<ReplyParentResult>>[] = [];
    const reader = new ReplyParentReader('thread', () => {
      const read = Promise.withResolvers<ReplyParentResult>();
      reads.push(read);
      return read.promise;
    });
    const host = window.document.createElement('main') as unknown as HTMLElement;
    window.document.body.append(host);
    const root = createRoot(host);
    unmount = () => root.unmount();
    await act(async () =>
      root.render(
        <>
          <ReplyContext parentId="parent" parents={new Map()} reader={reader} />
          <button type="button">Other comment action</button>
        </>,
      ),
    );
    const toggle = host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    const other = [...host.querySelectorAll('button')].at(-1)!;
    const retry = () =>
      [...host.querySelectorAll('button')].find((button) => button.textContent === m.exact_revision_retry())!;

    expect(reads).toHaveLength(0);
    await act(async () => toggle.click());
    expect(reads).toHaveLength(1);
    await act(async () => reads[0]!.resolve({ state: 'unavailable' }));

    const firstRetry = retry();
    await act(async () => {
      firstRetry.focus();
      await user.keyboard('{Enter}');
    });
    expect(window.document.activeElement === toggle).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.thread_reply_parent_loading());
    expect(reads).toHaveLength(2);

    // An asynchronous completion must not reclaim focus from another comment action.
    other.focus();
    await act(async () => reads[1]!.resolve({ state: 'unavailable' }));
    expect(window.document.activeElement === other).toBe(true);
    expect(retry()).toBeDefined();
    expect(reads).toHaveLength(2);
  } finally {
    await act(async () => unmount());
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});
