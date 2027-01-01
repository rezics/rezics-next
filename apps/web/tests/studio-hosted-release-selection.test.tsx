import { closeResourceDetails, openResourceDetails } from './support/resource-details';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as v from 'valibot';
import { createKernelClient } from '@rezics/client';
import type { HostedOutlineWindowNative, HostedOwnedBook } from '../src/studio/hosted-contract';
import type { HistoricalReaderObservation, HistoricalReaderSource } from '../src/threads/historical-reader-provenance';
import { HostedReleasePreparationVisit, type ReleaseTransport } from '../src/studio/hosted-release-preparation';
import { createReleaseCommand } from '../src/studio/hosted-release-preparation-native';
import {
  releaseRequest,
  type ReleaseProgress,
  type ReleaseRequest,
} from '../src/studio/hosted-release-preparation-contract';
import { releaseCopy } from '../src/studio/hosted-release-preparation-copy';
import { releaseSelectionCopy } from '../src/studio/hosted-release-selection-copy';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { getByRole, queryByRole, getByText, waitFor } = await import('@testing-library/dom');
const { default: userEvent } = await import('@testing-library/user-event');
const { HostedReleasePreparationView } = await import('../src/studio/hosted-release-preparation-view');
afterAll(() => dom.restore());
const id = (n: number) => `00000000-0000-8000-8000-12ab${String(n).padStart(8, '0')}`;
const owner: HostedOwnedBook = {
  viewer: { accountId: id(10), authnEpoch: 2 },
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  item: {
    catalogueId: id(1),
    threadId: id(2),
    postRevisionId: id(3),
    headRevisionId: id(4),
    publicationId: id(5),
    title: 'Field notes',
    postVisibility: 'published',
    createdAt: '2026-11-13T09:00:00Z',
  },
};
function session() {
  let observation: HistoricalReaderObservation = {
    sourceId: 'author',
    generation: 1,
    dataUpdateCount: 1,
    dataUpdatedAt: 1,
    state: 'signed-in',
    subject: owner.viewer.accountId,
    credentialMode: 'session',
    healthy: true,
    csrfReady: true,
  };
  const listeners = new Set<() => void>();
  const source: HistoricalReaderSource = {
    id: 'author',
    read: () => observation,
    revision: () => observation.generation,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    source,
    replace: () => {
      observation = { ...observation, generation: observation.generation + 1 };
      for (const listener of listeners) listener();
    },
  };
}
function progress(
  stageId: string,
  count = '0',
  state: ReleaseProgress['stage']['state'] = 'collecting',
): ReleaseProgress {
  return {
    catalogueId: id(1),
    stageId,
    stage: {
      locator: { catalogueId: id(1), stageId },
      mode: 'selection',
      state,
      sourceRevisionId: id(4),
      expectedHeadRevisionId: id(4),
      expectedPublicationId: id(5),
      inputVersion: count === '0' ? '0' : '1',
      inputCount: count,
      settledInputCount: '0',
      candidateCount: '0',
      sourceFrontier: '-1',
      sourceExhausted: false,
      closureFrontier: '-1',
      closureCheckedCount: '0',
      closureMissingCount: '0',
      failure: null,
    },
    candidate: null,
    candidateReady: false,
  };
}
const original: HostedOwnedBook = {
  viewer: owner.viewer,
  scope: owner.scope,
  item: {
    catalogueId: id(1),
    threadId: null,
    documentRevisionId: id(3),
    publishedRevisionId: id(3),
    openingChanged: false,
    headRevisionId: id(4),
    publicationId: id(5),
    title: 'Field notes',
    visibility: 'published',
    createdAt: owner.item.createdAt,
  },
};

