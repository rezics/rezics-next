import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { fromPlainText } from '@rezics/document';
import { createKernelClient } from '@rezics/client';
import type { ManuscriptNative, ManuscriptView } from '../src/studio/manuscript-contract';
import type { StudioResult, StudioRevision } from '../src/studio/contract';
import type {
  HostedOwnedBook,
  HostedTarget,
  HostedOutlineWindowRequest,
  HostedOutlineWindowPage,
  HostedPublicationPointRequest,
  HostedSelection,
} from '../src/studio/hosted-contract';
import type { HistoricalReaderObservation, HistoricalReaderSource } from '../src/threads/historical-reader-provenance';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { getByRole, queryByRole } = await import('@testing-library/dom');
const { HostedPublicationPointVisit, publicationPointReady } = await import('../src/studio/hosted-publication-point');
const { HostedPublicationPointView } = await import('../src/studio/hosted-publication-point-view');
const { HostedDraftPointVisit, draftPointReady } = await import('../src/studio/hosted-draft-points');
const { HostedDraftPointView } = await import('../src/studio/hosted-draft-point-view');
const { HostedDraftPicker } = await import('../src/studio/hosted-draft-picker');
const { createHostedBookNative, hostedFailure } = await import('../src/studio/hosted-native');
const { HostedReleaseReaderLinkProjection } = await import('../src/studio/hosted-release-reader-link');
afterAll(() => dom.restore());
const id = (n: number) => `00000000-0000-8000-8000-${String(n).padStart(12, '0')}`;
const ok = <T,>(value: T): StudioResult<T> => ({ ok: true, value });
const target = { threadId: id(11), postId: id(12), revisionId: id(13), sha256: 'a'.repeat(64) };
const part = {
  occurrenceId: id(20),
  parentId: null,
  position: 0,
  kind: 'part' as const,
  availability: 'available' as const,
  title: 'Private ancestor title',
  target: null,
};
const chapter = {
  ...part,
  occurrenceId: id(21),
  parentId: id(20),
  kind: 'chapter' as const,
  title: 'Saved chapter title',
  target,
};
const publicPart = { ...part, occurrenceId: id(30), title: 'Existing public part' };
const before = { ...chapter, occurrenceId: id(31), parentId: id(30), title: 'Unchanged public sibling' };
const ancestorBefore = { ...before, occurrenceId: id(32), parentId: null };
const replacement = {
  ...chapter,
  parentId: id(30),
  position: 7,
  title: 'Retained public title',
  target: { ...target, revisionId: id(14), sha256: 'b'.repeat(64) },
};
const receipt = { catalogueId: id(1), revisionId: id(9) };
// Deliberately use the same raw ID, revision and digest as the Post in this mixed Book.
const pin = { catalogueId: id(1), documentId: target.postId, revisionId: target.revisionId, sha256: target.sha256 };
const original = { ...chapter, occurrenceId: id(35), parentId: null, title: 'Original chapter', target: pin };
const previous = { ...pin, revisionId: id(36), sha256: 'c'.repeat(64) };
function fixture(mixed?: { draft?: HostedTarget; released?: HostedTarget }) {
  let observation: HistoricalReaderObservation = {
    sourceId: 'session',
    generation: 1,
    dataUpdateCount: 1,
    dataUpdatedAt: 1,
    state: 'signed-in',
    subject: id(10),
    credentialMode: 'session',
    healthy: true,
    csrfReady: true,
  };
  const listeners = new Set<() => void>();
  const source: HistoricalReaderSource = {
    id: 'session',
    read: () => observation,
    revision: () => observation.generation,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  let owner: HostedOwnedBook = {
    viewer: { accountId: id(10), authnEpoch: 2 },
    scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
    item: {
      catalogueId: id(1),
      threadId: id(2),
      postRevisionId: id(3),
      headRevisionId: id(4),
      publicationId: id(5),
      postVisibility: 'published',
      createdAt: '2026-11-13T09:00:00Z',
    },
  };
  if (mixed) {
    owner = {
      ...owner,
      item: {
        catalogueId: id(1),
        threadId: null,
        documentRevisionId: id(3),
        publishedRevisionId: id(3),
        openingChanged: false,
        title: 'Mixed book',
        visibility: 'published',
        headRevisionId: id(4),
        publicationId: id(5),
        createdAt: '2026-11-13T09:00:00Z',
      },
    };
  }
  const revision: StudioRevision = {
    exact: target,
    title: 'Later Post title',
    body: fromPlainText('The exact saved bytes.', 'blocks'),
    mediaIds: [],
    savedAt: '2026-11-13T08:00:00Z',
  };
  const native = {
    readOwn: mock(async () => ok(owner)),
    readMetadata: mock(async (input: HostedSelection) =>
      ok({ catalogueId: id(1), revisionId: input.revisionId!, kind: input.kind, sourceRevisionId: id(4) }),
    ),
    readOutlineWindow: mock(
      async ({
        revision: metadata,
        cursor,
      }: HostedOutlineWindowRequest): Promise<StudioResult<HostedOutlineWindowPage>> =>
        ok({
          ...metadata,
          items: cursor
            ? []
            : metadata.kind === 'structure'
              ? [part, chapter, ...(mixed ? [{ ...original, target: mixed.draft ?? pin }] : [])]
              : [
                  publicPart,
                  before,
                  ancestorBefore,
                  replacement,
                  ...(mixed ? [{ ...original, target: mixed.released ?? previous }] : []),
                ],
          nextCursor: cursor ? null : 'opaque+/=next',
        }),
    ),
    writePublicationPoint: mock(async (_input: HostedPublicationPointRequest, _signal: AbortSignal, _csrf?: string) =>
      ok(receipt),
    ),
  };
  const document: ManuscriptView = {
    ...pin,
    body: fromPlainText('Original saved bytes.', 'blocks'),
    title: 'Internal working title',
    headRevisionId: id(37),
    authorId: owner.viewer.accountId,
    visibility: 'draft',
    subjectIds: [],
    licence: 'CC BY',
  };
  const readDocument = mock(async (..._args: Parameters<ManuscriptNative['readDocument']>) => ok(document));
  const consent = mock(async () => hostedFailure('denied', 'Unused'));
  const readVersion = mock(async () => ok(revision));
  const admit = mock(async () => true);
  const visit = new HostedPublicationPointVisit({
    owner,
    source,
    locale: 'en',
    csrfToken: 'original-csrf',
    native,
    readVersion,
    ...(mixed ? { manuscripts: { readDocument }, consent } : {}),
    admit,
  });
  const state = () => {
    const state = visit.snapshot();
    if (state.kind !== 'active') throw new Error('Expected active visit');
    return state;
  };
  return {
    visit,
    state,
    native,
    source,
    owner,
    revision,
    readDocument,
    manuscript: document,
    consent,
    readVersion,
    admit,
    changeOwner: (head: string, publication: string) => {
      owner = { ...owner, item: { ...owner.item, headRevisionId: head, publicationId: publication } };
    },
    retire: () => {
      observation = { ...observation, generation: observation.generation + 1 };
      listeners.forEach((fn) => fn());
    },
  };
}
async function prepare(f: ReturnType<typeof fixture>) {
  await f.visit.refresh();
  f.visit.observeDraft(part.occurrenceId);
  f.visit.observeDraft(chapter.occurrenceId);
  f.visit.includeAncestor(part.occurrenceId, true);
  f.visit.destination(part.occurrenceId);
  f.visit.observePublic(ancestorBefore.occurrenceId, 'before');
  f.visit.observePublic(publicPart.occurrenceId, 'parent');
  f.visit.observePublic(before.occurrenceId, 'before');
  await f.visit.readVersion();
  expect(publicationPointReady(f.state())).toBe(true);
  f.visit.review();
}

test('add review freezes exact saved target, public anchors and explicitly reviewed ancestor titles', async () => {
  const f = fixture();
  await prepare(f);
  const request = f.state().intent!.request;
  expect(request.kind).toBe('publish');
  expect(request.body).toEqual({
    expectedRevisionId: id(4),
    expectedPublicationId: id(5),
    occurrenceId: id(21),
    target,
    parentId: id(30),
    beforeOccurrenceId: id(31),
    selectedAncestors: [{ occurrenceId: id(20), beforeOccurrenceId: id(32) }],
  });
  expect(f.readVersion.mock.calls).toHaveLength(1);
  expect(f.state().version!.body).toEqual(f.revision.body);
  expect(f.native.readOutlineWindow.mock.calls).toHaveLength(2);
  f.visit.observeDraft(id(32)); // A public-only row cannot be observed through a draft page.
  expect(f.state().intent!.request).toEqual(request);
  f.visit.dispose();
});

test('replace reviews matching public occurrence and freezes no placement, title or sibling operands', async () => {
  const f = fixture();
  await f.visit.refresh();
  f.visit.observeDraft(chapter.occurrenceId);
  f.visit.observePublic(chapter.occurrenceId, 'replacement');
  await f.visit.readVersion();
  f.visit.review();
  expect(f.state().intent!.request).toMatchObject({
    kind: 'replace',
    body: {
      expectedRevisionId: id(4),
      expectedPublicationId: id(5),
      occurrenceId: chapter.occurrenceId,
      target,
    },
  });
  expect(Object.keys(f.state().intent!.request.body).sort()).toEqual([
    'expectedPublicationId',
    'expectedRevisionId',
    'occurrenceId',
    'target',
  ]);
  expect(f.state().replacement!.item).toEqual(replacement);
  f.visit.dispose();
});

test('412 keeps choices but requires owner/snapshot/anchor and exact version observations again, including same pointers', async () => {
  const f = fixture();
  await prepare(f);
  const original = f.state().intent!.request.idempotencyKey;
  f.native.writePublicationPoint.mockImplementationOnce(async () => hostedFailure('stale', 'Changed'));
  await f.visit.submit();
  expect(f.state().phase).toBe('stale');
  await f.visit.refresh();
  expect(f.state().chapter!.item).toEqual(chapter);
  expect(publicationPointReady(f.state())).toBe(false);
  f.visit.review();
  expect(f.state().intent).toBeNull();
  f.visit.observeDraft(part.occurrenceId);
  f.visit.observeDraft(chapter.occurrenceId);
  f.visit.includeAncestor(part.occurrenceId, true);
  f.visit.observePublic(publicPart.occurrenceId, 'parent');
  f.visit.observePublic(before.occurrenceId, 'before');
  expect(publicationPointReady(f.state())).toBe(false);
  await f.visit.readVersion();
  f.visit.review();
  expect(f.state().intent!.request.idempotencyKey).not.toBe(original);
  f.visit.dispose();
});

test('unknown retry keeps original key, operands and CSRF after later heads; historical receipt has no current reader link', async () => {
  const f = fixture();
  await prepare(f);
  const intent = f.state().intent!;
  f.native.writePublicationPoint.mockImplementationOnce(async () => hostedFailure('uncertain', 'Unknown'));
  await f.visit.submit();
  f.changeOwner(id(6), id(7));
  await f.visit.refresh();
  expect(f.state().phase).toBe('uncertain');
  await f.visit.submit();
  expect(f.native.writePublicationPoint.mock.calls.map((call) => [call[0], call[2]])).toEqual([
    [intent.request, 'original-csrf'],
    [intent.request, 'original-csrf'],
  ]);
  expect(f.state().receipt).toEqual(receipt);
  expect(f.state().phase).toBe('acknowledged');
  expect(f.visit.readerLink.snapshot()).toBeNull();
  expect(f.admit.mock.calls).toHaveLength(0);
  f.visit.dispose();
});

test('receipt survives failed metadata and one-window readback; reading retries never publish again', async () => {
  const f = fixture();
  await prepare(f);
  f.native.readMetadata.mockImplementationOnce(async () => hostedFailure('unavailable', 'Read unavailable'));
  await f.visit.submit();
  expect(f.state().receipt).toEqual(receipt);
  expect(f.state().readbackError).not.toBeNull();
  f.changeOwner(id(4), receipt.revisionId);
  f.native.readOutlineWindow.mockImplementationOnce(async () => hostedFailure('unavailable', 'Page unavailable'));
  await f.visit.readback();
  expect(f.state().publication!.snapshot().kind).toBe('failed');
  expect(f.state().readbackError?.kind).toBe('unavailable');
  expect(f.visit.readerLink.snapshot()).toBeNull();
  await f.visit.readback();
  expect(f.native.writePublicationPoint.mock.calls).toHaveLength(1);
  expect(f.native.readMetadata.mock.calls.map((call) => call[0].revisionId)).toEqual([id(5), id(9), id(9)]);
  expect(f.admit.mock.calls).toHaveLength(1);
  expect(f.visit.readerLink.snapshot()).toEqual({ catalogueId: id(1), releaseRevisionId: id(9) });
  const window = f.state().publication!;
  await window.move('next');
  expect(f.native.readOutlineWindow.mock.calls.at(-1)![0]).toMatchObject({
    revision: { revisionId: id(9) },
    cursor: 'opaque+/=next',
  });
  f.retire();
  expect(f.visit.snapshot().kind).toBe('ended');
  expect(window.snapshot().kind).toBe('ended');
  expect(f.visit.readerLink.snapshot()).toBeNull();
  f.visit.dispose();
});

test('retirement fences late exact bodies, anonymous admissions and pending focus effects', async () => {
  const f = fixture();
  await prepare(f);
  let resolve!: (value: boolean) => void;
  let began!: () => void;
  const started = new Promise<void>((done) => {
    began = done;
  });
  f.admit.mockImplementationOnce(
    () =>
      new Promise<boolean>((done) => {
        resolve = done;
        began();
      }),
  );
  f.changeOwner(id(4), receipt.revisionId);
  const pending = f.visit.submit();
  await started;
  f.retire();
  resolve(true);
  await pending;
  expect(f.visit.snapshot().kind).toBe('ended');
  expect(f.visit.readerLink.snapshot()).toBeNull();
  f.visit.dispose();
  const late = fixture();
  await late.visit.refresh();
  late.visit.observeDraft(chapter.occurrenceId);
  let finish!: (result: StudioResult<StudioRevision>) => void;
  late.readVersion.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done;
      }),
  );
  const reading = late.visit.readVersion();
  late.retire();
  finish(ok(late.revision));
  await reading;
  expect(late.visit.snapshot().kind).toBe('ended');
  late.visit.dispose();
});

