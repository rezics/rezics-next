import { expect, mock, spyOn, test } from 'bun:test';
import { act, createElement } from 'react';
import { fromPlainText } from '@rezics/document';
import { quotationSha256, selectedQuotation, type QuotationLocation } from '../src/knowledge/quotation-location';
import { hostedBookAddressHref } from '../src/books/reader/address';
import { createPassageReopen } from '../src/books/reader/passage-reopen';
import { createCheckpointPosition } from '../src/books/reader/checkpoint-position';
import type { DevicePassageBookmark } from '../src/books/reader/device-passage-bookmarks';
import type { BookChapterPage } from '../src/books/reader/source';
import { installPostReadingDom } from './post-reading-dom';

const quotation = 'The ferry returned.';
const firstPrefix = 'At dawn: ';
const secondPrefix = 'By dusk: ';
const edition = { id: 'book', releaseRevisionId: 'retained-release', structureRevisionId: 'retained-structure' };
const selection = {
  occurrenceId: 'chapter-occurrence',
  bodyLanguage: 'en',
  body: { postId: 'chapter-post', revisionId: 'retained-body', sha256: 'a'.repeat(64) },
};

function chapter(
  address: BookChapterPage['address'] = { kind: 'chapter', publication: edition, selection },
): BookChapterPage {
  return {
    kind: 'chapter',
    address,
    publicationTitle: 'The ferry',
    currentStructureRevisionId: 'current-structure',
    currentReleaseRevisionId: 'current-release',
    ancestors: [],
    title: 'Crossing',
    language: 'en',
    direction: 'ltr',
    body: { document: fromPlainText(quotation) },
    contents: {
      kind: 'contents',
      publication: address.publication,
      selection: address.selection,
      parentOccurrenceId: null,
      cursor: null,
    },
    previous: { state: 'end' },
    next: { state: 'end' },
  };
}

async function storedQuotation({ blockId, offset }: QuotationLocation): Promise<DevicePassageBookmark> {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Evening crossing',
    address: {
      catalogueId: edition.id,
      publicationRevisionId: edition.releaseRevisionId,
      occurrenceId: selection.occurrenceId,
      bodyLanguage: selection.bodyLanguage,
      targetPostId: selection.body.postId,
      targetRevisionId: selection.body.revisionId,
      targetSha256: selection.body.sha256,
      documentPosition: { blockId, offset: 0 },
      quotation: { offset, length: quotation.length, sha256: await quotationSha256(quotation) },
    },
  };
}

function mountQuotedPassages() {
  const dom = installPostReadingDom();
  const { window } = dom;
  const previousNodeFilter = Object.getOwnPropertyDescriptor(globalThis, 'NodeFilter');
  Object.defineProperty(globalThis, 'NodeFilter', { configurable: true, writable: true, value: window.NodeFilter });
  const bounds = new window.DOMRect(0, 32, 200, 24);
  const previousRangeBoxes = Object.getOwnPropertyDescriptor(window.Range.prototype, 'getClientRects');
  // Happy DOM has no layout. The supplied elements are mounted and rendered.
  Object.defineProperty(window.Range.prototype, 'getClientRects', { configurable: true, value: () => [bounds] });
  window.scrollBy = () => {};

  const article = document.body.appendChild(document.createElement('article'));
  article.innerHTML = [
    `<p data-block-id="first">${firstPrefix}${quotation}</p>`,
    `<p data-block-id="second">${secondPrefix}The <strong>ferry</strong> returned.</p>`,
  ].join('');
  function layout() {
    for (const element of article.querySelectorAll<HTMLElement>('*')) {
      if (Object.hasOwn(element, 'getClientRects')) continue;
      element.style.visibility = 'visible';
      Object.defineProperties(element, {
        getClientRects: { value: () => [bounds] },
        getBoundingClientRect: { value: () => bounds },
      });
    }
  }
  layout();
  const position = createCheckpointPosition(chapter(), { current: article }, () => true);
  const disconnect = position.connect();
  return {
    article,
    layout,
    position,
    async restore() {
      disconnect();
      if (previousRangeBoxes) Object.defineProperty(window.Range.prototype, 'getClientRects', previousRangeBoxes);
      else Reflect.deleteProperty(window.Range.prototype, 'getClientRects');
      if (previousNodeFilter) Object.defineProperty(globalThis, 'NodeFilter', previousNodeFilter);
      else Reflect.deleteProperty(globalThis, 'NodeFilter');
      await dom.restore();
    },
  };
}

