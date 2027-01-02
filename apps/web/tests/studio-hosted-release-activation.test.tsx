import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as v from 'valibot';
import type { Locale } from '../src/paraglide/runtime.js';
import type { HistoricalReaderObservation, HistoricalReaderSource } from '../src/threads/historical-reader-provenance';
import type { HostedOwnedBook } from '../src/studio/hosted-contract';
import type { StudioResult } from '../src/studio/contract';
import {
  releaseProgress,
  releaseReadiness,
  type ReleaseProgress,
} from '../src/studio/hosted-release-preparation-contract';
import {
  activationRequest,
  comparisonPage,
  type ActivationProgress,
  type ActivationRequest,
  type ComparisonBody,
  type ComparisonPage,
  type ComparisonRequest,
  type HostedReleaseActivationOperations,
} from '../src/studio/hosted-release-activation-contract';
import { createHostedReleaseActivationTransport } from '../src/studio/hosted-release-activation-native';
import { HostedReleaseActivationVisit, preparedActivationReview } from '../src/studio/hosted-release-activation';
import { sealedStageLocator } from '../src/studio/hosted-release-preparation-locator';
import { HostedReleasePreparationVisit } from '../src/studio/hosted-release-preparation';
import { activationCopy } from '../src/studio/hosted-release-activation-copy';
import { comparisonCopy } from '../src/studio/hosted-release-comparison-copy';
import { releaseCopy } from '../src/studio/hosted-release-preparation-copy';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { openResourceDetails, closeResourceDetails } = await import('./support/resource-details');
const { createRoot } = await import('react-dom/client');
const { getByRole, queryByRole, within, waitFor } = await import('@testing-library/dom');
const { HostedReleaseActivationView } = await import('../src/studio/hosted-release-activation-view');
const { HostedReleaseActivationEntry } = await import('../src/studio/hosted-release-activation-entry');
const { HostedReleasePreparationView } = await import('../src/studio/hosted-release-preparation-view');
afterAll(() => dom.restore());
const id = (n: number) => `00000000-0000-8000-8000-12ab${String(n).padStart(8, '0')}`;
const owner = {
  viewer: { accountId: id(10), authnEpoch: 2 },
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  item: {
    catalogueId: id(1),
    threadId: id(2),
    postRevisionId: id(3),
    headRevisionId: id(4),
    publicationId: id(5),
    title: 'Field notes from the northern coast',
    postVisibility: 'published',
    createdAt: '2026-11-13T09:00:00Z',
  },
} satisfies HostedOwnedBook;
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
    title: 'Night ferry',
    visibility: 'published',
    createdAt: owner.item.createdAt,
  },
};
const prepared: ReleaseProgress = {
  catalogueId: id(1),
  stageId: id(20),
  stage: {
    locator: { catalogueId: id(1), stageId: id(20) },
    state: 'sealed',
    mode: 'whole',
    sourceRevisionId: id(4),
    expectedHeadRevisionId: id(4),
    expectedPublicationId: id(5),
    inputVersion: '0',
    inputCount: '0',
    settledInputCount: '0',
    candidateCount: '22',
    sourceFrontier: '21',
    sourceExhausted: true,
    closureFrontier: '-1',
    closureCheckedCount: '0',
    closureMissingCount: '0',
    failure: null,
  },
  candidate: {
    candidateId: id(30),
    generationId: id(31),
    afterSourceOrder: '21',
    placementCount: '22',
    rootCount: '1',
    chapterCount: '21',
    coverageComplete: true,
    sealed: true,
  },
  candidateReady: true,
};
function progress(state: ActivationProgress['state'] = 'checking', checked = '0', passId = id(40)): ActivationProgress {
  return {
    catalogueId: id(1),
    stageId: id(20),
    state,
    passId,
    checkedTargetCount: checked,
    totalTargetCount: '22',
    candidateGenerationId: id(31),
    publicationId: state === 'activated' ? id(60) : null,
    restartRequired: state === 'restart',
  };
}
function session() {
  let observation: HistoricalReaderObservation = {
    sourceId: 'author',
    generation: 1,
    healthy: true,
    dataUpdateCount: 1,
    dataUpdatedAt: 1,
    state: 'signed-in',
    subject: owner.viewer.accountId,
    credentialMode: 'session',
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
    listeners,
    replace(change: Partial<HistoricalReaderObservation>) {
      observation = { ...observation, ...change };
      listeners.forEach((listener) => listener());
    },
  };
}
function fixture({
  restart = false,
  lose = false,
  book = owner,
}: { restart?: boolean; lose?: boolean; book?: HostedOwnedBook } = {}) {
  const identity = session();
  const calls: { kind: string; input: Omit<ActivationRequest, 'kind'>; signal: AbortSignal; csrf: string }[] = [];
  const receipts = new Map<string, ActivationProgress>();
  let current = book;
  let value = progress();
  let restarted = false;
  let readFailure = false;
  let admitted = true;
  const command =
    (kind: string) =>
    async (
      input: Omit<ActivationRequest, 'kind'>,
      signal: AbortSignal,
      csrf: string,
    ): Promise<StudioResult<unknown>> => {
      calls.push({ kind, input, signal, csrf });
      const replay = receipts.get(input.idempotencyKey);
      if (replay) return { ok: true, value: replay };
      if (kind === 'advance') {
        if (value.state === 'restart') {
          restarted = true;
          value = progress('checking', '20', id(41));
        } else
          value = progress(
            value.checkedTargetCount === '0' ? 'checking' : 'ready',
            value.checkedTargetCount === '0' ? '20' : '22',
            value.passId,
          );
      }
      if (kind === 'activate') {
        value = restart && !restarted ? progress('restart', '22') : progress('activated', '22', value.passId);
        if (value.state === 'activated')
          current = { ...book, item: { ...book.item, publicationId: value.publicationId } };
      }
      receipts.set(input.idempotencyKey, value);
      if (lose && value.state === 'activated') {
        lose = false;
        throw new TypeError('Lost committed reply');
      }
      return { ok: true, value };
    };
  const operations: HostedReleaseActivationOperations = {
    startHostedPublicationActivation: command('start'),
    advanceHostedPublicationActivationAuthority: command('advance'),
    activateHostedPublicationCandidate: command('activate'),
    readOwn: mock(async () =>
      readFailure
        ? { ok: false, error: { kind: 'unavailable', message: 'Read unavailable' } }
        : { ok: true, value: current },
    ),
    readMetadata: mock(async (input) => ({
      ok: true,
      value: {
        catalogueId: input.catalogueId,
        revisionId: input.revisionId!,
        kind: 'publication',
        sourceRevisionId: id(4),
      },
    })),
    admitPublic: mock(async () => admitted),
  };
  const native = createHostedReleaseActivationTransport(operations);
  const options = {
    owner: book,
    review: preparedActivationReview(book, prepared)!,
    source: identity.source,
    csrfToken: 'original-csrf',
    locale: 'en' as const,
    native,
  };
  const visit = new HostedReleaseActivationVisit(options);
  return {
    identity,
    calls,
    operations,
    native,
    options,
    visit,
    readFailure: (next: boolean) => {
      readFailure = next;
    },
    admitted: (next: boolean) => {
      admitted = next;
    },
    current: (next: HostedOwnedBook) => {
      current = next;
    },
  };
}
async function ready(visit: HostedReleaseActivationVisit) {
  await visit.start();
}
async function mounted(run: (container: HTMLDivElement, root: ReturnType<typeof createRoot>) => Promise<void>) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await run(container, root);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
}
async function click(container: HTMLElement, name: string) {
  await act(async () => (getByRole(container, 'button', { name }) as HTMLButtonElement).click());
}

