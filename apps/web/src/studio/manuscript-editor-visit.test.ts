import { expect, spyOn, test } from 'bun:test';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { atlasDefinition } from '@rezics/document/atlas';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { HostedDraftPointRequest, HostedOwnedBook, HostedRootAppendRequest } from './hosted-contract';
import type { ManuscriptNative, ManuscriptView } from './manuscript-contract';
import { applyReview, chapterCopy } from './manuscript-review-file';
import { compareRetainedCopies, retainedCopy } from './manuscript-review-text';
import { exactTarget, ManuscriptEditorVisit, type ManuscriptSelection } from './manuscript-editor-visit';

const id = (n: number) => '00000000-0000-8000-8000-' + String(n).padStart(12, '0');
const viewer = { accountId: id(1), authnEpoch: 3 };
const catalogueId = id(2);
const structure = id(3);
const chapter: ManuscriptView = {
  catalogueId,
  documentId: id(4),
  revisionId: id(5),
  headRevisionId: id(5),
  sha256: 'a'.repeat(64),
  authorId: viewer.accountId,
  title: 'Private title',
  body: fromPlainText('Before dawn.', 'blocks'),
  licence: 'LicenseRef-rezics-terms',
  subjectIds: [],
  visibility: 'draft',
};
const opening = { ...chapter, documentId: catalogueId };
const owner: HostedOwnedBook = {
  viewer,
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  item: {
    catalogueId,
    threadId: null,
    documentRevisionId: opening.revisionId,
    visibility: 'draft',
    title: opening.title,
    headRevisionId: structure,
    publicationId: null,
    createdAt: '2026-09-01T00:00:00Z',
  },
};
const placed = {
  kind: 'chapter',
  catalogueId,
  documentId: chapter.documentId,
  placement: { occurrenceId: id(6), title: 'Chapter one', revisionId: structure, target: exactTarget(chapter) },
} as const;
const updated = {
  ...chapter,
  revisionId: id(7),
  headRevisionId: id(7),
  sha256: 'b'.repeat(64),
  body: fromPlainText('Daybreak.', 'blocks'),
};
const lost = { ok: false, error: { kind: 'uncertain', message: 'Lost response' } } as const;
const offline = { ok: false, error: { kind: 'unavailable', message: 'Offline' } } as const;
const ok = <T>(value: T) => ({ ok: true as const, value });

