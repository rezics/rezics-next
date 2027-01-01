import { awaitVisibleRead } from './support/await-visible-read';
import { chooseSelect, selectTrigger } from './support/select';
import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import {
  ANILIST_APPLY,
  ANILIST_PAGE,
  type AniListImportPort,
  type AniListCommand,
  type AniListPage,
  type AniListReview,
  type AniListRow,
} from '../src/library/personal-anilist-import/contract';
import { aniListCallTotal, expectedAniListCalls } from '../src/library/personal-anilist-import/cost';
import { createAniListJourney } from '../src/library/personal-anilist-import/controller';
import { kernelAniListPort, nativeAniListImport } from '../src/library/personal-anilist-import/native';
import { libraryNavigation } from '../src/library/navigation';
import type { AniListVisit } from '../src/library/personal-anilist-import/visit';
import { QUESTION } from '../src/features/pages/subject-ratings';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library/import-anilist' });
for (const [key, value] of Object.entries({
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  ShadowRoot: window.ShadowRoot,
  NodeFilter: window.NodeFilter,
  ResizeObserver: window.ResizeObserver,
  Element: window.Element,
  MouseEvent: window.MouseEvent,
  Event: window.Event,
  Node: window.Node,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
}))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
type Root = ReturnType<typeof createRoot>;
const { m } = await import('../src/paraglide/messages.js');
const { AniListImportPortContext } = await import('../src/library/personal-anilist-import/port');
const { PersonalAniListImportPage } = await import('../src/library/personal-anilist-import/page');

const id = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const subject = '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb';
const reviewId = '0192f3a0-6c1e-7b2a-9d4e-00000000cccc';

const visit = (viewer = 'alice', csrf = 'csrf-1'): AniListVisit => {
  const controller = new AbortController();
  let retired = false;
  return {
    subject: viewer,
    csrfToken: csrf,
    controller,
    retire() {
      retired = true;
      controller.abort();
    },
    current() {
      return !retired;
    },
  };
};

function envelope(rows: number, extra: { chunk?: boolean; groups?: boolean } = {}): string {
  const entries = Array.from({ length: rows }, (_, index) => ({
    mediaId: extra.groups ? Math.floor(index / 2) + 1 : index + 1,
    status: index % 7 === 6 ? 'REPEATING' : 'CURRENT',
    score: index === 0 ? 0 : 8,
    progress: 0,
    progressVolumes: 0,
    notes: 'private',
    extra_unknown: 'keep',
    media: {
      id: extra.groups ? Math.floor(index / 2) + 1 : index + 1,
      type: index % 2 ? 'MANGA' : 'ANIME',
      title: { userPreferred: `Show ${index + 1}` },
      ...(index === 1 ? { idMal: 99 } : {}),
    },
  }));
  if (extra.groups) {
    return JSON.stringify({
      data: {
        MediaListCollection: {
          hasNextChunk: extra.chunk === true,
          lists: [
            { name: 'Watching', isCustomList: false, entries: entries.filter((_, index) => index % 2 === 0) },
            { name: 'Watching again', isCustomList: true, entries: entries.filter((_, index) => index % 2 === 1) },
          ],
        },
      },
    });
  }
  return JSON.stringify(
    extra.chunk ? { MediaListCollection: { hasNextChunk: true, lists: [{ name: 'Watching', entries }] } } : entries,
  );
}

function source(index: number, group: Record<string, unknown> | null = null): AniListRow['source'] {
  return {
    evidence: {
      mediaId: index + 1,
      status: index % 7 === 6 ? 'REPEATING' : 'CURRENT',
      score: index === 0 ? 0 : 8,
      progress: 0,
      extra_unknown: 'keep',
      notes: 'private',
      media: { id: index + 1, type: index % 2 ? 'MANGA' : 'ANIME', title: { userPreferred: `Show ${index + 1}` } },
    },
    group,
    identifiers: [
      { source: 'anilist', externalId: String(index + 1) },
      ...(index === 1 ? [{ source: 'myanimelist' as const, externalId: '99' }] : []),
    ],
    fields: [
      { field: 'mediaId', validity: 'valid', reason: 'AniList media identifier; never a list entry id' },
      { field: 'status', validity: 'valid', reason: 'Review native state role mapping' },
      { field: 'score', validity: 'valid', reason: 'Original POINT_10; no local vote admission' },
      { field: 'progress', validity: 'valid', reason: 'Original episodes; no historical session admission' },
      { field: 'notes', validity: 'valid', reason: 'No native admission for this field; retained privately' },
      { field: 'extra_unknown', validity: 'unknown', reason: 'No native admission for this field; retained privately' },
    ],
  };
}

function row(index: number, extra: Partial<AniListRow> = {}): AniListRow {
  return {
    ordinal: index,
    source: extra.source ?? source(index),
    match: extra.match ?? { state: 'unmatched', candidates: [], fingerprint: `fp-${index}` },
    proposal: extra.proposal ?? null,
    review: extra.review ?? null,
    started: extra.started ?? false,
    outcome: extra.outcome ?? null,
    ...extra,
  };
}

function reviewed(index: number, changes: Partial<AniListReview> = {}): AniListReview {
  return {
    id: `${reviewId.slice(0, -1)}${index % 10}`,
    commandKey: `cmd-${index}`,
    clientId: 'client-1',
    requestedBy: null,
    match: { state: 'unmatched', candidates: [], fingerprint: `fp-${index}` },
    observation: {
      subjectId: subject,
      epoch: '1',
      pin: null,
      proposedState: 'active',
      current: null,
      states: [{ id: 'active', role: 'active' }],
    },
    input: { fields: ['status'], replace: false, subjectId: subject },
    ...changes,
  };
}

function pageOf(rows: AniListRow[], extra: Partial<AniListPage> = {}): AniListPage {
  return {
    importId: id,
    header: {
      document: null,
      rawUpload: '',
      scoreFormat: 'POINT_10',
      count: rows.length,
      cancelled: false,
    },
    completeness: { wrapper: 'array', hasNextChunk: false, listedGroups: 0 },
    rows,
    next: null,
    ...extra,
  };
}