test('one authority check reaches the end of the pass and requires explicit activation before exact reader admission', async () => {
  const f = fixture();
  const preparation = new HostedReleasePreparationVisit({
    ...f.options,
    stageId: prepared.stageId,
    native: { readOwn: f.operations.readOwn, command: async () => ({ ok: true, value: prepared }) },
  });
  await preparation.readProgress();
  await mounted(async (container, root) => {
    await act(async () => root.render(<HostedReleasePreparationView visit={preparation} locale="en" />));
    expect(queryByRole(container, 'button', { name: activationCopy.en.start })).toBeNull();
    await act(async () =>
      root.render(
        <HostedReleasePreparationView
          visit={preparation}
          locale="en"
          activation={{ source: f.identity.source, csrfToken: 'original-csrf', native: f.native }}
        />,
      ),
    );
    const copy = activationCopy.en;
    await click(container, copy.start);
    await waitFor(() => expect(queryByRole(container, 'button', { name: copy.activate })).toBeTruthy());
    expect(f.calls.map((call) => call.kind)).toEqual(['start', 'advance', 'advance']);
    expect(f.operations.readOwn).not.toHaveBeenCalled();
    expect(f.operations.admitPublic).not.toHaveBeenCalled();
    expect(container.textContent).toContain(shortenIdentifier(id(5)));
    expect(container.textContent).not.toContain(id(5));
    await click(container, copy.activate);
    expect(f.calls.at(-1)!.kind).toBe('activate');
    expect(container.textContent).toContain(copy.activated);
    expect(queryByRole(container, 'button', { name: copy.read })).toBeNull();
    expect(container.textContent).not.toContain(releaseCopy.en.prepared);
    expect(f.operations.readMetadata).toHaveBeenCalledWith(
      { catalogueId: id(1), kind: 'publication', revisionId: id(60) },
      expect.any(AbortSignal),
    );
    expect(f.operations.admitPublic).toHaveBeenCalledWith(
      { catalogueId: id(1), releaseRevisionId: id(60) },
      expect.any(AbortSignal),
    );
    const link = getByRole(container, 'link', { name: /View published Book/ });
    expect(link.getAttribute('href')).toContain(`release=${id(60)}`);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
    for (const { input } of f.calls) {
      expect(input).toMatchObject({ stageId: id(20), candidateGenerationId: id(31) });
      expect(input.body).toEqual({});
    }
  });
  preparation.dispose();
  f.visit.dispose();
});

test('authority restart preserves the candidate and uses a fresh explicit advance; a busy visit admits only one command', async () => {
  const f = fixture({ restart: true });
  await ready(f.visit);
  await f.visit.activate();
  expect(f.visit.snapshot()).toMatchObject({
    phase: 'restart',
    receipt: null,
    progress: { passId: id(40), candidateGenerationId: id(31) },
  });
  expect(f.operations.readOwn).not.toHaveBeenCalled();
  const before = f.calls.length;
  await f.visit.start();
  await f.visit.activate();
  expect(f.calls).toHaveLength(before);
  await f.visit.restartAuthority();
  expect(f.visit.snapshot()).toMatchObject({
    phase: 'ready',
    progress: { passId: id(41), checkedTargetCount: '22', candidateGenerationId: id(31) },
  });
  expect(f.visit.snapshot()).toMatchObject({ phase: 'ready', receipt: null });
  await f.visit.activate();
  expect(f.visit.readerLink.snapshot()).toEqual({ catalogueId: id(1), releaseRevisionId: id(60) });
  expect(new Set(f.calls.map((call) => call.input.idempotencyKey)).size).toBe(f.calls.length);
  f.visit.dispose();
  let reply!: (value: StudioResult<unknown>) => void;
  const slow = fixture();
  const entered = Promise.withResolvers<void>();
  const pending = new HostedReleaseActivationVisit({
    ...slow.options,
    native: createHostedReleaseActivationTransport({
      ...slow.operations,
      advanceHostedPublicationActivationAuthority: mock(
        () =>
          new Promise((resolve) => {
            reply = resolve;
            entered.resolve();
          }),
      ),
    }),
  });
  const inFlight = pending.start();
  await entered.promise;
  pending.pause();
  await pending.start();
  await pending.activate();
  expect(pending.snapshot()).toMatchObject({ busy: true, paused: true });
  reply({ ok: true, value: progress('checking', '20') });
  await inFlight;
  expect(pending.snapshot()).toMatchObject({ phase: 'checking', paused: true, busy: false });
  await pending.start();
  expect(pending.snapshot()).toMatchObject({ paused: true });
  pending.dispose();
  slow.visit.dispose();
});