function pages(book: HostedOwnedBook = owner): HostedOutlineWindowNative {
  return {
    readOutlineWindow: mock(async ({ revision, cursor }) => ({
      ok: true,
      value: {
        ...revision,
        items:
          cursor === null
            ? [
                {
                  occurrenceId: id(60),
                  kind: 'part',
                  parentId: null,
                  position: 0,
                  availability: 'available',
                  title: 'Northern coast',
                  target: null,
                },
              ]
            : [
                {
                  occurrenceId: id(61),
                  kind: 'chapter',
                  parentId: id(60),
                  position: 0,
                  availability: 'available',
                  title: 'Tide pools',
                  target: { threadId: id(70), postId: id(71), revisionId: id(72), sha256: 'a'.repeat(64) },
                  selectedLanguage: 'fr',
                },
                { occurrenceId: id(62), kind: 'chapter', parentId: id(60), position: 1, availability: 'unavailable' },
                {
                  occurrenceId: id(63),
                  kind: 'chapter',
                  parentId: id(60),
                  position: 2,
                  availability: 'available',
                  title: 'The quiet bay',
                  target:
                    book.item.threadId === null
                      ? { catalogueId: id(1), documentId: id(74), revisionId: id(75), sha256: 'b'.repeat(64) }
                      : { threadId: id(73), postId: id(74), revisionId: id(75), sha256: 'b'.repeat(64) },
                },
              ],
        nextCursor: cursor === null ? 'exact-page-two' : null,
      },
    })),
  };
}