function setup(
  selection: ManuscriptSelection,
  native: Partial<ManuscriptNative> = {},
  books: Partial<ConstructorParameters<typeof ManuscriptEditorVisit>[2]['books']> = {},
) {
  let generation = 1;
  const listeners = new Set<() => void>();
  const source: HistoricalReaderSource = {
    id: 'source',
    read: () => ({
      sourceId: 'source',
      generation,
      subject: viewer.accountId,
      state: 'signed-in',
      credentialMode: 'session',
      healthy: true,
      csrfReady: true,
      dataUpdateCount: 1,
      dataUpdatedAt: 1,
    }),
    revision: () => generation,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const unexpected: string[] = [];
  const refuse = (call: string) => async () => {
    unexpected.push(call);
    return offline;
  };
  const visit = new ManuscriptEditorVisit(
    selection,
    { viewer, locale: 'en', csrfToken: 'csrf', source },
    {
      native: {
        readDocument: async () => ok(chapter),
        listDocuments: refuse('list'),
        listRevisions: refuse('history'),
        createBook: refuse('book'),
        createDocument: refuse('new chapter'),
        reviseDocument: refuse('revise'),
        setVisibility: refuse('visibility'),
        ...native,
      },
      books: {
        readOwn: async () => ok(owner),
        appendRootChapter: refuse('append'),
        writeDraftPoint: refuse('update'),
        ...books,
      },
    },
    () => true,
  );
  return {
    visit,
    unexpected,
    replaceSession() {
      generation++;
      for (const notify of listeners) notify();
    },
  };
}

test('uncertain creation reuses the original key and bytes, then retries only the owner read', async () => {
  const calls: Parameters<ManuscriptNative['createBook']>[] = [];
  let reads = 0;
  const { visit, unexpected } = setup(
    { kind: 'create' },
    {
      createBook: async (...args) => {
        calls.push(args);
        return calls.length === 1 ? lost : ok(exactTarget(opening));
      },
    },
    { readOwn: async () => (++reads === 1 ? offline : ok(owner)) },
  );
  await visit.open();
  visit.edit({ title: opening.title, body: opening.body, subjectIds: [id(10)] });
  await visit.save();
  expect(visit.snapshot().phase).toBe('uncertain');
  visit.edit({ title: 'This must not replace the submitted title' });
  await visit.save();
  await visit.retry();
  expect(visit.snapshot()).toMatchObject({ phase: 'failed-read', acknowledged: true });
  await visit.retry();
  expect(visit.snapshot().created).toEqual(owner);
  expect(calls).toHaveLength(2);
  expect(calls[0]).toEqual(calls[1]);
  expect(calls[0]?.[0]).toMatchObject({ expectedViewer: viewer, body: { title: opening.title, subjectIds: [id(10)] } });
  expect(calls[0]?.[2]).toBe('csrf');
  expect(reads).toBe(2);
  expect(unexpected).toEqual([]);
});

test('pending snapshots and uploads cannot save an older body, and saving leaves the chapter unplaced', async () => {
  const appends: HostedRootAppendRequest[] = [];
  let creates = 0;
  const { visit, unexpected } = setup(
    { kind: 'chapter', catalogueId },
    {
      createDocument: async () => {
        creates++;
        return ok(exactTarget(chapter));
      },
    },
    {
      appendRootChapter: async (data) => {
        appends.push(data);
        return appends.length === 1 ? lost : ok({ catalogueId, revisionId: id(12) });
      },
    },
  );
  await visit.open();
  visit.edit({ title: chapter.title, body: chapter.body }, 'pending');
  await visit.save();
  visit.edit({}, 'invalid');
  await visit.save();
  visit.uploadState(true);
  visit.edit({ body: chapter.body }, 'ready');
  await visit.save();
  expect(creates).toBe(0);
  visit.uploadState(false);
  await visit.save();
  expect(visit.snapshot().saved).toEqual(chapter);
  expect(appends).toHaveLength(0);
  await visit.review('Chapter one');
  const review = visit.snapshot().review;
  visit.cancelReview();
  await visit.confirm(review);
  expect(appends).toHaveLength(0);
  await visit.review('Chapter one');
  await visit.confirm(visit.snapshot().review);
  await visit.retry();
  expect(appends).toHaveLength(2);
  expect(appends[1]).toEqual(appends[0]);
  expect(appends[0]?.body.target).toEqual(exactTarget(chapter));
  expect(appends[0]?.body.expectedRevisionId).toBe(structure);
  expect(visit.snapshot().placed).toEqual({ title: 'Chapter one', revisionId: id(12) });
  expect(creates).toBe(1);
  expect(unexpected).toEqual([]);
});

test('an Atlas-only chapter saves its pinned view and author note without changing the placement', async () => {
  const payload = { id: id(12), revision: 7, sheet: 'coast', layers: ['route'], note: 'From the pier' };
  const body = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'extensionBlock',
          attrs: { id: 'chart', definition: atlasDefinition, version: '1', fallback: 'Atlas', payload },
        },
      ],
    },
  });
  let latest = chapter;
  const { visit, unexpected } = setup(placed, {
    readDocument: async () => ok(latest),
    reviseDocument: async (command) => {
      latest = { ...updated, ...command.body };
      return ok(exactTarget(latest));
    },
  });
  await visit.open();
  visit.edit({ body }, 'ready');
  await visit.save();
  expect(visit.snapshot().saved?.body).toEqual(body);
  expect(visit.snapshot().saved?.subjectIds).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('saving an edited chapter leaves the old pin until the author confirms this exact occurrence', async () => {
  let latest = chapter;
  const edits: Parameters<ManuscriptNative['reviseDocument']>[] = [];
  const updates: HostedDraftPointRequest[] = [];
  const { visit, unexpected } = setup(
    placed,
    {
      readDocument: async () => ok(latest),
      reviseDocument: async (...args) => {
        edits.push(args);
        latest = updated;
        return ok(exactTarget(latest));
      },
    },
    {
      writeDraftPoint: async (request) => {
        updates.push(request);
        return ok({ catalogueId, revisionId: id(12) });
      },
    },
  );
  await visit.open();
  visit.edit({ body: updated.body });
  await visit.save();
  expect(edits[0]?.[0]).toMatchObject({
    documentId: chapter.documentId,
    expectedRevisionId: chapter.revisionId,
    expectedViewer: viewer,
  });
  expect(updates).toHaveLength(0);
  await visit.review(placed.placement.title);
  expect(updates).toHaveLength(0);
  await visit.confirm(visit.snapshot().review);
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({
    kind: 'update',
    catalogueId,
    expectedViewer: viewer,
    body: {
      occurrenceId: placed.placement.occurrenceId,
      expectedRevisionId: structure,
      title: placed.placement.title,
    },
  });
  expect(updates[0]?.body).toEqual({
    occurrenceId: placed.placement.occurrenceId,
    expectedRevisionId: structure,
    target: exactTarget(updated),
    title: placed.placement.title,
  });
  expect(unexpected).toEqual([]);
});

test('a changed chapter digest or structure invalidates the review and never updates the outline', async () => {
  for (const changed of ['digest', 'structure']) {
    let head = updated;
    const { visit, unexpected } = setup(
      placed,
      {
        readDocument: async () => ok(head),
      },
      {
        readOwn: async () =>
          ok(changed === 'structure' ? { ...owner, item: { ...owner.item, headRevisionId: id(14) } } : owner),
      },
    );
    await visit.open();
    await visit.review('Chapter one');
    head = { ...updated, sha256: 'e'.repeat(64) };
    await visit.confirm(visit.snapshot().review);
    expect(visit.snapshot()).toMatchObject({ phase: 'editing', error: { kind: 'stale' }, review: null });
    expect(unexpected).toEqual([]);
  }
});

const publishedOpening: ManuscriptView = {
  ...opening,
  visibility: 'published',
  publishedRevisionId: opening.revisionId,
  openingChanged: false,
};
const pendingOpening: ManuscriptView = {
  ...publishedOpening,
  revisionId: id(17),
  headRevisionId: id(17),
  title: 'Corrected title',
  subjectIds: [id(19)],
  openingChanged: true,
};