test('lost activation replay retains original body/key/credential; observations never acknowledge it and readback recovery never reactivates', async () => {
  const f = fixture({ lose: true });
  await ready(f.visit);
  await f.visit.activate();
  const lost = f.calls.at(-1)!;
  expect(f.visit.snapshot()).toMatchObject({
    phase: 'unknown',
    receipt: null,
    pending: { stageId: id(20), candidateGenerationId: id(31) },
  });
  expect(lost.input.body).toEqual({});
  const pending = f.visit.snapshot();
  expect(f.operations.readOwn).toHaveBeenCalledTimes(1);
  expect(f.visit.snapshot()).toMatchObject({
    phase: 'unknown',
    receipt: null,
    observedPublicationId: id(60),
    readback: 'observed',
  });
  expect(f.operations.readMetadata).not.toHaveBeenCalled();
  expect(f.operations.admitPublic).not.toHaveBeenCalled();
  expect(f.visit.readerLink.snapshot()).toBeNull();
  if (pending.kind === 'active') expect((f.visit.snapshot() as typeof pending).pending).toBe(pending.pending);
  f.readFailure(true);
  await f.visit.retry();
  const replay = f.calls.at(-1)!;
  expect(replay.input).toEqual(lost.input);
  expect(replay.input.body).toBe(lost.input.body);
  expect(replay.csrf).toBe('original-csrf');
  expect(f.visit.snapshot()).toMatchObject({
    phase: 'activated',
    pending: null,
    receipt: { publicationId: id(60) },
    readback: 'unavailable',
  });
  const commands = f.calls.length;
  f.readFailure(false);
  f.admitted(false);
  await f.visit.readPublication();
  expect(f.visit.snapshot()).toMatchObject({ phase: 'activated', readback: 'not-public' });
  f.admitted(true);
  await f.visit.readPublication();
  expect(f.visit.snapshot()).toMatchObject({ readback: 'verified' });
  f.current({ ...owner, item: { ...owner.item, publicationId: id(70) } });
  await f.visit.readPublication();
  expect(f.visit.snapshot()).toMatchObject({ readback: 'different', receipt: { publicationId: id(60) } });
  expect(f.visit.readerLink.snapshot()).toBeNull();
  expect(f.calls).toHaveLength(commands);
  f.visit.dispose();
});

test('external activation progress is bound to the exact native intent and rejects malformed or foreign acknowledgments', async () => {
  const f = fixture();
  const request: ActivationRequest = {
    kind: 'activate',
    catalogueId: id(1),
    stageId: id(20),
    candidateGenerationId: id(31),
    expectedViewer: owner.viewer,
    idempotencyKey: crypto.randomUUID(),
    body: {},
  };
  expect(v.is(activationRequest, request)).toBe(true);
  expect(v.is(activationRequest, { ...request, body: { stageId: request.stageId } })).toBe(false);
  const signal = new AbortController().signal;
  const invalid = [
    { ...progress('activated', '22'), catalogueId: id(80) },
    { ...progress('activated', '22'), stageId: id(80) },
    { ...progress('activated', '22'), candidateGenerationId: id(80) },
    { ...progress('activated', '22'), publicationId: null },
    { ...progress('ready', '20') },
    { ...progress('restart', '22'), restartRequired: false },
    { ...progress(), checkedTargetCount: '23' },
    { ...progress(), totalTargetCount: '2.2' },
  ];
  for (const value of invalid) {
    const command = createHostedReleaseActivationTransport({
      ...f.operations,
      activateHostedPublicationCandidate: async () => ({ ok: true, value }),
    }).command;
    expect(await command(request, signal, 'csrf')).toMatchObject({ ok: false, error: { kind: 'uncertain' } });
  }
  const operation = mock(async () => ({
    ok: true as const,
    value: {
      ...progress('ready', '22'),
      checkedTargetCount: '900719925474099300',
      totalTargetCount: '900719925474099300',
    },
  }));
  const native = createHostedReleaseActivationTransport({
    ...f.operations,
    advanceHostedPublicationActivationAuthority: operation,
  });
  expect(await native.command({ ...request, kind: 'advance' }, signal, 'csrf')).toMatchObject({
    ok: true,
    value: { totalTargetCount: '900719925474099300' },
  });
  const { kind: _kind, ...intent } = request;
  expect(operation).toHaveBeenCalledWith(intent, signal, 'csrf');
  const broken = createHostedReleaseActivationTransport({
    ...f.operations,
    activateHostedPublicationCandidate: async () => {
      throw new Error('Unexpected defect');
    },
  });
  await expect(broken.command(request, signal, 'csrf')).rejects.toThrow('Unexpected defect');
  f.visit.dispose();
});