test('draft update preserves kind and Post, pins exact title/target, and invalidates anchors after same-pointer 412', async () => {
  const f = fixture();
  const picker = new HostedDraftPicker({
    viewer: f.owner.viewer,
    source: f.source,
    locale: 'en',
    isCurrent: () => true,
    reader: {
      list: async () => ({ state: 'ready', viewer: f.owner.viewer, drafts: [], next: null }),
      resume: async () => 'unavailable',
    },
    readDocument: async () => hostedFailure('unavailable', 'Unused'),
  });
  const write = mock(async () => hostedFailure('stale', 'Changed'));
  const visit = new HostedDraftPointVisit({
    owner: f.owner,
    source: f.source,
    locale: 'en',
    csrfToken: 'csrf',
    picker,
    native: { ...f.native, writeDraftPoint: write },
    readVersion: async () => ok(f.revision),
    readTarget: async () => ok(f.revision),
  });
  const state = () => {
    const state = visit.snapshot();
    if (state.kind !== 'active') throw new Error('Expected active draft');
    return state;
  };
  await state().outline.load();
  visit.observe(chapter.occurrenceId, 'update');
  await visit.readUpdateVersion();
  visit.setTitle('Reviewed outline title');
  expect(draftPointReady(state())).toBe(true);
  await visit.review();
  expect(state().intent!.request).toMatchObject({
    kind: 'update',
    body: { expectedRevisionId: id(4), occurrenceId: id(21), title: 'Reviewed outline title', target },
  });
  await visit.submit();
  await visit.refreshHead();
  expect(draftPointReady(state())).toBe(false);
  visit.observe(part.occurrenceId, 'update');
  visit.setTitle('Renamed part');
  await visit.review();
  expect(state().intent!.request).toMatchObject({
    kind: 'update',
    body: { occurrenceId: id(20), title: 'Renamed part', target: null },
  });
  visit.dispose();
  f.visit.dispose();
});