test('a private opening save keeps the public version until confirmation, including lost confirmation recovery', async () => {
  let latest = publishedOpening;
  const choices: Parameters<ManuscriptNative['setVisibility']>[] = [];
  const edits: Parameters<ManuscriptNative['reviseDocument']>[] = [];
  const { visit, unexpected } = setup(
    { kind: 'opening', catalogueId },
    {
      readDocument: async ({ revisionId }) =>
        ok(revisionId ? { ...publishedOpening, headRevisionId: latest.headRevisionId, openingChanged: true } : latest),
      reviseDocument: async (...args) => {
        edits.push(args);
        latest = pendingOpening;
        return ok(exactTarget(latest));
      },
      setVisibility: async (...args) => {
        choices.push(args);
        latest = {
          ...latest,
          revisionId: id(21),
          headRevisionId: id(21),
          publishedRevisionId: id(21),
          openingChanged: false,
        };
        return choices.length === 1 ? lost : ok(exactTarget(latest));
      },
    },
  );
  await visit.open();
  visit.edit({ title: pendingOpening.title, subjectIds: pendingOpening.subjectIds });
  await visit.reviewOpening('publish');
  expect(visit.snapshot().review).toBeNull();
  await visit.save();
  expect(visit.snapshot().saved).toEqual(pendingOpening);
  expect(edits[0]?.[0]).toMatchObject({
    expectedRevisionId: opening.revisionId,
    body: { title: pendingOpening.title, subjectIds: pendingOpening.subjectIds },
  });
  await visit.reviewOpening('publish');
  const review = visit.snapshot().review;
  expect(review).toMatchObject({
    action: 'publish',
    base: pendingOpening,
    published: { revisionId: opening.revisionId, title: opening.title, subjectIds: [] },
  });
  visit.cancelReview();
  await visit.confirm(review);
  expect(choices).toHaveLength(0);
  await visit.reviewOpening('publish');
  await visit.confirm(visit.snapshot().review);
  expect(visit.snapshot()).toMatchObject({ phase: 'uncertain', review: { action: 'publish' } });
  await visit.reviewOpening('withdraw');
  await visit.retry();
  expect(choices).toHaveLength(2);
  expect(choices[0]).toEqual(choices[1]);
  expect(choices[0]?.[0]).toMatchObject({ expectedRevisionId: pendingOpening.revisionId, visibility: 'published' });
  expect(choices[0]?.[2]).toBe('csrf');
  expect(visit.snapshot()).toMatchObject({ phase: 'editing', saved: latest });
  expect(unexpected).toEqual([]);
});

test('discard copies the reviewed public opening into a fresh private draft, without publishing or withdrawing', async () => {
  const edits: Parameters<ManuscriptNative['reviseDocument']>[] = [];
  let latest = pendingOpening;
  const { visit, unexpected } = setup(
    { kind: 'opening', catalogueId },
    {
      readDocument: async ({ revisionId }) =>
        ok(
          revisionId === publishedOpening.revisionId
            ? { ...publishedOpening, headRevisionId: latest.headRevisionId, openingChanged: true }
            : latest,
        ),
      reviseDocument: async (...args) => {
        edits.push(args);
        latest = { ...publishedOpening, revisionId: id(22), headRevisionId: id(22) };
        return ok(exactTarget(latest));
      },
    },
  );
  await visit.open();
  await visit.reviewOpening('discard');
  expect(edits).toHaveLength(0);
  await visit.confirm(visit.snapshot().review);
  expect(edits[0]?.[0]).toMatchObject({ expectedRevisionId: pendingOpening.revisionId });
  const { title, body, licence, subjectIds } = publishedOpening;
  expect(edits[0]?.[0].body).toEqual({ title, body, licence, subjectIds });
  expect(visit.snapshot().saved).toEqual(latest);
  await visit.reviewOpening('publish');
  expect(visit.snapshot().review).toBeNull();
  expect(unexpected).toEqual([]);
});

const withdrawalBook = {
  ...owner,
  item: {
    catalogueId,
    threadId: null,
    title: pendingOpening.title,
    documentRevisionId: pendingOpening.revisionId,
    visibility: 'published',
    publishedRevisionId: publishedOpening.revisionId,
    openingChanged: true,
    publicationId: id(31),
    headRevisionId: structure,
    createdAt: owner.item.createdAt,
  },
} satisfies HostedOwnedBook;

test('withdrawal can recover the public title and release without changing the private draft or confirming it', async () => {
  let reads = 0;
  const { visit, unexpected } = setup(
    { kind: 'opening', catalogueId },
    {
      readDocument: async ({ revisionId }) => {
        if (!revisionId) return ok(pendingOpening);
        expect(revisionId).toBe(publishedOpening.revisionId);
        if (++reads === 1) return offline;
        return ok({ ...publishedOpening, headRevisionId: pendingOpening.revisionId, openingChanged: true });
      },
    },
    { readOwn: async () => ok(withdrawalBook) },
  );
  await visit.open();
  await visit.reviewOpening('withdraw');
  const first = visit.snapshot().review;
  if (first?.kind !== 'opening') throw new Error('Missing withdrawal review');
  expect(first).toMatchObject({ published: null, releaseId: id(31), base: pendingOpening });
  await visit.retryWithdrawalDetails(first);
  await visit.confirm(first);
  expect(visit.snapshot()).toMatchObject({
    phase: 'review',
    review: {
      action: 'withdraw',
      base: pendingOpening,
      published: { title: publishedOpening.title },
      releaseId: id(31),
    },
  });
  expect(unexpected).toEqual([]);
});

test('withdrawal retains a pending correction even when both detail reads fail', async () => {
  let latest = pendingOpening;
  const choices: Parameters<ManuscriptNative['setVisibility']>[] = [];
  const { visit, unexpected } = setup(
    { kind: 'opening', catalogueId },
    {
      readDocument: async ({ revisionId }) => (revisionId ? offline : ok(latest)),
      setVisibility: async (...args) => {
        choices.push(args);
        const { publishedRevisionId: _published, openingChanged: _changed, ...previous } = latest;
        latest = { ...previous, revisionId: id(23), headRevisionId: id(23), visibility: 'draft' };
        return ok(exactTarget(latest));
      },
    },
    { readOwn: async () => offline },
  );
  await visit.open();
  await visit.reviewOpening('withdraw');
  expect(choices).toHaveLength(0);
  await visit.confirm(visit.snapshot().review);
  expect(choices[0]?.[0]).toMatchObject({ expectedRevisionId: pendingOpening.revisionId, visibility: 'draft' });
  expect(visit.snapshot().saved).toMatchObject({ visibility: 'draft', title: pendingOpening.title });
  await visit.reviewOpening('publish');
  expect(visit.snapshot().review).toMatchObject({ base: latest, action: 'publish' });
  expect(unexpected).toEqual([]);
});