test('author adds two exact pages, replays the identical lost batch and explicitly freezes without changing the published release', async () => {
  const calls: { url: string; key: string | null; body: Record<string, unknown> }[] = [];
  let stageId = '';
  let inputs = 0;
  let lost = false;
  const receipts = new Map<string, ReleaseProgress>();
  const native: ReleaseTransport = {
    readOwn: mock(async () => ({ ok: true, value: original })),
    command: createReleaseCommand(
      createKernelClient('https://kernel.test', {
        fetch: (async (input, init) => {
          const request = new Request(input, init);
          const url = request.url;
          const body = (await request.json()) as Record<string, unknown>;
          const key = request.headers.get('idempotency-key');
          calls.push({ url, key, body });
          const retained = receipts.get(key!);
          if (retained) return Response.json(retained);
          if (url.endsWith(':prepareRelease')) {
            stageId = body.stageId as string;
            return Response.json(progress(stageId), { status: 202 });
          }
          if (url.endsWith(':appendSelectionBatch')) {
            const ids = body.occurrenceIds as string[];
            inputs += ids.length;
            const value = {
              ...progress(stageId, String(inputs)),
              batch: {
                replayed: false,
                inputVersion: String(inputs),
                firstInputPosition: String(inputs - ids.length),
                itemCount: ids.length,
              },
            };
            receipts.set(key!, value);
            if (!lost) {
              lost = true;
              throw new TypeError('lost committed batch response');
            }
            return Response.json(value);
          }
          return Response.json(progress(stageId, String(inputs), 'building'));
        }) as typeof fetch,
      }),
    ),
  };
  const selectionNative = pages(original);
  const visit = new HostedReleasePreparationVisit({
    owner: original,
    source: session().source,
    csrfToken: 'csrf',
    locale: 'en',
    native,
    selectionNative,
  });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const copy = releaseSelectionCopy.en;
  const user = userEvent.setup({ document });
  try {
    await act(async () => root.render(<HostedReleasePreparationView visit={visit} locale="en" />));
    await act(async () => {
      getByRole(container, 'button', { name: copy.start }).click();
      await waitFor(() =>
        expect(visit.snapshot()).toMatchObject({
          phase: 'selecting',
          busy: false,
          selection: { outline: { kind: 'ready' } },
        }),
      );
    });
    expect(calls[0]!.body).toMatchObject({
      mode: 'selection',
      expectedRevisionId: id(4),
      expectedPublicationId: id(5),
    });
    await act(async () => visit.freezeSelection());
    expect(calls).toHaveLength(1);
    expect(queryByRole(container, 'button', { name: copy.freeze })).toBeNull();
    await act(async () => user.click(getByRole(container, 'checkbox', { name: /Northern coast/ })));
    await act(async () => {
      getByRole(container, 'button', { name: copy.next }).click();
      await waitFor(() =>
        expect(visit.snapshot()).toMatchObject({
          phase: 'unknown',
          pending: { kind: 'append', body: { occurrenceIds: [id(60)] } },
        }),
      );
    });
    await act(async () => {
      await visit.freezeSelection();
      await visit.loadSelectionPage('next');
      visit.choosePlacement(id(60));
      await visit.readProgress();
    });
    expect(calls).toHaveLength(2);
    expect(selectionNative.readOutlineWindow).toHaveBeenCalledTimes(1);
    await act(async () => {
      getByRole(container, 'button', { name: releaseCopy.en.retry }).click();
      await waitFor(() =>
        expect(visit.snapshot()).toMatchObject({
          phase: 'selecting',
          selection: { occurrenceIds: [], outline: { kind: 'ready', cursor: 'exact-page-two' } },
          progress: { stage: { inputCount: '1' } },
        }),
      );
    });
    expect(calls[2]).toEqual(calls[1]);
    expect(String(calls[1]!.body.batchId).slice(24, 28)).toBe('12ab');
    expect(queryByRole(container, 'checkbox', { name: /Northern coast/ })).toBeNull();
    expect(getByText(container, copy.languageScope)).toBeDefined();
    const chapter = getByRole(container, 'checkbox', { name: /Tide pools/ });
    const unlabelled = getByRole(container, 'checkbox', { name: /The quiet bay/ });
    const unavailable = getByRole(container, 'checkbox', { name: /Unavailable placement/ });
    expect(getByText(chapter.closest('li')!, 'fr')).toBeDefined();
    expect(getByText(unlabelled.closest('li')!, copy.unlabelledLanguage)).toBeDefined();
    const post = await openResourceDetails(chapter.closest('li')!, 'Technical details');
    expect(getByText(post, id(72))).toBeDefined();
    expect(getByText(post, 'Post ID')).toBeDefined();
    await closeResourceDetails(post);
    const manuscript = await openResourceDetails(unlabelled.closest('li')!, 'Technical details');
    expect(getByText(manuscript, 'Manuscript ID')).toBeDefined();
    expect(getByText(manuscript, id(74))).toBeDefined();
    await closeResourceDetails(manuscript);
    expect(unavailable.getAttribute('aria-disabled')).toBe('true');
    expect(unavailable.closest('li')!.textContent).not.toContain(copy.defaultLanguage);
    await act(async () => user.click(chapter));
    await act(async () => user.click(unlabelled));
    await act(async () => visit.freezeSelection());
    expect(calls).toHaveLength(3);
    await act(async () => {
      getByRole(container, 'button', { name: copy.add }).click();
      await waitFor(() =>
        expect(visit.snapshot()).toMatchObject({
          phase: 'selecting',
          selection: { occurrenceIds: [] },
          progress: { stage: { inputCount: '3' } },
        }),
      );
    });
    expect(calls.at(-1)!.body.occurrenceIds).toEqual([id(61), id(63)]);
    await act(async () => {
      getByRole(container, 'button', { name: copy.freeze }).click();
      await waitFor(() => expect(visit.snapshot()).toMatchObject({ phase: 'paused', running: false, selection: null }));
    });
    expect(calls.at(-2)!.url).toEndWith(':freezeSelection');
    expect(calls.at(-2)!.body).toEqual({ expectedInputCount: '3' });
    // A repeated building checkpoint must not keep starting new steps.
    expect(calls.at(-1)!.url).toEndWith(':advance');
    expect(queryByRole(container, 'checkbox')).toBeNull();
    expect(queryByRole(container, 'button', { name: /publish|activate/i })).toBeNull();
    expect(original.item.publicationId).toBe(id(5));
    expect(selectionNative.readOutlineWindow).toHaveBeenCalledWith(
      {
        revision: { catalogueId: id(1), revisionId: id(4), kind: 'structure', sourceRevisionId: null },
        cursor: 'exact-page-two',
      },
      expect.any(AbortSignal),
    );
  } finally {
    await act(async () => {
      visit.dispose();
      root.unmount();
    });
    container.remove();
  }
});

