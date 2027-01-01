import { installDomGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { hostedBookHref } from '../src/books/reader/address';

test('the reader restores interrupted downloads from exact device inventory and respects later removals', async () => {
  const { Window } = await import('happy-dom');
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
  const restoreDomGlobals = installDomGlobals({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    fetch,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const { createRoot } = await import('react-dom/client');
  const { notifyOfflineBookChange } = await import('../src/books/reader/download-host');
  const { NativeBookDownload } = await import('../src/books/reader/native-book-download');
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

    list = Promise.resolve({ chapters: [entry(other)] });
    const listExactChapters = mock(() => list);
    const downloadExactChapter = mock(async () => {
      throw new Error('Lost the reply after dispatch');
    });
    Object.defineProperty(browser, 'RezicsDesktopOfflineBook', {
      value: { readExactChapter: async () => ({ state: 'online' }), listExactChapters, downloadExactChapter },
    });
    await act(async () => root.render(<NativeBookDownload key="desktop" href={href} locale="en" />));
    list = Promise.resolve(stored);
    await act(async () => host.querySelector('button')?.click());
    expect(host.textContent).toContain('Chapter downloaded on this device.');
    expect(downloadExactChapter).toHaveBeenCalledTimes(1);
    expect(listExactChapters).toHaveBeenCalledTimes(2);

    await act(async () => notifyOfflineBookChange({ kind: 'removed', href }));
    const recovery = Promise.withResolvers<unknown>();
    list = recovery.promise;
    await act(async () => host.querySelector('button')?.click());
    expect(listExactChapters).toHaveBeenCalledTimes(3);
    await act(async () => notifyOfflineBookChange({ kind: 'removed', href }));
    await act(async () => recovery.resolve(stored));
    expect(host.querySelector('button')?.textContent).toBe('Download chapter');
    expect(downloadExactChapter).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    await browser.close();
    restoreDomGlobals();
  }
});
