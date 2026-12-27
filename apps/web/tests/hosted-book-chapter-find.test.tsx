import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';

async function waitFor<T>(read: () => T | null | undefined): Promise<T> {
  const deadline = performance.now() + 1_000;
  for (;;) {
    const result = read();
    if (result != null) return result;
    if (performance.now() >= deadline) throw new Error('Chapter search did not reach its expected mounted state');
    await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 5)));
  }
}

test('mounted chapter find jumps by keyboard, follows spoiler disclosure and retires on chapter change', async () => {
  const dom = installPostReadingDom();
  const { window } = dom;
  const actualStart = await import('@tanstack/react-start');
  const actualServer = await import('@tanstack/react-start/server');
  mock.module('@tanstack/react-start', () => ({ ...actualStart, ...start }));
  mock.module('@tanstack/react-start/server', () => ({ ...actualServer, ...start }));
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { HostedBookReader } = await import('../src/books/reader/hosted-book-reader');
  const { createIllustrativeHostedBook } = await import('../src/books/reader/illustrative-source');
  const { m } = await import('../src/paraglide/messages.js');
  const book = createIllustrativeHostedBook('nested', true);
  const read = mock(book.source.read);
  const source = { ...book.source, read };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const options = { locale: 'en' } as const;
  const label = m.reader_find_open({}, options);
  const status = () => host.querySelector('[role="search"] [role="status"]')?.textContent;
  const opener = () => [...host.querySelectorAll('button')].find((button) => button.textContent === label);
  const active = () => host.querySelector('[data-chapter-find-current]');
  const render = (address: Parameters<typeof HostedBookReader>[0]['address']) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <HostedBookReader
            address={address}
            source={source}
            readingIdentity={source}
            credentialMode="anonymous"
            locale="en"
          />
        </QueryClientProvider>,
      ),
    );
  const scrolls: Element[] = [];
  window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolls.push(this);
  };
  const originalAddress = window.location.href;
  try {
    await render(await book.chapter());
    const launch = await waitFor(opener);
    const tools = host.querySelector<HTMLDetailsElement>('[data-slot="chapter-tools"]')!;
    await act(async () => tools.querySelector('summary')!.click());
    const readCount = read.mock.calls.length;
    await act(async () => launch.click());
    let input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(document.activeElement).toBe(input);

    const type = (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    const key = (value: string, shiftKey = false) =>
      act(async () => {
        input.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, shiftKey, bubbles: true }));
      });

    await type('the lamp was already burning');
    expect(status()).toBe(m.reader_find_empty({}, options));
    await act(async () => host.querySelector<HTMLElement>('article button.document-spoiler')!.click());
    const one = m.reader_find_count({ count: 1 }, options);
    await waitFor(() => (status() === one ? one : null));

    // The second occurrence is inside the same paragraph. A block count cannot identify the answer.
    await type('recorded');
    const contexts = host.querySelectorAll<HTMLButtonElement>('[role="search"] li button');
    expect(contexts).toHaveLength(2);
    expect(contexts[0]!.textContent).toContain('recorded observations');
    expect(contexts[1]!.textContent).toContain('recorded questions');
    await act(async () => contexts[1]!.click());
    expect(status()).toBe(m.reader_find_position({ position: 2, count: 2 }, options));
    await type('unmatched correction');
    expect(status()).toBe(m.reader_find_empty({}, options));
    expect(active()).toBeNull();
    const back = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.reader_find_return({}, options),
    );
    await act(async () => back!.click());
    expect(tools.open).toBe(false);
    expect(document.activeElement).toBe(tools.querySelector('summary'));
    expect(read).toHaveBeenCalledTimes(readCount);
    await act(async () => tools.querySelector('summary')!.click());
    await act(async () => launch.click());
    input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(input.value).toBe('');

    await type('SHUTTER');
    expect(status()).toBe(m.reader_find_count({ count: 4 }, options));
    input.focus();
    await key('Enter');
    expect(status()).toBe(m.reader_find_position({ position: 1, count: 4 }, options));
    const first = active();
    expect(first?.textContent).toContain('opened the eastern shutters');
    await key('Enter');
    const second = active();
    expect(second).not.toBe(first);
    expect(second?.textContent).toContain('Above it, the dome turned');
    await key('Enter', true);
    expect(active()).toBe(first);
    expect(scrolls.slice(-3)).toEqual([first, second, first]);
    expect(document.activeElement).toBe(input);
    expect(window.location.href).toBe(originalAddress);
    expect(read).toHaveBeenCalledTimes(readCount);

    await act(async () => tools.querySelector('summary')!.click());
    await waitFor(() => (active() === null ? true : null));
    await act(async () => tools.querySelector('summary')!.click());
    await waitFor(active);
    expect(input.value).toBe('SHUTTER');
    input.focus();
    await key('Escape');
    expect(host.querySelector('[role="search"]')).toBeNull();
    expect(host.querySelector('article .document-spoiler-revealed')?.textContent).toBe('the lamp was already burning');
    expect(active()).toBeNull();
    expect(document.activeElement).toBe(launch);
    await act(async () => launch.click());
    expect(host.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');
    await render(await book.nightChapter());
    const replacementLaunch = await waitFor(opener);
    expect(replacementLaunch).not.toBe(launch);
    expect(host.querySelector('[role="search"]')).toBeNull();
    expect(active()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    client.clear();
    mock.module('@tanstack/react-start', () => actualStart);
    mock.module('@tanstack/react-start/server', () => actualServer);
    mock.restore();
    await dom.restore();
  }
});
