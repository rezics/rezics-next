import { expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { act } from 'react';
import { hostedBookHref } from '../src/books/reader/address';

test('the reader restores the exact native download and lets a removal supersede a pending device read', async () => {
  const require = createRequire(import.meta.url);
  const { Window } = await import(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));
  const browser = new Window({ url: 'https://reader.test/en' });
  const id = (index: number) => `01800000-0000-7000-8000-${String(index).padStart(12, '0')}`;
  const address = {
    view: 'chapter' as const,
    release: id(2),
    occurrence: id(3),
    bodyPost: id(4),
    bodyRevision: id(5),
    bodySha256: 'a'.repeat(64),
    bodyLanguage: 'en',
  };
  const href = hostedBookHref(id(1), 'en', address);
  const other = hostedBookHref(id(1), 'en', { ...address, bodyLanguage: 'fr' });
  const entry = (href: string) => ({ href, publicationTitle: 'Headland', chapterTitle: 'First boat' });
  const stored = { chapters: [entry(href)] };
  let list: Promise<unknown> = Promise.resolve(stored);
  let offerStatus = 404;
  const fetch = mock(async () => new Response(null, { status: offerStatus }));
  const storeExactChapter = mock(async () => {});
  Object.defineProperty(browser, 'Capacitor', {
    value: {
      isNativePlatform: () => true,
      Plugins: {
        RezicsOfflineBook: {
          readExactChapter: async () => ({ state: 'online' }),
          listExactChapters: () => list,
          storeExactChapter,
        },
      },
    },
  });
  const globals = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    fetch,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  const { createRoot } = await import('react-dom/client');
  const { NativeBookDownload, notifyOfflineBookChange } = await import('../src/books/reader/native-offline');
  const host = browser.document.createElement('div');
  browser.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  try {
    await act(async () => root.render(<NativeBookDownload key="stored" href={href} locale="en" />));
    expect(host.textContent).toContain('Chapter downloaded on this device.');
    expect(host.querySelector('button')).toBeNull();

    offerStatus = 204;
    await act(async () => root.render(<NativeBookDownload key={other} href={other} locale="en" />));
    expect(host.querySelector('button')?.textContent).toBe('Download chapter');

    const pending = Promise.withResolvers<unknown>();
    list = pending.promise;
    await act(async () => root.render(<NativeBookDownload key="pending" href={href} locale="en" />));
    expect(host.textContent).toBe('');
    await act(async () => notifyOfflineBookChange({ kind: 'removed', href }));
    await act(async () => pending.resolve(stored));
    expect(host.querySelector('button')?.textContent).toBe('Download chapter');
    expect(host.textContent).not.toContain('Chapter downloaded on this device.');
    expect(storeExactChapter).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    await browser.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