function recordingPort(
  total: number,
  options: {
    failApplyOnce?: boolean;
    replace?: boolean;
    chunk?: boolean;
    groups?: boolean;
    partial?: boolean;
    existingVote?: number | null;
    stateStatus?: 'applied' | 'failed';
    scoreStatus?: 'applied' | 'unavailable';
    scoreReason?: string;
  } = {},
): {
  port: AniListImportPort;
  previews: { upload: string; scoreFormat?: string }[];
  applies: unknown[];
  reviews: unknown[];
  cancels: unknown[];
} {
  const previews: { upload: string; scoreFormat?: string }[] = [];
  const applies: unknown[] = [];
  const reviews: unknown[] = [];
  const cancels: unknown[] = [];
  const tokens = new Map<number, string>();
  let applyAttempts = 0;
  const stored = Array.from({ length: total }, (_, index) =>
    row(index, {
      source: source(index, options.groups ? { name: index % 2 ? 'Watching again' : 'Watching' } : null),
      ...(index === 0 ? { scoreLexeme: '0.00' } : {}),
    }),
  );
  const port: AniListImportPort = {
    async reviewLabels() {
      return { kind: 'unavailable' };
    },
    async applyLabels() {
      return { kind: 'unavailable' };
    },
    async readLabels() {
      return { kind: 'unavailable' };
    },
    async labelTargets() {
      return { kind: 'unavailable' };
    },
    async preview(command) {
      previews.push({ upload: command.upload, ...(command.scoreFormat ? { scoreFormat: command.scoreFormat } : {}) });
      return { kind: 'previewed', importId: id, count: total };
    },
    async page(command) {
      const start = command.after + 1;
      const slice = stored.slice(start, start + ANILIST_PAGE);
      return {
        kind: 'page',
        page: pageOf(slice, {
          header: {
            document: options.chunk
              ? { MediaListCollection: { hasNextChunk: true, lists: [{ name: 'Watching', entries: [] }] } }
              : stored.map((_, index) => ({ mediaId: index + 1 })),
            rawUpload: envelope(total, { chunk: options.chunk, groups: options.groups }),
            scoreFormat: 'POINT_10',
            count: total,
            cancelled: false,
          },
          completeness: {
            wrapper: options.chunk ? 'MediaListCollection' : options.groups ? 'data' : 'array',
            hasNextChunk: options.chunk === true,
            listedGroups: options.groups ? 2 : 0,
          },
          next: start + slice.length < total ? start + slice.length - 1 : null,
        }),
      };
    },
    async review(command) {
      reviews.push(JSON.parse(JSON.stringify(command)));
      const current = stored[command.ordinal]!;
      const review = reviewed(command.ordinal, {
        match: command.subjectId
          ? { state: 'unmatched', candidates: [], fingerprint: `fp-${command.ordinal}` }
          : current.match,
        observation: {
          subjectId: command.subjectId ?? subject,
          epoch: '1',
          pin: null,
          proposedState: 'active',
          current: options.replace ? { state: 'planned', revision: 4, incarnationId: null } : null,
          states: [{ id: 'active', role: 'active' }],
        },
        input: {
          fields: command.fields,
          replace: command.replace,
          ...(command.skip ? { skip: true } : {}),
          ...(command.subjectId ? { subjectId: command.subjectId } : {}),
          ...(command.score ? { score: command.score } : {}),
        },
        ...(command.score
          ? {
              score: {
                source: {
                  present: true,
                  value: current.source.evidence.score,
                  lexeme: current.scoreLexeme ?? null,
                  scale: 'POINT_10',
                  validity: 'valid',
                  reason: 'Exact source evidence.',
                },
                action: command.score.action,
                units: command.score.action === 'vote' ? command.score.units : null,
                conversion: 'owner-selected-native-units',
                native: {
                  availability: 'available',
                  guard: { version: 1 },
                  question: {
                    id: QUESTION,
                    revision: 17,
                    label: 'Overall',
                    meaning: 'How strong is this work overall?',
                    grain: 'work',
                    minimumUnits: 0,
                    maximumUnits: 20,
                    stepUnits: 1,
                    lifecycleState: 'active',
                    lifecycleRevision: 1,
                  },
                  target: {
                    subjectId: command.subjectId ?? subject,
                    identityEpoch: '1',
                    matchFingerprint: `fp-${command.ordinal}`,
                  },
                  currentVote: {
                    status: 'current',
                    vote:
                      options.existingVote === undefined || options.existingVote === null
                        ? null
                        : { units: options.existingVote, revision: 3 },
                  },
                  commandKey: `vote-command-${command.ordinal}`,
                  consentKey: `vote-consent-${command.ordinal}`,
                  consented: false,
                },
              },
            }
          : {}),
      });
      tokens.set(command.ordinal, review.id);
      stored[command.ordinal] = { ...current, review };
      return { kind: 'reviewed', ordinal: command.ordinal, review };
    },
    async apply(command) {
      applies.push(JSON.parse(JSON.stringify(command)));
      applyAttempts += 1;
      if (options.failApplyOnce && applyAttempts === 1) return { kind: 'unknown', command };
      const last = command.body.confirmations.at(-1);
      const outcomes = command.body.confirmations.map((item) => {
        const scoreInput = stored[item.ordinal]?.review?.input.score;
        const scoreStatus =
          scoreInput && item.confirmNativeVoteEffects === true ? (options.scoreStatus ?? 'applied') : 'skipped';
        if (scoreInput && item.confirmNativeVoteEffects === true) {
          stored[item.ordinal] = {
            ...stored[item.ordinal]!,
            currentScore:
              scoreStatus === 'unavailable'
                ? { status: 'unavailable', reason: options.scoreReason ?? 'atomic_guard_unavailable' }
                : {
                    status: 'current',
                    question: { id: QUESTION, revision: 17, label: 'Overall' },
                    vote: scoreInput.action === 'clear' ? null : { units: scoreInput.units, revision: 4 },
                  },
          };
        }
        return {
          ordinal: item.ordinal,
          status:
            options.partial && item.ordinal === last?.ordinal
              ? ('failed' as const)
              : (options.stateStatus ?? 'applied'),
          retained: ['mediaId', 'score', 'progress', 'notes', 'extra_unknown'],
          ...(scoreInput
            ? {
                score: {
                  status: scoreStatus,
                  ...(scoreStatus === 'unavailable'
                    ? { reason: options.scoreReason ?? 'atomic_guard_unavailable' }
                    : {}),
                },
              }
            : {}),
        };
      });
      return {
        kind: 'applied',
        result: { outcomes: options.partial ? outcomes.slice(0, -1) : outcomes, complete: !options.partial },
      };
    },
    async admitSource() {
      return { kind: 'admitted' as const };
    },
    async question() {
      return {
        kind: 'question',
        question: {
          id: QUESTION,
          revision: 17,
          label: 'Overall',
          meaning: 'How strong is this work overall?',
          grain: 'work',
          scale: { min: 0, max: 20, displayStep: 1 },
          lifecycle: { state: 'active', revision: 1 },
        },
      };
    },
    async cancel(command) {
      cancels.push(JSON.parse(JSON.stringify(command)));
      return { kind: 'cancelled', removed: command.remove };
    },
  };
  return { port, previews, applies, reviews, cancels };
}

let host: HTMLDivElement;
let root: Root;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function button(label: string) {
  return [...host.querySelectorAll('button')].find((item) => item.textContent === label);
}

async function click(label: string) {
  const target = button(label);
  expect(target).toBeDefined();
  await act(async () => {
    target!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
}

async function clickLabel(label: string) {
  const target = [...host.querySelectorAll('label')].find((item) => item.textContent === label);
  expect(target).toBeDefined();
  await act(async () => {
    target!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
}

async function uploadCollection(total = 1) {
  const file = new File([envelope(total)], 'collection.json', { type: 'application/json' });
  Object.defineProperty(host.querySelector('input[type="file"]') as HTMLInputElement, 'files', {
    configurable: true,
    value: [file],
  });
  await click(m.library_anilist_upload());
}

async function setTarget(value = subject) {
  const target = host.querySelector('[data-anilist-target]') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(target, value);
    target.dispatchEvent(new window.Event('input', { bubbles: true }));
    await Promise.resolve();
  });
}

async function setNativeUnits(value: number) {
  const input = host.querySelector('input[id$="-score-units"]') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    await Promise.resolve();
  });
}

