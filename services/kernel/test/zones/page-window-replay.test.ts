import { expect, mock, test } from 'bun:test';
import { PROFILE_FORMAT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { Pool } from 'pg';
import * as accounts from '../../src/access/account-discovery-source.ts';
import { zoneBookContent } from '../../src/composition/zone-books.ts';
import * as zoneMedia from '../../src/content/zone-presentation-media.ts';
import { createApp } from '../../src/http/app.ts';
import { SESSION_HEADER } from '../../src/http/headers.ts';
import { ProblemError } from '../../src/http/problem.ts';
import { createZoneCollectionAdapter } from '../../src/library/zone-collection-adapter.ts';
import {
  bindPageApplication,
  tryPresentationApplication,
  unbindPageApplication,
  type PageApplication,
} from '../../src/presentation/page-application.ts';
import * as summaries from '../../src/semantic/summaries.ts';
import { decodeSession } from '../../src/tokens/session.ts';
import * as classification from '../../src/zones/book-classification.ts';
import type { RecentReviewSource } from '../../src/zones/book-content-port.ts';
import {
  bindZoneCollectionPort,
  peekZoneCollectionPort,
  unbindZoneCollectionPort,
} from '../../src/zones/collection-port.ts';
import type { ZonePageRequest, ZonePageResponse, ZonePublic } from '../../src/zones/contract.ts';
import { zoneRoutes } from '../../src/zones/http.ts';
import * as membership from '../../src/zones/membership.ts';
import { readZonePage } from '../../src/zones/page-runtime.ts';
import type { ZonePagePosition } from '../../src/zones/page-work.ts';
import { initialUnionPosition } from '../../src/zones/union.ts';
import {
  bindZoneResourceApplication,
  tryZoneResourceApplication,
  unbindZoneResourceApplication,
  type ZoneResourceApplication,
  type ZoneResourceRuntime,
} from '../../src/zones/resource-application.ts';

const zoneId = '0193c000-0002-7000-8000-000000000000';
const collection = '0193c100-0002-7000-8000-000000000000';
const [first, second, third] = [
  '0193c100-0002-7000-8000-000000000001',
  '0193c100-0002-7000-8000-000000000002',
  '0193c100-0002-7000-8000-000000000003',
] as const;
const at = '2026-11-29T00:00:00.000Z';
const document: CompositionDocument = {
  root: { props: {} },
  content: [
    {
      type: 'Members',
      props: { id: 'selection', title: 'Selected works', source: { kind: 'collection', id: collection }, limit: 1 },
    },
  ],
};
const slot = planReads(platformRegistry, document, { subject: null }).nodes.selection!;
const filter = { node: 'works', property: 'schema:keywords', scheme: first, concept: second } as const;
const bookPage: CompositionDocument = {
  root: { props: {} },
  content: [
    {
      type: 'ListTabs',
      props: {
        id: 'shelf',
        title: { en: 'Shelf' },
        active: 'collections',
        children: ['collections', 'works'].map((id) => ({
          type: 'TypeList',
          props: {
            id,
            title: { en: id },
            types: ['schema:Book'],
            sort: id === 'works' ? 'name' : 'collections',
            limit: 1,
            paged: true,
            filter: { saved: 'book/all' },
          },
        })),
      },
    },
  ],
};

const reviewPage: CompositionDocument = {
  root: { props: {} },
  content: [
    {
      type: 'TypeList',
      props: {
        id: 'works',
        title: 'Works',
        types: ['schema:Book'],
        sort: 'name',
        filter: { saved: 'book/all' },
        limit: 1,
        paged: true,
      },
    },
    {
      type: 'BookFeed',
      props: { id: 'feedback', title: 'Reader reviews', source: 'works', order: 'recentReviews', limit: 3 },
    },
  ],
};

test.each([
  { window: 'intermediate', ids: [first, second, third], http: false },
  { window: 'terminal', ids: [first, second], http: false },
  { window: 'intermediate over mounted HTTP', ids: [first, second, third], http: true },
  { window: 'selected Book tab over mounted HTTP', ids: [first, second], http: true, books: true },
  { window: 'sparse Book review over mounted HTTP', ids: [first, second], http: true, books: true, reviews: true },
])('a configured Zone list can reopen its $window window', async ({ ids, http, books, reviews }) => {
  const route = http ? 'catalogue/books/selected-works' : 'selected-works';
  const actor = { kind: 'anonymous' } as const;
  const labels = new Map<string, string>(ids.map((id, index) => [id, `Work ${index + 1}`]));
  const candidates = ids.map((id) => ({ id, key: [id] as const, source: 0 }));
  const preparationSteps = 2;
  let preparations = http ? preparationSteps : 0;
  const contains: membership.ZoneMembership['contains'] = async (id, prior) => {
    if (preparations > 0) {
      const valueOrdinal = preparationSteps - preparations;
      preparations--;
      expect(prior?.scope?.valueOrdinal).toBe(valueOrdinal === 0 ? undefined : valueOrdinal - 1);
      return {
        value: 'not_proven',
        pending: {
          subject: id,
          source: 0,
          scope: { subject: id, basis: 'a'.repeat(64), leafOrdinal: 0, phase: 'selection', valueOrdinal, after: null },
        },
      };
    }
    return { value: ids.some((item) => item === id), source: 0 };
  };
  const originalMembership = { ...membership };
  const originalSummaries = { ...summaries };
  const originalClassifications = { ...classification };
  let bookContent = zoneBookContent;
  const originalAccounts = { ...accounts };
  const nativeReads: Parameters<typeof membership.createZoneMembership>[1][] = [];
  let configured = reviews ? reviewPage : books ? bookPage : document;
  const seeks: (string | null)[] = [];
  const thread = (index: number) => '0193c300-0002-7000-8000-' + String(index).padStart(12, '0');
  let withdrawn = false;
  let releaseDigest = 'fixture-release';
  let revision = '1:1';
  let prefixes = 0;
  const readSummaries: typeof summaries.readSubjectSummaries = async (_dependencies, selected) =>
    new Map(
      selected.map((id) => {
        const title = labels.get(id);
        const type = 'schema:Book';
        return [
          id,
          title === undefined
            ? null
            : { id, type, types: [type], label: { language: 'en', value: title }, creativeWork: true, cover: null },
        ];
      }),
    );
  let retained: { request: string; basis: string; generation: string; revision: string; position: unknown } | undefined;
  // Mirror the native keyed read and revision CAS. The real Zone runtime owns the cursor and union.
  async function query(
    statement: string | { text: string; values: unknown[]; rowMode?: 'array' },
    args: unknown[] = [],
  ) {
    const [text, values] = typeof statement === 'string' ? [statement, args] : [statement.text, statement.values];
    if (text.includes('AS fresh_table'))
      throw Object.assign(new Error('test catalog unavailable'), { code: '42501', severity: 'ERROR' });
    if (text.includes('FROM access.exposure_opening')) {
      const rows = typeof statement !== 'string' && statement.rowMode === 'array' ? [[at, 't']] : [{ at, open: true }];
      return { rows, rowCount: 1 };
    }
    if (text.includes('INSERT INTO zones.page_preparation')) {
      const [, , expected, , , request, basis, generation, position] = values;
      if (retained && retained.revision !== String(expected)) return { rows: [], rowCount: 0 };
      const revision = String(Number(retained?.revision ?? 0) + 1);
      retained = {
        request: String(request),
        basis: String(basis),
        generation: String(generation),
        revision,
        position: typeof position === 'string' ? JSON.parse(position) : structuredClone(position),
      };
      return { rows: [{ revision }], rowCount: 1 };
    }
    if (text.includes('DELETE FROM zones.page_preparation')) {
      const [, , , , generation, revision] = values;
      if (generation === retained?.generation && String(revision) === retained?.revision) retained = undefined;
      return { rows: [], rowCount: 1 };
    }
    if (text.includes('FROM zones.page_preparation'))
      return { rows: retained ? [structuredClone(retained)] : [], rowCount: retained ? 1 : 0 };
    throw new Error(`Unexpected fixture query: ${text}`);
  }
  const pool = { query, connect: async () => ({ query, release() {} }) } as unknown as Pool;
  const zone: ZonePublic = {
    id: zoneId,
    visibility: 'public',
    revision: '1',
    labels: { en: 'Books' },
    primaryLanguage: 'en',
    navigation: [{ route }],
    appearance: {},
  };
  const page: ZoneResourceRuntime['reads']['page'] = async (_actor, id, requestedRoute) => {
    expect(id).toBe(zoneId);
    expect(books ? [route, 'other'] : [route]).toContain(requestedRoute!);
    return {
      zone,
      route: requestedRoute,
      document: configured,
      bookContinuation: undefined,
      sources: { scopes: [], mounts: [collection], releaseDigest, revision },
      time: {} as Awaited<ReturnType<ZoneResourceRuntime['reads']['page']>>['time'],
      component: { partition: 0, epoch: 1, position: 0n },
    };
  };
  const priorZone = tryZoneResourceApplication();
  const priorPage = tryPresentationApplication();
  const priorCollection = peekZoneCollectionPort();
  try {
    mock.module('../../src/zones/membership.ts', () => ({
      ...originalMembership,
      createZoneMembership: async (
        _: unknown,
        input: Parameters<typeof membership.createZoneMembership>[1],
      ): Promise<membership.ZoneMembership> => {
        nativeReads.push(input);
        return {
          basis: 'current-collection-basis',
          order: 'id',
          streams: [
            {
              basis: { release: releaseDigest },
              async prefix(after) {
                prefixes++;
                return {
                  rows: candidates.filter(({ id }) => after === null || id > String(after[0])),
                  covered: null,
                  exhausted: true,
                };
              },
              member: contains,
            },
          ],
          prefixAvailable: () => true,
          contains,
        };
      },
    }));
    if (books)
      mock.module('../../src/zones/book-classification.ts', () => ({
        ...originalClassifications,
        async validateBookSelections(
          _: unknown,
          { selections }: Parameters<typeof classification.validateBookSelections>[1],
        ) {
          if (selections[0]?.scheme !== first) throw new ProblemError('not_found');
        },
        async readBookClassifications(_: unknown, input: Parameters<typeof classification.readBookClassifications>[1]) {
          expect(input.node).toBe('works');
          expect(input.filter).toEqual({ and: [{ type: { in: ['schema:Book'] } }, { saved: 'book/all' }] });
          const saved = input.position.reads['book-classification/works'];
          if (!saved) {
            const pending = { ...initialUnionPosition('terms'), book: { basis: 'terms', supports: [] } };
            input.position.reads['book-classification/works'] = pending;
            return { status: 202 };
          }
          expect(saved).toHaveProperty('book', { basis: 'terms', supports: [] });
          return { status: 200, entries: [{ ...filter, label: 'Family' }] };
        },
      }));
    mock.module('../../src/semantic/summaries.ts', () => ({
      ...originalSummaries,
      readSubjectSummaries: readSummaries,
      ...(reviews
        ? {
            async readSubjectSummaryObservation(...args: Parameters<typeof readSummaries>) {
              return { summaries: await readSummaries(...args), components: [], current: async () => true };
            },
          }
        : {}),
    }));
    if (reviews) {
      const candidates = Array.from({ length: 204 }, (_, index) => ({
        threadId: thread(index),
        workId: index === 100 || index === 101 || index >= 200 ? first : third,
        publishedAt: '2026-11-28T12:30:59.000001Z',
      }));
      const source: RecentReviewSource = {
        async recentCandidates(after, limit) {
          seeks.push(after?.threadId ?? null);
          expect(limit).toBeLessThanOrEqual(101);
          return candidates.filter(({ threadId }) => !after || threadId > after.threadId).slice(0, limit);
        },
        async hydrateRecent(rows) {
          expect(rows.every(({ workId }) => workId === first)).toBe(true);
          return rows
            .filter(({ threadId }) => !withdrawn || threadId !== thread(100))
            .map((row) => ({
              ...row,
              authorId: second,
              excerpt: withdrawn ? 'Current excerpt' : 'Original excerpt',
            }));
        },
      };
      bookContent = { ...zoneBookContent, reviews: () => source };
      mock.module('../../src/access/account-discovery-source.ts', () => ({
        ...originalAccounts,
        readAccountDiscoverySummaries: async () =>
          new Map([[second, { displayName: withdrawn ? 'Current byline' : 'Original byline' }]]),
      }));
    }
    bindZoneCollectionPort(createZoneCollectionAdapter());
    bindZoneResourceApplication({
      runtime: () => ({ reads: { page } }) as ZoneResourceRuntime,
    } as unknown as ZoneResourceApplication);
    const activeProfile: PageApplication['activeProfile'] = async () => ({
      digest: 'fixture-profile',
      head: 1,
      profile: {
        format: PROFILE_FORMAT,
        generic: { root: { props: {} }, content: [] },
        bases: [],
        types: [],
        routes: [],
      },
    });
    bindPageApplication({ activeProfile } as PageApplication);

    const access = {
      async authenticate() {
        throw new Error('The fixture reader is anonymous');
      },
      async authorize() {
        throw new Error('Unexpected independent Access check');
      },
    };
    const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32)]]) };
    const common = { pool, tokens, clock: () => new Date(at), routeKey: new Uint8Array(32) };
    const mounted = http
      ? zoneRoutes(
          createApp({ ...common, access }) as unknown as Parameters<typeof zoneRoutes>[0],
          { ...common, access: () => access },
          { media: zoneMedia, books: bookContent },
        ).compile()
      : undefined;
    const body: ZonePageRequest = {
      target: { route },
      languages: ['en'],
      ...(books
        ? {
            selection: {
              ...(reviews ? {} : { tabs: { shelf: 'works' }, characterBands: { works: ['500k-1m', '100k-200k'] } }),
              filters: [filter],
            },
          }
        : {}),
    };

    function pageRequest(body: ZonePageRequest, cursor?: string | null) {
      const url = new URL(`https://kernel.test/v1/zones/${zoneId}:readPage`);
      if (cursor) url.searchParams.set('cursor', cursor);
      return new Request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async function requestPage(cursor?: string | null) {
      const request = pageRequest(body, cursor);
      if (mounted) {
        const response = await mounted.handle(request);
        const value = (await response.json()) as ZonePageResponse | { next: string };
        expect([200, 202], JSON.stringify(value)).toContain(response.status);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        const session = response.headers.get(SESSION_HEADER);
        expect(session).toEqual(expect.any(String));
        expect(decodeSession(tokens, 'anonymous', session!)).toEqual([{ partition: 0, epoch: 1, position: 0n }]);
        return { status: response.status, value };
      }
      return readZonePage(
        {
          ...common,
          access,
        },
        {
          actor,
          id: zoneId,
          body,
          request,
          dispatch: async () => {
            throw new Error('Observed Members must not fall back to an unscoped dispatch');
          },
          clientAction: 'zone:read',
          deadline: Date.now() + 5_000,
        },
        bookContent,
      );
    }

    async function read(cursor?: string | null) {
      const result = await requestPage(cursor);
      if (result.status !== 200 || !('reads' in result.value))
        throw new Error(`Expected one complete window, received ${result.status}`);
      const members = result.value.reads[slot]!;
      expect(members.status).toBe(200);
      return members.body as {
        members: { subjectId: string; summary: { label: { value: string } } }[];
        next: string | null;
      };
    }

    let initial: string | undefined;
    if (books && mounted && !reviews) {
      const invalid: [ZonePageRequest['selection'], number][] = [
        [{ tabs: { shelf: 'missing' } }, 400],
        [{ filters: [filter] }, 400],
        [{ tabs: { shelf: 'works' }, filters: [{ ...filter, scheme: third }] }, 404],
      ];
      for (const [selection, status] of invalid) {
        const answer = await mounted.handle(pageRequest({ ...body, selection: selection! }));
        expect(answer.status).toBe(status);
      }
      // The selected list costs one read and one slot. The classification menu reserves one read
      // and sixteen slots, even when only one label is available. Reach the identity check at the
      // exact boundary, but reject an excess before validation or any native enumeration.
      for (const { limits, extra } of [
        { limits: Array.from({ length: 14 }, (_, i) => (i % 8) + 1), extra: 7 },
        { limits: [24, 23, 22, 21, 19, 2], extra: 1 },
      ]) {
        for (const excess of [false, true]) {
          const sizes = excess ? [...limits, extra] : limits;
          configured = {
            ...bookPage,
            content: [
              ...bookPage.content,
              ...sizes.map((limit, index) => ({
                type: 'TypeList',
                props: {
                  id: 'preview' + index,
                  title: 'Preview',
                  types: ['schema:Book'],
                  sort: index < 8 ? 'name' : 'collections',
                  limit,
                },
              })),
            ],
          };
          const answer = await mounted.handle(
            pageRequest({
              ...body,
              selection: { tabs: { shelf: 'works' }, filters: [{ ...filter, scheme: third }] },
            }),
          );
          expect(answer.status).toBe(excess ? 422 : 404);
          expect(await answer.json()).toMatchObject({ code: excess ? 'unsupported_query' : 'not_found' });
        }
      }
      configured = bookPage;
      expect(nativeReads).toHaveLength(0);
    }
    if (mounted) {
      for (let step = 0; step < preparationSteps; step++) {
        const preparing = await requestPage(initial);
        expect(preparing.status).toBe(202);
        expect(preparing.value).toEqual({ next: expect.any(String) });
        if (!('next' in preparing.value)) throw new Error('Expected a preparation cursor');
        expect(preparing.value.next).not.toBe(initial);
        if (!preparing.value.next) throw Error('Missing preparation cursor');
        initial = preparing.value.next;
      }
    }
    if (books && mounted) {
      const pending = await requestPage(initial);
      expect(pending.status).toBe(202);
      if (!('next' in pending.value)) throw new Error('Expected classification progress');
      if (reviews) {
        let cursor = pending.value.next;
        // One excluded window, then two eligible reviews. Neither may expose partial results.
        for (const expected of [[], [thread(100), thread(101)]]) {
          const step = await requestPage(cursor);
          expect(step.status).toBe(202);
          expect(step.value).toEqual({ next: expect.any(String) });
          if (!('next' in step.value)) throw new Error('Expected review progress');
          const saved = Object.values((retained?.position as ZonePagePosition).reads).find(
            (read) => read.reviews,
          )!.reviews!;
          expect(saved.retained).toEqual(
            expected.map((threadId) => ({
              threadId,
              workId: first,
              publishedAt: '2026-11-28T12:30:59.000001Z',
            })),
          );
          expect(JSON.stringify(step.value)).not.toContain(saved.position);
          expect(step.value.next).not.toBe(cursor);
          cursor = step.value.next;
        }
        expect(seeks).toEqual([null, thread(99)]);
        const mismatched = await mounted.handle(pageRequest({ target: body.target, languages: ['en'] }, cursor));
        expect(mismatched.status).toBe(400);
        expect(await mismatched.json()).toMatchObject({ code: 'invalid_cursor' });
        expect(seeks).toEqual([null, thread(99)]);
        withdrawn = true;
        labels.set(first, 'Current title');
        const complete = await requestPage(cursor);
        if (complete.status !== 200 || !('reads' in complete.value)) throw new Error('Expected the review preview');
        expect(seeks).toEqual([null, thread(99), thread(199)]);
        const key = planReads(platformRegistry, complete.value.document, { subject: null }).nodes.feedback!;
        expect(complete.value.reads[key]).toEqual({
          status: 200,
          body: {
            entries: [101, 200, 201].map((index) => ({
              threadId: thread(index),
              workId: first,
              publishedAt: '2026-11-28T12:30:59.000001Z',
              author: 'Current byline',
              workTitle: 'Current title',
              excerpt: 'Current excerpt',
            })),
          },
        });
        labels.set(first, 'Title refreshed on return');
        const reopened = await requestPage(cursor);
        if (reopened.status !== 200 || !('reads' in reopened.value)) throw new Error('Expected the replayed preview');
        expect(seeks).toEqual([null, thread(99), thread(199), thread(199)]);
        expect(reopened.value.reads[key]!.body).toMatchObject({
          entries: [101, 200, 201].map((index) => ({
            threadId: thread(index),
            workTitle: 'Title refreshed on return',
          })),
        });
        return;
      }
      const current = await requestPage(pending.value.next);
      if (current.status !== 200 || !('reads' in current.value)) throw new Error('Expected the selected list');
      expect(current.value.classifications).toEqual([{ ...filter, label: 'Family' }]);
      expect(current.value.document.content[0].props.active).toBe('works');
      expect(bookPage.content[0]!.props.active).toBe('collections');
      expect(Object.keys(current.value.reads)).toEqual([slot]);
      expect(nativeReads).toHaveLength(preparationSteps + 2);
      expect(nativeReads.at(-1)).toMatchObject({
        order: 'name',
        pageSize: 1,
        sources: { releaseDigest, mounts: [collection] },
        filter: {
          and: [
            { type: { in: ['schema:Book'] } },
            { saved: 'book/all' },
            { statement: { property: filter.property, in: [filter.concept], concept: { scheme: first } } },
            {
              or: [
                {
                  statement: {
                    property: 'rezics:characterCount',
                    range: { type: 'quantity', unit: '1', gte: '100000', lte: '199999' },
                  },
                },
                {
                  statement: {
                    property: 'rezics:characterCount',
                    range: { type: 'quantity', unit: '1', gte: '500000', lte: '999999' },
                  },
                },
              ],
            },
          ],
        },
      });
      const result = current.value.reads[slot]!.body as { subjects: { id: string }[]; next: string };
      expect(result.subjects.map((row) => row.id)).toEqual([first]);
      expect(result).not.toHaveProperty('zoneStatistic');
      expect(result.next).toEqual(expect.any(String));
      const before = prefixes;
      for (const change of [
        { target: { route: 'other' } },
        { languages: ['fr'] },
        { selection: { tabs: { shelf: 'collections' } } },
        { selection: { ...body.selection, characterBands: { works: ['100k-200k'] } } },
        { selection: { tabs: { shelf: 'works' }, filters: [{ ...filter, concept: third }] } },
      ]) {
        const response = await mounted.handle(pageRequest({ ...body, ...change }, result.next));
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ code: 'invalid_cursor' });
      }
      expect((await mounted.handle(pageRequest({ target: body.target, languages: ['en'] }, initial))).status).toBe(400);
      await expect(
        readZonePage(
          { ...common, access },
          {
            actor: {
              kind: 'account',
              accountId: third,
              clientId: 'fixture',
              scopes: ['zone:read'],
              requestedBy: null,
              authnEpoch: 1,
            },
            id: zoneId,
            body,
            request: pageRequest(body, result.next),
            dispatch: async () => {
              throw new Error('Rebound viewer reached dispatch');
            },
            clientAction: 'zone:read',
            deadline: Date.now() + 5_000,
          },
          bookContent,
        ),
      ).rejects.toMatchObject({ code: 'invalid_cursor' });
      releaseDigest = 'replacement-release';
      expect((await mounted.handle(pageRequest(body, result.next))).status).toBe(409);
      releaseDigest = 'fixture-release';
      revision = '2:1';
      expect((await mounted.handle(pageRequest(body, result.next))).status).toBe(409);
      revision = '1:1';
      expect(prefixes).toBe(before);
      expect(nativeReads).toHaveLength(preparationSteps + 2);
      const next = await requestPage(result.next);
      if (!('reads' in next.value)) throw new Error('Expected the next selected window');
      expect(next.value.reads[slot]!.body).toMatchObject({ subjects: [{ id: second }] });
      // Even a terminal mounted union has no independently certified population.
      expect(next.value.reads[slot]!.body).not.toHaveProperty('zoneStatistic');
      const replay = await requestPage(result.next);
      expect(replay).toEqual(next);
      return;
    }
    const pageOne = await read(initial);
    expect(pageOne.members.map(({ subjectId }) => subjectId)).toEqual([first]);
    expect(pageOne.next).toEqual(expect.any(String));
    const pageTwo = await read(pageOne.next);
    expect(pageTwo.members.map(({ subjectId }) => subjectId)).toEqual([second]);
    labels.set(second, 'Current title for the second work');
    const returned = await read(pageOne.next);
    expect(returned.members.map(({ subjectId }) => subjectId)).toEqual([second]);
    expect(returned.members[0]?.summary.label.value).toBe('Current title for the second work');
    if (ids.length === 2) {
      expect(returned.next).toBeNull();
    } else {
      expect(returned.next).toEqual(expect.any(String));
      expect(pageTwo.next).toEqual(expect.any(String));
      // Reopening page two must preserve the live successor already sent to that reader.
      const next = await read(pageTwo.next);
      expect(next.members.map(({ subjectId }) => subjectId)).toEqual([third]);
      expect(next.next).toBeNull();
    }
  } finally {
    if (priorZone) bindZoneResourceApplication(priorZone);
    else unbindZoneResourceApplication();
    if (priorPage) bindPageApplication(priorPage);
    else unbindPageApplication();
    if (priorCollection) bindZoneCollectionPort(priorCollection);
    else unbindZoneCollectionPort();
    mock.module('../../src/semantic/summaries.ts', () => originalSummaries);
    mock.module('../../src/zones/membership.ts', () => originalMembership);
    if (books) mock.module('../../src/zones/book-classification.ts', () => originalClassifications);
    if (reviews) mock.module('../../src/access/account-discovery-source.ts', () => originalAccounts);
  }
});