test('an observed change to the published opening prevents withdrawal even when its title is unavailable', async () => {
  const { visit, unexpected } = setup(
    { kind: 'opening', catalogueId },
    { readDocument: async ({ revisionId }) => (revisionId ? offline : ok(pendingOpening)) },
    { readOwn: async () => ok({ ...withdrawalBook, item: { ...withdrawalBook.item, publishedRevisionId: id(32) } }) },
  );
  await visit.open();
  await visit.reviewOpening('withdraw');
  expect(visit.snapshot()).toMatchObject({ phase: 'editing', error: { kind: 'stale' }, review: null });
  expect(unexpected).toEqual([]);
});

test('a second opening editor invalidates an exact comparison or a confirmed switch without an automatic retry', async () => {
  for (const moved of ['before review', 'after review']) {
    let writes = 0;
    const { visit, unexpected } = setup(
      { kind: 'opening', catalogueId },
      {
        readDocument: async ({ revisionId }) =>
          ok(
            revisionId
              ? { ...publishedOpening, headRevisionId: moved === 'before review' ? id(24) : pendingOpening.revisionId }
              : pendingOpening,
          ),
        setVisibility: async () => {
          writes++;
          return { ok: false, error: { kind: 'stale', message: 'Head changed' } };
        },
      },
    );
    await visit.open();
    await visit.reviewOpening('publish');
    await visit.confirm(visit.snapshot().review);
    await visit.retry();
    await visit.reviewOpening('discard');
    expect(writes).toBe(moved === 'before review' ? 0 : 1);
    expect(visit.snapshot()).toMatchObject({ phase: 'editing', error: { kind: 'stale' }, review: null });
    expect(unexpected).toEqual([]);
  }
});

test('a recovered opening receipt acknowledges that decision even when another editor has moved on', async () => {
  const decisions: Parameters<ManuscriptNative['setVisibility']>[] = [];
  const published = { ...pendingOpening, revisionId: id(25) };
  let reads = 0;
  const { visit, unexpected } = setup(
    { kind: 'opening', catalogueId },
    {
      readDocument: async ({ revisionId }) => {
        if (revisionId)
          return ok({ ...publishedOpening, headRevisionId: pendingOpening.revisionId, openingChanged: true });
        if (++reads === 1) return ok(pendingOpening);
        if (reads === 2) return offline;
        return ok({
          ...pendingOpening,
          title: 'Later edit',
          publishedRevisionId: published.revisionId,
          revisionId: id(26),
          headRevisionId: id(26),
        });
      },
      setVisibility: async (...args) => {
        decisions.push(args);
        return decisions.length === 1 ? lost : ok(exactTarget(published));
      },
    },
  );
  await visit.open();
  await visit.reviewOpening('publish');
  await visit.confirm(visit.snapshot().review);
  await visit.retry();
  expect(visit.snapshot()).toMatchObject({ phase: 'failed-read', acknowledged: true, openingResult: 'publish' });
  await visit.retry();
  expect(visit.snapshot()).toMatchObject({ phase: 'failed-read', error: { kind: 'stale' }, openingResult: 'publish' });
  expect(visit.savedTarget()).toEqual(exactTarget(published));
  expect(decisions).toHaveLength(2);
  expect(decisions[1]).toEqual(decisions[0]);
  expect(unexpected).toEqual([]);
});

test('a stale save can only use a reviewed baseline, and the next edit can still conflict', async () => {
  const edits: Parameters<ManuscriptNative['reviseDocument']>[0][] = [];
  const { visit, unexpected } = setup(placed, {
    readDocument: async () => ok(edits.length ? updated : chapter),
    reviseDocument: async (input) => {
      edits.push(input);
      return { ok: false, error: { kind: 'stale', message: 'Head changed' } };
    },
  });
  await visit.open();
  const body = fromPlainText('The boat was gone.', 'blocks');
  visit.edit({ body });
  await visit.save();
  await visit.retry();
  await visit.save();
  await visit.review('Chapter one');
  expect(edits).toHaveLength(1);
  expect(visit.snapshot()).toMatchObject({ working: { body }, dirty: true, error: { kind: 'stale' }, review: null });

  const signal = new AbortController().signal;
  const compare = await visit.readComparison(visit.snapshot(), signal);
  const obsolete = compare?.(visit.snapshot());
  expect(obsolete?.latest).toEqual(updated);
  visit.edit({ title: 'Second watch' });
  await obsolete?.keepWorking();
  expect(visit.canSave()).toBe(false);
  const comparison = compare?.(visit.snapshot());
  await comparison?.keepWorking();
  expect(edits).toHaveLength(1);
  expect(visit.snapshot()).toMatchObject({ working: { body, title: 'Second watch' }, dirty: true, saved: updated });
  await visit.save();
  expect(edits).toHaveLength(2);
  expect(edits[1]).toMatchObject({ expectedRevisionId: updated.revisionId, body: { body, title: 'Second watch' } });
  expect(visit.snapshot()).toMatchObject({ error: { kind: 'stale' }, dirty: true });
  expect(unexpected).toEqual([]);
});

test('a phone save between choosing a paragraph and staging it invalidates the entire decision', async () => {
  const revise = (text: string) => fromPlainText(text, 'blocks', () => id(80));
  const start = { ...chapter, body: revise('Two bells.') };
  const local = revise('One bell.');
  let head = start;
  const { visit, unexpected } = setup(placed, { readDocument: async () => ok(head) });
  await visit.open();
  visit.edit({ title: 'Across the water', body: local });
  head = { ...updated, body: revise('Three bells.') };
  visit.observeHistoryHead(start, head.revisionId);
  const before = visit.snapshot();
  const comparison = (await visit.readComparison(before, new AbortController().signal))?.(before);
  expect(comparison?.changes?.map((row) => row.keep)).toEqual(['local', null]);
  expect(await comparison?.apply(new Map())).toBeNull();
  head = { ...head, revisionId: id(9), headRevisionId: id(9), title: 'Four bells' };
  expect(await comparison?.apply(new Map([[0, 'latest']]))).toBeUndefined();
  expect(visit.snapshot()).toBe(before);
  expect(visit.canSave()).toBe(false);
  expect(unexpected).toEqual([]);
});