async function mount(port: AniListImportPort, current = visit()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <AniListImportPortContext.Provider value={port}>
          <PersonalAniListImportPage visit={current} />
        </AniListImportPortContext.Provider>
      </QueryClientProvider>
    ),
  });
  const router = createRouter({
    routeTree: tree,
    history: createMemoryHistory({ initialEntries: ['/en/library/import-anilist'] }),
  });
  await router.load();
  await act(async () => {
    root.render(<RouterProvider router={router} />);
  });
  await settle();
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

test('navigation keeps a distinct AniList entry beside Bangumi and MyAnimeList', () => {
  expect(libraryNavigation.some((entry) => entry.id === 'library.import-anilist')).toBe(true);
  expect(libraryNavigation.some((entry) => entry.id === 'library.import-bangumi')).toBe(true);
  expect(libraryNavigation.some((entry) => entry.id === 'library.import-mal')).toBe(true);
});

test('preview does not apply, explicit replacement and exact uncertain retry keep operands', async () => {
  const { port, previews, applies, reviews } = recordingPort(1, { failApplyOnce: true, replace: true });
  await mount(port);
  expect(host.textContent).toContain(m.library_anilist_intro());
  expect(host.textContent).toContain(m.library_anilist_not_official());
  expect(host.textContent).toContain(m.library_anilist_whose_upload());
  const file = new File([envelope(1)], 'collection.json', { type: 'application/json' });
  Object.defineProperty(host.querySelector('input[type="file"]') as HTMLInputElement, 'files', {
    configurable: true,
    value: [file],
  });
  await chooseSelect(selectTrigger(host), 'POINT_10');
  await click(m.library_anilist_upload());
  expect(previews).toHaveLength(1);
  expect(previews[0]!.scoreFormat).toBe('POINT_10');
  expect(applies).toHaveLength(0);
  expect(host.textContent).toContain('Show 1');
  expect(host.textContent).toContain(m.library_anilist_score_none());
  expect(host.textContent).toContain(m.library_anilist_unknown_summary());
  const target = host.querySelector('[data-anilist-target]') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(target, subject);
    target.dispatchEvent(new window.Event('input', { bubbles: true }));
    await Promise.resolve();
  });
  await click(m.library_anilist_save_review());
  expect(reviews[0]).toMatchObject({ ordinal: 0, subjectId: subject, fields: ['status'], replace: false });
  const replace = [...host.querySelectorAll('label')].find((item) => item.textContent === m.library_anilist_replace());
  expect(replace).toBeDefined();
  await act(async () => {
    replace!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
  await click(m.library_anilist_save_review());
  expect(reviews[1]).toMatchObject({ replace: true, fields: ['status'], subjectId: subject });
  await click(m.library_anilist_continue_confirm());
  expect(
    host.querySelector('[data-anilist-stage="confirm"] [data-import-chosen-target] a')?.getAttribute('href'),
  ).toContain(subject);
  expect(host.textContent).toContain(m.library_anilist_confirm_replace());
  await clickLabel(m.library_import_source_privacy_confirm());
  await clickLabel(m.library_import_source_timestamps_confirm());
  await click(m.library_anilist_confirm());
  expect(host.textContent).toContain(m.library_anilist_uncertain());
  await click(m.library_anilist_retry_command());
  await awaitVisibleRead(() => !!host.querySelector('[data-anilist-stage="results"]'));
  expect(applies).toHaveLength(2);
  expect(applies[0]).toEqual(applies[1]);
  expect(applies[1]).toMatchObject({
    body: { confirmations: [{ ordinal: 0, reviewId: `${reviewId.slice(0, -1)}0` }] },
  });
  expect(host.textContent).toContain(m.library_anilist_result_applied());
  expect(host.textContent).toContain('status');
  expect(host.textContent).toContain('extra_unknown');
});

test('editing only the destination withdraws a reviewed AniList row even after paging back', async () => {
  const { port } = recordingPort(21, { replace: true });
  const journey = createAniListJourney({ port, visit: visit() });
  await journey.preview(envelope(21), 'POINT_10');
  await journey.review(0, subject);
  const other = '0192f3a0-6c1e-7b2a-9d4e-00000000dddd';
  journey.choose(0, { target: other });
  await journey.nextPage();
  const returned = await journey.previousPage();
  expect(returned.meta.find((row) => row.ordinal === 0)).toMatchObject({
    target: other,
    reviewId: null,
    current: null,
    replace: false,
    nativeVoteConsent: null,
  });
  expect(returned.page[0]?.review).toBeNull();
});

test('native zero vote review, explicit replacement consent, exact uncertain retry and mixed readback stay distinct', async () => {
  const { port, applies, reviews } = recordingPort(1, {
    failApplyOnce: true,
    existingVote: 7,
    stateStatus: 'failed',
    scoreStatus: 'applied',
  });
  await mount(port);
  await uploadCollection();
  expect(host.querySelector('input[value="keep"]')).toHaveProperty('checked', true);
  expect(host.textContent).toContain('How strong is this work overall?');
  expect(host.textContent).toContain(m.library_anilist_question_scale({ min: 0, max: 20, step: 1 }));
  await clickLabel(m.library_anilist_score_vote());
  await setNativeUnits(0);
  await setTarget();
  await click(m.library_anilist_save_review());
  expect(host.textContent).toContain('0.00');
  expect(host.textContent).toContain(m.library_anilist_source_zero_unrated());
  expect(host.textContent).toContain(m.library_anilist_native_zero_is_vote());
  expect(host.textContent).toContain(m.library_anilist_review_vote_present({ units: 7 }));
  await click(m.library_anilist_continue_confirm());
  await clickLabel(m.library_anilist_confirm_native_vote_effects());
  await click(m.library_anilist_return_review());
  await clickLabel(m.library_anilist_replace_vote_and_state());
  await click(m.library_anilist_save_review());
  expect(reviews).toHaveLength(2);
  expect(reviews[1]).toMatchObject({
    replace: true,
    score: { action: 'vote', units: 0, questionId: QUESTION, questionRevision: 17 },
  });
  await click(m.library_anilist_continue_confirm());
  expect(host.textContent).toContain(m.library_anilist_confirm_vote({ units: 0 }));
  expect(host.textContent).toContain(m.library_anilist_review_vote_present({ units: 7 }));
  expect(host.textContent).toContain(m.library_anilist_confirm_replace_vote());
  const consent = host.querySelector('#anilist-vote-consent-0') as HTMLInputElement;
  expect(consent.checked).toBe(false);
  await clickLabel(m.library_anilist_confirm_native_vote_effects());
  await clickLabel(m.library_import_source_privacy_confirm());
  await clickLabel(m.library_import_source_timestamps_confirm());
  await click(m.library_anilist_confirm());
  expect(host.textContent).toContain(m.library_anilist_uncertain());
  await click(m.library_anilist_retry_command());
  await awaitVisibleRead(() => !!host.querySelector('[data-anilist-stage="results"]'));
  expect(applies).toHaveLength(2);
  expect(applies[0]).toEqual(applies[1]);
  expect(applies[1]).toMatchObject({
    body: { confirmations: [{ ordinal: 0, reviewId: `${reviewId.slice(0, -1)}0`, confirmNativeVoteEffects: true }] },
  });
  expect(host.textContent).toContain(m.library_anilist_result_failed());
  expect(host.textContent).toContain(m.library_anilist_score_outcome_applied());
  expect(host.textContent).toContain(m.library_anilist_score_readback_vote({ units: 0 }));
  expect(host.textContent).toContain(m.library_anilist_source_score_retained());
});