test('session retirement and operand replacement abort private effects and fence late acknowledgments', async () => {
  for (const change of [
    { generation: 2 },
    { sourceId: 'replacement' },
    { subject: id(90) },
    { csrfReady: false },
    { healthy: false },
  ]) {
    const f = fixture();
    let finish!: (result: StudioResult<ActivationProgress>) => void;
    let signal!: AbortSignal;
    const visit = new HostedReleaseActivationVisit({
      ...f.options,
      native: {
        ...f.native,
        command: async (_input, next) => {
          signal = next;
          return new Promise((resolve) => {
            finish = resolve;
          });
        },
      },
    });
    const command = visit.start();
    f.identity.replace(change);
    expect(signal.aborted).toBe(true);
    finish({ ok: true, value: progress('activated', '22') });
    await command;
    expect(visit.snapshot()).toEqual({ kind: 'ended', reason: 'session' });
    expect(visit.readerLink.snapshot()).toBeNull();
    f.visit.dispose();
    expect(f.identity.listeners.size).toBe(0);
  }
  for (const replacement of [
    'credential',
    'locale',
    'catalogue',
    'stage',
    'candidate',
    'source',
    'source-revision',
    'account',
  ]) {
    const f = fixture();
    let finish!: (result: StudioResult<ActivationProgress>) => void;
    let signal!: AbortSignal;
    const native = {
      ...f.native,
      command: async (_input: ActivationRequest, next: AbortSignal): Promise<StudioResult<ActivationProgress>> => {
        signal = next;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    };
    const props = {
      owner,
      prepared,
      locale: 'en' as Locale,
      source: f.identity.source,
      csrfToken: 'original-csrf',
      native,
    };
    await mounted(async (container, root) => {
      await act(async () => root.render(<HostedReleaseActivationEntry {...props} />));
      await click(container, activationCopy.en.start);
      const next = {
        ...props,
        ...(replacement === 'credential' ? { csrfToken: 'replacement-csrf' } : {}),
        ...(replacement === 'locale' ? { locale: 'de' as Locale } : {}),
        ...(replacement === 'source' ? { source: session().source } : {}),
        ...(replacement === 'account' ? { owner: { ...owner, viewer: { ...owner.viewer, accountId: id(90) } } } : {}),
        ...(replacement === 'catalogue' ? { owner: { ...owner, item: { ...owner.item, catalogueId: id(90) } } } : {}),
        ...(replacement === 'stage'
          ? {
              prepared: {
                ...prepared,
                stageId: id(90),
                stage: { ...prepared.stage, locator: { catalogueId: id(1), stageId: id(90) } },
              },
            }
          : {}),
        ...(replacement === 'candidate'
          ? { prepared: { ...prepared, candidate: { ...prepared.candidate!, generationId: id(90) } } }
          : {}),
        ...(replacement === 'source-revision'
          ? {
              prepared: {
                ...prepared,
                stage: { ...prepared.stage, sourceRevisionId: id(90), expectedHeadRevisionId: id(90) },
              },
            }
          : {}),
      };
      await act(async () => root.render(<HostedReleaseActivationEntry {...next} />));
      expect(signal.aborted).toBe(true);
      await act(async () => {
        finish({ ok: true, value: progress('activated', '22') });
      });
      expect(queryByRole(container, 'link')).toBeNull();
      expect(f.operations.readOwn).not.toHaveBeenCalled();
    });
    f.visit.dispose();
  }
});

test('preparation rejects contradictory readiness before offering sealing or activation', () => {
  const candidate = prepared.candidate!;
  expect(v.is(releaseProgress, prepared)).toBe(true);
  expect(releaseReadiness(prepared)).toBe('prepared');
  const ready = { ...prepared, candidateReady: false, candidate: { ...candidate, sealed: false } };
  expect(v.is(releaseProgress, ready)).toBe(true);
  expect(releaseReadiness(ready)).toBe('ready');
  expect(preparedActivationReview(owner, ready)).toBeNull();
  const invalid: ReleaseProgress[] = [
    { ...prepared, candidate: null },
    { ...prepared, stage: { ...prepared.stage, state: 'building' } },
    { ...prepared, candidate: { ...candidate, coverageComplete: false } },
    { ...prepared, candidateReady: false },
    { ...prepared, candidate: { ...candidate, placementCount: '21' } },
    { ...ready, candidateReady: true },
  ];
  for (const progress of invalid) {
    expect(v.is(releaseProgress, progress)).toBe(false);
    expect(releaseReadiness(progress)).toBe('invalid');
    expect(preparedActivationReview(owner, progress)).toBeNull();
  }
});

test('only sealed candidates enter activation, private or empty releases have no reader, and denied or replaced admission retires the visit', async () => {
  expect(preparedActivationReview(owner, { ...prepared, candidateReady: false })).toBeNull();
  expect(
    preparedActivationReview(owner, { ...prepared, candidate: { ...prepared.candidate!, sealed: false } }),
  ).toBeNull();
  const laterOwner = { ...owner, item: { ...owner.item, headRevisionId: id(90), publicationId: id(91) } };
  expect(preparedActivationReview(laterOwner, prepared)).toMatchObject({
    sourceRevisionId: id(4),
    expectedPublicationId: id(5),
  });
  for (const mode of ['private', 'empty', 'foreign-publication', 'foreign-source'] as const) {
    const f = fixture();
    if (mode === 'private')
      f.current({ ...owner, item: { ...owner.item, publicationId: id(60), postVisibility: 'draft' } });
    const visit = new HostedReleaseActivationVisit({
      ...f.options,
      review: { ...f.options.review, chapterCount: mode === 'empty' ? '0' : '21' },
      native: {
        ...f.native,
        command: async () => ({ ok: true, value: progress('activated', '22') }),
        ...(mode === 'foreign-publication' || mode === 'foreign-source'
          ? {
              readMetadata: async () => ({
                ok: true as const,
                value: {
                  catalogueId: id(1),
                  kind: 'publication' as const,
                  revisionId: mode === 'foreign-publication' ? id(90) : id(60),
                  sourceRevisionId: mode === 'foreign-source' ? id(90) : id(4),
                },
              }),
            }
          : {}),
      },
    });
    if (mode !== 'private') f.current({ ...owner, item: { ...owner.item, publicationId: id(60) } });
    await visit.start();
    expect(visit.snapshot()).toMatchObject({
      phase: 'activated',
      readback: mode === 'private' ? 'not-public' : mode === 'empty' ? 'empty' : 'different',
    });
    expect(visit.readerLink.snapshot()).toBeNull();
    expect(f.operations.admitPublic).not.toHaveBeenCalled();
    visit.dispose();
    f.visit.dispose();
  }
  const f = fixture();
  const denied = new HostedReleaseActivationVisit({
    ...f.options,
    native: {
      ...f.native,
      command: async () => ({ ok: false, error: { kind: 'denied', message: 'Native admission revoked' } }),
    },
  });
  await denied.start();
  expect(denied.snapshot()).toEqual({ kind: 'ended', reason: 'denied' });
  let finish!: (admitted: boolean) => void;
  let signal!: AbortSignal;
  let announce!: () => void;
  const admitting = new Promise<void>((resolve) => {
    announce = resolve;
  });
  const late = new HostedReleaseActivationVisit({
    ...f.options,
    native: {
      ...f.native,
      admitPublic: async (_address, next) => {
        signal = next;
        announce();
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    },
  });
  await ready(late);
  const activating = late.activate();
  await admitting;
  f.identity.replace({ generation: 2 });
  expect(signal.aborted).toBe(true);
  finish(true);
  await activating;
  expect(late.snapshot()).toEqual({ kind: 'ended', reason: 'session' });
  expect(late.readerLink.snapshot()).toBeNull();
  f.visit.dispose();
});

const comparisonRequestAnchors = {
  catalogueId: id(1),
  stageId: id(20),
  candidateGenerationId: id(31),
  expectedPublicationId: id(5),
};
const comparisonAnchors = { ...comparisonRequestAnchors, outline: [], sourceRevisionId: id(4) };

function bodyPin(title: string, revision: number, isDefault = false): ComparisonBody {
  return {
    title,
    isDefault,
    target: { threadId: id(70), postId: id(71), revisionId: id(revision), sha256: 'a'.repeat(64) },
  };
}

test('the writer opens the sealed comparison, retries the exact sparse page, and sees the native language changes', async () => {
  const f = fixture();
  let failed = false;
  let retryFirst = false;
  const readComparison = mock(async (input: ComparisonRequest): Promise<StudioResult<ComparisonPage>> => {
    if (input.cursor === null && failed && !retryFirst) {
      retryFirst = true;
      return { ok: false, error: { kind: 'unavailable', message: 'First page unavailable' } };
    }
    if (input.cursor === null)
      return { ok: true, value: { ...comparisonAnchors, items: [], nextCursor: 'sparse-next' } };
    if (!failed) {
      failed = true;
      return { ok: false, error: { kind: 'unavailable', message: 'Page unavailable' } };
    }
    return {
      ok: true,
      value: {
        ...comparisonAnchors,
        items: [
          { occurrenceId: id(81), language: 'ja', change: 'added', before: null, after: bodyPin('岩場', 72) },
          {
            occurrenceId: id(81),
            language: 'en',
            change: 'replaced',
            before: bodyPin('Old shore', 73, true),
            after: bodyPin('New shore', 74, true),
          },
          { occurrenceId: id(81), language: 'fr', change: 'removed', before: bodyPin('La côte', 75), after: null },
          { occurrenceId: id(82), language: null, change: 'unavailable', before: null, after: null },
          {
            occurrenceId: id(83),
            language: 'de',
            change: 'replaced',
            before: bodyPin('Küste', 76),
            after: bodyPin('Die Küste', 76),
          },
        ],
        nextCursor: null,
      },
    };
  });
  const visit = new HostedReleaseActivationVisit({ ...f.options, native: { ...f.native, readComparison } });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const copy = comparisonCopy.en;
  try {
    await act(async () => root.render(<HostedReleaseActivationView visit={visit} locale="en" />));
    const report = within(getByRole(container, 'region', { name: copy.heading }));
    expect(readComparison).not.toHaveBeenCalled();
    await act(async () => report.getByRole('button', { name: copy.first }).click());
    expect(readComparison).toHaveBeenCalledWith(
      { ...comparisonRequestAnchors, expectedViewer: owner.viewer, cursor: null },
      expect.any(AbortSignal),
    );
    expect(report.getByRole('alert').textContent).toBe(copy.failed);
    expect(getByRole(container, 'button', { name: activationCopy.en.start }).hasAttribute('disabled')).toBe(false);
    await act(async () => report.getByRole('button', { name: copy.retry }).click());
    expect(readComparison.mock.calls.map(([input]) => input.cursor)).toEqual([null, 'sparse-next', 'sparse-next']);
    expect(readComparison.mock.calls[1]![0]).toEqual(readComparison.mock.calls[2]![0]);
    expect(report.getByRole('button', { name: /Previous · Page 1/ })).toBeDefined();
    const [added, replaced, removed, unavailable, details] = report.getAllByRole('listitem').map((row) => within(row));
    expect(added!.getByText(copy.added)).toBeDefined();
    expect(added!.getByText('ja')).toBeDefined();
    expect(added!.getByText('岩場')).toBeDefined();
    expect(added!.queryByText(copy.before)).toBeNull();
    expect(replaced!.getByText(copy.replaced)).toBeDefined();
    expect(replaced!.getByText('en')).toBeDefined();
    expect(replaced!.queryByText(id(73))).toBeNull();
    const replacement = await openResourceDetails(report.getAllByRole('listitem')[1]!, 'Technical details');
    expect(within(replacement).getByText(id(73))).toBeDefined();
    expect(within(replacement).getByText(id(74))).toBeDefined();
    await closeResourceDetails(replacement);
    expect(removed!.getByText(copy.removed)).toBeDefined();
    expect(removed!.getByText('fr')).toBeDefined();
    const removal = await openResourceDetails(report.getAllByRole('listitem')[2]!, 'Technical details');
    expect(within(removal).getByText(id(75))).toBeDefined();
    await closeResourceDetails(removal);
    expect(removed!.queryByText(copy.after)).toBeNull();
    expect(unavailable!.getByText(copy.unavailable)).toBeDefined();
    expect(unavailable!.queryByText(id(82))).toBeNull();
    expect(details!.getByText(copy.details)).toBeDefined();
    await act(async () => report.getByRole('button', { name: /Previous · Page 1/ }).click());
    expect(report.getByRole('alert').textContent).toBe(copy.failed);
    await act(async () => report.getByRole('button', { name: copy.retry }).click());
    expect(report.getByText(copy.empty)).toBeDefined();
    await act(async () => report.getByRole('button', { name: /Next · Page 2/ }).click());
    expect(readComparison.mock.calls.slice(-2).map(([input]) => input.cursor)).toEqual([null, 'sparse-next']);
    expect(report.getByText(copy.removed)).toBeDefined();
    expect(f.calls).toHaveLength(0);
  } finally {
    await act(async () => {
      root.unmount();
      visit.dispose();
      f.visit.dispose();
    });
    container.remove();
  }
});

test('review pauses for a move even when no chapter body changed', async () => {
  const f = fixture();
  const before = {
    kind: 'chapter' as const,
    ordinal: 512,
    title: 'Night ferry',
    parentId: id(60),
    parentTitle: 'Winter',
  };
  const outline = [{ occurrenceId: id(61), unavailable: false, before, after: { ...before, ordinal: 511 } }];
  const first = { ...comparisonAnchors, outline, items: [], nextCursor: 'later' };
  const visit = new HostedReleaseActivationVisit({
    ...f.options,
    native: {
      ...f.native,
      readComparison: async ({ cursor }) => ({
        ok: true,
        value: cursor ? { ...first, outline: [], nextCursor: null } : first,
      }),
    },
  });
  try {
    await visit.readComparison();
    expect(visit.snapshot().comparison).toMatchObject({ kind: 'ready', page: first });
    expect(v.is(comparisonPage, { ...first, outline: [{ ...outline[0], unavailable: true }] })).toBe(false);
  } finally {
    visit.dispose();
    f.visit.dispose();
  }
});

test('comparison fences foreign responses and discards in-flight pages on activation or session replacement', async () => {
  const changed = fixture();
  const wrong = new HostedReleaseActivationVisit({
    ...changed.options,
    native: {
      ...changed.native,
      readComparison: async () => ({
        ok: true,
        value: { ...comparisonAnchors, sourceRevisionId: id(91), items: [], nextCursor: null },
      }),
    },
  });
  await wrong.readComparison();
  expect(wrong.snapshot()).toMatchObject({ phase: 'review', comparison: { kind: 'failed', reason: 'stale' } });
  wrong.dispose();
  changed.visit.dispose();

  for (const exit of ['activate', 'replace'] as const) {
    const f = fixture();
    const late = Promise.withResolvers<StudioResult<ComparisonPage>>();
    let signal!: AbortSignal;
    const visit = new HostedReleaseActivationVisit({
      ...f.options,
      native: {
        ...f.native,
        readComparison: async (_input, requestSignal) => {
          signal = requestSignal;
          return late.promise;
        },
      },
    });
    try {
      const reading = visit.readComparison();
      expect(signal.aborted).toBe(false);
      if (exit === 'activate') {
        await ready(visit);
        expect(visit.snapshot()).toMatchObject({ phase: 'ready', comparison: { kind: 'loading' } });
        await visit.activate();
      } else f.identity.replace({ generation: 2 });
      expect(signal.aborted).toBe(true);
      late.resolve({ ok: true, value: { ...comparisonAnchors, items: [], nextCursor: null } });
      await reading;
      if (exit === 'activate') expect(visit.snapshot()).toMatchObject({ phase: 'activated', comparison: null });
      else expect(visit.snapshot()).toEqual({ kind: 'ended', reason: 'session' });
    } finally {
      visit.dispose();
      f.visit.dispose();
    }
  }
});

test('mixed release comparison keeps native order and distinguishes exact sources, title edits and changed bytes', async () => {
  const f = fixture({ book: original });
  const post = bodyPin('At the pier', 72);
  const target = { catalogueId: id(1), documentId: id(71), revisionId: id(72), sha256: post.target.sha256 };
  const chapter = { ...post, target };
  const replacement = { language: 'fr', change: 'replaced', before: chapter };
  const page = v.parse(comparisonPage, {
    ...comparisonAnchors,
    items: [
      { ...replacement, occurrenceId: id(86), after: { ...chapter, title: 'Jetée' } },
      { ...replacement, occurrenceId: id(84), after: { ...chapter, target: { ...target, sha256: 'b'.repeat(64) } } },
      { ...replacement, occurrenceId: id(81), after: post },
    ],
    nextCursor: null,
  });
  const visit = new HostedReleaseActivationVisit({
    ...f.options,
    native: { ...f.native, readComparison: async () => ({ ok: true, value: page }) },
  });
  try {
    await visit.readComparison();
    await mounted(async (container, root) => {
      await act(async () => root.render(<HostedReleaseActivationView visit={visit} locale="en" />));
      const copy = comparisonCopy.en;
      const report = within(getByRole(container, 'region', { name: copy.heading }));
      const [title, bytes, mixed] = report.getAllByRole('listitem').map((row) => within(row));
      expect(title!.getByText(copy.details)).toBeDefined();
      const rows = report.getAllByRole('listitem');
      const titleDetails = await openResourceDetails(rows[0]!, 'Technical details');
      expect(within(titleDetails).getByText(id(86))).toBeDefined();
      expect(within(titleDetails).getAllByText(copy.documentId)).toHaveLength(2);
      expect(within(titleDetails).queryByText('Post ID')).toBeNull();
      await closeResourceDetails(titleDetails);
      expect(bytes!.getByText(copy.replaced)).toBeDefined();
      const changedBytes = await openResourceDetails(rows[1]!, 'Technical details');
      expect(within(changedBytes).getByText('b'.repeat(64))).toBeDefined();
      await closeResourceDetails(changedBytes);
      expect(mixed!.getByText(copy.replaced)).toBeDefined();
      const mixedDetails = await openResourceDetails(rows[2]!, 'Technical details');
      expect(within(mixedDetails).getByText(copy.documentId)).toBeDefined();
      expect(within(mixedDetails).getByText('Post ID')).toBeDefined();
      expect(within(mixedDetails).getAllByText(id(71))).toHaveLength(2);
      await closeResourceDetails(mixedDetails);
      expect(f.calls).toHaveLength(0);
    });
  } finally {
    visit.dispose();
    f.visit.dispose();
  }
});

test('release comparison rejects foreign, opening and mixed-identity documents on either side', () => {
  const target = { catalogueId: id(1), documentId: id(71), revisionId: id(72), sha256: 'b'.repeat(64) };
  const chapter = { title: 'Night ferry', isDefault: true, target };
  for (const bad of [
    { ...target, catalogueId: id(2) },
    { ...target, documentId: id(1) },
    { ...target, threadId: id(70), postId: id(71) },
    { ...target, sha256: 'short' },
    { ...target, revisionId: id(72).replace('12ab', '47ab') },
  ]) {
    for (const side of ['before', 'after']) {
      const item = {
        occurrenceId: id(81),
        language: null,
        change: 'replaced',
        before: chapter,
        after: chapter,
        [side]: { ...chapter, target: bad },
      };
      expect(v.is(comparisonPage, { ...comparisonAnchors, items: [item], nextCursor: null })).toBe(false);
    }
  }
});

test('original activation requires a separate command and current owner before anonymous reader admission', async () => {
  const f = fixture({ book: original });
  try {
    await ready(f.visit);
    expect(f.calls.map(({ kind }) => kind)).toEqual(['start', 'advance', 'advance']);
    expect(f.visit.readerLink.snapshot()).toBeNull();
    await f.visit.activate();
    expect(f.visit.readerLink.snapshot()).toEqual({
      catalogueId: id(1),
      releaseRevisionId: id(60),
      openingRevisionId: id(3),
    });
    expect(f.operations.readOwn).toHaveBeenCalledWith(id(10), id(1), expect.any(AbortSignal), original.viewer);
    f.current({ ...original, viewer: { ...original.viewer, authnEpoch: 3 } });
    await f.visit.readPublication();
    expect(f.visit.readerLink.snapshot()).toBeNull();
    expect(f.visit.snapshot()).toEqual({ kind: 'ended', reason: 'denied' });
    expect(f.operations.admitPublic).toHaveBeenCalledTimes(1);
  } finally {
    f.visit.dispose();
  }
});

test('a private original opening gives visibility guidance without publishing an article or starting a reader', async () => {
  const f = fixture({ book: original });
  const visit = new HostedReleaseActivationVisit({
    ...f.options,
    native: {
      ...f.native,
      command: async () => ({
        ok: false,
        error: { kind: 'stale', reason: 'catalogue_not_public', message: 'Opening is private' },
      }),
    },
  });
  try {
    await visit.start();
    await mounted(async (container, root) => {
      await act(async () => root.render(<HostedReleaseActivationView visit={visit} locale="en" />));
      expect(getByRole(container, 'alert').textContent).toBe(activationCopy.en.privateOpening);
      expect(container.textContent).not.toContain(activationCopy.en.catalogue_not_public);
      expect(queryByRole(container, 'button', { name: activationCopy.en.activate })).toBeNull();
      expect(f.operations.admitPublic).not.toHaveBeenCalled();
    });
  } finally {
    visit.dispose();
    f.visit.dispose();
  }
});

test('after closing a tab, only the same selection reopens the last removal until restart', async () => {
  const f = fixture();
  const stage = sealedStageLocator(owner);
  stage.remember(prepared.stageId);
  const requests: Array<string | null> = [];
  const readComparison = async ({ cursor }: ComparisonRequest): Promise<StudioResult<ComparisonPage>> => {
    requests.push(cursor);
    // Simulate 99,999 selected and 100,000 previous ranks, 100 per empty step.
    const page = cursor === null ? 0 : Number(cursor);
    if (page < 1999) return { ok: true, value: { ...comparisonAnchors, items: [], nextCursor: String(page + 1) } };
    return {
      ok: true,
      value: {
        ...comparisonAnchors,
        items: [{ occurrenceId: id(81), language: null, change: 'removed', before: bodyPin('Tail', 75), after: null }],
        nextCursor: null,
      },
    };
  };
  const open = () => new HostedReleaseActivationVisit({ ...f.options, native: { ...f.native, readComparison } });
  const original = open();
  const reading = original.readComparison();
  original.pauseComparison();
  await reading;
  expect(requests).toEqual([null]);
  original.dispose();
  window.sessionStorage.clear();
  expect(stage.read()).toBe(prepared.stageId);
  for (const changed of [
    { candidateGenerationId: id(32) },
    { sourceRevisionId: id(92), expectedHeadRevisionId: id(92) },
    { expectedPublicationId: id(91) },
  ]) {
    const review = { ...f.options.review, ...changed };
    const foreign = new HostedReleaseActivationVisit({
      ...f.options,
      owner: {
        ...owner,
        item: {
          ...owner.item,
          headRevisionId: review.expectedHeadRevisionId,
          publicationId: review.expectedPublicationId,
        },
      },
      review,
      native: { ...f.native, readComparison },
    });
    await foreign.readComparison('resume');
    expect(foreign.snapshot()).toMatchObject({ comparison: { kind: 'idle', cursor: null } });
    foreign.dispose();
  }
  expect(requests).toEqual([null]);
  const resumed = open();
  await resumed.readComparison('resume');
  expect(requests).toEqual([null, ...Array.from({ length: 1999 }, (_, i) => String(i + 1))]);
  expect(resumed.snapshot()).toMatchObject({
    comparison: { kind: 'ready', page: { items: [{ change: 'removed' }], nextCursor: null } },
  });
  // An explicit return stops on that empty page, including in the next visit.
  await resumed.readComparison('previous');
  expect(requests.at(-1)).toBe('1998');
  resumed.dispose();
  window.sessionStorage.clear();
  const returned = open();
  await returned.readComparison('resume');
  expect(requests.slice(1999)).toEqual(['1999', '1998', '1998']);
  await returned.readComparison('next');
  returned.dispose();
  const reopened = open();
  await reopened.readComparison('resume');
  expect(requests.slice(-2)).toEqual(['1999', '1999']);
  const restart = reopened.readComparison();
  reopened.dispose();
  await restart;
  const fresh = open();
  expect(fresh.snapshot()).toMatchObject({ comparison: { kind: 'idle', cursor: null } });
  fresh.dispose();
  expect(f.calls).toHaveLength(0);
  stage.forget(prepared.stageId);
  f.visit.dispose();
});

test('a rejected saved position offers a fresh comparison without retrying the rejected seek', async () => {
  const f = fixture();
  const readComparison = mock(async ({ cursor }: ComparisonRequest): Promise<StudioResult<ComparisonPage>> => {
    if (cursor) return { ok: false, error: { kind: 'invalid', message: 'Position expired' } };
    return { ok: true, value: { ...comparisonAnchors, items: [], nextCursor: 'expired' } };
  });
  const open = () => new HostedReleaseActivationVisit({ ...f.options, native: { ...f.native, readComparison } });
  const first = open();
  const reading = first.readComparison();
  first.pauseComparison();
  await reading;
  first.dispose();
  const visit = open();
  await visit.readComparison('resume');
  await mounted(async (container, root) => {
    await act(async () => root.render(<HostedReleaseActivationView visit={visit} locale="en" />));
    const copy = comparisonCopy.en;
    const report = within(getByRole(container, 'region', { name: copy.heading }));
    expect(report.getByRole('alert').textContent).toBe(copy.invalid);
    expect(report.queryByRole('button', { name: copy.retry })).toBeNull();
    expect(report.getByRole('button', { name: copy.back })).toBeDefined();
  });
  visit.dispose();
  const reopened = open();
  await reopened.readComparison('resume');
  expect(readComparison.mock.calls.map(([input]) => input.cursor)).toEqual([null, 'expired']);
  expect(reopened.snapshot()).toMatchObject({ comparison: { kind: 'idle', cursor: null } });
  reopened.dispose();
  f.visit.dispose();
});

test('a 513 chapter authority pass pauses after its in-flight page and never publishes by itself', async () => {
  const f = fixture();
  const keys = new Set<string>();
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const page = (n: number) => ({
    ...progress(n === 514 ? 'ready' : 'checking', String(n)),
    totalTargetCount: '514',
  });
  let checked = 0;
  const visit = new HostedReleaseActivationVisit({
    ...f.options,
    native: createHostedReleaseActivationTransport({
      ...f.operations,
      startHostedPublicationActivation: async () => ({ ok: true, value: page(0) }),
      advanceHostedPublicationActivationAuthority: async ({ idempotencyKey }) => {
        keys.add(idempotencyKey);
        if (checked === 20) {
          entered.resolve();
          await finish.promise;
        }
        checked = Math.min(514, checked + 20);
        return { ok: true, value: page(checked) };
      },
    }),
  });
  const run = visit.start();
  await entered.promise;
  visit.pause();
  finish.resolve();
  await run;
  expect(visit.snapshot()).toMatchObject({ paused: true, progress: { checkedTargetCount: '40' } });
  await visit.resume();
  expect(keys.size).toBe(26);
  expect(visit.snapshot()).toMatchObject({ phase: 'ready', receipt: null, progress: { checkedTargetCount: '514' } });
  expect(f.calls).toHaveLength(0);
  visit.dispose();
  f.visit.dispose();
});

test('a stalled check cannot repeat a native page or publish the candidate', async () => {
  const f = fixture();
  let steps = 0;
  const visit = new HostedReleaseActivationVisit({
    ...f.options,
    native: {
      ...f.native,
      command: async (input) => {
        if (input.kind === 'advance') steps++;
        return { ok: true, value: progress('checking', '0') };
      },
    },
  });
  await visit.start();
  expect(steps).toBe(1);
  expect(visit.snapshot()).toMatchObject({ phase: 'checking', paused: true, receipt: null });
  visit.dispose();
  f.visit.dispose();
});