test('same-account session replacement retires the draft and a late save cannot start a readback', async () => {
  let request: AbortSignal | undefined;
  const pending = Promise.withResolvers<{ ok: true; value: ReturnType<typeof exactTarget> }>();
  const { visit, replaceSession, unexpected } = setup(
    { kind: 'chapter', catalogueId },
    {
      createDocument: async (_, signal) => {
        request = signal;
        return pending.promise;
      },
      readDocument: async () => {
        unexpected.push('readback');
        return offline;
      },
    },
  );
  await visit.open();
  visit.edit({ title: chapter.title, body: chapter.body });
  const save = visit.save();
  replaceSession();
  expect(request?.aborted).toBe(true);
  pending.resolve(ok(exactTarget(chapter)));
  await save;
  await visit.retry();
  expect(visit.snapshot()).toMatchObject({ phase: 'ended', saved: null, working: { title: '' } });
  expect(unexpected).toEqual([]);
});

test('an unreachable retry does not turn an unknown command into a fresh creation', async () => {
  const writes: string[] = [];
  const { visit } = setup(
    { kind: 'chapter', catalogueId },
    {
      createDocument: async (request) => {
        writes.push(request.idempotencyKey);
        return writes.length === 1 ? lost : writes.length === 2 ? offline : ok(exactTarget(chapter));
      },
    },
  );
  await visit.open();
  visit.edit({ title: chapter.title, body: chapter.body });
  await visit.save();
  await visit.retry();
  expect(visit.snapshot().phase).toBe('uncertain');
  await visit.save();
  await visit.retry();
  expect(writes).toHaveLength(3);
  expect(new Set(writes).size).toBe(1);
  expect(visit.snapshot().saved).toEqual(chapter);
});

test('a different authorization epoch cannot receive the newly created private book', async () => {
  const { visit } = setup(
    { kind: 'create' },
    { createBook: async () => ok(exactTarget(opening)) },
    {
      readOwn: async () => ok({ ...owner, viewer: { ...viewer, authnEpoch: viewer.authnEpoch + 1 } }),
    },
  );
  await visit.open();
  visit.edit({ title: opening.title, body: opening.body });
  await visit.save();
  expect(visit.snapshot()).toMatchObject({ phase: 'ended', created: null, working: { title: '' } });
});

test('the returned second of two identical paragraphs keeps its ID after a local insertion and leaves a local edit intact', async () => {
  const saved = { ...chapter, body: fromPlainText('At dawn.\nAt dawn.', 'blocks') };
  const [first, second] = saved.body.doc.content!;
  const current = normalizeDocument({
    ...saved.body,
    doc: {
      type: 'doc',
      content: [
        ...fromPlainText('Before the bell.', 'blocks').doc.content!,
        { ...first!, content: [{ type: 'text', text: 'By noon.' }] },
        second!,
      ],
    },
  });
  const copy = await chapterCopy(saved);
  const twin = await chapterCopy({ ...saved, documentId: id(19) });
  if (typeof copy === 'string' || typeof twin === 'string') throw new Error('Missing review copy');
  const text = (await copy.file.text()).replace('[1] At dawn.', '[1] Early.').replace('[2] At dawn.', '[2] Late.');
  const file = new File([text], 'review.txt');
  expect(await twin.compare(file, current)).toBe('mismatch');
  const changes = await copy.compare(file, current);
  if (typeof changes === 'string') throw new Error(changes);
  expect(applyReview(current, changes, new Set([0, 1]))).toBeNull();
  const content = applyReview(current, changes, new Set([1]))?.doc.content;
  expect(content?.slice(0, 2)).toEqual(current.doc.content!.slice(0, 2));
  expect(content?.[2]).toEqual({ ...second, content: [{ type: 'text', text: 'Late.' }] });
});

test('a late return can locate a unique moved line but cannot attach a repeated one to the sole survivor', async () => {
  const sent = await chapterCopy({ ...chapter, body: fromPlainText('Lamps.\nAt sea.\nLamps.', 'blocks') });
  const now = await chapterCopy({ ...updated, body: fromPlainText('Lamps.\nChanged.\nAt sea.', 'blocks') });
  if (typeof sent === 'string' || typeof now === 'string') throw new Error('Missing handout');
  const original = retainedCopy(new Uint8Array(await sent.file.arrayBuffer()));
  const current = retainedCopy(new Uint8Array(await now.file.arrayBuffer()));
  const edited = (await sent.file.text()).replace('At sea.', 'At dusk.').replace('[3] Lamps.', '[3] West gate.');
  const returned = retainedCopy(new TextEncoder().encode(edited));
  const result = compareRetainedCopies(original, returned, current);
  expect(result.same).toBe(false);
  expect(result.changes.map(({ original, match, line }) => [original, match, line])).toEqual([
    [2, 'unique wording', 3],
    [3, 'repeated wording', undefined],
  ]);
  expect(() => compareRetainedCopies(current, returned, current)).toThrow();
});