test('generated point transports POST receipt-only commands and metadata never drain outline pages', async () => {
  const calls: { url: URL; init: RequestInit | undefined }[] = [];
  const native = createHostedBookNative(
    createKernelClient('https://kernel.invalid', {
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(String(input));
        calls.push({ url, init });
        return Response.json(
          init?.method === 'POST'
            ? receipt
            : { catalogueId: id(1), revisionId: id(5), kind: 'publication', sourceRevisionId: id(4) },
        );
      }) as typeof fetch,
    }),
  );
  const f = fixture();
  await prepare(f);
  const request = f.state().intent!.request;
  await native.writePublicationPoint(request, new AbortController().signal);
  await native.writePublicationPoint(
    {
      ...request,
      kind: 'replace',
      body: { expectedRevisionId: id(4), expectedPublicationId: id(5), occurrenceId: id(21), target },
    },
    new AbortController().signal,
  );
  await native.writeDraftPoint(
    {
      catalogueId: id(1),
      expectedViewer: f.owner.viewer,
      idempotencyKey: crypto.randomUUID(),
      kind: 'update',
      body: { expectedRevisionId: id(4), occurrenceId: id(21), title: 'Exact', target },
    },
    new AbortController().signal,
  );
  await native.readMetadata(
    { catalogueId: id(1), kind: 'publication', revisionId: id(5) },
    new AbortController().signal,
  );
  expect(calls.map((call) => call.url.pathname)).toEqual([
    `/v1/hostedCatalogues/${id(1)}:publishChapter`,
    `/v1/hostedCatalogues/${id(1)}:replacePublishedChapter`,
    `/v1/hostedCatalogues/${id(1)}:updateDraftPoint`,
    `/v1/hostedCatalogues/${id(1)}`,
  ]);
  expect(JSON.parse(String(calls[0]!.init!.body))).toEqual(request.body);
  expect(calls.every((call) => call.init?.cache === 'no-store')).toBe(true);
  f.visit.dispose();
});