test('clear is explicit and results replace the supplied current vote observation on refresh', async () => {
  const fixture = recordingPort(1, { existingVote: 4 });
  let replaceObservation = false;
  const port: AniListImportPort = {
    ...fixture.port,
    async page(command) {
      const result = await fixture.port.page(command);
      if (replaceObservation && result.kind === 'page') {
        return {
          ...result,
          page: {
            ...result.page,
            rows: result.page.rows.map((item) =>
              item.ordinal === 0
                ? {
                    ...item,
                    currentScore: {
                      status: 'current',
                      question: { id: QUESTION, revision: 18, label: 'Overall' },
                      vote: { units: 6, revision: 5 },
                    },
                  }
                : item,
            ),
          },
        };
      }
      return result;
    },
  };
  await mount(port);
  await uploadCollection();
  await clickLabel(m.library_anilist_score_clear());
  await setTarget();
  await click(m.library_anilist_save_review());
  expect(host.textContent).toContain(m.library_anilist_review_vote_present({ units: 4 }));
  await click(m.library_anilist_continue_confirm());
  expect(host.textContent).toContain(m.library_anilist_confirm_clear());
  expect(host.textContent).toContain(m.library_anilist_review_vote_present({ units: 4 }));
  await clickLabel(m.library_anilist_confirm_native_vote_effects());
  await clickLabel(m.library_import_source_privacy_confirm());
  await clickLabel(m.library_import_source_timestamps_confirm());
  await click(m.library_anilist_confirm());
  await awaitVisibleRead(() => !!host.querySelector('[data-anilist-stage="results"]'));
  expect(host.textContent).toContain(m.library_anilist_score_outcome_applied());
  expect(host.textContent).toContain(m.library_anilist_score_readback_absent());
  replaceObservation = true;
  await click(m.library_anilist_fresh_read());
  expect(host.textContent).toContain(m.library_anilist_score_readback_vote({ units: 6 }));
  expect(host.textContent).not.toContain(m.library_anilist_score_readback_absent());
});

test('the existing importer reopens a retained native upload without submitting another file', async () => {
  const { port } = recordingPort(1);
  await mount({
    ...port,
    async preview() {
      throw new Error('Reopening must not upload');
    },
  });
  const label = [...host.querySelectorAll('label')].find(
    (item) => item.textContent === m.library_anilist_retained_id(),
  )!;
  const input = document.getElementById(label.htmlFor) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, id);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await click(m.library_anilist_reopen());
  expect(host.textContent).toContain('Show 1');
  expect(host.textContent).toContain(id);
});

test('a changed account retires the upload and former-account callbacks', async () => {
  let pages = 0;
  const { port } = recordingPort(1);
  const wrapped: AniListImportPort = {
    ...port,
    async page(command) {
      pages += 1;
      return port.page(command);
    },
  };
  await mount(wrapped, visit('alice', 'csrf-a'));
  const file = new File([envelope(1)], 'a.json', { type: 'application/json' });
  Object.defineProperty(host.querySelector('input[type="file"]') as HTMLInputElement, 'files', {
    configurable: true,
    value: [file],
  });
  await click(m.library_anilist_upload());
  expect(host.textContent).toContain('Show 1');
  const seen = pages;
  await mount(wrapped, visit('bob', 'csrf-b'));
  expect(host.textContent).not.toContain('Show 1');
  expect(host.textContent).toContain(m.library_anilist_upload());
  expect(pages).toBe(seen);
});

test('repeated groups stay distinct and an incomplete wrapper is never a complete account', async () => {
  const { port } = recordingPort(2, { chunk: true, groups: true });
  await mount(port);
  const file = new File([envelope(2, { chunk: true, groups: true })], 'chunk.json', { type: 'application/json' });
  Object.defineProperty(host.querySelector('input[type="file"]') as HTMLInputElement, 'files', {
    configurable: true,
    value: [file],
  });
  await click(m.library_anilist_upload());
  expect(host.textContent).toContain(m.library_anilist_slice());
  expect(host.textContent).toContain(m.library_anilist_completeness_chunk());
  expect(host.querySelectorAll('[data-anilist-row]').length).toBe(2);
  expect(host.textContent).toContain('Watching');
  expect(host.textContent).toContain('Watching again');
});

test('partial acknowledgement, cancellation and evidence removal stay independent', async () => {
  const { port, applies, cancels } = recordingPort(2, { partial: true });
  const journey = createAniListJourney({ port, visit: visit() });
  await journey.preview(envelope(2), 'POINT_10');
  await journey.review(0, subject);
  await journey.review(1, subject);
  const snap = await journey.confirm();
  expect(snap.outcomes.map((item) => item.status)).toEqual(['applied']);
  expect(snap.remaining).toEqual([1]);
  expect(applies[0]).toMatchObject({ body: { confirmations: [{ ordinal: 0 }, { ordinal: 1 }] } });
  const cancelled = await journey.cancelAdmission();
  expect(cancelled.stage).toBe('results');
  expect(cancels[0]).toMatchObject({ remove: false });
  const removed = await journey.discard();
  expect(removed.stage).toBe('removed');
  expect(removed.page).toEqual([]);
  expect(cancels[1]).toMatchObject({ remove: true });
});