test('two uses of one drawing need separate consent and a description cannot follow a moved image', async () => {
  const panel = (n: number, alt: string, conceal = false) => ({
    type: 'image',
    attrs: { id: id(n), src: id(30), title: 'private.png', width: 320, alt, conceal },
  });
  const content = [
    panel(31, 'Mara waits.'),
    ...chapter.body.doc.content!,
    panel(32, 'Mara boards.'),
    panel(33, 'Secret.', true),
  ];
  const body = normalizeDocument({ ...chapter.body, doc: { type: 'doc', content } });
  const saved = { ...chapter, body };
  const hidden = await chapterCopy(saved);
  const shared = await chapterCopy(saved, 'en', new Set([2, 0]));
  if (typeof hidden === 'string' || typeof shared === 'string') throw new Error('Missing review copy');
  expect(await hidden.file.text()).not.toContain('Mara');
  const text = await shared.file.text();
  expect(text).toContain('[1] ⟦ALT⟧ Mara waits.');
  expect(text).not.toMatch(/private\.png|Secret|00000000-/u);
  const returned = (s: string) => new File([s], 'review.txt');
  const edits = returned(text.replace('Mara waits.', 'Someone waits.').replace('Mara boards.', 'She boards.'));
  expect(await hidden.compare(edits, body)).toBe('mismatch');
  expect(await shared.compare(returned(text.replace('[4] ⟦—⟧', '[4] ⟦ALT⟧ Exposed')), body)).toBe('[4]');
  const changes = await shared.compare(edits, body);
  if (typeof changes === 'string') throw new Error(changes);
  const next = applyReview(body, changes, new Set([0]));
  expect(next?.doc.content?.[0]?.attrs).toEqual({ ...body.doc.content![0]!.attrs, alt: 'Someone waits.' });
  expect(next?.doc.content?.slice(1)).toEqual(body.doc.content!.slice(1));
  const shifted = normalizeDocument({ ...body, doc: { type: 'doc', content: [panel(34, 'A light.'), ...content] } });
  const moved = await shared.compare(edits, shifted);
  if (typeof moved === 'string') throw new Error(moved);
  expect(moved.map((change) => change.target)).toEqual([null, null]);
});

test('an intervening save blocks a returned draft and undo cannot discard later typing', async () => {
  let head = chapter;
  const { visit, unexpected } = setup(placed, { readDocument: async () => ok(head) });
  await visit.open();
  const state = visit.snapshot();
  const staged = visit.stageChapter(state, updated.body);
  if (!staged) throw new Error('Missing undo');
  visit.edit({ title: 'Still writing' });
  staged.undo();
  expect(visit.snapshot().working.title).toBe('Still writing');
  head = updated;
  expect(await visit.confirmChapter(visit.snapshot(), new AbortController().signal)).toBe(false);
  expect(visit.snapshot().error?.kind).toBe('stale');
  expect(visit.canSave()).toBe(false);
  expect(unexpected).toEqual([]);
  visit.dispose();
});

test('an open file review cannot take over a changed draft, its title or pending body', async () => {
  const { visit, unexpected } = setup({ kind: 'create' });
  await visit.open();
  const origin = visit.snapshot();
  const passage = { title: 'From the manuscript', body: chapter.body };
  visit.edit({ title: 'My title', licence: 'CC-BY-4.0', subjectIds: [id(12)] });
  const titled = visit.snapshot();
  expect(visit.startFromFile(origin, passage)).toBeUndefined();
  expect(visit.startFromFile(titled, passage)).toBeUndefined();
  const receipt = visit.startFromFile(titled, { ...passage, title: null });
  if (!receipt) throw new Error('Missing passage');
  expect(visit.snapshot().working).toEqual({ ...titled.working, body: passage.body });
  receipt.undo();
  expect(visit.snapshot()).toEqual(titled);
  visit.edit({}, 'pending');
  expect(visit.canStartFromFile()).toBe(false);
  visit.edit({ body: updated.body }, 'ready');
  expect(visit.startFromFile(visit.snapshot(), { ...passage, title: null })).toBeUndefined();
  expect(visit.snapshot().working.body).toBe(updated.body);
  expect(unexpected).toEqual([]);
  visit.dispose();
});

test('a historical scene cannot land in a gap after the working draft changes during the read', async () => {
  const source = { ...chapter, headRevisionId: updated.revisionId };
  let reads = 0;
  const { visit, unexpected } = setup(placed, {
    readDocument: async ({ revisionId }) => {
      if (revisionId !== source.revisionId) return ok(updated);
      reads++;
      return ok(source);
    },
  });
  await visit.open();
  const original = visit.snapshot();
  const pending = visit.insertScene(original, source, { first: 1, last: 1 }, 0, new AbortController().signal);
  expect(reads).toBe(1);
  visit.edit({ title: 'A later ending' });
  const typing = visit.snapshot();
  expect(await pending).toBeUndefined();
  expect(visit.snapshot()).toBe(typing);
  expect(typing.working.title).toBe('A later ending');
  expect(typing.working.body).toEqual(original.working.body);
  expect(unexpected).toEqual([]);
  visit.dispose();
});

test('a changed outline can be left behind to combine two edits in the same private chapter', async () => {
  const body = (text: string) => {
    let block = 90;
    return fromPlainText(text, 'blocks', () => id(++block));
  };
  const start = { ...chapter, body: body('Fog.\nDawn.') };
  const local = body('Mist.\nDawn.');
  let head = start;
  let revision = structure;
  const saves: Parameters<ManuscriptNative['reviseDocument']>[0][] = [];
  const { visit, unexpected } = setup(
    placed,
    {
      readDocument: async () => ok(head),
      reviseDocument: async (input) => {
        saves.push(input);
        head = { ...head, ...input.body, revisionId: id(12), headRevisionId: id(12) };
        return ok(exactTarget(head));
      },
    },
    { readOwn: async () => ok({ ...owner, item: { ...owner.item, headRevisionId: revision } }) },
  );
  await visit.open();
  visit.edit({ body: local });
  head = { ...updated, body: body('Fog.\nNoon.') };
  visit.observeHistoryHead(start, head.revisionId);
  const compare = async () => (await visit.readComparison(visit.snapshot(), visit.signal))?.(visit.snapshot()) ?? null;
  const first = await compare();
  revision = id(13);
  await first?.apply(new Map());
  expect(visit.snapshot()).toMatchObject({ outlineConflict: 'changed', working: { body: local }, dirty: true });
  expect(visit.returnPlacement()).toBeNull();
  expect(await compare()).toBeNull();
  visit.continuePrivately(visit.snapshot());
  const reviewed = await compare();
  await reviewed?.apply(new Map());
  expect(saves).toHaveLength(0);
  await visit.save();
  expect(saves).toMatchObject([
    { documentId: chapter.documentId, expectedRevisionId: updated.revisionId, body: { body: body('Mist.\nNoon.') } },
  ]);
  await visit.review('Chapter one');
  expect(visit.snapshot()).toMatchObject({ dirty: false, review: null, outlineConflict: 'detached' });
  expect(unexpected).toEqual([]);
});