test('review shows saved bytes and public title/placement, focuses feedback, then exposes the anonymously admitted exact link', async () => {
  const f = fixture();
  await f.visit.refresh();
  f.visit.observeDraft(chapter.occurrenceId);
  f.visit.observePublic(chapter.occurrenceId, 'replacement');
  await f.visit.readVersion();
  f.visit.review();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostedPublicationPointView visit={f.visit} locale="en" />));
    expect(host.textContent).toContain('The exact saved bytes.');
    expect(host.textContent).toContain('Retained public title');
    expect(host.textContent).toContain(target.sha256);
    expect(host.querySelector('time')?.dateTime).toBe('2026-11-13T08:00:00Z');
    expect(document.activeElement).toBe(getByRole(host, 'heading', { name: 'Review this release' }));
    expect(queryByRole(host, 'link', { name: /View published Book/ })).toBeNull();
    f.changeOwner(id(4), receipt.revisionId);
    await act(async () => f.visit.submit());
    expect(getByRole(host, 'link', { name: /View published Book/ }).getAttribute('href')).toContain(`release=${id(9)}`);
    await act(async () => f.retire());
    expect(queryByRole(host, 'link', { name: /View published Book/ })).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    f.visit.dispose();
  }
});

test('clearing a reader-link confirmation fences a late anonymous response in the same visit', async () => {
  let resolve!: (value: boolean) => void;
  const projection = new HostedReleaseReaderLinkProjection(
    id(1),
    () => true,
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const f = fixture();
  const pending = projection.confirmBounded(
    f.owner.item,
    { catalogueId: id(1), revisionId: id(5), nonempty: true },
    new AbortController().signal,
  );
  projection.clear();
  resolve(true);
  await pending;
  expect(projection.snapshot()).toBeNull();
  f.visit.dispose();
});

test('mixed outline routes consent only to the reviewed Post and publishes the exact manuscript pin', async () => {
  const f = fixture({});
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    await prepare(f);
    await act(async () => root.render(<HostedPublicationPointView visit={f.visit} locale="en" />));
    expect(getByRole(host, 'button', { name: 'Permit this version for this Book' })).toBeDefined();
    expect(f.readDocument).not.toHaveBeenCalled();
    await act(async () => {
      f.visit.cancelReview();
      f.visit.observeDraft(original.occurrenceId);
      f.visit.root();
      await f.visit.readVersion();
      f.visit.review();
      await f.visit.sourceConsent!.issue();
    });
    expect(f.visit.admitsPost(target.postId)).toBe(false);
    expect(f.readVersion).toHaveBeenCalledTimes(1);
    expect(f.consent).not.toHaveBeenCalled();
    expect(f.readDocument.mock.calls[0]![0]).toEqual({
      expectedViewer: f.owner.viewer,
      locale: 'en',
      catalogueId: pin.catalogueId,
      documentId: pin.documentId,
      revisionId: pin.revisionId,
    });
    expect(f.state().intent?.request).toMatchObject({ kind: 'publish', body: { target: pin } });
    expect(host.textContent).toContain('Original saved bytes.');
    expect(host.textContent).not.toContain('Internal working title');
    expect(host.textContent).toContain('A newer draft exists');
    expect(host.textContent).toContain('Confirming makes this exact chapter version public');
    expect(host.textContent).toContain('CC BY');
    expect(host.textContent).not.toContain('Permission for this saved version');
    await act(async () => {
      f.visit.cancelReview();
      f.visit.observePublic(original.occurrenceId, 'replacement');
      f.visit.review();
      await f.visit.submit();
    });
    const [request, , csrf] = f.native.writePublicationPoint.mock.calls[0]!;
    expect(request.kind).toBe('replace');
    expect(request.expectedViewer).toEqual(f.owner.viewer);
    expect(request.body).toEqual({
      expectedRevisionId: id(4),
      expectedPublicationId: id(5),
      occurrenceId: original.occurrenceId,
      target: pin,
    });
    expect(csrf).toBe('original-csrf');
    expect(f.consent).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    f.visit.dispose();
  }
});