test('AniList only advances a submitted group after a complete receipt and honors stop during an active group', async () => {
  const count = ANILIST_APPLY + 1;
  for (const scenario of ['refusal', 'retry-refused', 'incomplete', 'stop'] as const) {
    const fixture = recordingPort(count);
    const commands: AniListCommand[] = [];
    const release = Promise.withResolvers<void>();
    const journey = createAniListJourney({
      visit: visit(),
      port: {
        ...fixture.port,
        async apply(command) {
          commands.push(command);
          if (scenario === 'retry-refused' && commands.length === 1) return { kind: 'unknown', command };
          if (scenario === 'refusal' || scenario === 'retry-refused') return { kind: 'denied' };
          if (scenario === 'stop') await release.promise;
          const result = await fixture.port.apply(command);
          if (result.kind === 'applied' && scenario === 'incomplete') result.result.complete = false;
          return result;
        },
      },
    });
    await journey.preview(envelope(count), 'POINT_10');
    for (let ordinal = 0; ordinal < count; ordinal++) {
      if (ordinal === ANILIST_PAGE) await journey.nextPage();
      await journey.review(ordinal, subject);
    }
    const pending = journey.confirm();
    if (scenario === 'stop') {
      await journey.cancelAdmission();
      expect(fixture.cancels).toEqual([]);
      release.resolve();
    }
    let state = await pending;
    if (scenario === 'retry-refused') {
      expect(state.notice?.kind).toBe('unknown');
      state = await journey.retryUnknown();
      expect(commands[1]).toEqual(commands[0]);
    }
    expect(commands).toHaveLength(scenario === 'retry-refused' ? 2 : 1);
    expect(state.remaining).toContain(ANILIST_APPLY);
    expect(state.stage).toBe('results');
    if (scenario === 'stop') {
      expect(state.cancelled).toBe(true);
      expect(fixture.cancels).toHaveLength(1);
      expect(state.outcomes).toHaveLength(ANILIST_APPLY);
    }
  }
});

test('installed AniList adapter forwards score consent and preserves owner readback and outcomes', async () => {
  expect(nativeAniListImport(createKernelClient('https://kernel.invalid'))).toBeDefined();
  expect(nativeAniListImport({} as never)).toBeUndefined();
  const reviewScore = {
    source: { present: true, value: 0, lexeme: '0.00', scale: 'POINT_10', validity: 'valid', reason: 'Exact source.' },
    action: 'vote',
    units: 0,
    conversion: 'owner-selected-native-units',
    native: {
      availability: 'available',
      guard: { version: 1 },
      question: {
        id: QUESTION,
        revision: 17,
        label: 'Overall',
        meaning: 'How strong is this work overall?',
        grain: 'work',
        minimumUnits: 0,
        maximumUnits: 20,
        stepUnits: 1,
        lifecycleState: 'active',
        lifecycleRevision: 1,
      },
      target: { subjectId: subject, identityEpoch: '1', matchFingerprint: 'fp-0' },
      currentVote: { status: 'current', vote: null },
      commandKey: 'native-score-command',
      consentKey: 'native-score-consent',
      consented: false,
    },
  };
  const command = {
    kind: 'review' as const,
    key: 'review-key-1',
    importId: id,
    ordinal: 0,
    subjectId: subject,
    fields: ['status'],
    replace: true,
    score: { action: 'vote' as const, questionId: QUESTION, questionRevision: 17, units: 0 },
  };
  const reviewResponse = {
    ordinal: 0,
    review: reviewed(0, {
      input: { fields: ['status'], replace: true, subjectId: subject, score: command.score },
      score: reviewScore,
    }),
  };
  const ownerReadback = {
    status: 'current',
    question: { id: QUESTION, revision: 17, label: 'Overall' },
    vote: { units: 0, revision: 4 },
  };
  const rowPayload = {
    ordinal: 0,
    source: source(0),
    scoreLexeme: '0.00',
    match: { state: 'matched', candidates: [subject], fingerprint: 'fp-0' },
    proposal: null,
    review: reviewResponse.review,
    started: true,
    outcome: null,
    currentScore: ownerReadback,
  };
  let postedReview: unknown;
  let postedApply: unknown;
  let pointRequest: unknown;
  const item = () => ({
    get: async () => ({
      status: 200,
      data: {
        header: { document: null, rawUpload: '', scoreFormat: 'POINT_10', count: 1, cancelled: false },
        rows: [rowPayload],
        next: null,
      },
    }),
    $review: {
      post: async (body: unknown) => {
        postedReview = body;
        return { status: 200, data: reviewResponse };
      },
    },
    $apply: {
      post: async (body: unknown) => {
        postedApply = body;
        return {
          status: 200,
          data: {
            complete: true,
            outcomes: [
              {
                ordinal: 0,
                status: 'applied',
                retained: [],
                score: { status: 'unavailable', reason: 'atomic_guard_unavailable' },
              },
            ],
          },
        };
      },
    },
    $cancel: { post: async () => ({ status: 200, data: { cancelled: true } }) },
  });
  const anilist = Object.assign(item, {
    $preview: { post: async () => ({ status: 200, data: { id, count: 1 } }) },
  });
  const client = {
    libraryImports: Object.assign(() => {}, { anilist }),
    'rating-questions': (input: unknown) => ({
      get: async (options: unknown) => {
        pointRequest = { input, options };
        return {
          status: 200,
          data: {
            id: QUESTION,
            revision: 17,
            label: 'Overall',
            meaning: 'How strong is this work overall?',
            grain: 'work',
            scale: { min: 0, max: 20, displayStep: 1 },
          },
        };
      },
    }),
  };
  const request = new Request('https://site.test/en/library/import-anilist', {
    headers: { authorization: 'Bearer test-token' },
  });
  const port = kernelAniListPort(client as never, request, {}, true);
  const readQuestion = await port.question();
  expect(readQuestion).toMatchObject({ kind: 'question', question: { id: QUESTION, revision: 17 } });
  expect(pointRequest).toMatchObject({
    input: { questionId: QUESTION },
    options: { fetch: { cache: 'no-store', redirect: 'manual' } },
  });
  const reviewedResult = await port.review(command);
  expect(postedReview).toMatchObject({ score: command.score });
  expect(reviewedResult).toMatchObject({ kind: 'reviewed', review: { score: reviewScore } });
  const pageResult = await port.page({ kind: 'page', importId: id, after: -1 });
  expect(pageResult).toMatchObject({
    kind: 'page',
    page: { rows: [{ currentScore: ownerReadback, scoreLexeme: '0.00' }] },
  });
  const applyResult = await port.apply({
    kind: 'apply',
    importId: id,
    body: { confirmations: [{ ordinal: 0, reviewId, confirmNativeVoteEffects: true }] },
  });
  expect(postedApply).toMatchObject({ confirmations: [{ confirmNativeVoteEffects: true }] });
  expect(applyResult).toMatchObject({
    kind: 'applied',
    result: { outcomes: [{ score: { status: 'unavailable', reason: 'atomic_guard_unavailable' } }] },
  });
});