test('locator-only resume keeps native counts, freezes retained input and explains native closure recovery', async () => {
  const stageId = id(40);
  const commands: ReleaseRequest[] = [];
  const selectionNative = pages();
  let currentOwner = owner;
  const visit = new HostedReleasePreparationVisit({
    owner,
    source: session().source,
    csrfToken: 'csrf',
    locale: 'en',
    stageId,
    selectionNative,
    native: {
      readOwn: async () => ({ ok: true, value: currentOwner }),
      command: async (input) => {
        commands.push(input);
        const value = progress(
          stageId,
          '9007199254740993',
          input.kind === 'advance' ? 'failed' : input.kind === 'freeze' ? 'building' : 'collecting',
        );
        if (input.kind === 'progress' && input.body.checkOccurrenceIds) value.savedOccurrenceIds = [];
        if (input.kind === 'advance') {
          value.stage.failure = 'missing_ancestor';

          value.stage.closureMissingCount = '1';
        }
        return { ok: true, value };
      },
    },
  });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<HostedReleasePreparationView visit={visit} locale="en" />);
      await visit.readProgress();
    });
    expect(getByRole(container, 'button', { name: /Next · Page 2 · Exact draft outline page/ })).toBeDefined();
    expect(getByText(container, '9,007,199,254,740,993')).toBeDefined();
    expect(selectionNative.readOutlineWindow).toHaveBeenCalledWith(
      {
        revision: { catalogueId: id(1), revisionId: id(4), kind: 'structure', sourceRevisionId: null },
        cursor: null,
      },
      expect.any(AbortSignal),
    );
    await act(async () => visit.freezeSelection());
    expect(getByRole(container, 'alert').textContent).toBe(releaseSelectionCopy.en.missing);
    expect(commands.map((input) => input.kind)).toEqual(['progress', 'progress', 'freeze', 'advance']);
    expect(commands[1]).toMatchObject({ expectedMode: 'selection', body: { checkOccurrenceIds: [id(60)] } });
    expect(commands[2]).toMatchObject({ body: { expectedInputCount: '9007199254740993' } });
    expect(queryByRole(container, 'button', { name: releaseCopy.en.seal })).toBeNull();
    currentOwner = { ...owner, item: { ...owner.item, headRevisionId: id(9) } };
    await act(async () => visit.refreshReview());
    expect(visit.snapshot()).toMatchObject({
      phase: 'review',
      stageId: null,
      owner: { item: { headRevisionId: id(9), publicationId: id(5) } },
    });
  } finally {
    await act(async () => {
      visit.dispose();
      root.unmount();
    });
    container.remove();
  }
});