test('replacement rejects another document, Book or Post even with the same occurrence', async () => {
  for (const released of [target, { ...previous, documentId: id(99) }, { ...previous, catalogueId: id(99) }]) {
    const f = fixture({ released });
    await f.visit.refresh();
    f.visit.observeDraft(original.occurrenceId);
    f.visit.observePublic(original.occurrenceId, 'replacement');
    await f.visit.readVersion();
    f.visit.review();
    expect(f.state().intent).toBeNull();
    expect(f.readVersion).not.toHaveBeenCalled();
    f.visit.dispose();
  }
});

test('invalid chapter addresses and mismatched exact manuscript reads withhold bytes and block review', async () => {
  for (const draft of [
    { ...pin, catalogueId: id(99) },
    { ...pin, documentId: pin.catalogueId },
  ]) {
    const f = fixture({ draft });
    await f.visit.refresh();
    f.visit.observeDraft(original.occurrenceId);
    await f.visit.readVersion();
    f.visit.review();
    expect(f.readDocument).not.toHaveBeenCalled();
    expect(f.readVersion).not.toHaveBeenCalled();
    expect(f.state()).toMatchObject({ version: null, intent: null });
    f.visit.dispose();
  }
  const f = fixture({});
  await f.visit.refresh();
  f.visit.observeDraft(original.occurrenceId);
  for (const change of [
    { authorId: id(99) },
    { documentId: id(99) },
    { catalogueId: id(99) },
    { revisionId: id(37) },
    { sha256: 'b'.repeat(64) },
  ]) {
    f.readDocument.mockImplementationOnce(async () => ok({ ...f.manuscript, ...change }));
    await f.visit.readVersion();
    f.visit.review();
    expect(f.state()).toMatchObject({ phase: 'rejected', version: null, intent: null });
    expect(f.visit.sourceConsent!.snapshot().kind).toBe('inactive');
  }
  f.visit.dispose();
});