test('growth at 20, 100 and 200 rows stays within native page, apply and retained bounds', async () => {
  for (const total of [20, 100, 200]) {
    const { port, applies } = recordingPort(total);
    const journey = createAniListJourney({ port, visit: visit() });
    await journey.preview(envelope(total), 'POINT_10');
    let snap = journey.snapshot();
    while (true) {
      const ordinals = snap.page.map((row) => row.ordinal);
      for (const ordinal of ordinals) {
        snap = await journey.review(ordinal, ordinal === 0 ? subject : undefined);
        journey.choose(ordinal, { skip: false, replace: false, applyStatus: true });
      }
      if (snap.next === null) break;
      snap = await journey.nextPage();
    }
    snap = await journey.confirm();
    expect(snap.page.length).toBeLessThanOrEqual(ANILIST_PAGE);
    expect(snap.meta.length).toBe(total);
    const cost = snap.cost;
    const pages = Math.ceil(total / ANILIST_PAGE);
    const batches = Math.ceil(total / ANILIST_APPLY);
    expect(cost.maxPageRows).toBeLessThanOrEqual(ANILIST_PAGE);
    expect(cost.maxApplyRows).toBeLessThanOrEqual(ANILIST_APPLY);
    expect(cost.pagesVisited).toBe(pages + 1);
    expect(cost.reviewed).toBe(total);
    expect(cost.applyBatches).toBe(batches);
    expect(cost.calls.preview).toBe(1);
    expect(cost.uploadBytes).toBe(0);
    expect(cost.pageBytes).toBeGreaterThan(0);
    expect(cost.processed).toBeGreaterThan(total);
    expect(aniListCallTotal(cost)).toBe(
      expectedAniListCalls({
        pages: cost.pagesVisited,
        reviews: cost.reviewed,
        applyBatches: cost.applyBatches,
        lifecycle: cost.calls.cancel,
        retries: cost.retries,
        questionReads: cost.calls.question,
        scoreReadbacks: cost.calls['score-readback'],
      }),
    );
    expect(
      applies.every(
        (command) => (command as { body: { confirmations: unknown[] } }).body.confirmations.length <= ANILIST_APPLY,
      ),
    ).toBe(true);
    const discarded = await journey.discard();
    expect(discarded.stage).toBe('removed');
    expect(discarded.page).toEqual([]);
    expect(discarded.cost.retainedBytes).toBe(0);
  }
});

test('question point reads and owner-page score readbacks are counted explicitly', async () => {
  const { port } = recordingPort(1);
  const journey = createAniListJourney({ port, visit: visit() });
  await journey.preview(envelope(1), 'POINT_10');
  await journey.readQuestion();
  journey.choose(0, { scoreAction: 'vote', scoreUnits: 0 });
  await journey.review(0, subject);
  await journey.refresh();
  const cost = journey.snapshot().cost;
  expect(cost.calls.question).toBe(3);
  expect(cost.calls['score-readback']).toBe(1);
  expect(aniListCallTotal(cost)).toBe(
    expectedAniListCalls({
      pages: cost.pagesVisited,
      reviews: cost.reviewed,
      applyBatches: cost.applyBatches,
      lifecycle: cost.calls.cancel,
      retries: cost.retries,
      questionReads: cost.calls.question,
      scoreReadbacks: cost.calls['score-readback'],
    }),
  );
});

test('replacement question refusal retires prior vote consent before native review', async () => {
  const { port, applies } = recordingPort(1);
  const journey = createAniListJourney({ port, visit: visit() });
  await journey.preview(envelope(1), 'POINT_10');
  journey.choose(0, { scoreAction: 'vote', scoreUnits: 0 });
  await journey.review(0, subject);
  journey.openConfirm();
  journey.confirmVoteEffect(0, true);
  journey.backToReview();
  const question = port.question;
  port.question = async () => ({ kind: 'unavailable' });
  const refused = await journey.review(0, subject);
  expect(refused.meta[0]).toMatchObject({ reviewId: null, scoreReview: null, nativeVoteConsent: null });
  expect(journey.openConfirm().stage).toBe('review');
  await journey.confirm();
  expect(applies).toHaveLength(0);
  port.question = question;
  await journey.review(0, subject);
  expect(journey.openConfirm().meta[0]?.nativeVoteConsent).toBeNull();
});