test('a conditional chapter quotes the chosen alternative without reopening a hidden or identical passage', async () => {
  const fixture = mountQuotedPassages();
  const { freePassage } = await import('../src/narrata/free-passage');
  const { createRoot } = await import('react-dom/client');
  const block = document.createElement('div');
  block.dataset.blockId = 'quay';
  fixture.article.replaceChildren(block);
  const root = createRoot(block);
  try {
    await act(async () =>
      root.render(
        freePassage(
          {
            inline: false,
            context: 'standalone',
            id: 'quay',
            version: '1',
            definition: 'narrata-variant',
            fallback: quotation,
            payload: {
              variantId: 'variant:' + '1'.repeat(32),
              alternatives: [
                {
                  id: 'alternative:' + 'a'.repeat(32),
                  text: secondPrefix + quotation,
                  when: [{ key: 'light', op: 'eq', value: 1 }],
                },
              ],
            },
          },
          'en',
        ),
      ),
    );
    fixture.layout();
    expect(fixture.position.findQuotation(quotation)).toEqual({
      state: 'matches',
      matches: [{ blockId: 'quay', offset: 0, before: '', after: '' }],
    });
    const details = block.querySelector('details')!;
    async function disclose(open: boolean) {
      await act(async () => {
        details.open = open;
        details.dispatchEvent(new Event('toggle'));
      });
      fixture.layout();
    }
    await disclose(true);
    const matches = fixture.position.findQuotation(quotation);
    if (matches.state !== 'matches') throw new Error('Expected two visible passages');
    expect(matches.matches).toHaveLength(2);
    const chosen = matches.matches[1]!;
    expect(chosen).toMatchObject({ blockId: 'quay', before: secondPrefix });
    const saved = (await storedQuotation(chosen)).address.quotation!;
    const reopen = () => fixture.position.revealQuotation(chosen.blockId, saved, null);
    expect((await reopen()).state).toBe('opened');
    expect(details.contains(window.getSelection()?.anchorNode ?? null)).toBe(true);
    expect(selectedQuotation(fixture.article)).toBe(quotation);
    await disclose(false);
    expect((await reopen()).state).toBe('unavailable');
    const summary = details.querySelector('summary')!;
    const offer = async () => {
      await act(async () => {
        expect((await fixture.position.revealQuotation(chosen.blockId, saved, null, true)).state).toBe('offered');
      });
      expect(document.activeElement).toBe(summary);
      expect(summary.textContent).toContain('my quotation');
      expect(details.open).toBe(false);
      expect(details.querySelector('ol')).toBeNull();
    };
    await offer();
    await act(async () => summary.blur());
    expect(summary.textContent).not.toContain('my quotation');
    await offer();
    // Give the newly visible paragraphs their layout before the reader checks the exact range.
    let follow: FrameRequestCallback | undefined;
    const frame = spyOn(window, 'requestAnimationFrame').mockImplementationOnce((callback: FrameRequestCallback) => {
      follow = callback;
      return 1;
    });
    try {
      await disclose(true);
      expect(follow).toBeDefined();
      const confirmed = Promise.withResolvers<void>();
      block.addEventListener('focus', () => confirmed.resolve(), { once: true });
      await act(async () => {
        follow!(performance.now());
        await confirmed.promise;
      });
    } finally {
      frame.mockRestore();
    }
    expect(details.contains(window.getSelection()?.anchorNode ?? null)).toBe(true);
    expect(selectedQuotation(fixture.article)).toBe(quotation);
  } finally {
    await act(async () => root.unmount());
    await fixture.restore();
  }
});