test('a first chapter resumes in the same tab without issuing a save, but a lost save stays review-only', async () => {
  const { installPostReadingDom } = await import('../../tests/post-reading-dom');
  const dom = installPostReadingDom();
  const { chapterTab } = await import('./chapter-tab');
  const { protectChapter } = await import('./use-chapter-recovery');
  const target = { kind: 'chapter', catalogueId } as const;
  const open = () => chapterTab(viewer, target, null, 'tab', window.sessionStorage);
  const draft = { title: 'Crossing', body: fromPlainText('Fog at dawn.', 'blocks') };
  const first = setup(target);
  const second = setup(target, { createDocument: async () => lost });
  const third = setup(target);
  try {
    await first.visit.open();
    const capture = protectChapter(first.visit, open(), true, () => {});
    first.visit.edit(draft);
    window.dispatchEvent(new Event('pagehide'));
    capture.dispose();
    expect(first.unexpected).toEqual([]);
    await second.visit.open();
    const successor = protectChapter(second.visit, open(), true, () => {});
    expect(second.visit.snapshot()).toMatchObject({ dirty: true, working: draft });
    expect(second.unexpected).toEqual([]);
    await second.visit.save();
    successor.dispose();
    expect(second.visit.snapshot().phase).toBe('uncertain');
    await third.visit.open();
    const issues: unknown[] = [];
    const recovery = protectChapter(third.visit, open(), true, (problem) => issues.push(problem));
    expect(third.visit.snapshot().dirty).toBe(false);
    expect(issues[0]).toMatchObject({ copy: { uncertain: true, writing: draft } });
    expect(third.unexpected).toEqual([]);
    recovery.dispose();
  } finally {
    for (const editor of [first, second, third]) editor.visit.dispose();
    await dom.restore();
  }
});

test('combining two edits and undoing the merge move the same tab copy with the reviewed baseline', async () => {
  const { installPostReadingDom } = await import('../../tests/post-reading-dom');
  const dom = installPostReadingDom();
  const { chapterTab } = await import('./chapter-tab');
  const { protectChapter } = await import('./use-chapter-recovery');
  const body = (text: string) => {
    let block = 130;
    return fromPlainText(text, 'blocks', () => id(++block));
  };
  const before = { ...chapter, body: body('Fog.\nDawn.') };
  const after = { ...updated, body: body('Fog.\nNoon.') };
  let head = before;
  const { visit, unexpected } = setup(placed, { readDocument: async () => ok(head) });
  const copy = () => chapterTab(viewer, placed, visit.snapshot().saved, 'tab', window.sessionStorage);
  const issues: unknown[] = [];
  const protect = () =>
    protectChapter(visit, copy(), true, (issue) => {
      if (issue) issues.push(issue);
    });
  let guard: ReturnType<typeof protect> | undefined;
  try {
    await visit.open();
    guard = protect();
    visit.edit({ body: body('Mist.\nDawn.') });
    window.dispatchEvent(new Event('pagehide'));
    expect(copy().copy?.same).toBe(true);
    head = after;
    visit.observeHistoryHead(before, after.revisionId);
    const compare = await visit.readComparison(visit.snapshot(), visit.signal);
    const result = await compare?.(visit.snapshot())?.apply(new Map());
    if (!result) throw new Error('The independent paragraph edits should combine');
    guard.dispose();
    guard = protect();
    expect(copy().copy).toMatchObject({ same: true, writing: { body: body('Mist.\nNoon.') } });
    result.undo();
    guard.dispose();
    guard = protect();
    expect(copy().copy).toMatchObject({ same: true, writing: { body: body('Mist.\nDawn.') } });
    expect(issues).toEqual([]);
    expect(unexpected).toEqual([]);
  } finally {
    guard?.dispose();
    visit.dispose();
    await dom.restore();
  }
});

test('a chapter can use a released or expired slot without competing for another live draft', async () => {
  const { installPostReadingDom } = await import('../../tests/post-reading-dom');
  const dom = installPostReadingDom();
  const { chapterTab } = await import('./chapter-tab');
  const { chapterSlots } = await import('../editor/browser-writing-preference');
  try {
    const storage = window.sessionStorage;
    const open = (n: number) =>
      chapterTab(
        viewer,
        { ...placed, placement: { ...placed.placement, occurrenceId: id(n) } },
        chapter,
        'tab',
        storage,
      );
    const first = open(20);
    const second = open(21);
    expect(first.keep(chapter, false)).toBe(true);
    expect(second.keep({ ...chapter, title: 'New moon' }, false)).toBe(true);
    const original = storage.getItem(chapterSlots[0])!;
    const waiting = open(22);
    const earlier = storage.getItem(chapterSlots[1])!;
    storage.setItem(
      chapterSlots[1],
      JSON.stringify({ ...JSON.parse(earlier), created: Date.now() - 8 * 60 * 60 * 1000 }),
    );
    expect(waiting.keep({ ...chapter, title: 'Ebb tide' }, false)).toBe(true);
    expect(open(22).copy?.writing.title).toBe('Ebb tide');
    expect(storage.getItem(chapterSlots[0])).toBe(original);
    expect(second.owns()).toBe(false);
    storage.setItem(chapterSlots[1], earlier);
    second.clear();
    expect(second.keep(chapter, false)).toBe(false);
    expect(storage.getItem(chapterSlots[1])).toBe(earlier);
  } finally {
    await dom.restore();
  }
});