test('item review keeps independent labels beside identity and preserves mounted search intent across confirmation', async () => {
  const f = recordingPort(1);
  const readPage = f.port.page;
  f.port.page = async (command) => {
    const response = await readPage(command);
    if (response.kind === 'page')
      response.page.rows[0]!.labelEvidence = {
        membership: 'available',
        grouping: 'custom',
        values: [{ key: 'customLists:Private', value: 'Private', member: true, origin: 'customLists' }],
        selectable: [{ key: 'customLists:Private', value: 'Private', member: true, origin: 'customLists' }],
        tagEvidence: { entry: 'missing', media: 'missing', membership: 'unavailable' },
        tags: 'missing',
        reason: 'Illustrative retained label evidence',
      };
    return response;
  };
  await mount(f.port);
  await uploadCollection();
  const card = host.querySelector('article[data-anilist-row="0"]')!;
  const labels = card.querySelector('[data-anilist-label-row="0"]')!;
  expect(labels).not.toBeNull();
  expect(card.textContent).toContain('Show 1');
  expect(card.textContent).toContain(m.library_import_state());
  expect(card.textContent).toContain(m.library_anilist_score_choice());
  const search = labels.querySelector<HTMLInputElement>('input[id$="-search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(search, 'My labels');
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await setTarget();
  await click(m.library_anilist_save_review());
  await click(m.library_anilist_continue_confirm());
  expect(labels.isConnected).toBe(true);
  expect(labels.closest('[hidden]')).not.toBeNull();
  expect(f.applies).toHaveLength(0);
  await click(m.library_anilist_return_review());
  expect(card.querySelector('input[id$="-search"]')).toBe(search);
  expect(search.value).toBe('My labels');
  expect(labels.closest('[hidden]')).toBeNull();
  expect(f.applies).toHaveLength(0);
});

test('observed sparse AniList coordinates bound Previous, retain off-page review and expose native First', async () => {
  const f = recordingPort(100);
  const nativePage = f.port.page;
  const coordinates = [-1, 2, 11, 23, 34, 45, 56, 67, 78, 89];
  const reads: number[] = [];
  let failPrevious = false;
  f.port.page = async (command) => {
    reads.push(command.after);
    if (failPrevious) return { kind: 'unavailable' };
    const response = await nativePage(command);
    if (response.kind === 'page') {
      response.page.next = coordinates[coordinates.indexOf(command.after) + 1] ?? null;
      if (command.after === 23) response.page.rows = [];
    }
    return response;
  };
  const journey = createAniListJourney({ port: f.port, visit: visit() });
  await journey.preview(envelope(100));
  await journey.review(0, subject);
  const reviewId = journey.snapshot().meta[0]!.reviewId;
  for (let index = 1; index < coordinates.length; index += 1) await journey.nextPage();
  expect(reads).toEqual(coordinates);
  expect(journey.snapshot().meta.find((item) => item.ordinal === 0)?.reviewId).toBe(reviewId);
  failPrevious = true;
  let snap = await journey.previousPage();
  expect(snap.after).toBe(89);
  expect(snap.position.previous).toBe(78);
  expect(snap.pageReadFailed).toBe(true);
  failPrevious = false;
  snap = await journey.retryPage();
  expect(reads.slice(-2)).toEqual([78, 78]);
  expect(snap.after).toBe(78);
  for (let index = 0; index < 7; index += 1) snap = await journey.previousPage();
  expect(snap.after).toBe(2);
  expect(snap.position).toEqual({ previous: null, canFirst: true, atRetainedEdge: true });
  const seen = reads.length;
  await journey.previousPage();
  expect(reads).toHaveLength(seen);
  snap = await journey.firstPage();
  expect(reads.at(-1)).toBe(-1);
  expect(snap.position.previous).toBeNull();
  expect(snap.position.canFirst).toBe(false);
  expect(f.applies).toEqual([]);
  expect(f.reviews).toHaveLength(1);
});

test('AniList movement cannot replace an uncertain apply and retires with source, cancellation and reader', async () => {
  const f = recordingPort(30, { failApplyOnce: true });
  const current = visit();
  const journey = createAniListJourney({ port: f.port, visit: current });
  await journey.preview(envelope(30));
  await journey.review(0, subject);
  await journey.nextPage();
  await journey.previousPage();
  journey.openConfirm();
  journey.confirmSource({ privacy: true, timestamps: true });
  await journey.confirm();
  const original = structuredClone(f.applies[0]);
  const reads = journey.cost().calls.page;
  await journey.nextPage();
  await journey.previousPage();
  await journey.firstPage();
  await journey.retryPage();
  expect(journey.cost().calls.page).toBe(reads);
  await journey.retryUnknown();
  expect(f.applies[1]).toEqual(original);
  expect(journey.snapshot().outcomes[0]?.status).toBe('applied');
  journey.backToReview();
  await journey.nextPage();
  await journey.preview(envelope(2));
  expect(journey.snapshot().position).toEqual({ previous: null, canFirst: false, atRetainedEdge: false });
  await journey.nextPage();
  await journey.cancelAdmission();
  expect(journey.snapshot().position.previous).toBeNull();
  const held = journey.cost().calls.page;
  await journey.nextPage();
  expect(journey.cost().calls.page).toBe(held);
  const fresh = createAniListJourney({ port: f.port, visit: current });
  await fresh.loadPage(id, -1);
  let finish!: (value: Awaited<ReturnType<AniListImportPort['page']>>) => void;
  f.port.page = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const late = fresh.nextPage();
  current.retire();
  finish({ kind: 'page', page: pageOf([row(20)], { next: 29 }) });
  await late;
  expect(fresh.snapshot().after).toBe(-1);
  expect(fresh.snapshot().position.previous).toBeNull();
});

test('AniList returning to an absent native review retires authority and score consent', async () => {
  const f = recordingPort(30);
  const journey = createAniListJourney({ port: f.port, visit: visit() });
  await journey.preview(envelope(30));
  await journey.review(0, subject);
  await journey.nextPage();
  const nativePage = f.port.page;
  f.port.page = async (command) => {
    const response = await nativePage(command);
    if (response.kind === 'page') response.page.rows = response.page.rows.map((item) => ({ ...item, review: null }));
    return response;
  };
  const snap = await journey.firstPage();
  expect(snap.meta.find((item) => item.ordinal === 0)?.reviewId).toBeNull();
  expect(snap.meta.find((item) => item.ordinal === 0)?.nativeVoteConsent).toBeNull();
  expect(journey.openConfirm().stage).toBe('review');
  expect(f.applies).toEqual([]);
});

test('AniList lost preview acknowledgement retries the retained key and upload before reading First', async () => {
  const f = recordingPort(1);
  const commands: Parameters<AniListImportPort['preview']>[0][] = [];
  f.port.preview = async (command) => {
    commands.push(structuredClone(command));
    return commands.length === 1 ? { kind: 'unknown', command } : { kind: 'previewed', importId: id, count: 1 };
  };
  const journey = createAniListJourney({ port: f.port, visit: visit() });
  await journey.preview(envelope(1), 'POINT_10');
  await journey.firstPage();
  expect(journey.cost().calls.page).toBe(0);
  const snap = await journey.retryUnknown();
  expect(commands[1]).toEqual(commands[0]);
  expect(snap.after).toBe(-1);
  expect(snap.stage).toBe('review');
});

test('AniList cancellation retires a pending independent question read', async () => {
  const f = recordingPort(1);
  const answer = await f.port.question();
  let finish!: (value: Awaited<ReturnType<AniListImportPort['question']>>) => void;
  f.port.question = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const journey = createAniListJourney({ port: f.port, visit: visit() });
  await journey.preview(envelope(1));
  const pending = journey.readQuestion();
  await journey.cancelAdmission();
  finish(answer);
  const snap = await pending;
  expect(snap.question).toBeNull();
  expect(snap.questionPending).toBe(false);
  expect(snap.position.canFirst).toBe(false);
});

test.each(['unknown', 'unavailable', 'denied'] as const)(
  'AniList replacement retains the original cleanup after %s and admits only the newest selection',
  async (failure) => {
    const fixture = recordingPort(1);
    const commands: Extract<AniListCommand, { kind: 'cancel' }>[] = [];
    const acknowledged = Promise.withResolvers<Awaited<ReturnType<AniListImportPort['cancel']>>>();
    const port: AniListImportPort = {
      ...fixture.port,
      async cancel(command) {
        commands.push(command);
        if (commands.length === 1) return failure === 'unknown' ? { kind: 'unknown', command } : { kind: failure };
        return acknowledged.promise;
      },
    };
    const journey = createAniListJourney({ port, visit: visit() });
    await journey.preview(envelope(1), 'POINT_10');
    await journey.readQuestion();
    journey.choose(0, { scoreAction: 'vote', scoreUnits: 0 });
    await journey.review(0, subject);
    journey.openConfirm();
    journey.confirmVoteEffect(0, true);
    journey.confirmSource({ privacy: true, timestamps: true });
    await journey.preview(envelope(2), 'POINT_10');
    expect(journey.snapshot()).toMatchObject({
      stage: 'cleanup',
      importId: id,
      page: [],
      meta: [],
      confirmPrivacy: false,
      confirmTimestamps: false,
      cleanupPending: true,
      replacementPending: true,
    });
    const pageCalls = journey.cost().calls.page;
    await journey.loadPage(id, -1);
    await journey.confirm();
    await journey.cancelAdmission();
    expect(journey.cost().calls.page).toBe(pageCalls);
    expect(fixture.applies).toHaveLength(0);
    const retry = journey.retryUnknown();
    await journey.retryUnknown();
    journey.editReplacement();
    await journey.preview(envelope(3), 'POINT_100');
    expect(fixture.previews).toHaveLength(1);
    expect(commands).toHaveLength(2);
    expect(commands[1]).toBe(commands[0]);
    expect(commands[0]).toMatchObject({ importId: id, remove: true });
    acknowledged.resolve({ kind: 'cancelled', removed: true });
    await retry;
    expect(fixture.previews).toHaveLength(2);
    expect(fixture.previews[1]).toEqual({ upload: envelope(3), scoreFormat: 'POINT_100' });
    expect(journey.snapshot().cleanupPending).toBe(false);
    expect(journey.cost().calls.cancel).toBe(2);
    expect(journey.cost().retries).toBe(1);
  },
);

test('AniList discard preserves acknowledged results and withdrawal cannot turn cleanup into another request', async () => {
  const fixture = recordingPort(1);
  const commands: AniListCommand[] = [];
  const port: AniListImportPort = {
    ...fixture.port,
    async cancel(command) {
      commands.push(command);
      return commands.length === 1 ? { kind: 'unknown', command } : { kind: 'cancelled', removed: true };
    },
  };
  const journey = createAniListJourney({ port, visit: visit() });
  await journey.preview(envelope(1), 'POINT_10');
  await journey.review(0, subject);
  journey.openConfirm();
  await journey.confirm();
  const receipts = journey.snapshot().outcomes;
  expect(receipts).toHaveLength(1);
  await journey.discard();
  await journey.preview(envelope(2), 'POINT_10');
  await journey.discard();
  expect(journey.snapshot()).toMatchObject({
    cleanupPending: true,
    replacementPending: false,
    cleanupReceipts: receipts,
  });
  expect(commands).toHaveLength(1);
  await journey.retryUnknown();
  expect(commands[1]).toBe(commands[0]);
  expect(journey.snapshot()).toMatchObject({ stage: 'removed', importId: null, outcomes: receipts });
  expect(fixture.previews).toHaveLength(1);
  expect(fixture.applies).toHaveLength(1);
});

test.each(['account', 'credential', 'departure'] as const)(
  'AniList %s retirement erases replacement bytes and ignores a late cleanup acknowledgement',
  async (change) => {
    const fixture = recordingPort(1);
    const current = visit();
    const acknowledged = Promise.withResolvers<Awaited<ReturnType<AniListImportPort['cancel']>>>();
    const journey = createAniListJourney({
      port: { ...fixture.port, cancel: () => acknowledged.promise },
      visit: current,
    });
    await journey.preview(envelope(1), 'POINT_10');
    const replacing = journey.preview(envelope(2), 'POINT_10');
    if (change === 'departure') current.retire();
    else if (change === 'account') current.subject = 'other';
    else current.csrfToken = 'other-token';
    expect(journey.snapshot()).toMatchObject({
      importId: null,
      page: [],
      meta: [],
      cleanupPending: false,
      replacementPending: false,
    });
    if (change === 'account') current.subject = 'alice';
    if (change === 'credential') current.csrfToken = 'csrf-1';
    acknowledged.resolve({ kind: 'cancelled', removed: true });
    await replacing;
    await journey.retryUnknown();
    expect(journey.live()).toBe(false);
    expect(journey.cost().uploadBytes).toBe(0);
    expect(fixture.previews).toHaveLength(1);
  },
);

test('AniList browser cleanup transport loss retains the exact request and lets unexpected errors throw', async () => {
  const { aniListCommandDelivery } = await import('../src/library/personal-anilist-import/port');
  const command: Extract<AniListCommand, { kind: 'cancel' }> = {
    kind: 'cancel',
    importId: id,
    key: 'original-cleanup',
    remove: true,
  };
  const delivery = aniListCommandDelivery;
  const result = await delivery(command, async () => {
    throw new TypeError('Failed to fetch');
  });
  expect(result).toEqual({ kind: 'unknown', command });
  expect(result.command).toBe(command);
  await expect(
    delivery(command, async () => {
      throw new Error('unexpected');
    }),
  ).rejects.toThrow('unexpected');
});

test('AniList editing during removal withdraws the old preview until another explicit submission', async () => {
  const fixture = recordingPort(1);
  const acknowledged = Promise.withResolvers<Awaited<ReturnType<AniListImportPort['cancel']>>>();
  const journey = createAniListJourney({
    port: { ...fixture.port, cancel: () => acknowledged.promise },
    visit: visit(),
  });
  await journey.preview(envelope(1), 'POINT_10');
  const replacing = journey.preview(envelope(2), 'POINT_10');
  journey.editReplacement();
  acknowledged.resolve({ kind: 'cancelled', removed: true });
  await replacing;
  expect(journey.snapshot()).toMatchObject({ stage: 'upload', importId: null, replacementPending: false });
  expect(fixture.previews).toHaveLength(1);
  await journey.preview(envelope(3), 'POINT_10');
  expect(fixture.previews).toHaveLength(2);
});

test('AniList recovery replaces the mounted review, owns focus and retries only cleanup', async () => {
  const fixture = recordingPort(1);
  const commands: AniListCommand[] = [];
  await mount({
    ...fixture.port,
    async cancel(command) {
      commands.push(command);
      return { kind: 'unknown', command };
    },
  });
  async function upload() {
    Object.defineProperty(host.querySelector('input[type="file"]'), 'files', {
      configurable: true,
      value: [new File([envelope(1)], 'list.json', { type: 'application/json' })],
    });
    await click(m.library_anilist_upload());
  }
  await upload();
  await click(m.library_import_replace());
  expect(host.querySelector('[data-anilist-row]')).toBeNull();
  await upload();
  const recovery = host.querySelector('[data-import-cleanup]');
  expect(recovery).not.toBeNull();
  expect(document.activeElement).toBe(recovery);
  expect(host.textContent).toContain(m.library_import_cleanup_selected());
  await click(m.library_import_cleanup_retry());
  expect(commands).toHaveLength(2);
  expect(commands[1]).toBe(commands[0]);
  expect(fixture.previews).toHaveLength(1);
  await click(m.library_import_cleanup_withdraw());
  expect(host.textContent).toContain(m.library_import_cleanup_choose());
});

test('AniList cleanup retires a late question answer without using it to infer removal', async () => {
  const fixture = recordingPort(1);
  const answer = await fixture.port.question();
  const pending = Promise.withResolvers<Awaited<ReturnType<AniListImportPort['question']>>>();
  const journey = createAniListJourney({
    port: {
      ...fixture.port,
      question: () => pending.promise,
      cancel: async (command) => ({ kind: 'unknown', command }),
    },
    visit: visit(),
  });
  await journey.preview(envelope(1));
  const reading = journey.readQuestion();
  await journey.preview(envelope(2));
  pending.resolve(answer);
  await reading;
  expect(journey.snapshot()).toMatchObject({ question: null, questionPending: false, cleanupPending: true });
  expect(fixture.previews).toHaveLength(1);
});

test('file selection retires an older text read and unmount retires its replacement read', async () => {
  const { AniListUploadForm } = await import('../src/library/personal-anilist-import/upload');
  const older = Promise.withResolvers<string>();
  const newer = Promise.withResolvers<string>();
  const uploads: string[] = [];
  let edits = 0;
  await act(async () => {
    root.render(
      <AniListUploadForm
        busy={false}
        onEdit={() => {
          edits += 1;
        }}
        onUpload={(value) => uploads.push(value)}
      />,
    );
  });
  const input = host.querySelector('input[type="file"]')!;
  async function submit(read: Promise<string>) {
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ size: 20, text: () => read }],
    });
    await act(async () => {
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await click(m.library_anilist_upload());
  }
  await submit(older.promise);
  await submit(newer.promise);
  older.resolve(envelope(1));
  await settle();
  expect(uploads).toEqual([]);
  expect(edits).toBe(4);
  await act(async () => root.render(null));
  newer.resolve(envelope(2));
  await settle();
  expect(uploads).toEqual([]);
});