test('a repeated quotation reopens only the selected second block and exact text range', async () => {
  const fixture = mountQuotedPassages();
  try {
    const matches = fixture.position.findQuotation(quotation);
    expect(matches).toEqual({
      state: 'matches',
      matches: [
        { blockId: 'first', offset: firstPrefix.length, before: firstPrefix, after: '' },
        { blockId: 'second', offset: secondPrefix.length, before: secondPrefix, after: '' },
      ],
    });
    if (matches.state !== 'matches') throw new Error('Expected both exact quotation candidates');
    const { blockId, offset } = matches.matches[1]!;
    const stored = await storedQuotation({ blockId, offset });
    const second = fixture.article.querySelector<HTMLElement>('[data-block-id="second"]')!;
    expect(await fixture.position.revealQuotation(blockId, stored.address.quotation!, null)).toEqual({
      state: 'opened',
      selector: stored.address.quotation,
    });
    const selected = window.getSelection();
    const range = selected?.getRangeAt(0);
    expect(range?.startContainer).toBe(second.firstChild);
    expect(range?.startOffset).toBe(secondPrefix.length);
    expect(range?.endContainer).toBe(second.lastChild);
    expect(range?.endOffset).toBe(' returned.'.length);
    expect(selected?.toString()).toBe(quotation);
    expect(selected?.anchorNode).toBe(second.firstChild);
  } finally {
    await fixture.restore();
  }
});

test('previewing a quotation selects its exact occurrence without writing a device bookmark', async () => {
  const fixture = mountQuotedPassages();
  const { createRoot } = await import('react-dom/client');
  const { DevicePassageBookmarks } = await import('../src/books/reader/device-passage-bookmarks-panel');
  const { ReadingBookmarks } = await import('../src/books/reader/reading-bookmarks');
  const { passageBookmarkChapterOf } = await import('../src/books/reader/passage-bookmarks');
  const { m } = await import('../src/paraglide/messages.js');
  const host = document.body.appendChild(document.createElement('aside'));
  const root = createRoot(host);
  const page = chapter();
  const locale = 'en';
  const buttons = (label: string) =>
    [...host.querySelectorAll('button')].filter((button) => button.textContent === label);
  const priorStorage = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const openStorage = mock(() => {
    throw new Error('Device storage is unavailable');
  });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open: openStorage } });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(quotation));
  const pendingDigest = spyOn(crypto.subtle, 'digest').mockResolvedValueOnce(digest);
  try {
    await act(async () =>
      root.render(
        createElement(ReadingBookmarks, {
          groupName: 'reading',
          locale,
          checkpoint: null,
          beforeOpen: fixture.position.beforeTools,
          bookmarks: createElement(DevicePassageBookmarks, {
            chapter: passageBookmarkChapterOf(page)!,
            page,
            viewer: 'reader',
            locale,
            isCurrent: () => true,
            position: fixture.position,
            reopen: () => {},
          }),
        }),
      ),
    );
    const details = host.querySelector('details')!;
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
    expect(openStorage).toHaveBeenCalled();
    await act(async () => buttons(m.book_reader_bookmarks_add_here({}, { locale }))[0]!.click());
    const [nameInput, quoteInput] = [...host.querySelectorAll('input')];
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
      setValue.call(nameInput, 'Evening crossing');
      nameInput!.dispatchEvent(new Event('input', { bubbles: true }));
      setValue.call(quoteInput, quotation);
      quoteInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => buttons(m.book_reader_quotation_find({}, { locale }))[0]!.click());
    const previews = buttons(m.book_reader_quotation_preview({}, { locale }));
    expect(previews).toHaveLength(2);
    const beforePreview = openStorage.mock.calls.length;
    await act(async () => previews[1]!.click());
    const second = fixture.article.querySelector('[data-block-id="second"]')!;
    const selected = window.getSelection();
    const range = selected?.getRangeAt(0);
    expect(selected?.toString()).toBe(quotation);
    expect(range?.startContainer).toBe(second.firstChild);
    expect(range?.startOffset).toBe(secondPrefix.length);
    expect(range?.endContainer).toBe(second.lastChild);
    expect(details.open).toBe(true);
    expect(openStorage).toHaveBeenCalledTimes(beforePreview);
  } finally {
    await act(async () => root.unmount());
    pendingDigest.mockRestore();
    if (priorStorage) Object.defineProperty(globalThis, 'indexedDB', priorStorage);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
    await fixture.restore();
  }
});