test('original outline title review preserves the pin, suppresses the Post picker and retires stale choices on repin', async () => {
  const f = fixture({});
  const post = mock(async () => hostedFailure('unavailable', 'Unused'));
  const picker = new HostedDraftPicker({
    viewer: f.owner.viewer,
    source: f.source,
    locale: 'en',
    isCurrent: () => true,
    reader: { list: async () => 'unavailable', resume: async () => 'unavailable' },
    readDocument: post,
  });
  const write = mock(async () => hostedFailure('stale', 'Changed'));
  const visit = new HostedDraftPointVisit({
    owner: f.owner,
    source: f.source,
    locale: 'en',
    csrfToken: 'csrf',
    picker,
    native: { ...f.native, writeDraftPoint: write },
    manuscripts: { readDocument: f.readDocument },
    readVersion: post,
    readTarget: post,
    readDraft: post,
  });
  const active = () => {
    const state = visit.snapshot();
    if (state.kind !== 'active') throw new Error('Expected active draft');
    return state;
  };
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    await active().outline.load();
    expect(visit.chapterForEditor(original.occurrenceId)?.item.target).toEqual(pin);
    visit.observe(original.occurrenceId, 'update');
    await visit.readCurrentDraft();
    await visit.readUpdateVersion();
    visit.setTitle('Public chapter title');
    await visit.review();
    expect(active().intent?.request).toMatchObject({
      kind: 'update',
      body: { occurrenceId: original.occurrenceId, target: pin, title: 'Public chapter title' },
    });
    await act(async () => root.render(<HostedDraftPointView visit={visit} locale="en" />));
    expect(host.textContent).toContain('Original saved bytes.');
    expect(host.textContent).not.toContain('Open a saved account draft');
    expect(host.textContent).not.toContain('Use the current saved draft');
    expect(post).not.toHaveBeenCalled();
    await act(async () => {
      await visit.submit();
      await visit.refreshHead();
      visit.observe(original.occurrenceId, 'update');
      await visit.review();
    });
    expect(active().intent).toBeNull();
    expect(active().choice.manuscript).toBeNull();
    await act(async () => visit.readUpdateVersion());
    expect(draftPointReady(active())).toBe(true);
    f.native.readOwn.mockImplementationOnce(async () => hostedFailure('denied', 'Unavailable'));
    await act(async () => visit.refresh());
    expect(active()).toMatchObject({ phase: 'next-edit', intent: null, choice: { manuscript: null, update: null } });
    f.changeOwner(id(38), id(5));
    await act(async () => visit.nextEdit());
    expect(active()).toMatchObject({ phase: 'idle', head: id(38) });
    expect(write).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    visit.dispose();
    f.visit.dispose();
  }
});
