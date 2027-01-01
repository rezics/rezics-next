import { installReactGlobals } from './support/dom-globals.ts';
import { expect, mock, spyOn, test } from 'bun:test';
import { act, StrictMode } from 'react';
import type { EditableCollectionPage } from '../src/library/collections/reader/collection-load';
import type { CollectionPublicContext } from '../src/library/collections/reader/collection-public-document';
import type {
  CollectionExportCapture,
  CollectionExportFormat,
} from '../src/library/collections/reader/collection-export-request';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test('a replacement public Collection export stays usable while retired clipboard writes settle', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://rezics.com/en/collections/public-list' });
  const writes: { text: string; work: ReturnType<typeof deferred> }[] = [];
  const writeText = mock((text: string) => {
    const work = deferred();
    writes.push({ text, work });
    return work.promise;
  });
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } });
  const restoreDomGlobals = installReactGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const { CollectionExport } = await import('../src/library/collections/reader/collection-export');
  const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
  const { m } = await import('../src/paraglide/messages.js');
  const previousLocale = getLocale();
  setLocale('en', { reload: false });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const pageA: EditableCollectionPage = {
    id: 'public-list',
    title: 'A public reading list',
    description: null,
    curator: null,
    memberCount: 1,
    updatedAt: '2026-11-02T00:00:00Z',
    following: null,
    revision: 1,
    provenance: {
      mode: 'anonymous',
      viewerId: null,
      request: JSON.stringify(['page', 'public-list', null, false, [], null]),
    },
    visibility: null,
    disclosedVisibility: 'public',
    memberState: 'ready',
    publicExport: true,
    firstPage: true,
    next: null,
    members: [
      {
        id: 'occurrence-a',
        note: 'Curator note',
        addedAt: '',
        subject: { id: 'subject-a', label: 'Book A', type: 'schema:Book', types: ['schema:Book'], cover: null },
      },
    ],
  };
  const pageB: EditableCollectionPage = {
    ...pageA,
    members: pageA.members.map((member) => ({
      ...member,
      subject: { ...member.subject!, id: 'subject-b', label: 'Book B' },
    })),
  };
  let page = pageA;
  let publicPage: EditableCollectionPage | undefined;
  let context: CollectionPublicContext = { origin: 'https://rezics.com', locale: 'en' };
  let laterPage = false;
  let preparation: ReturnType<typeof deferred> | null = null;
  let nativeUnavailable = false;
  // The response owns the bytes. The mounted control may only deliver or retry that response.
  const preparedFile = () => ({
    filename: `prepared-${page.id}.jsonld`,
    mediaType: 'application/ld+json',
    text:
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: page.members.map((entry) => ({
          url: `${context.origin}/${context.locale}/subjects/${entry.subject!.id}`,
        })),
      }) + '\n',
  });
  const request = mock(
    async (capture: CollectionExportCapture, _context: CollectionPublicContext, format: CollectionExportFormat) => {
      const file =
        format === 'markdown'
          ? { filename: 'checklist.md', mediaType: 'text/markdown', text: `- [ ] ${capture.population[0]!.target.id}` }
          : preparedFile();
      if (preparation) await preparation.promise;
      return nativeUnavailable ? { state: 'unavailable' as const } : { state: 'complete' as const, file };
    },
  );
  const render = async (visible = true) => {
    await act(async () => {
      root.render(
        <StrictMode>
          {visible ? (
            <CollectionExport
              page={page}
              {...(publicPage ? { publicPage } : {})}
              context={context}
              laterPage={laterPage}
              request={request}
            />
          ) : null}
        </StrictMode>,
      );
    });
  };
  const button = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find((control) => control.textContent === name)!;
  const copy = () => button(m.library_collection_export_copy({}, localeOptions()));
  const download = () => button(m.library_collection_export_download({}, localeOptions()));
  const localeOptions = () => ({ locale: context.locale });
  const status = () => host.querySelector('[role="status"]')!.textContent;
  const expectReady = (message = '') => {
    expect(copy().disabled).toBe(false);
    expect(download().disabled).toBe(false);
    expect(status()).toBe(message);
  };
  const expectPending = () => {
    expect(copy().disabled).toBe(true);
    expect(download().disabled).toBe(true);
    expect(status()).toBe('');
  };
  const copyCurrent = async () => {
    const count = writes.length;
    const expected = preparedFile().text;
    await act(async () => {
      copy().click();
      copy().click();
      download().click();
    });
    expect(writes).toHaveLength(count + 1);
    expect(writes[count]!.text).toBe(expected);
    expectPending();
    return writes[count]!.work;
  };
  const blobs: Blob[] = [];
  const filenames: string[] = [];
  const createUrl = spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return `blob:collection-export-${blobs.length}`;
  });
  const revokeUrl = spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const anchorClick = spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    filenames.push(this.download);
  });
  const fetch = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Export must stay local'));
  const downloadCurrent = async () => {
    const count = blobs.length;
    const expected = preparedFile();
    await act(async () => download().click());
    expect(blobs).toHaveLength(count + 1);
    expect(await blobs[count]!.text()).toBe(expected.text);
    expect(blobs[count]!.type).toBe(expected.mediaType);
    expect(filenames[count]).toBe(expected.filename);
    expectReady(m.library_collection_export_downloaded({}, localeOptions()));
  };

  try {
    await render();
    preparation = deferred();
    await act(async () => download().click());
    expectPending();
    const cancel = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.library_collection_cancel({}, localeOptions()),
    )!;
    await act(async () => cancel.click());
    expectReady();
    await act(async () => preparation!.resolve());
    expect(blobs).toHaveLength(0);
    preparation = null;
    const a = await copyCurrent();
    expect(blobs).toHaveLength(0);
    context = { ...context };
    await render();
    expectPending();
    await act(async () => copy().click());
    expect(writes).toHaveLength(1);

    page = pageB;
    await render();
    expectReady();
    await downloadCurrent();
    const b = await copyCurrent();
    await act(async () => a.reject(new Error('Old clipboard denied')));
    expectPending();
    await act(async () => copy().click());
    expect(writes).toHaveLength(2);
    await act(async () => b.resolve());
    expectReady(m.library_collection_export_copied({}, localeOptions()));

    const oldOrigin = await copyCurrent();
    context = { ...context, origin: 'https://library.example' };
    await render();
    expectReady();
    await downloadCurrent();
    await act(async () => oldOrigin.resolve());
    expectReady(m.library_collection_export_downloaded({}, localeOptions()));

    const oldLocale = await copyCurrent();
    context = { ...context, locale: 'ja' };
    await render();
    expectReady();
    const localized = await copyCurrent();
    await act(async () => oldLocale.resolve());
    expectPending();
    await act(async () => localized.reject(new Error('Current clipboard denied')));
    expectReady(m.library_collection_export_delivery_failed({}, localeOptions()));

    laterPage = true;
    await render();
    expect(host.innerHTML).toBe('');
    laterPage = false;
    await render();
    expectReady();

    const unavailable = await copyCurrent();
    // Retire availability without replacing the observed page object.
    pageB.publicExport = false;
    await render();
    expect(host.innerHTML).toBe('');
    pageB.publicExport = true;
    await render();
    expectReady();
    await act(async () => unavailable.reject(new Error('Retired clipboard denied')));
    expectReady();
    await downloadCurrent();

    const unmounted = await copyCurrent();
    await render(false);
    expect(host.innerHTML).toBe('');
    await render();
    expectReady();
    const remounted = await copyCurrent();
    await act(async () => unmounted.resolve());
    expectPending();
    await act(async () => remounted.resolve());
    expectReady(m.library_collection_export_copied({}, localeOptions()));
    const cancelDelivery = async () => {
      await act(async () => button(m.library_collection_cancel({}, localeOptions())).click());
      expectReady();
      expect(button(m.library_collection_cancel({}, localeOptions()))).toBeUndefined();
    };
    await cancelDelivery();
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: undefined });
    const requests = request.mock.calls.length;
    await act(async () => copy().click());
    expectReady(m.library_collection_export_delivery_failed({}, localeOptions()));
    expect(request).toHaveBeenCalledTimes(requests + 1);
    await downloadCurrent();
    expect(request).toHaveBeenCalledTimes(requests + 1);
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } });
    const retry = await copyCurrent();
    expect(request).toHaveBeenCalledTimes(requests + 1);
    await act(async () => retry.reject(new Error('Clipboard denied again')));
    expectReady(m.library_collection_export_delivery_failed({}, localeOptions()));
    const successfulRetry = await copyCurrent();
    await act(async () => successfulRetry.resolve());
    expectReady(m.library_collection_export_copied({}, localeOptions()));
    expect(request).toHaveBeenCalledTimes(requests + 1);

    const cancelledWrite = await copyCurrent();
    await cancelDelivery();
    await act(async () => cancelledWrite.resolve());
    expectReady();
    await downloadCurrent();
    expect(request).toHaveBeenCalledTimes(requests + 2);
    page = { ...page, provenance: { mode: 'session', viewerId: 'new-reader', request: 'new-authority' } };
    await render();
    expectReady();
    await downloadCurrent();
    expect(request).toHaveBeenCalledTimes(requests + 3);
    await cancelDelivery();
    nativeUnavailable = true;
    await act(async () => copy().click());
    expectReady(m.library_collection_export_unavailable({}, localeOptions()));
    await act(async () => download().click());
    expectReady(m.library_collection_export_unavailable({}, localeOptions()));
    expect(request).toHaveBeenCalledTimes(requests + 5);

    nativeUnavailable = false;
    page = { ...page, publicExport: false };
    publicPage = pageA;
    await render();
    expect(copy()).toBeUndefined();
    expect(download()).toBeUndefined();
    expect(host.textContent).not.toContain(m.library_collection_export_note({}, localeOptions()));
    expect(host.textContent).toContain(m.library_collection_export_markdown_note({}, localeOptions()));
    const markdown = () => button(m.library_collection_export_markdown_copy({}, localeOptions()));
    await act(async () => markdown().click());
    const sent = request.mock.calls.at(-1)!;
    expect(sent[0].provenance.mode).toBe('anonymous');
    expect(sent[0].population.map(({ target }) => target.id)).toEqual(['subject-a']);
    expect(sent[2]).toBe('markdown');
    expect(writes.at(-1)!.text).toBe('- [ ] subject-a');
    await act(async () => writes.at(-1)!.work.reject(new Error('Clipboard denied')));
    expect(status()).toBe(m.library_collection_export_markdown_failed({}, localeOptions()));
    await act(async () => button(m.notes_export_download({}, localeOptions()) + ' Markdown').click());
    expect(blobs.at(-1)!.type).toBe('text/markdown');
    expect(await blobs.at(-1)!.text()).toBe(writes.at(-1)!.text);
    expect(filenames.at(-1)).toBe('checklist.md');
    expect(status()).toBe(m.noterescue_requested({}, localeOptions()));
    await act(async () => markdown().click());
    expect(request).toHaveBeenCalledTimes(requests + 6);
    await act(async () => writes.at(-1)!.work.resolve());
    expect(status()).toBe(m.library_collection_export_markdown_copied({}, localeOptions()));
    expect(fetch).not.toHaveBeenCalled();

    const builtin = {
      id: 'everything',
      title: 'Everything',
      description: null,
      curator: null,
      curatorAccountId: 'viewer',
      builtinKind: 'everything' as const,
      members: [],
      preparing: false,
      unavailable: false,
      retryAfterMs: 0,
      next: null,
      revision: 0,
      provenance: {
        mode: 'session' as const,
        viewerId: 'viewer',
        request: JSON.stringify(['page', 'everything', null, false, [], null]),
        logicalBuiltin: { id: 'everything', curatorAccountId: 'viewer', builtin: { kind: 'everything' as const } },
      },
    };
    const showBuiltin = (sessionViewer: string, next: string | null) =>
      act(async () => {
        root.render(
          <CollectionExport
            page={{ ...builtin, next }}
            context={context}
            sessionViewer={sessionViewer}
            request={request}
          />,
        );
      });
    await showBuiltin('other', null);
    expect(download()).toBeUndefined();
    await showBuiltin('viewer', 'next');
    expect(download().disabled).toBe(false);
    expect(copy()).toBeUndefined();
    expect(host.textContent).toContain(m.library_collection_export_dynamic_pages({}, localeOptions()));
    await showBuiltin('viewer', null);
    expect(markdown()).toBeUndefined();
    await act(async () => download().click());
    expect(request.mock.calls.at(-1)![0]).toMatchObject({ dynamic: true, revision: 0, population: [] });
  } finally {
    await act(async () => root.unmount());
    host.remove();
    setLocale(previousLocale, { reload: false });
    createUrl.mockRestore();
    revokeUrl.mockRestore();
    anchorClick.mockRestore();
    fetch.mockRestore();
    await window.happyDOM.close();
    restoreDomGlobals();
  }
});