test('elapsed time alone cannot reclaim a checkpoint while its editor still holds it', async () => {
  const { installPostReadingDom } = await import('../../tests/post-reading-dom');
  const dom = installPostReadingDom();
  const { chapterTab } = await import('./chapter-tab');
  const storage = window.sessionStorage;
  const open = (n: number) =>
    chapterTab(viewer, { ...placed, placement: { ...placed.placement, occurrenceId: id(n) } }, chapter, 'tab', storage);
  const first = open(30);
  const idle = open(31);
  const releaseFirst = first.mount();
  const releaseIdle = idle.mount();
  const now = Date.now();
  const clock = spyOn(Date, 'now').mockReturnValue(now);
  try {
    expect(first.keep(chapter, false)).toBe(true);
    expect(idle.keep(chapter, false)).toBe(true);
    const waiting = open(32);
    clock.mockReturnValue(now + 8 * 60 * 60 * 1000);
    expect(waiting.keep(chapter, false)).toBe(false);
    expect(open(33).keep(chapter, false)).toBe(false);
    expect(first.keep({ ...chapter, title: 'Still open' }, false)).toBe(true);
    releaseIdle();
    expect(waiting.keep(chapter, false)).toBe(true);
    expect(first.owns()).toBe(true);
    expect(idle.owns()).toBe(false);
  } finally {
    clock.mockRestore();
    releaseIdle();
    releaseFirst();
    await dom.restore();
  }
});

test('unsupported changes keep the last recoverable prose for comparison without renewing or restoring it', async () => {
  const { installPostReadingDom } = await import('../../tests/post-reading-dom');
  const dom = installPostReadingDom();
  const { chapterTab } = await import('./chapter-tab');
  const { protectChapter } = await import('./use-chapter-recovery');
  const open = () => chapterTab(viewer, placed, chapter, 'tab', window.sessionStorage);
  const first = setup(placed, { readDocument: async () => ok(chapter) });
  const next = setup(placed, { readDocument: async () => ok(chapter) });
  try {
    await first.visit.open();
    const capture = protectChapter(first.visit, open(), true, () => {});
    first.visit.edit({ title: 'Across the water' });
    window.dispatchEvent(new Event('pagehide'));
    const saved = open().copy!;
    expect(saved.same).toBe(true);
    first.visit.edit({ licence: 'CC0-1.0', title: 'Ineligible' });
    window.dispatchEvent(new Event('pagehide'));
    capture.dispose();
    expect(open().copy).toMatchObject({ same: false, created: saved.created, writing: { title: 'Across the water' } });
    await next.visit.open();
    const issues: unknown[] = [];
    const guard = protectChapter(next.visit, open(), true, (issue) => issues.push(issue));
    expect(next.visit.snapshot().dirty).toBe(false);
    expect(issues[0]).toMatchObject({ copy: { same: false, writing: { title: 'Across the water' } } });
    guard.dispose();
  } finally {
    first.visit.dispose();
    next.visit.dispose();
    await dom.restore();
  }
});

test('the chapter, placement, language, baseline and permission govern a tab copy, even after another writer wins', async () => {
  const { installPostReadingDom } = await import('../../tests/post-reading-dom');
  const dom = installPostReadingDom();
  const { chapterTab } = await import('./chapter-tab');
  const { chapterSlots, setChapterRecovery, chapterPermission } = await import('../editor/browser-writing-preference');
  try {
    const storage = window.sessionStorage;
    const placement = {
      occurrenceId: id(18),
      title: chapter.title,
      language: 'en',
      revisionId: structure,
      target: exactTarget(chapter),
    };
    const target = { kind: 'chapter', catalogueId, documentId: chapter.documentId, placement } as const;
    const read = () => chapterTab(viewer, target, chapter, 'tab', storage);
    const older = read();
    const replacement = read();
    expect(replacement.keep({ ...chapter, title: 'Evening' }, false)).toBe(true);
    expect(older.keep(chapter, false)).toBe(false);
    older.clear();
    expect(read().copy?.writing.title).toBe('Evening');
    const changed = { ...chapter, revisionId: id(28) };
    expect(chapterTab(viewer, target, changed, 'tab', storage).copy?.same).toBe(false);
    const translated = { ...target, placement: { ...placement, language: 'es' } };
    const other = chapterTab(viewer, translated, chapter, 'tab', storage);
    expect(other.copy).toBeUndefined();
    expect(other.keep(chapter, false)).toBe(true);
    const third = { ...target, placement: { ...placement, occurrenceId: id(19) } };
    const waiting = chapterTab(viewer, third, chapter, 'tab', storage);
    expect(waiting.keep(chapter, false)).toBe(false);
    other.clear();
    expect(waiting.keep(chapter, false)).toBe(true);
    const raw = storage.getItem(chapterSlots[0])!;
    expect(setChapterRecovery(false)).toBe(true);
    expect(storage.getItem(chapterSlots[0])).toBeNull();
    expect(setChapterRecovery(true)).toBe(true);
    storage.setItem(chapterSlots[0], raw);
    expect(chapterTab(viewer, target, chapter, chapterPermission()!, storage).copy).toBeUndefined();
  } finally {
    await dom.restore();
  }
});