test('a moved quotation cannot replace its retained block or offset', async () => {
  const fixture = mountQuotedPassages();
  try {
    const { address } = await storedQuotation({ blockId: 'second', offset: secondPrefix.length });
    const second = fixture.article.querySelector<HTMLElement>('[data-block-id="second"]')!;
    second.prepend('Later. ');
    expect(fixture.position.findQuotation(quotation)).toMatchObject({
      state: 'matches',
      matches: [
        { blockId: 'first', offset: firstPrefix.length },
        { blockId: 'second', offset: 'Later. '.length + secondPrefix.length },
      ],
    });
    expect((await fixture.position.revealQuotation('second', address.quotation!, null)).state).toBe('unavailable');
    second.remove();
    expect((await fixture.position.revealQuotation('second', address.quotation!, null)).state).toBe('unavailable');
    expect(window.getSelection()?.toString()).toBe('');
  } finally {
    await fixture.restore();
  }
});

test('reader input retires the pending quotation verification without moving focus or selection', async () => {
  const fixture = mountQuotedPassages();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(quotation));
  const { promise, resolve } = Promise.withResolvers<ArrayBuffer>();
  const pendingDigest = spyOn(crypto.subtle, 'digest').mockImplementationOnce(() => promise);
  try {
    const another = document.body.appendChild(document.createElement('button'));
    another.focus();
    const opening = fixture.position.revealQuotation(
      'second',
      { offset: secondPrefix.length, length: quotation.length, text: quotation },
      null,
    );
    expect(pendingDigest).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('wheel'));
    resolve(digest);
    expect(await opening).toEqual({ state: 'retired' });
    expect(document.activeElement).toBe(another);
    expect(window.getSelection()?.toString()).toBe('');
  } finally {
    pendingDigest.mockRestore();
    await fixture.restore();
  }
});

test('the route consumes a quotation selector only for its original viewer, occurrence and body revision', async () => {
  const original = chapter();
  const revised = chapter({
    ...original.address,
    selection: { ...selection, body: { ...selection.body, revisionId: 'new-body', sha256: 'b'.repeat(64) } },
  });
  const repeated = chapter({
    ...original.address,
    selection: { ...selection, occurrenceId: 'another-occurrence' },
  });
  const later = chapter({
    ...original.address,
    publication: { ...edition, releaseRevisionId: 'current-release' },
  });
  const { address } = await storedQuotation({ blockId: 'second', offset: secondPrefix.length });
  const href = hostedBookAddressHref(original.address, 'en', null);
  const navigation = createPassageReopen();
  navigation.stage('first-viewer', address, href);
  expect(navigation.take('other-viewer', original)).toBeUndefined();
  expect(navigation.take('first-viewer', original)).toBeUndefined();

  navigation.stage('first-viewer', address, href);
  navigation.observe(href);
  expect(navigation.take('first-viewer', revised)).toBeUndefined();
  expect(navigation.take('first-viewer', repeated)).toBeUndefined();
  expect(navigation.take('first-viewer', later)).toBeUndefined();
  expect(navigation.take('first-viewer', original)).toEqual(address);
  expect(navigation.take('first-viewer', original)).toBeUndefined();
  expect(href).not.toContain(address.quotation!.sha256);
  expect(href).not.toContain(encodeURIComponent(quotation));
  expect(JSON.stringify(address)).not.toContain(quotation);
});