test('reload resumes the same selected stage and adds another exact outline page', async () => {
  const commands: ReleaseRequest[] = [];
  const selectionNative = pages();
  let inputCount = 0;
  let stageId = '';
  const native: ReleaseTransport = {
    readOwn: mock(async () => ({ ok: true, value: owner })),
    command: async (input) => {
      commands.push(input);
      stageId = input.stageId;
      if (input.kind === 'append') {
        const firstInputPosition = String(inputCount);
        inputCount += input.body.occurrenceIds.length;
        return {
          ok: true,
          value: {
            ...progress(stageId, String(inputCount)),
            batch: {
              replayed: false,
              inputVersion: String(inputCount),
              firstInputPosition,
              itemCount: input.body.occurrenceIds.length,
            },
          },
        };
      }
      if (input.kind === 'progress' && input.body.checkOccurrenceIds)
        return {
          ok: true,
          value: {
            ...progress(stageId, String(inputCount)),
            savedOccurrenceIds: input.body.checkOccurrenceIds.filter((idValue) => idValue === id(60)),
          },
        };
      if (input.kind === 'freeze' || input.kind === 'advance')
        return { ok: true, value: progress(stageId, String(inputCount), 'building') };
      return { ok: true, value: progress(stageId, String(inputCount)) };
    },
  };
  const firstVisit = new HostedReleasePreparationVisit({
    owner,
    source: session().source,
    csrfToken: 'csrf',
    locale: 'en',
    native,
    selectionNative,
  });
  await firstVisit.start('selection');
  firstVisit.choosePlacement(id(60));
  await firstVisit.appendSelection();
  expect(inputCount).toBe(1);
  const retained = firstVisit.snapshot();
  if (retained.kind !== 'active' || !retained.stageId) throw new Error('Missing acknowledged selection stage');
  expect(retained.phase).toBe('selecting');
  const retainedStageId = retained.stageId;
  expect(retainedStageId).toBe(stageId);
  firstVisit.dispose();

  const resumed = new HostedReleasePreparationVisit({
    owner,
    source: session().source,
    csrfToken: 'csrf',
    locale: 'en',
    native,
    selectionNative,
    stageId: retainedStageId,
  });
  try {
    await resumed.readProgress();
    expect(resumed.snapshot()).toMatchObject({
      kind: 'active',
      phase: 'selecting',
      stageId: retainedStageId,
      progress: { stage: { inputCount: '1', sourceRevisionId: id(4), expectedPublicationId: id(5) } },
    });
    expect(selectionNative.readOutlineWindow).toHaveBeenLastCalledWith(
      {
        revision: { catalogueId: id(1), revisionId: id(4), kind: 'structure', sourceRevisionId: null },
        cursor: null,
      },
      expect.any(AbortSignal),
    );
    resumed.choosePlacement(id(60));
    expect(resumed.snapshot()).toMatchObject({ selection: { occurrenceIds: [], saved: [id(60)] } });
    await resumed.loadSelectionPage('next');
    resumed.choosePlacement(id(61));
    expect(resumed.snapshot()).toMatchObject({
      selection: { required: [], occurrenceIds: [id(61)] },
    });
    resumed.choosePlacement(id(61));
    expect(resumed.snapshot()).toMatchObject({ selection: { required: [], occurrenceIds: [] } });
    resumed.choosePlacement(id(61));
    await resumed.appendSelection();
    expect(commands.at(-1)).toMatchObject({
      kind: 'append',
      stageId: retainedStageId,
      body: { occurrenceIds: [id(61)], expectedInputCount: '1' },
    });
    await resumed.freezeSelection();
    expect(inputCount).toBe(2);
    expect(resumed.snapshot()).toMatchObject({
      phase: 'paused',
      stageId: retainedStageId,
      progress: { stage: { state: 'building', inputCount: '2' } },
    });
  } finally {
    resumed.dispose();
  }
});

test('a changed draft or release pointer blocks outline recovery and new selection input', async () => {
  for (const currentOwner of [
    { ...owner, item: { ...owner.item, headRevisionId: id(9) } },
    { ...owner, item: { ...owner.item, publicationId: id(9) } },
  ]) {
    const stageId = id(40);
    const selectionNative = pages();
    const commands: ReleaseRequest[] = [];
    const visit = new HostedReleasePreparationVisit({
      owner,
      source: session().source,
      csrfToken: 'csrf',
      locale: 'en',
      stageId,
      selectionNative,
      native: {
        readOwn: async () => ({ ok: true, value: currentOwner }),
        command: async (input) => {
          commands.push(input);
          return { ok: true, value: progress(stageId, '1') };
        },
      },
    });
    try {
      await visit.readProgress();
      visit.choosePlacement(id(61));
      await visit.appendSelection();
      expect(visit.snapshot()).toMatchObject({ kind: 'active', phase: 'stale', stageId });
      expect(selectionNative.readOutlineWindow).not.toHaveBeenCalled();
      expect(commands.map((input) => input.kind)).toEqual(['progress']);
    } finally {
      visit.dispose();
    }
  }
});

test('selection transport refuses wrong stage or mode and unacknowledged batches; stale input retires pages and source replacement discards late replies', async () => {
  const stageId = id(40);
  const request: ReleaseRequest = {
    kind: 'append',
    catalogueId: id(1),
    stageId,
    expectedViewer: owner.viewer,
    expectedMode: 'selection',
    idempotencyKey: crypto.randomUUID(),
    body: { batchId: id(50), expectedInputCount: '0', occurrenceIds: [id(61)] },
  };
  expect(v.is(releaseRequest, request)).toBe(true);
  const good = {
    ...progress(stageId, '1'),
    batch: { replayed: true, inputVersion: '1', firstInputPosition: '0', itemCount: 1 },
  };
  for (const reply of [
    { ...good, stageId: id(41) },
    { ...good, stage: { ...good.stage, mode: 'whole' } },
    progress(stageId, '1'),
    { ...good, batch: { ...good.batch, itemCount: 2 } },
  ]) {
    const command = createReleaseCommand(
      createKernelClient('https://kernel.test', { fetch: (async () => Response.json(reply)) as typeof fetch }),
    );
    expect(await command(request, new AbortController().signal, '')).toMatchObject({
      ok: false,
      error: { kind: 'uncertain' },
    });
  }
  for (const status of [412, 409]) {
    const identity = session();
    const visit = new HostedReleasePreparationVisit({
      owner,
      source: identity.source,
      csrfToken: 'csrf',
      locale: 'en',
      selectionNative: pages(),
      native: {
        readOwn: async () => ({ ok: true, value: owner }),
        command: async (input, signal, csrf) =>
          input.kind === 'start'
            ? { ok: true, value: progress(input.stageId) }
            : createReleaseCommand(
                createKernelClient('https://kernel.test', {
                  fetch: (async () => Response.json({ code: 'rejected' }, { status })) as typeof fetch,
                }),
              )(input, signal, csrf),
      },
    });
    await visit.start('selection');
    visit.choosePlacement(id(60));
    await visit.appendSelection();
    expect(visit.snapshot()).toMatchObject({
      phase: status === 412 ? 'stale' : 'invalid',
      selection: null,
      pending: null,
    });
    await visit.freezeSelection();
    await visit.refreshReview();
    expect(visit.snapshot()).toMatchObject({ phase: 'review', stageId: null });
    visit.dispose();
  }
  const identity = session();
  const dispatched = Promise.withResolvers<{ signal: AbortSignal; stageId: string }>();
  const response = Promise.withResolvers<{ ok: true; value: ReleaseProgress }>();
  const visit = new HostedReleasePreparationVisit({
    owner,
    source: identity.source,
    csrfToken: 'csrf',
    locale: 'en',
    selectionNative: pages(),
    native: {
      readOwn: async () => ({ ok: true, value: owner }),
      command: async (input, requestSignal) => {
        if (input.kind === 'start') return { ok: true, value: progress(input.stageId) };
        expect(input.kind).toBe('append');
        dispatched.resolve({ signal: requestSignal, stageId: input.stageId });
        return response.promise;
      },
    },
  });
  await visit.start('selection');
  visit.choosePlacement(id(60));
  const appending = visit.appendSelection();
  const { signal, stageId: pendingStage } = await dispatched.promise;
  expect(signal.aborted).toBe(false);
  identity.replace();
  expect(signal.aborted).toBe(true);
  response.resolve({ ok: true, value: { ...progress(pendingStage, '1'), batch: good.batch } });
  await appending;
  expect(visit.snapshot()).toEqual({ kind: 'ended', reason: 'session' });
});

test('resuming an original selection discards a replaced owner epoch before reading chapter names', async () => {
  const selectionNative = pages(original);
  const visit = new HostedReleasePreparationVisit({
    owner: original,
    source: session().source,
    csrfToken: 'csrf',
    locale: 'en',
    stageId: id(40),
    selectionNative,
    native: {
      readOwn: async () => ({ ok: true, value: { ...original, viewer: { ...original.viewer, authnEpoch: 3 } } }),
      command: async () => ({ ok: true, value: progress(id(40)) }),
    },
  });
  try {
    await visit.readProgress();
    expect(selectionNative.readOutlineWindow).not.toHaveBeenCalled();
    expect(visit.snapshot()).toEqual({ kind: 'ended', reason: 'denied' });
  } finally {
    visit.dispose();
  }
});
