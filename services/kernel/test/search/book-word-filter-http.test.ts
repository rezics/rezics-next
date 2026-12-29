import { expect, spyOn, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { Client, type Pool } from 'pg';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import { partitionOf, routeOf } from '../../src/route/contract.ts';
import { runCommand } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { searchIdentityWriterChanged } from '../../src/search/identity-epoch-participant-events.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { bookPopulationGenericPlans } from '../../src/semantic/public-filter-coverage-population.ts';
import contextPublicEvidence from '../../src/semantic/context-public-evidence.sql';
import { BOOK_DETAIL_ADMISSION_HEADER } from '../../src/http/headers.ts';
import { discoveryConsumer } from '../../src/search/consumer-name.ts';
import { PublicBookSessions } from '../../src/search/public-book-session.ts';
import type { DiscoveryServingObservation } from '../../src/search/default-discovery.ts';
import * as discoveryFilter from '../../src/search/discovery-filter.ts';
import * as httpFacets from '../../src/search/http/facets.ts';
import type { SubjectHttpHit } from '../../src/search/http/discovery/subject.ts';
import {
  discoveryAlias,
  discoveryIndexName,
  readDiscoveryPhysicalIdentity,
  subjectGenerations,
} from '../../src/search/indices.ts';
import { createOpenSearch, OpenSearchError } from '../../src/search/opensearch.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';

// Cold Source enrollment is measured separately from the first ordinary HTTP response.
const generationWaitMs = 360_000;
const bookCutoverWaitMs = 180_000;
const readWithdrawalEvidence = readFileSync(
  new URL('../../src/semantic/public-filter-discovery-book-withdrawal-evidence.sql', import.meta.url),
  'utf8',
);

async function until<T>(label: string, budgetMs: number, check: () => Promise<T | undefined>): Promise<T> {
  const deadline = performance.now() + budgetMs;
  do {
    const result = await check();
    if (result !== undefined) return result;
    await Bun.sleep(250);
  } while (performance.now() < deadline);
  throw new Error(label);
}

async function reach(reached: Promise<void>, label: string, budgetMs: number): Promise<void> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      reached,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(label)), budgetMs);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

test('ordinary Book filter HTTP serves exact pages and current details across a Discovery rebuild', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  const compiler = spyOn(discoveryFilter, 'compileDiscoveryConsumerCapture');
  const queryNative = Client.prototype.query;
  const sql = spyOn(Client.prototype, 'query');
  const openingQuery = 'semantic_privacy_discovery_named_opening_start_v3';
  const plannedOpenings = () =>
    sql.mock.calls.filter(([query]: readonly unknown[]) => {
      return (
        query &&
        typeof query === 'object' &&
        'name' in query &&
        query.name === openingQuery &&
        'values' in query &&
        Array.isArray(query.values) &&
        typeof query.values[7] === 'string'
      );
    });
  let loseOpeningCommit = false;
  let commitClient: Client | undefined;
  let unconfirmedObservation: string | undefined;
  let lostCommit = false;
  let loseFinalCommit = false;
  let finalCommitClient: Client | undefined;
  let lostFinalCommit = false;
  const retainedFinal = 'semantic_privacy_discovery_named_book_retained_final_v1';
  const retainedWindowCompletion = 'search_page_completeStableRetainedBookFirstWindow_v3';
  let pauseFinal: { reached: PromiseWithResolvers<void>; released: PromiseWithResolvers<void> } | undefined;
  let changedKeyword: string | undefined;
  let changedContentFingerprint = false;
  let loseNextStampAt: number | undefined;
  let loseFreshCutAt: number | undefined;
  let changedContentReads = 0;
  let keywordObservations = 0;
  const keywordPoint = 'semantic_identity_subject_scope_point_v1';
  const keywordDispatch = 'search_book_reserved_window_keyword_dispatch_v1';
  const keywordClosingPacket = 'semantic_search_book_keyword_closing_packet_v3';
  const keywordClosingWithContent = 'semantic_search_book_keyword_closing_packet_with_content_v1';
  const isKeywordClosing = (name?: string) => name === keywordClosingPacket || name === keywordClosingWithContent;
  const sharedOpeningRead = 'semantic_book_search_opening_v1';
  const bookGlobalAccess = 'semantic_book_global_access_v1';
  const bookGlobalPeerAccess = 'semantic_book_global_peer_access_v1';
  const bookFinalOpening = 'access_open_groups_at_partition_v2';
  const bookFinalSetup = `BEGIN ISOLATION LEVEL REPEATABLE READ; ${bookPopulationGenericPlans}`;
  const globalAccessClients = new WeakMap<object, Client>();
  const observedClient = (query: unknown) =>
    query !== null && typeof query === 'object' ? globalAccessClients.get(query) : undefined;
  let refuseBookGlobal: 'deadline' | 'context' | undefined;
  let pauseOpening:
    | { reached: PromiseWithResolvers<void>; released: PromiseWithResolvers<void>; statement?: string }
    | undefined;
  sql.mockImplementation(function (this: Client, ...args: unknown[]) {
    const query = args[0] as { name?: string; text?: string; values?: unknown[] } | string;
    if (
      typeof query === 'object' &&
      (query.name === bookGlobalAccess || query.name === bookGlobalPeerAccess || query.name === retainedFinal)
    )
      globalAccessClients.set(query, this);
    if (refuseBookGlobal && typeof query === 'object' && query.name === bookGlobalAccess && query.values) {
      const values = [...query.values];
      if (refuseBookGlobal === 'deadline') values[2] = '2000-01-01T00:00:00Z';
      else values[1] = '00000000-0000-8000-8000-000000000001';
      refuseBookGlobal = undefined;
      return Reflect.apply(queryNative, this, [{ ...query, values }, ...args.slice(1)]);
    }
    if (pauseFinal && typeof query === 'object' && query.name === bookFinalOpening) {
      const pause = pauseFinal;
      pauseFinal = undefined;
      pause.reached.resolve();
      return pause.released.promise.then(() => Reflect.apply(queryNative, this, args));
    }
    const result = Reflect.apply(queryNative, this, args);
    if (pauseOpening && typeof query === 'object' && query.name === (pauseOpening.statement ?? sharedOpeningRead)) {
      const pause = pauseOpening;
      pauseOpening = undefined;
      return Promise.resolve(result).then(async (reply) => {
        pause.reached.resolve();
        await pause.released.promise;
        return reply;
      });
    }
    const openedKeyword = typeof query === 'object' && query.name === keywordDispatch ? query.values?.[10] : undefined;
    if (changedKeyword && openedKeyword === changedKeyword) keywordObservations++;
    const packetKeyword = typeof query === 'object' ? query.values?.at(-4) : undefined;
    if (
      changedKeyword &&
      typeof query === 'object' &&
      isKeywordClosing(query.name) &&
      query.values?.at(-1) === true &&
      packetKeyword === changedKeyword
    ) {
      return Promise.resolve(result).then((reply) => {
        const group = reply.rows[0]?.identity?.direct_scope?.group;
        if (!group) throw new Error('Missing current keyword identity scope in the mounted proof');
        group.observed_count = '2';
        return reply;
      });
    }
    if (
      loseFreshCutAt !== undefined &&
      typeof query === 'object' &&
      query.name === 'search_public_book_session_v4' &&
      query.values?.[loseFreshCutAt] === true
    ) {
      loseFreshCutAt = undefined;
      return Promise.resolve(result).then((reply) => {
        const proof = reply.rows[0]?.projection?.companion;
        if (proof?.fresh !== true || proof.stock !== true) throw new Error('Missing native opening proof');
        proof.fresh = false;
        return reply;
      });
    }
    if (
      loseNextStampAt !== undefined &&
      typeof query === 'object' &&
      query.name === 'search_public_book_session_v4' &&
      query.values?.[loseNextStampAt] === false
    ) {
      loseNextStampAt = undefined;
      return Promise.resolve(result).then((reply) => {
        const proof = reply.rows[0]?.projection?.companion;
        if (typeof proof?.stamp !== 'string') throw new Error('Missing native Next presentation witness');
        proof.stamp = null;
        return reply;
      });
    }
    if (changedContentFingerprint && typeof query === 'object') {
      if (query.name === 'semantic_search_candidate_content_v1') changedContentReads++;
      if (query.name === keywordClosingWithContent)
        return Promise.resolve(result).then((reply) => {
          if (typeof reply.rows[0]?.content_fingerprint !== 'string') throw new Error('Missing Book content proof');
          reply.rows[0].content_fingerprint = '0'.repeat(64);
          return reply;
        });
    }
    if (loseOpeningCommit && typeof query === 'object' && query.name === openingQuery) {
      if (typeof query.values?.[7] === 'string' && typeof query.values[0] === 'string') {
        loseOpeningCommit = false;
        commitClient = this;
        unconfirmedObservation = JSON.parse(query.values[0])[0].observation;
      }
    }
    if (commitClient === this && (typeof query === 'string' ? query : query.text) === 'COMMIT') {
      commitClient = undefined;
      return Promise.resolve(result).then(() => {
        lostCommit = true;
        throw Object.assign(new Error('Lost first-window COMMIT acknowledgement'), { code: 'ECONNRESET' });
      });
    }
    if (loseFinalCommit && typeof query === 'object' && query.name === retainedFinal)
      return Promise.resolve(result).then((reply) => {
        if (reply.rows[0]?.stock_retained === true) {
          loseFinalCommit = false;
          finalCommitClient = this;
        }
        return reply;
      });
    if (finalCommitClient === this && (typeof query === 'string' ? query : query.text) === 'COMMIT') {
      finalCommitClient = undefined;
      return Promise.resolve(result).then(() => {
        lostFinalCommit = true;
        throw Object.assign(new Error('Lost retained FINAL COMMIT acknowledgement'), { code: 'ECONNRESET' });
      });
    }
    return result;
  } as typeof queryNative);
  const parentCompilations = () =>
    compiler.mock.calls.filter(
      ([capture, , registry]) =>
        registry === undefined &&
        capture.text?.kind === 'term' &&
        capture.text.value === 'book' &&
        capture.size === 3 &&
        capture.pageSize === 1,
    ).length;
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const native = fixture.search!;
    const observations: { observation: DiscoveryServingObservation; observedAt: number }[] = [];
    const origin = await native.startDefaultSearchServer(
      (observation) => observations.push({ observation, observedAt: performance.now() }),
      { httpPermits: 1, normalQueueLimit: 8 },
    );
    const tag = await fixture.createSubject('skos:Concept', 'Sea stories');
    const other = await fixture.createSubject('skos:Concept', 'Mountain stories');
    const title = '海風航誌';
    const bookStatements = (tagId: string, words?: number) => ({
      'schema:keywords': [discoveryStatement('schema:keywords', tagId)],
      ...(words === undefined
        ? {}
        : {
            'schema:wordCount': [discoveryStatement('schema:wordCount', { amount: '+' + words, unit: '1' })],
          }),
    });
    const writeBook = (name: string, tagId: string, words?: number) =>
      fixture.createSubject('schema:Book', name, bookStatements(tagId, words));
    const missingCount = await writeBook(title, tag.id);
    const edge = await writeBook(title, tag.id, 100_000);
    const longer = await writeBook(title, tag.id, 100_001);
    const wrongTag = await writeBook(title, other.id, 120_000);
    const tooShort = await writeBook(title, tag.id, 99_999);
    const wrongText = await writeBook('山中紀行', tag.id, 150_000);
    const prefix = native.indexPrefix;
    const alias = discoveryAlias(prefix);
    const engine = createOpenSearch(process.env.OPENSEARCH_URL!);
    const ids = [edge, longer, wrongTag, tooShort, wrongText, missingCount].map(({ id }) => id);
    async function visibleOn(index: string, expected: readonly string[]) {
      try {
        const { body } = await engine.request<{
          timed_out: boolean;
          _shards: { failed: number };
          hits: { hits: { _source: { id: string } }[] };
        }>('POST', '/' + index + '/_search', {
          size: expected.length,
          _source: ['id'],
          track_total_hits: false,
          query: { bool: { filter: [{ terms: { id: expected } }, { term: { kind: 'schema:Book' } }] } },
        });
        if (!body.timed_out && body._shards.failed === 0)
          return new Set(body.hits.hits.map((hit) => hit._source.id).filter((id) => expected.includes(id))).size;
      } catch (error) {
        if (!(error instanceof OpenSearchError && (error.status === 404 || error.status === 503))) throw error;
      }
      return null;
    }
    async function bookView() {
      const { rows } = await fixture.inspect<{ generation: number; index_uuid: string; incarnation: string }>(
        `SELECT generation::float8,index_uuid,incarnation::text
         FROM search.discovery_book_view WHERE partition_no=0 AND prefix=$1 AND release_digest=$2`,
        [prefix, fixture.release.digest],
      );
      const view = rows[0];
      if (!view) return undefined;
      const index = discoveryIndexName(prefix, view.generation);
      const physical = await readDiscoveryPhysicalIdentity(engine, index);
      if (physical?.uuid !== view.index_uuid || physical.incarnation !== view.incarnation) return undefined;
      return { generation: view.generation, index, uuid: view.index_uuid };
    }
    const publicationStart = performance.now();
    let view = await bookView();
    let visible: number | null = null;
    do {
      visible = view ? await visibleOn(view.index, ids) : null;
      if (visible === ids.length) break;
      await Bun.sleep(250);
      view = await bookView();
    } while (performance.now() - publicationStart < generationWaitMs);
    const publicationMs = performance.now() - publicationStart;

    async function diagnosePublication(stage: 'first-request' | 'replacement' | 'withdrawal') {
      const { rows: generations } = await fixture.inspect<{ generation: string; state: string }>(
        `SELECT generation::text,state FROM search.discovery_generation
         WHERE partition_no=0 AND prefix=$1
         ORDER BY search.discovery_generation.generation DESC LIMIT 3`,
        [prefix],
      );
      const homes = [...new Set(ids.map((id) => partitionOf(routeOf(id)!)))];
      for (const { generation, state } of generations) {
        const number = Number(generation);
        const target = discoveryIndexName(prefix, number);
        const population = await fixture.inspect(
          `SELECT owner,count(*)::int AS allocated,
             count(*) FILTER (WHERE complete)::int AS complete,
             count(*) FILTER (WHERE certified)::int AS certified
           FROM search.discovery_population WHERE prefix=$1 AND generation=$2 GROUP BY owner ORDER BY owner`,
          [prefix, generation],
        );
        const replay = await fixture.inspect(
          `SELECT p.partition_no,p.epoch,p.position::text AS head,c.epoch AS checkpoint_epoch,
             c.position::text AS checkpoint
           FROM core.partition p LEFT JOIN core.consumer_checkpoint c
             ON c.partition_no=p.partition_no AND c.consumer=$1
           WHERE p.partition_no=ANY($2::int[]) ORDER BY p.partition_no`,
          [discoveryConsumer(prefix, number), homes],
        );
        const bookCoverage = await fixture.inspect(
          `SELECT r.consumer_bootstrap IS NOT NULL AS has_bootstrap,
             EXISTS (
               SELECT FROM semantic.public_filter_mixed_coverage(
                 r.physical_target,t.incarnation,d.read_definition,NULL,r.consumer
               )
             ) AS current_coverage
           FROM search.public_filter_registration r
           JOIN search.public_filter_target t USING (partition_no,physical_target)
           JOIN semantic.public_filter_read_definition d ON d.partition_no=r.partition_no
             AND d.read_definition=(semantic.public_filter_native_json(r.consumer::jsonb)->>'readDefinition')::uuid
           WHERE r.partition_no=0 AND r.physical_target=$1 AND r.state='active' AND d.release_digest=$2
             AND d.dependency_keys @> '[{"kind":"property","property":"schema:keywords"},
               {"kind":"property","property":"schema:wordCount"},{"kind":"order","order":"relevance"}]'::jsonb
           ORDER BY r.id`,
          [target, fixture.release.digest],
        );
        console.info(
          'Book filter generation observation',
          JSON.stringify({
            stage,
            generation,
            state,
            visibleOnPhysicalTarget: await visibleOn(target, ids),
            population: population.rows,
            bookHomeReplay: replay.rows,
            bookCoverage: bookCoverage.rows,
          }),
        );
      }
    }
    const request = {
      representation: 'discovery-v1',
      text: title,
      filter: {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: 'schema:keywords', in: [tag.id] } },
          { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
        ],
      },
      languages: ['zh-Hant'],
      descriptions: true,
      properties: ['schema:author', 'schema:genre', 'schema:datePublished'],
      limit: 10,
      kindPage: { limit: 8 },
      emptyRecoveryActions: [
        { kind: 'edit-query' },
        { kind: 'remove-type' },
        { kind: 'remove-facet', property: 'schema:keywords', value: tag.id },
        { kind: 'remove-range', property: 'schema:wordCount' },
      ],
    };
    const authoredFilter = { and: [request.filter] } satisfies DiscoveryFilterDocument;
    const editorRequest = {
      ...request,
      filter: authoredFilter,
      properties: ['schema:datePublished', 'schema:birthDate', 'schema:startDate'],
      emptyRecoveryActions: [{ kind: 'edit-query' }],
    };
    function narrowed(range: { gte: number; lte?: number }) {
      return {
        ...request,
        filter: {
          and: [
            ...request.filter.and.slice(0, 2),
            { statement: { property: 'schema:wordCount', range: { ...range, unit: '1' } } },
          ],
        },
      };
    }
    async function send(
      limit: number,
      cursor?: string,
      form: 'facets' | 'editor' | 'distinct' | 'originals' | 'preview' = 'facets',
      listener = origin,
      signal?: AbortSignal,
      text = title,
    ) {
      const submitted =
        form === 'editor'
          ? editorRequest
          : form === 'distinct' || form === 'preview'
            ? narrowed({ gte: 100_001 })
            : form === 'originals'
              ? narrowed({ gte: 100_000, lte: 100_001 })
              : request;
      const before = observations.length;
      const start = performance.now();
      const response = await fetch(new URL('/v1/subjects:search', listener), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...submitted,
          text,
          limit,
          ...(cursor ? { cursor } : {}),
          ...(form === 'preview' && {
            facetPreview: { query: { text: title }, properties: ['type'], keepType: true },
          }),
        }),
        ...(signal && { signal }),
      });
      const body: {
        hits?: SubjectHttpHit[];
        next?: string | null;
        code?: string;
        bookDisclosureChecked?: true;
        facetPreview?: { status: number };
        as_of?: string;
        freshness?: { state: string };
      } = await response.json();
      const ms = performance.now() - start;
      const timing = observations.slice(before);
      const serving = timing.map(({ observation }) => observation);
      const stages = timing.map(({ observation, observedAt }) => ({
        stage: observation.stage,
        elapsedMs: observedAt - start,
      }));
      const detail = JSON.stringify({ http: response.status, elapsedMs: ms, code: body.code, serving, stages });
      console.info('Published Book filter request', detail);
      const moved = serving.find(({ result }) => result === 'subject_home_position_changed')?.subjectHome;
      if (moved) {
        // Report only command families for the refused interval. Never expose
        // a payload, a subject or the signed continuation in diagnostics.
        const suffix = await fixture.inspect(
          `SELECT CASE WHEN payload_state='present' THEN type END AS type,subject IS NOT NULL AS has_subject
           FROM core.outbox WHERE partition_no=$1 AND position>$2 AND position<=$3
           ORDER BY position,event_seq LIMIT 33`,
          [moved.partition, moved.openingPosition, moved.closing.position],
        );
        console.info('Book refusal interval', JSON.stringify(suffix.rows));
      }
      return { response, body, serving, ms, detail };
    }
    function page({ response, body, serving, detail, ms }: Awaited<ReturnType<typeof send>>, generation: number) {
      expect(response.status, detail).toBe(200);
      expect(serving.filter(({ stage }) => stage === 'allocation')).toEqual([
        expect.objectContaining({ stage: 'allocation', result: 'book-view', generation }),
      ]);
      expect(serving).toContainEqual(expect.objectContaining({ stage: 'final', result: 'finished', generation }));
      expect(body.bookDisclosureChecked).toBe(true);
      expect(Array.isArray(body.hits)).toBe(true);
      return { hits: body.hits!, next: body.next, ms };
    }
    function exactHits(hits: readonly SubjectHttpHit[], ordered: string[]) {
      expect(hits.map(({ key }) => key.id)).toEqual(ordered);
      for (const { key, summary, matchEvidence } of hits) {
        expect(key).toMatchObject({ owner: 'semantic', kind: 'schema:Book' });
        expect(summary).toMatchObject({ kind: 'subject', value: { id: key.id, type: 'schema:Book' } });
        expect(matchEvidence).toMatchObject({ state: 'current', source: { id: key.id } });
      }
    }
    async function detail(id: string, status: 200 | 404) {
      const response = await fetch(new URL('/v1/subjects/' + id, origin));
      const body = await response.json();
      expect(response.status, JSON.stringify(body)).toBe(status);
      if (status === 200) {
        expect(body.subject).toMatchObject({ id, type: 'schema:Book' });
        expect(JSON.stringify(body.subject.labels.en)).toContain(title);
      }
    }

    console.info(
      'Book filter publication',
      JSON.stringify({ view, visible, expected: ids.length, elapsedMs: publicationMs }),
    );
    compiler.mockClear();
    const firstQuery = sql.mock.calls.length;
    const initial = await send(10);
    const firstQueryNames = sql.mock.calls.slice(firstQuery).map(([query]: readonly unknown[]) => {
      if (query && typeof query === 'object' && 'name' in query && typeof query.name === 'string') return query.name;
    });
    const firstQueries = sql.mock.calls.slice(firstQuery).map(([query]: readonly unknown[]) => {
      if (typeof query === 'string') return query;
      if (query && typeof query === 'object' && 'text' in query && typeof query.text === 'string') return query.text;
    });
    if (!view || initial.response.status !== 200 || visible !== ids.length) {
      try {
        await diagnosePublication('first-request');
      } catch (error) {
        console.info('Book filter publication observation failed', error instanceof Error ? error.name : 'unknown');
      }
    }
    if (!view) throw new Error('No physically verified Book publication for the first visitor request');
    const predecessor = view;
    const ordered = [edge.id, longer.id].sort();
    const assertLiveRankCut = async (filter: DiscoveryFilterDocument) => {
      // A named Book request stores its filter on the bootstrap for the shared registration.
      const { rows } = await fixture.inspect<{ tracked: boolean }>(
        `SELECT EXISTS (
           SELECT FROM semantic.public_filter_read_definition d
           JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.read_definition)=(d.partition_no,d.read_definition)
           JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(b.partition_no,b.queried)
           JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
           WHERE d.partition_no=0 AND d.release_digest=$1 AND r.physical_target=$2
             AND semantic.public_filter_native_json(coalesce(b.book_request_capture,d.capture)::jsonb)->'filterDocument'=$3::jsonb
             AND semantic.discovery_book_view_capture(coalesce(b.book_request_capture,d.capture)) AND o.state='open'
             AND o.book_rank_copy_cut IS NOT NULL
         ) AS tracked`,
        [fixture.release.digest, predecessor.index, JSON.stringify(filter)],
      );
      expect(rows).toEqual([{ tracked: true }]);
    };
    const first = page(initial, predecessor.generation);
    const opening = initial.serving.filter(({ stage }) => stage === 'book_rank');
    for (const signal of opening) {
      expect(signal.rankRole).toBe('first');
      expect(Object.keys(signal).sort()).toEqual(['generation', 'rankRole', 'result', 'stage']);
    }
    const milestones = opening.map(({ result }) => result);
    expect(milestones).toContain('pit_opened');
    expect(milestones).toContain('retention_started');
    expect(milestones.some((event) => event === 'retained_strict' || event === 'retained_scoped')).toBe(true);
    const openedAt = firstQueryNames.indexOf(sharedOpeningRead);
    const authorizedAt = firstQueryNames.indexOf(bookGlobalAccess);
    expect(openedAt).toBeGreaterThanOrEqual(0);
    expect(authorizedAt).toBeGreaterThan(openedAt);
    expect(firstQueryNames.slice(openedAt + 1, authorizedAt)).not.toContain('access_permission_time_v1');
    expect(firstQueries.slice(openedAt + 1, authorizedAt)).not.toContain(contextPublicEvidence.sql);
    expect(firstQueries.filter((query) => query === bookFinalSetup)).toHaveLength(1);
    // Native empty Review admission shares the Realm read. Publication and
    // closing checks stay separate even for that empty home.
    const realmChecks = firstQueries.filter((query) => query?.includes('community.realm_discovery_tuple_producer'));
    expect(realmChecks.filter((query) => query?.includes('content.review_discovery_frontier'))).toHaveLength(1);
    expect(realmChecks.filter((query) => query?.includes('search.discovery_generation'))).toHaveLength(1);
    expect(firstQueries).not.toContain(bookPopulationGenericPlans);
    expect(firstQueryNames.filter((name) => name === keywordDispatch)).toHaveLength(1);
    expect(firstQueryNames).not.toContain(keywordPoint);
    expect(firstQueryNames.filter(isKeywordClosing)).toEqual([keywordClosingWithContent]);
    expect(firstQueryNames.filter((name) => name === 'semantic_search_candidate_content_v1')).toHaveLength(1);
    expect(plannedOpenings()).toHaveLength(1);
    expect(firstQueries.some((query) => query?.includes('INSERT INTO search.public_filter_coverage_page'))).toBe(false);
    expect(parentCompilations()).toBeGreaterThan(0);
    exactHits(first.hits, ordered);
    expect(visible).toBe(ids.length);
    expect(first.next).toBeNull();
    await detail(first.hits[0]!.key.id, 200);
    for (const refusal of ['deadline', 'context'] as const) {
      refuseBookGlobal = refusal;
      const denied = await send(10);
      expect(refuseBookGlobal).toBeUndefined();
      expect(denied.response.status).toBe(403);
      expect(denied.body.hits).toBeUndefined();
      expect(denied.body.next).toBeUndefined();
    }

    changedContentFingerprint = true;
    const closingFallback = page(await send(10), predecessor.generation);
    changedContentFingerprint = false;
    exactHits(closingFallback.hits, ordered);
    expect(closingFallback.next).toBeNull();
    expect(changedContentReads).toBe(2);
    changedKeyword = tag.id;
    const changedScope = await send(1);
    changedKeyword = undefined;
    expect(keywordObservations).toBe(1);
    expect(changedScope.body.code).toBe('search_restart_required');
    expect(changedScope.body.hits).toBeUndefined();
    const blockAtPit = () =>
      native.barrier({
        phase: 'request',
        method: 'POST',
        path: `/_rezics_book_pit/${predecessor.index}?index_uuid=${predecessor.uuid}&keep_alive_ms=300000`,
      });
    const busy = blockAtPit();
    compiler.mockClear();
    sql.mockClear();
    const blocker = send(10);
    const pause = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
    let waiting: Promise<Awaited<ReturnType<typeof send>>[]>;
    try {
      await reach(busy.reached, 'The ordinary search did not occupy the normal permit', 2_000);
      expect(parentCompilations()).toBe(0);
      waiting = Promise.all(Array.from({ length: 5 }, () => send(1)));
      await Bun.sleep(75);
      pauseOpening = pause;
    } finally {
      busy.release();
    }
    let late: Promise<Awaited<ReturnType<typeof send>>[]>;
    let groupCapture: ReturnType<typeof blockAtPit>;
    try {
      expect((await blocker).response.status).toBe(200);
      await reach(pause.reached.promise, 'The waiting Book group did not start its shared opening', 2_000);
      groupCapture = blockAtPit();
    } finally {
      pause.released.resolve();
    }
    try {
      await reach(groupCapture.reached, 'The waiting Book group did not open its physical PIT', 2_000);
      late = Promise.all(Array.from({ length: 3 }, () => send(1)));
      await Bun.sleep(75);
    } finally {
      groupCapture.release();
    }
    const opened = (await waiting).concat(await late);
    const queries = (name: string) =>
      sql.mock.calls.filter(
        ([query]: readonly unknown[]) => query && typeof query === 'object' && 'name' in query && query.name === name,
      );
    // The blocker, waiting group and late members each make one opening observation.
    const groupOpenings = queries(sharedOpeningRead);
    const namedOpenings = plannedOpenings();
    const claims = queries('semantic_attach_named_book_request_v1');
    expect(groupOpenings).toHaveLength(3);
    expect(claims).toHaveLength(2);
    expect(namedOpenings).toHaveLength(2);
    expect(queries('access_opening_admission_v1')).toHaveLength(0);
    const preparedFrom = sql.mock.calls.indexOf(groupOpenings[1]!);
    const claimedAt = sql.mock.calls.indexOf(claims[1]!);
    const lateObserved = sql.mock.calls.indexOf(groupOpenings[2]!);
    const reservedAt = sql.mock.calls.indexOf(namedOpenings[1]!);
    expect(claimedAt).toBeGreaterThan(preparedFrom);
    expect(lateObserved).toBeGreaterThan(claimedAt);
    expect(reservedAt).toBeGreaterThan(lateObserved);
    const preparation = sql.mock.calls.slice(preparedFrom + 1, claimedAt).map(([query]: readonly unknown[]) => {
      if (typeof query === 'string') return query;
      if (query && typeof query === 'object' && 'text' in query)
        return 'name' in query && query.name ? query.name : query.text;
    });
    expect(preparation).not.toContain(contextPublicEvidence.sql);
    expect(preparation).not.toContain('access_permission_time_v1');
    // The paid opener commits a complete packet for all eight independently admitted originals.
    expect(queries('stock_book_rank_opening_v2')).toHaveLength(0);
    expect(queries('book_rank_first_parent_v2')).toHaveLength(0);
    expect(queries('stock_book_rank_disclosure_v1')).toHaveLength(0);
    expect(
      [...queries(keywordClosingPacket), ...queries(keywordClosingWithContent)].filter(
        ([query]: readonly unknown[]) =>
          query !== null &&
          typeof query === 'object' &&
          'values' in query &&
          Array.isArray(query.values) &&
          query.values.at(-1) === null,
      ),
    ).toHaveLength(0);
    expect(queries(retainedFinal)).toHaveLength(1);
    const retainedSeal = queries(retainedWindowCompletion);
    expect(retainedSeal).toHaveLength(1);
    expect(sql.mock.calls.indexOf(retainedSeal[0]!)).toBeLessThan(sql.mock.calls.indexOf(queries(retainedFinal)[0]!));
    expect(
      sql.mock.calls.some(([query]: readonly unknown[]) => {
        const statement = typeof query === 'string' ? query : (query as { text?: string } | undefined)?.text;
        return (
          statement?.startsWith('SELECT 1 FROM search.public_filter_observation WHERE') &&
          statement.includes('stock_rank_execution IS NULL FOR NO KEY UPDATE')
        );
      }),
    ).toBe(false);
    expect(queries('stock_book_rank_retain_and_release_v2')).toHaveLength(0);
    const closingAt = sql.mock.calls.indexOf(queries(bookFinalOpening).at(-1)!);
    const sealedAt = sql.mock.calls.indexOf(retainedSeal[0]!);
    expect(closingAt).toBeGreaterThan(reservedAt);
    expect(sealedAt).toBeGreaterThan(closingAt);
    const nameOf = ([query]: readonly unknown[]) =>
      typeof query === 'object' && query && 'name' in query ? query.name : undefined;
    const closingCalls = sql.mock.calls.slice(closingAt + 1, sealedAt);
    const closing = closingCalls.map(nameOf);
    const capturePeers = sql.mock.calls.slice(lateObserved + 1, reservedAt).map(nameOf);
    expect(preparation.filter((name) => name === bookGlobalAccess)).toHaveLength(1);
    expect(preparation.filter((name) => name === bookGlobalPeerAccess)).toHaveLength(1);
    const openingPeers = sql.mock.calls.indexOf(queries(bookGlobalPeerAccess)[0]!);
    expect(openingPeers).toBeGreaterThan(preparedFrom);
    expect(openingPeers).toBeLessThan(claimedAt);
    expect(capturePeers.filter((name) => name === bookGlobalPeerAccess)).toHaveLength(1);
    expect(closing.filter((name) => name === bookGlobalAccess || name === bookGlobalPeerAccess)).toEqual([
      bookGlobalPeerAccess,
    ]);
    const closingClient = observedClient(queries(retainedFinal)[0]![0]);
    const [peerRead] = closingCalls.find((call) => nameOf(call) === bookGlobalPeerAccess)!;
    expect(closingClient).toBeDefined();
    expect(observedClient(peerRead)).toBe(closingClient);
    expect(closing).not.toContain('access_anonymous_permission_formula_v1');
    sql.mockClear();
    const [ordinarySplit, peerSplit, lastSplit] = opened.map(({ response, body, detail }) => {
      expect(response.status, detail).toBe(200);
      expect(body.bookDisclosureChecked).toBe(true);
      expect(body.hits).toEqual(first.hits.slice(0, 1));
      expect(body.next).toEqual(expect.any(String));
      return body;
    });
    expect(new Set(opened.map(({ body }) => body.next)).size).toBe(8);
    await assertLiveRankCut(request.filter);
    const retainedRank = async () =>
      (
        await fixture.inspect<{ observation: string; execution: string; children: number; members: number }>(
          `SELECT p.locator->>'observation' AS observation,p.locator->'stockWindow'->>'execution' AS execution,
         (SELECT count(*)::int FROM search.public_filter_execution e
          WHERE e.partition_no=0 AND e.observation=p.locator->>'observation') AS children,
         coalesce(jsonb_array_length(semantic.public_filter_native_json(o.consumer_work::jsonb)->'stockRankMembers'),0)
           AS members
       FROM search.public_preparation p
       JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,p.locator->>'observation')
       WHERE (p.partition_no,p.prefix,p.kind)=(0,$1,'close')
         AND p.locator ? 'stockWindow'
         AND (p.locator->'stockWindow'->>'expiresAt')::bigint>floor(extract(epoch FROM clock_timestamp())*1000)::bigint`,
          [`close:${prefix}`],
        )
      ).rows;
    const paid = await retainedRank();
    expect(paid).toEqual([{ observation: expect.any(String), execution: expect.any(String), children: 1, members: 7 }]);
    // Sibling tokens arriving during opening owe one new disclosure together.
    // A grouped first page alone must not fund five independent rank reads.
    const returning = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
    pauseOpening = returning;
    const siblings = [send(1, opened[3]!.body.next!)];
    try {
      await reach(returning.reached.promise, 'The returning reader did not start its opening', 2_000);
      siblings.push(...opened.slice(4).map(({ body }) => send(1, body.next!)));
      await Bun.sleep(75);
    } finally {
      returning.released.resolve();
    }
    const linkedCredits = new Set<string>();
    for (const { response, detail, body } of await Promise.all(siblings)) {
      expect(response.status, detail).toBe(200);
      expect(body.bookDisclosureChecked).toBe(true);
      expect(body.hits).toEqual(first.hits.slice(1));
      expect(body.next).toBeNull();
      const token = response.headers.get(BOOK_DETAIL_ADMISSION_HEADER);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      linkedCredits.add(token!);
    }
    expect(linkedCredits.size).toBe(5);
    expect(queries('stock_book_rank_opening_v2')).toHaveLength(1);
    expect(queries('stock_book_rank_disclosure_v1')).toHaveLength(1);
    const rankCheck = sql.mock.calls.indexOf(queries('stock_book_rank_disclosure_v1')[0]!);
    expect(sql.mock.calls.slice(rankCheck).map(nameOf)).toContain(bookGlobalPeerAccess);
    const crowded = blockAtPit();
    const active = send(10);
    const ordinary: Promise<Awaited<ReturnType<typeof send>>>[] = [];
    let resumed: ReturnType<typeof send>;
    try {
      await reach(crowded.reached, 'The ordinary search did not hold the only permit for continuation', 2_000);
      ordinary.push(...[11, 12, 13, 14, 15, 16, 17, 18].map((limit) => send(limit)));
      await Bun.sleep(75);
      expect((await send(19)).response.status).toBe(503);
      expect((await send(2, peerSplit!.next!)).response.status).toBe(503);
      resumed = send(1, peerSplit!.next!);
      expect((await Promise.race(ordinary)).response.status).toBe(503);
    } finally {
      crowded.release();
    }
    expect((await active).response.status).toBe(200);
    const ordinaryLast = await resumed;
    expect(ordinaryLast.response.status, ordinaryLast.detail).toBe(200);
    expect(ordinaryLast.body.bookDisclosureChecked).toBe(true);
    expect(ordinaryLast.body.hits).toEqual(first.hits.slice(1));
    expect(ordinaryLast.body.next).toBeNull();
    await Promise.all(ordinary);
    const credit = ordinaryLast.response.headers.get(BOOK_DETAIL_ADMISSION_HEADER);
    expect(credit).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const linkedBook = ordinaryLast.body.hits![0]!.key.id;
    const readDetail = (id: string, admissionCredit?: string) =>
      fetch(new URL('/v1/subjects/' + id, origin), {
        ...(admissionCredit && { headers: { [BOOK_DETAIL_ADMISSION_HEADER]: admissionCredit } }),
      });
    const detailBlock = blockAtPit();
    const detailHolder = send(10);
    const detailCompetitors: ReturnType<typeof send>[] = [];
    let linked: Promise<Response>;
    try {
      await reach(detailBlock.reached, 'The ordinary search did not hold the only permit for linked Detail', 2_000);
      detailCompetitors.push(...[11, 12, 13, 14, 15, 16, 17, 18].map((limit) => send(limit)));
      await Bun.sleep(75);
      expect((await readDetail(linkedBook)).status).toBe(503);
      expect((await readDetail(first.hits[0]!.key.id, credit!)).status).toBe(503);
      linked = readDetail(linkedBook, credit!);
      expect((await Promise.race(detailCompetitors)).response.status).toBe(503);
      expect((await readDetail(linkedBook, credit!)).status).toBe(503);
    } finally {
      detailBlock.release();
    }
    expect((await detailHolder).response.status).toBe(200);
    const linkedDetail = await linked;
    expect(linkedDetail.status).toBe(200);
    expect((await linkedDetail.json()).subject).toMatchObject({ id: linkedBook, type: 'schema:Book' });
    await Promise.all(detailCompetitors);
    await until('The complete Book rank kept its physical PIT', 30_000, async () => {
      const { rows } = await fixture.inspect<{ released: boolean }>(
        `SELECT count(*) FILTER (WHERE state='owned')=0 AND count(*) FILTER (WHERE state='released')>0 AS released
         FROM search.public_filter_pit WHERE (partition_no,observation)=(0,$1)`,
        [paid[0]!.observation],
      );
      return rows[0]?.released ? true : undefined;
    });
    const replay = await send(1, peerSplit!.next!);
    const independentReplay = page(replay, predecessor.generation);
    expect(replay.serving.filter(({ stage }) => stage === 'book_rank')).toEqual([
      { generation: predecessor.generation, stage: 'book_rank', rankRole: 'next', result: 'opening_ready' },
      { generation: predecessor.generation, stage: 'book_rank', rankRole: 'next', result: 'disclosure_ready' },
    ]);
    expect(independentReplay.hits).toEqual(ordinaryLast.body.hits!);
    expect(independentReplay.next).toBeNull();
    const fromAnotherReader = page(await send(1, ordinarySplit!.next!), predecessor.generation);
    expect(fromAnotherReader.hits).toEqual(ordinaryLast.body.hits!);
    expect(fromAnotherReader.next).toBeNull();
    const fromLastReader = page(await send(1, lastSplit!.next!), predecessor.generation);
    expect(fromLastReader.hits).toEqual(ordinaryLast.body.hits!);
    expect(fromLastReader.next).toBeNull();
    expect(queries('stock_book_rank_disclosure_v1').length).toBeGreaterThan(0);
    expect(
      queries('stock_book_rank_opening_v2')
        .slice(-3)
        .map(([query]: readonly unknown[]) =>
          query && typeof query === 'object' && 'values' in query && Array.isArray(query.values)
            ? query.values.at(-1)
            : undefined,
        ),
    ).toEqual([true, true, true]);
    expect(await retainedRank()).toEqual(paid);
    sql.mockClear();
    const {
      rows: [database],
    } = await fixture.inspect<{ name: string }>('SELECT current_database() AS name');
    const writerUrl = new URL(process.env.DATABASE_URL!);
    writerUrl.pathname = '/' + database!.name;
    const rankWriter = new Client({ connectionString: writerUrl.href });
    await rankWriter.connect();
    // Invalidate any shared page from the preceding visitors before placing
    // this barrier inside a new, independent PIT owner.
    await rankWriter.query('SELECT search.advance_discovery_book_rank($1,0,false)', [predecessor.index]);
    const closingBarrier = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
    pauseFinal = closingBarrier;
    const movingRank = send(1);
    try {
      await reach(closingBarrier.reached.promise, 'The Book page did not reach its native closing read', 2_000);
      const { rowCount } = await rankWriter.query('SELECT search.advance_discovery_book_rank($1,0,false)', [
        predecessor.index,
      ]);
      expect(rowCount).toBe(1);
    } finally {
      closingBarrier.released.resolve();
      await rankWriter.end();
    }
    const movedRank = page(await movingRank, predecessor.generation);
    expect(movedRank.hits).toEqual(first.hits.slice(0, 1));
    expect(movedRank.next).toEqual(expect.any(String));
    expect(queries(retainedWindowCompletion)).toHaveLength(1);
    expect(queries('search_page_completeFirstWindow_1_v1')).toHaveLength(0);
    expect(queries('search_page_sealStableBook_1_v9')).toHaveLength(0);
    expect(queries('search_discovery_book_rank_delta_scoped_v3')).toHaveLength(1);
    // A real maintenance command can advance the parent's native home
    // between opening a held Next and proving those same candidates again.
    const parentWriter = createPool(writerUrl.href, { max: 1 });
    const parentBarrier = {
      reached: Promise.withResolvers<void>(),
      released: Promise.withResolvers<void>(),
      statement: 'stock_book_rank_opening_v2',
    };
    pauseOpening = parentBarrier;
    const movingNext = send(1, movedRank.next!);
    try {
      await reach(parentBarrier.reached.promise, 'Next did not observe its current Book parent', 2_000);
      await runCommand(parentWriter, { maintenance: true, partition: 0 }, async () => ({
        value: null,
        events: searchIdentityWriterChanged(),
      }));
    } finally {
      parentBarrier.released.resolve();
      await parentWriter.end();
    }
    const movedRankNext = page(await movingNext, predecessor.generation);
    expect(movedRankNext.hits).toEqual(first.hits.slice(1));
    expect(movedRankNext.next).toBeNull();
    loseFinalCommit = true;
    const unknownFinal = await send(1);
    expect(lostFinalCommit).toBe(true);
    expect(unknownFinal.response.status).toBe(503);
    expect(unknownFinal.body.hits).toBeUndefined();
    expect(unknownFinal.body.next).toBeUndefined();
    sql.mockClear();
    const editorPage = page(await send(10, undefined, 'editor'), predecessor.generation);
    exactHits(editorPage.hits, ordered);
    expect(editorPage.next).toBeNull();
    expect(plannedOpenings()).toHaveLength(1);
    const split = page(await send(1, undefined, 'editor'), predecessor.generation);
    expect(split.hits).toEqual(editorPage.hits.slice(0, 1));
    expect(split.next).toEqual(expect.any(String));
    await assertLiveRankCut(authoredFilter);
    loseOpeningCommit = true;
    const unacknowledged = await send(10, undefined, 'editor');
    expect(lostCommit).toBe(true);
    expect(unacknowledged.response.status).toBe(503);
    expect(unacknowledged.serving.some(({ stage }) => stage === 'query')).toBe(false);
    await until('The unconfirmed opening kept its physical PIT', 30_000, async () => {
      const { rows } = await fixture.inspect<{ released: boolean }>(
        `SELECT count(*) FILTER (WHERE state='owned')=0 AND count(*) FILTER (WHERE state='released')>0 AS released
         FROM search.public_filter_pit WHERE (partition_no,observation)=(0,$1)`,
        [unconfirmedObservation],
      );
      return rows[0]?.released ? true : undefined;
    });
    await until(
      'Subject setup never published its separate alias',
      30_000,
      async () => (await subjectGenerations(engine, prefix)).active ?? undefined,
    );
    await until('Initial Book generation never became the shared Discovery target', 30_000, async () =>
      (await readDiscoveryPhysicalIdentity(engine, predecessor.index, alias)) ? true : undefined,
    );
    await until('Initial shared Discovery allocation never settled', 30_000, async () => {
      const { rowCount } = await fixture.inspect(
        `SELECT 1 FROM search.discovery_generation
         WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='active'`,
        [prefix, predecessor.generation],
      );
      return rowCount === 1 ? true : undefined;
    });

    const aliasResponse = native.barrier({ phase: 'response', method: 'POST', path: '/_aliases' });
    let replacement: Awaited<ReturnType<typeof native.requestDiscoveryRebuild>>;
    let oldCursor: string;
    try {
      replacement = await native.requestDiscoveryRebuild();
      expect(replacement.previous).toBe(predecessor.generation);
      expect(replacement.generation).toBeGreaterThan(predecessor.generation);
      try {
        await reach(aliasResponse.reached, 'Replacement never wrote its shared Discovery alias', generationWaitMs);
      } catch (error) {
        try {
          const { rows: replacementReservation } = await fixture.inspect(
            `SELECT r.generation::text,r.previous_generation::text,r.release_head IS NOT NULL AS bound_coverage,
               search.discovery_replacement_physical_pending($1,$2,$3) AS physical_pending
             FROM (SELECT 1) observed
             LEFT JOIN search.discovery_replacement r ON (r.prefix,r.generation)=($1,$2)`,
            [prefix, replacement.generation, discoveryIndexName(prefix, replacement.generation)],
          );
          const { rows: replacementReplay } = await fixture.inspect(
            `SELECT count(*)::int AS checkpoints,
               count(*) FILTER (WHERE c.epoch<>p.epoch OR c.position<>p.position)::int AS behind
             FROM core.consumer_checkpoint c JOIN core.partition p USING (partition_no) WHERE c.consumer=$1`,
            [discoveryConsumer(prefix, replacement.generation)],
          );
          const shared = await engine.request('GET', '/_alias/' + alias).catch((aliasError: unknown) => {
            if (aliasError instanceof OpenSearchError && aliasError.status === 404) return null;
            throw aliasError;
          });
          console.info(
            'Book filter replacement observation',
            JSON.stringify({
              replacement: replacementReservation,
              replay: replacementReplay,
              alias: shared ? Object.keys(shared.body as object) : null,
            }),
          );
          await diagnosePublication('replacement');
        } catch (diagnosticError) {
          console.info(
            'Book filter replacement observation failed',
            diagnosticError instanceof Error ? diagnosticError.name : 'unknown',
          );
        }
        throw error;
      }
      const shared = await engine.request('GET', '/_alias/' + alias);
      expect(Object.keys(shared.body as object)).toEqual([discoveryIndexName(prefix, replacement.generation)]);
      expect(await bookView()).toEqual(predecessor);
      const last = page(await send(1, split.next!, 'editor'), predecessor.generation);
      expect(last.hits).toEqual(editorPage.hits.slice(1));
      expect(last.next).toBeNull();
      const during = page(await send(1), predecessor.generation);
      expect(during.hits).toEqual(first.hits.slice(0, 1));
      expect(during.next).toEqual(expect.any(String));
      oldCursor = during.next!;
    } finally {
      aliasResponse.release();
    }
    const selected = await until('Replacement never published a complete Book view', bookCutoverWaitMs, async () => {
      const current = await bookView();
      return current?.generation === replacement.generation && (await visibleOn(current.index, ids)) === ids.length
        ? current
        : undefined;
    });
    const restarted = await send(1, oldCursor);
    expect(restarted.response.status, restarted.detail).toBe(409);
    expect(restarted.body.code).toBe('search_restart_required');
    exactHits(page(await send(10), selected.generation).hits, ordered);

    // One real birth has the same tag and enough words, but its entire multilingual
    // text supplies too few distinct non-ASCII terms. The first PIT crosses intent,
    // then a separate visitor opens while that same unrefreshed write is pending.
    await fixture.renewCredential('editor', 60_000);
    const earlierPit = native.barrier({
      phase: 'request',
      method: 'POST',
      path: `/_rezics_book_pit/${selected.index}?index_uuid=${selected.uuid}&keep_alive_ms=300000`,
    });
    const pendingBulk = native.barrier({
      phase: 'request',
      method: 'POST',
      path: '/_bulk?refresh=false&require_alias=true&wait_for_active_shards=all',
    });
    const crossing = send(1);
    let disjointId: string;
    try {
      await reach(earlierPit.reached, 'The first visitor never reached its physical PIT', 2_000);
      disjointId = (await writeBook('Tokyo harbour 東京', tag.id, 100_002)).id;
      await reach(pendingBulk.reached, 'The Book birth never reached the ordinary bulk', 15_000);
      const { rows } = await fixture.inspect(
        `SELECT book_rank_filter->'terms'->1 AS non_ascii,
            search.book_rank_filter_excludes(book_rank_previous_filter) AS no_prior
          FROM search.discovery_copy
          WHERE prefix=$1 AND generation=$2 AND kind='schema:Book' AND source_id=$3 AND NOT settled`,
        [prefix, selected.generation, disjointId],
      );
      expect(rows).toEqual([{ non_ascii: 1, no_prior: true }]);
      earlierPit.release();
      const crossed = page(await crossing, selected.generation);
      exactHits(crossed.hits, ordered.slice(0, 1));
      expect(crossed.next).toEqual(expect.any(String));
      const older = await send(1);
      const prior = page(older, selected.generation);
      exactHits(prior.hits, ordered.slice(0, 1));
      expect(prior.next).toEqual(expect.any(String));
      const pending = page(await send(1), selected.generation);
      exactHits(pending.hits, ordered.slice(0, 1));
      expect(pending.next).toEqual(expect.any(String));
      const seal = await send(1, prior.next!);
      exactHits(page(seal, selected.generation).hits, ordered.slice(1));
      expect(
        seal.serving.some(({ result }) => result === 'session_sealed'),
        seal.detail,
      ).toBe(true);
      // This listener funds exactly one request at a time. Let the newer
      // visitor seal a different complete cut between an older pair of pages.
      const olderFirst = await send(1);
      exactHits(page(olderFirst, selected.generation).hits, ordered.slice(0, 1));
      expect(olderFirst.serving.filter(({ result }) => result === 'session_reused')).toEqual([
        expect.objectContaining({ rankRole: 'first' }),
      ]);
      expect(olderFirst.body.as_of).toEqual(older.body.as_of);
      expect(olderFirst.body.next).toEqual(expect.any(String));
      const replacement = await send(1, pending.next!);
      exactHits(page(replacement, selected.generation).hits, ordered.slice(1));
      expect(
        replacement.serving.some(({ result }) => result === 'session_sealed'),
        replacement.detail,
      ).toBe(true);
      const olderNext = await send(1, olderFirst.body.next!);
      exactHits(page(olderNext, selected.generation).hits, ordered.slice(1));
      expect(
        olderNext.serving.some(({ result }) => result === 'session_reused'),
        olderNext.detail,
      ).toBe(true);
      expect(olderNext.body.as_of).toEqual(older.body.as_of);
      expect(olderNext.body.freshness).toEqual(older.body.freshness);
      const pendingVisit = await send(1);
      expect(
        pendingVisit.serving.some(({ result }) => result === 'session_reused'),
        pendingVisit.detail,
      ).toBe(true);
      const stillPending = page(pendingVisit, selected.generation);
      exactHits(stillPending.hits, ordered.slice(0, 1));
      const returnVisit = await send(1, stillPending.next!);
      expect(
        returnVisit.serving.some(({ result }) => result === 'session_reused'),
        returnVisit.detail,
      ).toBe(true);
      exactHits(page(returnVisit, selected.generation).hits, ordered.slice(1));
    } finally {
      earlierPit.release();
      pendingBulk.release();
      await crossing;
    }
    await until('Unrelated birth did not become visible', 30_000, async () =>
      (await visibleOn(selected.index, [disjointId])) === 1 ? true : undefined,
    );
    // A pending Book with the same tag and word range has enough ASCII terms
    // for either search. Only the second query can match it.
    const byTerm = (text: string) => send(10, undefined, 'facets', origin, undefined, text);
    exactHits(page(await byTerm('harbour'), selected.generation).hits, [disjointId]);
    const heldTerm = native.barrier({
      phase: 'request',
      method: 'POST',
      path: '/_bulk?refresh=false&require_alias=true&wait_for_active_shards=all',
    });
    let newTerm: string;
    try {
      newTerm = (await writeBook('Shelter', tag.id, 100_002)).id;
      await reach(heldTerm.reached, 'The second Book birth never reached the ordinary bulk', 15_000);
      const intent = await fixture.inspect(
        `SELECT book_rank_filter->'terms' AS terms, settled FROM search.discovery_copy
          WHERE prefix=$1 AND generation=$2 AND kind='schema:Book' AND source_id=$3`,
        [prefix, selected.generation, newTerm],
      );
      // The fixture appends "controlled discovery test case" to the title.
      expect(intent.rows).toEqual([{ terms: [5, 0], settled: false }]);
      exactHits(page(await byTerm('harbour'), selected.generation).hits, [disjointId]);
      const pending = await byTerm('ＳＨＥＬＴＥＲ');
      expect(pending.response.status, pending.detail).toBe(503);
      expect(pending.body.code).toBe('index_not_ready');
      expect(pending.body.hits).toBeUndefined();
    } finally {
      heldTerm.release();
    }
    await until('The matching term never settled', 30_000, async () => {
      const ready = await fixture.inspect(
        `SELECT settled FROM search.discovery_copy
          WHERE prefix=$1 AND generation=$2 AND kind='schema:Book' AND source_id=$3`,
        [prefix, selected.generation, newTerm],
      );
      return ready.rows[0]?.settled === true ? true : undefined;
    });
    exactHits(page(await byTerm('ＳＨＥＬＴＥＲ'), selected.generation).hits, [newTerm]);
    const originalVisit = await send(1);
    const beforeCreate = page(originalVisit, selected.generation);
    exactHits(beforeCreate.hits, ordered.slice(0, 1));
    expect(beforeCreate.next).toEqual(expect.any(String));
    const beforeCreateNext = page(await send(1, beforeCreate.next!), selected.generation);
    exactHits(beforeCreateNext.hits, ordered.slice(1));
    sql.mockClear();
    const laterFirst = await send(1);
    const sharedFirst = page(laterFirst, selected.generation);
    expect(
      laterFirst.serving.some(({ result }) => result === 'session_reused'),
      laterFirst.detail,
    ).toBe(true);
    expect(sharedFirst.next).toEqual(expect.any(String));
    expect(sharedFirst.next).not.toEqual(beforeCreate.next);
    exactHits(sharedFirst.hits, ordered.slice(0, 1));
    const laterNext = await send(1, sharedFirst.next!);
    expect(
      laterNext.serving.some(({ result }) => result === 'session_reused'),
      laterNext.detail,
    ).toBe(true);
    expect(laterFirst.body.as_of).toEqual(originalVisit.body.as_of);
    expect(laterNext.body.as_of).toEqual(originalVisit.body.as_of);
    const sharedLast = page(laterNext, selected.generation);
    exactHits(sharedLast.hits, ordered.slice(1));
    expect(sharedLast.next).toBeNull();
    expect(laterNext.response.headers.get(BOOK_DETAIL_ADMISSION_HEADER)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(plannedOpenings()).toHaveLength(0);
    expect(queries('stock_book_rank_opening_v2')).toHaveLength(0);
    expect(queries('stock_book_rank_disclosure_v1')).toHaveLength(0);
    expect(queries(sharedOpeningRead)).toHaveLength(2);
    const sessionName = 'search_public_book_session_v4';
    const checks = sql.mock.calls.flatMap(([query]: readonly unknown[]) => {
      const plan = query as { text?: string; values?: unknown[] };
      return plan?.text?.includes('search:public-book-session') && plan.values
        ? [{ text: plan.text, values: plan.values }]
        : [];
    });
    expect(checks).toHaveLength(2);
    expect(queries(sessionName)).toHaveLength(2);
    expect(checks[1]!.text).toBe(checks[0]!.text);
    const role = checks[0]!.text.match(/\$(\d+)::boolean AS fresh_opening/);
    expect(role).not.toBeNull();
    const roleIndex = Number(role![1]) - 1;
    expect(checks.map((check) => check.values[roleIndex])).toEqual([true, false]);
    // Even the same two-hit window used to read all 4096 privacy heads on every visit.
    // Exercise the real final checks with their original parameters on both pages.
    const reader = new Client({ connectionString: writerUrl.href });
    await reader.connect();
    try {
      await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      for (const check of checks) {
        type Plan = {
          'Relation Name'?: string;
          'Actual Rows': number;
          'Rows Removed by Filter'?: number;
          'Actual Loops': number;
          Plans?: Plan[];
        };
        const { rows } = await reader.query<{ 'QUERY PLAN': [{ Plan: Plan }] }>(
          'EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) ' + check.text,
          check.values,
        );
        const seen = new Set<string>();
        const evidence = [
          'public_filter_coverage_baseline',
          'public_filter_privacy_head',
          'public_filter_privacy_subject',
        ];
        function visit(node: Plan) {
          const name = node['Relation Name'];
          if (name && evidence.includes(name) && node['Actual Loops']) {
            expect(node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0), name).toBeLessThanOrEqual(1);
            seen.add(name);
          }
          node.Plans?.forEach(visit);
        }
        visit(rows[0]!['QUERY PLAN'][0].Plan);
        expect(seen).toEqual(new Set(evidence));
      }
      // Exercise normal promotion on the pinned native fixture. A forced
      // generic query also worked when the live plan stayed custom forever.
      expect((await reader.query('SHOW plan_cache_mode')).rows[0]?.plan_cache_mode).toBe('auto');
      const pair = async () => {
        for (const check of checks) {
          const { rows } = await reader.query({ ...check, name: sessionName });
          expect(rows[0]?.projection?.companion).toMatchObject({
            parent: true,
            stock: true,
            fresh: check.values[roleIndex],
            stamp: expect.any(String),
          });
        }
      };
      const genericReads = async () => {
        const { rows } = await reader.query<{ reads: number }>(
          'SELECT generic_plans::integer AS reads FROM pg_prepared_statements WHERE name=$1',
          [sessionName],
        );
        return rows[0]!.reads;
      };
      for (let i = 0; i < 3; i++) await pair();
      const previous = await genericReads();
      await pair();
      expect(await genericReads()).toBe(previous + 2);
      await reader.query('ROLLBACK');
    } finally {
      await reader.end();
    }
    // The first request owns the only permit and has already observed an
    // opening. Later visitors cannot use that cut. Their paid roster shares
    // one new opening and one closing SELECT for this exact page.
    const gather = async (cursors?: string[]) => {
      sql.mockClear();
      const at = observations.length;
      const opening = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
      pauseOpening = opening;
      const leader = send(1);
      let waiting: Promise<Awaited<ReturnType<typeof send>>[]>;
      try {
        await reach(opening.reached.promise, 'Warm Book opening did not reach the native reader', 2_000);
        waiting = Promise.all(Array.from({ length: 6 }, (_, i) => send(1, cursors?.[i])));
        await Bun.sleep(75);
      } finally {
        opening.released.resolve();
      }
      const blocker = await leader;
      const readers = await waiting;
      // Concurrent send() calls overlap in the listener-wide observation
      // stream. Check each HTTP reply and account for every final there once.
      for (const read of [blocker, ...readers]) {
        const { body: result } = read;
        expect(read.response.status, read.detail).toBe(200);
        expect(result.bookDisclosureChecked).toBeTrue();
        expect(Array.isArray(result.hits)).toBeTrue();
        const next = cursors && read !== blocker;
        exactHits(result.hits!, next ? ordered.slice(1) : ordered.slice(0, 1));
        expect(read.body.as_of).toEqual(originalVisit.body.as_of);
        if (next) {
          expect(result.next).toBeNull();
          expect(read.response.headers.get(BOOK_DETAIL_ADMISSION_HEADER)).toMatch(/^[A-Za-z0-9_-]{43}$/);
        } else expect(result.next).toEqual(expect.any(String));
      }
      for (const [stage, result] of [
        ['allocation', 'book-view'],
        ['final', 'finished'],
      ] as const) {
        const seen = observations.slice(at).filter(({ observation }) => observation.stage === stage);
        expect(seen).toHaveLength(7);
        for (const { observation } of seen)
          expect(observation).toMatchObject({ result, generation: selected.generation });
      }
      expect(queries(sharedOpeningRead)).toHaveLength(2);
      expect(
        queries(sessionName).map(([query]: readonly unknown[]) => (query as { values: unknown[] }).values[roleIndex]),
      ).toEqual([true, !cursors]);
      expect(queries(bookGlobalPeerAccess)).toHaveLength(0);
      expect(
        observations
          .slice(at)
          .filter(
            ({ observation }) =>
              observation.result === 'session_reused' &&
              observation.rankGroupSize === 6 &&
              observation.rankRole === (cursors ? 'next' : 'first'),
          ),
      ).toHaveLength(6);
      return readers;
    };
    const visitors = (await gather()).map(({ body }) => body.next!);
    expect(new Set(visitors).size).toBe(6);
    await gather(visitors);
    const heldVisit = await send(1);
    expect(
      heldVisit.serving.some(({ result }) => result === 'session_reused'),
      heldVisit.detail,
    ).toBe(true);
    const heldBeforeBirth = page(heldVisit, selected.generation);
    expect(heldBeforeBirth.next).toEqual(expect.any(String));
    const createKey = discoveryKey();
    const createInput = {
      type: 'schema:Book',
      labels: { en: `${title} — controlled discovery test case` },
      statements: bookStatements(tag.id, 100_002),
    };
    const create = async () => {
      await fixture.renewCredential('editor', 60_000);
      return fixture.request('editor', 'POST', '/v1/subjects', createInput, createKey);
    };
    const created = await create();
    const acknowledged = performance.now();
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const newBook = created.body.subject as { id: string; release: string; revision: number };
    expect(newBook).toMatchObject({ id: expect.any(String), release: fixture.release.digest, revision: 1 });
    expect(created.headers.get('location')).toBe(`/v1/subjects/${newBook.id}`);
    await detail(newBook.id, 200);
    await until('Normally created Book never reached the selected physical view', 30_000, async () =>
      (await visibleOn(selected.index, [newBook.id])) === 1 ? true : undefined,
    );
    const publicationRestarts: { label: string; restarts: number }[] = [];
    async function afterPublication(
      label: string,
      expected: string[],
      previous?: string[],
      form: 'facets' | 'editor' = 'facets',
    ) {
      console.info('Book publication convergence', label);
      const start = performance.now();
      let attempts = 0;
      let restarts = 0;
      const settled = await until(label, 30_000, async () => {
        attempts++;
        const result = await send(10, undefined, form);
        if (result.response.status === 503 || result.response.status === 409) {
          const changed = result.response.status === 409;
          expect(result.body.code, result.detail).toBe(changed ? 'search_restart_required' : 'index_not_ready');
          expect(result.body.hits).toBeUndefined();
          expect(result.body.next).toBeUndefined();
          // Continue observing the transition. The journey still grades repeated restarts.
          if (changed) restarts++;
          console.info('Book publication attempt', JSON.stringify({ label, attempts, status: result.response.status }));
          return undefined;
        }
        const current = page(result, selected.generation);
        const actual = current.hits.map(({ key }) => key.id);
        if (previous && actual.length === previous.length) {
          expect(actual).toEqual(previous);
          console.info('Book publication attempt', JSON.stringify({ label, attempts, status: 'previous' }));
          return undefined;
        }
        exactHits(current.hits, expected);
        expect(current.next).toBeNull();
        return current;
      });
      console.info(
        'Book publication settled',
        JSON.stringify({ label, attempts, restarts, elapsedMs: performance.now() - start }),
      );
      publicationRestarts.push({ label, restarts });
      return settled;
    }
    const withNewBook = [...ordered, newBook.id].sort();
    await afterPublication('Fresh rank never included the normally created Book', withNewBook, ordered);
    console.info(
      'New Book acknowledgement to exact ranked page',
      JSON.stringify({ elapsedMs: performance.now() - acknowledged }),
    );
    // A new matching Book joins a fresh search, never an already ranked visit.
    let receiverPool!: Pool;
    let watching: PromiseWithResolvers<void> | undefined;
    const receiver = await native.startDefaultSearchServer(
      (observation) => observations.push({ observation, observedAt: performance.now() }),
      {
        httpPermits: 4,
        normalQueueLimit: 8,
        observeHttp(pool) {
          receiverPool = pool;
          return async (request, handle) => {
            const abort = watching;
            if (abort) request.signal.addEventListener('abort', () => abort.resolve(), { once: true });
            return handle();
          };
        },
      },
    );
    expect(receiver.origin).not.toBe(origin.origin);
    // The receiving listener has never seen the First or its local credit.
    // Replaying the identical token cannot move the rank or refresh its clock.
    for (const listener of [receiver, origin, receiver]) {
      const resumed = await send(1, heldBeforeBirth.next!, 'facets', listener);
      const heldAfterBirth = page(resumed, selected.generation);
      exactHits(heldAfterBirth.hits, ordered.slice(1));
      expect(heldAfterBirth.next).toBeNull();
      expect(resumed.body.as_of).toBe(heldVisit.body.as_of!);
      expect(resumed.body.freshness).toEqual(heldVisit.body.freshness!);
      if (listener === receiver) {
        expect(resumed.serving.some(({ result }) => result === 'session_reused')).toBe(false);
        expect(resumed.serving.some(({ result }) => result === 'opening_ready')).toBe(true);
      }
    }
    const freshVisit = await send(1);
    expect(
      freshVisit.serving.some(({ result }) => result === 'session_reused'),
      freshVisit.detail,
    ).toBe(false);
    const freshRank = page(freshVisit, selected.generation);
    exactHits(freshRank.hits, withNewBook.slice(0, 1));
    const freshSecond = page(await send(1, freshRank.next!), selected.generation);
    exactHits(freshSecond.hits, withNewBook.slice(1, 2));
    expect(freshSecond.next).toEqual(expect.any(String));
    sql.mockClear();
    const afterCreate = page(await send(1, beforeCreate.next!), selected.generation);
    exactHits(afterCreate.hits, ordered.slice(1));
    expect(afterCreate.next).toBeNull();
    expect(queries('stock_book_rank_disclosure_v1')).toHaveLength(1);
    expect(queries('search_discovery_book_rank_delta_v6')).toHaveLength(0);
    expect(queries('search_discovery_book_rank_delta_scoped_v3')).toHaveLength(0);
    // The only stock roster has already sealed. These three later visitors
    // cannot join its disclosure. Wait for its real Next on this listener,
    // then prove each new First against that completed pair.
    const firstClosing = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
    pauseFinal = firstClosing;
    const from = observations.length;
    const issuing = send(1, undefined, 'distinct', receiver);
    let arrivals: Promise<Awaited<ReturnType<typeof send>>[]>;
    try {
      await reach(firstClosing.reached.promise, 'No cold First closing read', 2_000);
      arrivals = Promise.all(Array.from({ length: 3 }, () => send(1, undefined, 'distinct', receiver)));
      await Bun.sleep(50);
    } finally {
      firstClosing.released.resolve();
    }
    const issued = await issuing;
    const firstIssued = page(issued, selected.generation);
    const published = await send(1, firstIssued.next!, 'distinct', receiver);
    const lateReaders = await arrivals;
    expect(published.response.status, published.detail).toBe(200);
    expect(published.body.bookDisclosureChecked).toBeTrue();
    expect(published.body.next).toBeNull();
    exactHits(
      [...firstIssued.hits, ...published.body.hits!],
      withNewBook.filter((id) => id !== edge.id),
    );
    for (const lateReader of lateReaders) {
      expect(lateReader.response.status, lateReader.detail).toBe(200);
      expect(lateReader.body.bookDisclosureChecked).toBeTrue();
      expect(lateReader.body.hits).toEqual(firstIssued.hits);
      expect(lateReader.body.as_of).toBe(issued.body.as_of);
      expect(lateReader.body.next).toEqual(expect.any(String));
    }
    expect(new Set([firstIssued.next, ...lateReaders.map(({ body }) => body.next)]).size).toBe(4);
    const burst = observations.slice(from).map(({ observation }) => observation);
    expect(burst.filter((o) => o.result === 'pit_opened')).toHaveLength(1);
    expect(burst.filter((o) => o.result === 'session_sealed')).toHaveLength(1);
    expect(burst.filter((o) => o.result === 'session_reused' && o.rankRole === 'first')).toHaveLength(3);
    expect(burst.filter((o) => o.stage === 'final' && o.result === 'finished')).toHaveLength(5);
    const lateNext = await send(1, lateReaders[0]!.body.next!, 'distinct', receiver);
    expect(page(lateNext, selected.generation).hits).toEqual(published.body.hits!);
    expect(lateNext.body.as_of).toBe(issued.body.as_of);
    expect(lateNext.serving.some((o) => o.result === 'session_reused' && o.rankRole === 'next')).toBeTrue();
    // Each arrival selects only after its own Normal roster has sealed.
    // A busy backend used to turn all four grants into independent openings.
    sql.mockClear();
    const checking = observations.length;
    const held = await Promise.all(Array.from({ length: receiverPool.totalCount }, () => receiverPool.connect()));
    const lookup = spyOn(PublicBookSessions.prototype, 'lookup');
    const cancel = new AbortController();
    const aborted = Promise.withResolvers<void>();
    watching = aborted;
    const abandoned = send(1, undefined, 'distinct', receiver, cancel.signal).then(
      () => false,
      () => true,
    );
    const queuedReaders: ReturnType<typeof send>[] = [];
    try {
      for (let count = 1; count <= 4; count++) {
        if (count > 1) queuedReaders.push(send(1, undefined, 'distinct', receiver));
        const until = performance.now() + 120;
        while (lookup.mock.calls.length < count && performance.now() < until) await Bun.sleep(1);
        expect(lookup.mock.calls.length).toBe(count);
      }
      expect(receiverPool.waitingCount).toBe(1);
      expect(queries(sharedOpeningRead)).toHaveLength(0);
      cancel.abort();
      await reach(aborted.promise, 'Listener did not receive the abandoned opening', 100);
    } finally {
      watching = undefined;
      lookup.mockRestore();
      for (const client of held) client.release();
    }
    expect(await abandoned).toBeTrue();
    const joined = await Promise.all(queuedReaders);
    for (const visit of joined) {
      expect(visit.response.status, visit.detail).toBe(200);
      expect(visit.body.bookDisclosureChecked).toBeTrue();
      expect(visit.body.hits).toEqual(firstIssued.hits);
      expect(visit.body.as_of).toBe(issued.body.as_of);
      expect(visit.body.next).toEqual(expect.any(String));
    }
    expect(new Set(joined.map((visit) => visit.body.next)).size).toBe(3);
    expect(queries(sharedOpeningRead)).toHaveLength(1);
    expect(queries(sessionName)).toHaveLength(1);
    expect(
      observations
        .slice(checking)
        .filter(
          ({ observation }) =>
            observation.result === 'session_reused' &&
            observation.rankRole === 'first' &&
            observation.rankGroupSize === 3,
        ),
    ).toHaveLength(3);
    // Hold one real closing read after the database has answered. There are
    // spare backends. The next two grants can share only a new snapshot.
    // They must make independent progress while the first remains blocked.
    sql.mockClear();
    const handoff = {
      reached: Promise.withResolvers<void>(),
      released: Promise.withResolvers<void>(),
      statement: sessionName,
    };
    pauseOpening = handoff;
    const priorRead = send(1, undefined, 'distinct', receiver);
    try {
      await reach(handoff.reached.promise, 'No prior disclosure in progress', 2_000);
      const afterGrant = observations.length;
      const [otherNext, otherFirst] = await Promise.all([
        send(1, joined[2]!.body.next!, 'distinct', receiver),
        send(1, undefined, 'distinct', receiver),
      ]);
      for (const visit of [otherNext, otherFirst]) {
        expect(visit.response.status, visit.detail).toBe(200);
        expect(visit.body.bookDisclosureChecked).toBeTrue();
        expect(visit.body.as_of).toBe(issued.body.as_of);
      }
      expect(otherNext.body.hits).toEqual(published.body.hits!);
      expect(otherNext.body.next).toBeNull();
      expect(otherFirst.body.hits).toEqual(firstIssued.hits);
      expect(otherFirst.body.next).toEqual(expect.any(String));
      const reuse = observations
        .slice(afterGrant)
        .map(({ observation }) => observation)
        .filter((o) => o.result === 'session_reused' && o.rankGroupSize === 2);
      expect(reuse.map((o) => o.rankRole).sort()).toEqual(['first', 'next']);
      expect(queries(sharedOpeningRead)).toHaveLength(2);
      expect(queries(sessionName)).toHaveLength(2);
    } finally {
      handoff.released.resolve();
    }
    const earlier = await priorRead;
    expect(earlier.response.status, earlier.detail).toBe(200);
    expect(earlier.body.hits).toEqual(firstIssued.hits);
    expect(earlier.body.bookDisclosureChecked).toBeTrue();
    // A paid Next can reach the pool before an independent First. Share
    // the opening only before dispatch. The Next cannot lend freshness.
    for (const loseFresh of [false, true]) {
      sql.mockClear();
      const before = observations.length;
      const leases = await Promise.all(Array.from({ length: receiverPool.totalCount }, () => receiverPool.connect()));
      const selectedRole = spyOn(PublicBookSessions.prototype, 'lookup');
      let resume: ReturnType<typeof send>;
      let start: ReturnType<typeof send>;
      try {
        if (loseFresh) loseFreshCutAt = roleIndex;
        resume = send(1, joined[Number(loseFresh)]!.body.next!, 'distinct', receiver);
        const until = performance.now() + 500;
        while (!receiverPool.waitingCount && performance.now() < until) await Bun.sleep(1);
        expect(receiverPool.waitingCount).toBe(1);
        start = send(1, undefined, 'distinct', receiver);
        while (selectedRole.mock.calls.length < 2 && performance.now() < until) await Bun.sleep(1);
        expect(selectedRole.mock.calls).toHaveLength(2);
        expect(receiverPool.waitingCount).toBe(1);
        expect(queries(sharedOpeningRead)).toHaveLength(0);
      } finally {
        selectedRole.mockRestore();
        for (const lease of leases) lease.release();
      }
      const [next, first] = await Promise.all([resume, start]);
      expect(loseFreshCutAt).toBeUndefined();
      for (const visit of [first, next]) {
        expect(visit.response.status, visit.detail).toBe(200);
        expect(visit.body.bookDisclosureChecked).toBeTrue();
      }
      expect(next.body.hits).toEqual(published.body.hits!);
      expect(next.body.next).toBeNull();
      expect(next.body.as_of).toEqual(issued.body.as_of);
      expect(first.body.hits).toEqual(firstIssued.hits);
      if (!loseFresh) expect(first.body.as_of).toEqual(issued.body.as_of);
      expect(first.body.next).toEqual(expect.any(String));
      // One listener-wide observer records both simultaneous completions.
      const visits = observations.slice(before).map(({ observation }) => observation);
      expect(visits.filter((o) => o.stage === 'allocation')).toEqual([
        { stage: 'allocation', result: 'book-view', generation: selected.generation },
        { stage: 'allocation', result: 'book-view', generation: selected.generation },
      ]);
      expect(
        visits.filter((o) => o.stage === 'final' && o.result === 'finished' && o.generation === selected.generation),
      ).toHaveLength(2);
      const reused = visits.filter((o) => o.result === 'session_reused' && o.rankGroupSize === 2);
      expect(reused.map((o) => o.rankRole).sort()).toEqual(loseFresh ? ['next'] : ['first', 'next']);
      expect(visits.some((o) => o.result === 'pit_opened')).toBe(loseFresh);
      expect(queries(sessionName)).toHaveLength(1);
      if (!loseFresh) expect(queries(sharedOpeningRead)).toHaveLength(1);
    }
    // Only the replacement issuer should need to finish an ordinary pair.
    // Three followers arrive while the roster is open and three after it
    // seals. Four take single waits and the last two share a separate grant.
    {
      const starting = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
      const closing = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
      const from = observations.length;
      const history = spyOn(PublicBookSessions.prototype, 'previouslyPublished');
      pauseOpening = starting;
      pauseFinal = closing;
      const opening = send(1, undefined, 'distinct', receiver);
      const following: ReturnType<typeof send>[] = [];
      const arrive = async (checks: number) => {
        for (let i = 0; i < 3; i++) following.push(send(1, undefined, 'distinct', receiver));
        const until = performance.now() + 500;
        while (history.mock.calls.length < checks && performance.now() < until) await Bun.sleep(1);
        expect(history.mock.calls).toHaveLength(checks);
      };
      try {
        await reach(starting.reached.promise, 'Missing replacement First opening', 2_000);
        await arrive(3);
        starting.released.resolve();
        await reach(closing.reached.promise, 'Missing replacement First closing read', 2_000);
        await arrive(5);
      } finally {
        history.mockRestore();
        starting.released.resolve();
        closing.released.resolve();
      }
      const opened = await opening;
      expect(opened.response.status, opened.detail).toBe(200);
      expect(opened.body.next).toEqual(expect.any(String));
      const end = await send(1, opened.body.next!, 'distinct', receiver);
      expect(end.response.status, end.detail).toBe(200);
      expect(end.body.next).toBeNull();
      expect(end.body.bookDisclosureChecked).toBeTrue();
      const followers = await Promise.all(following);
      const events = observations.slice(from).map(({ observation }) => observation);
      expect(events.filter((o) => o.result === 'pit_opened')).toHaveLength(1);
      expect(events.filter((o) => o.result === 'session_sealed')).toHaveLength(1);
      expect(events.filter((o) => o.result === 'session_reused' && o.rankRole === 'first')).toHaveLength(6);
      expect(new Set([opened, ...followers].map((r) => r.body.next)).size).toBe(7);
      for (const visitor of followers) {
        expect(visitor.response.status, visitor.detail).toBe(200);
        expect(visitor.body.bookDisclosureChecked).toBeTrue();
        expect(visitor.body.hits).toEqual(firstIssued.hits);
        expect(visitor.body.as_of).toBe(opened.body.as_of);
        expect(visitor.body.next).toEqual(expect.any(String));
        const own = await send(1, visitor.body.next!, 'distinct', receiver);
        expect(page(own, selected.generation).hits).toEqual(end.body.hits!);
        expect(own.body.next).toBeNull();
        expect(own.body.as_of).toBe(opened.body.as_of);
      }
    }
    // Preserve the actual OpenSearch order across non-identical titles.
    const distinctStarted = performance.now();
    const distinctFirst = await send(1, undefined, 'distinct');
    const firstTitle = page(distinctFirst, selected.generation);
    const otherTitle = page(await send(1, firstTitle.next!, 'distinct'), selected.generation);
    exactHits(
      [...firstTitle.hits, ...otherTitle.hits],
      withNewBook.filter((id) => id !== edge.id),
    );
    expect(otherTitle.next).toBeNull();
    const repeatTitle = await send(1, undefined, 'distinct');
    expect(
      repeatTitle.serving.some(({ result }) => result === 'session_reused'),
      repeatTitle.detail,
    ).toBe(true);
    expect(page(repeatTitle, selected.generation).hits).toEqual(firstTitle.hits);
    const repeatEnd = await send(1, repeatTitle.body.next!, 'distinct');
    expect(page(repeatEnd, selected.generation).hits).toEqual(otherTitle.hits);
    expect(
      repeatEnd.serving.some(({ result }) => result === 'session_reused'),
      repeatEnd.detail,
    ).toBe(true);
    // One real First in the last second of a visited cut opens its own PIT.
    // Until its signed Next succeeds, another First keeps using the old cut.
    await Bun.sleep(Math.max(0, distinctStarted + 4_060 - performance.now()));
    const renewal = await send(1, undefined, 'distinct');
    const renewalFirst = page(renewal, selected.generation);
    expect(renewalFirst.hits).toEqual(firstTitle.hits);
    expect(
      renewal.serving.some(({ result }) => result === 'pit_opened'),
      renewal.detail,
    ).toBeTrue();
    const concurrent = await send(1, undefined, 'distinct');
    expect(page(concurrent, selected.generation).hits).toEqual(firstTitle.hits);
    expect(
      concurrent.serving.some(({ result }) => result === 'session_reused'),
      concurrent.detail,
    ).toBeTrue();
    expect(concurrent.body.as_of).toBe(distinctFirst.body.as_of);
    // The queued First sees the old entry on arrival, then gets the
    // only permit after this real continuation has published the new one.
    const atRenewal = {
      reached: Promise.withResolvers<void>(),
      released: Promise.withResolvers<void>(),
      statement: 'stock_book_rank_opening_v2',
    };
    pauseOpening = atRenewal;
    const replacing = send(1, renewalFirst.next!, 'distinct');
    let queuedFirst: ReturnType<typeof send>;
    try {
      await reach(atRenewal.reached.promise, 'Missing replacement Next opening', 2_000);
      queuedFirst = send(1, undefined, 'distinct');
      await Bun.sleep(35);
    } finally {
      atRenewal.released.resolve();
    }
    const renewed = await replacing;
    expect(page(renewed, selected.generation).hits).toEqual(otherTitle.hits);
    expect(
      renewed.serving.some(({ result }) => result === 'session_sealed'),
      renewed.detail,
    ).toBeTrue();
    const admitted = await queuedFirst;
    expect(admitted.response.status, admitted.detail).toBe(200);
    expect(admitted.body.bookDisclosureChecked).toBeTrue();
    expect(admitted.body.hits).toEqual(firstTitle.hits);
    expect(admitted.body.as_of).toBe(renewal.body.as_of);
    expect(admitted.body.next).toEqual(expect.any(String));
    expect(admitted.serving.some((o) => o.result === 'pit_opened')).toBeFalse();
    expect(admitted.serving.some((o) => o.result === 'session_reused' && o.rankRole === 'first')).toBeTrue();
    const latest = await send(1, undefined, 'distinct');
    expect(page(latest, selected.generation).hits).toEqual(firstTitle.hits);
    expect(
      latest.serving.some(({ result }) => result === 'session_reused'),
      latest.detail,
    ).toBeTrue();
    expect(latest.body.as_of).toBe(renewal.body.as_of);
    const originalReturn = await send(1, concurrent.body.next!, 'distinct');
    expect(page(originalReturn, selected.generation).hits).toEqual(otherTitle.hits);
    expect(originalReturn.body.as_of).toBe(distinctFirst.body.as_of);
    // Miss the exact public proof during a funded roster, then arrive after
    // eviction with other original credits. Neither case may replay the cold
    // reader once per cursor or start another PIT for the returning visitors.
    const credits = [admitted.body.next!, latest.body.next!];
    for (let i = 0; i < 4; i++) {
      const sibling = await send(1, undefined, 'distinct');
      expect(sibling.serving.some((o) => o.result === 'session_reused')).toBeTrue();
      expect(page(sibling, selected.generation).hits).toEqual(firstTitle.hits);
      credits.push(sibling.body.next!);
    }
    expect(new Set(credits).size).toBe(6);
    for (const during of [true, false]) {
      sql.mockClear();
      const lock = { reached: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
      pauseOpening = lock;
      const busy = send(10);
      let next: ReturnType<typeof send>[];
      try {
        await reach(lock.reached.promise, 'Missing single-permit holder for retained visits', 2_000);
        if (during) loseNextStampAt = roleIndex;
        next = credits.splice(0, 3).map((cursor) => send(1, cursor, 'distinct'));
        await Bun.sleep(75);
      } finally {
        lock.released.resolve();
      }
      expect((await busy).response.status).toBe(200);
      const detailCredits = new Set<string>();
      for (const read of await Promise.all(next)) {
        expect(read.response.status, read.detail).toBe(200);
        expect(read.body.bookDisclosureChecked).toBeTrue();
        expect(read.body.hits).toEqual(otherTitle.hits);
        expect(read.body.as_of).toEqual(renewal.body.as_of);
        expect(read.body.freshness).toEqual(renewal.body.freshness);
        expect(read.body.next).toBeNull();
        expect(read.serving.some((o) => o.result === 'session_reused')).toBeFalse();
        const detailCredit = read.response.headers.get(BOOK_DETAIL_ADMISSION_HEADER);
        expect(detailCredit).toMatch(/^[A-Za-z0-9_-]{43}$/);
        detailCredits.add(detailCredit!);
      }
      expect(detailCredits.size).toBe(3);
      expect(loseNextStampAt).toBeUndefined();
      expect(queries(sessionName)).toHaveLength(during ? 1 : 0);
      expect(queries('stock_book_rank_opening_v2')).toHaveLength(1);
      expect(queries('stock_book_rank_disclosure_v1')).toHaveLength(1);
      expect(plannedOpenings()).toHaveLength(1); // only the permit holder
    }
    // The previous miss retired the exact slot. Seal a new pair, then
    // expire just its elapsed clock while a Web First assembles its facets.
    const capture = spyOn(PublicBookSessions.prototype, 'capture');
    const select = httpFacets.selectFacetPreview;
    const preview = spyOn(httpFacets, 'selectFacetPreview');
    try {
      const seed = await send(1, undefined, 'distinct');
      const seedFirst = page(seed, selected.generation);
      const sealed = await send(1, seedFirst.next!, 'distinct');
      expect(
        sealed.serving.some((o) => o.result === 'session_sealed'),
        sealed.detail,
      ).toBeTrue();
      const openedAt = capture.mock.calls[0]![1];
      const live = await send(1, undefined, 'preview');
      expect(
        live.serving.some((o) => o.result === 'session_reused'),
        live.detail,
      ).toBeTrue();
      expect(live.body.as_of).toBe(seed.body.as_of);
      expect(live.body.facetPreview?.status).toEqual(expect.any(Number));
      preview.mockImplementationOnce((...args) => {
        openedAt.monotonic -= 5_000;
        return select(...args);
      });
      sql.mockClear();
      const expired = await send(1, undefined, 'preview');
      expect(queries(sessionName)).toHaveLength(1);
      expect(
        expired.serving.some((o) => o.result === 'session_reused'),
        expired.detail,
      ).toBeFalse();
      expect(
        expired.serving.some((o) => o.result === 'pit_opened'),
        expired.detail,
      ).toBeTrue();
      const replacement = page(expired, selected.generation);
      expect(replacement.hits).toEqual(firstTitle.hits);
      expect(expired.body.facetPreview?.status).toEqual(expect.any(Number));
      expect(replacement.next).toEqual(expect.any(String));
      const continued = await send(1, replacement.next!, 'distinct');
      expect(page(continued, selected.generation)).toMatchObject({ hits: otherTitle.hits, next: null });
      expect(
        continued.serving.some((o) => o.result === 'session_sealed'),
        continued.detail,
      ).toBeTrue();
      expect(continued.response.headers.get(BOOK_DETAIL_ADMISSION_HEADER)).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const original = await send(1, live.body.next!, 'distinct');
      expect(page(original, selected.generation)).toMatchObject({ hits: otherTitle.hits, next: null });
      expect(original.body.as_of).toBe(live.body.as_of);
      expect(original.serving.some((o) => o.result === 'session_reused' || o.result === 'pit_opened')).toBeFalse();
    } finally {
      preview.mockRestore();
      capture.mockRestore();
    }
    const replayed = await create();
    expect(replayed.status, JSON.stringify(replayed.body)).toBe(201);
    expect(replayed.body).toEqual(created.body);
    expect(replayed.headers.get('location')).toBe(created.headers.get('location'));
    expect(replayed.headers.get('etag')).toBe(created.headers.get('etag'));
    await fixture.renewCredential('acceptor', 60_000);
    await fixture.adopt(missingCount, discoveryStatement('schema:wordCount', { amount: '+100002', unit: '1' }));
    const expanded = [missingCount.id, ...withNewBook].sort();
    expect(expanded[0]).toBe(missingCount.id);
    await afterPublication('Fresh rank never included the newly eligible predecessor', expanded, withNewBook);

    const readSelectedParent = async () => {
      const { rows } = await fixture.inspect<{ registration: string; bootstrap: string }>(
        `SELECT registration,bootstrap::text FROM search.discovery_book_view
         WHERE partition_no=0 AND prefix=$1 AND release_digest=$2 AND generation=$3`,
        [prefix, fixture.release.digest, selected.generation],
      );
      return rows[0];
    };
    const parentBeforeWithdrawal = await readSelectedParent();
    expect(parentBeforeWithdrawal).toBeDefined();
    let withdrawalOpeningRestarts = 0;
    const beforeWithdrawal = await until(
      'The withdrawal fixture could not open its starting cursor',
      10_000,
      async () => {
        const result = await send(1);
        if (
          result.response.status === 409 &&
          result.serving.some(({ result }) => result === 'subject_home_position_changed')
        ) {
          expect(result.body.code).toBe('search_restart_required');
          expect(result.body.hits).toBeUndefined();
          expect(result.body.next).toBeUndefined();
          expect(++withdrawalOpeningRestarts, result.detail).toBe(1);
          return undefined;
        }
        return page(result, selected.generation);
      },
    );
    exactHits(beforeWithdrawal.hits, expanded.slice(0, 1));
    expect(beforeWithdrawal.next).toEqual(expect.any(String));
    const withdrawalEvidence = async () => {
      const {
        rows: [evidence],
      } = await fixture.inspect<{
        status: 'unclassified' | 'awaiting' | 'settled';
        withdrawals: { id: string; home: number; position: string; command: string }[];
      }>(readWithdrawalEvidence, [prefix, selected.generation, parentBeforeWithdrawal!.bootstrap]);
      return evidence!;
    };
    const survivors = expanded.filter((id) => id !== edge.id);
    await fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
    const openingPair = page(await send(1, undefined, 'originals'), selected.generation);
    const endingPair = page(await send(1, openingPair.next!, 'originals'), selected.generation);
    exactHits([...openingPair.hits, ...endingPair.hits], ordered);
    expect(endingPair.next).toBeNull();
    const retainedPair = await send(1, undefined, 'originals');
    expect(
      retainedPair.serving.some(({ result }) => result === 'session_reused'),
      retainedPair.detail,
    ).toBe(true);
    exactHits(page(retainedPair, selected.generation).hits, ordered.slice(0, 1));
    // A worker shutdown closes its dependency gates. Restart through normal worker boot.
    await native.backgroundWork('paused');
    try {
      const hidden = await fixture.request(
        'editor',
        'POST',
        '/v1/subjects/' + edge.id + ':hide',
        { reason: 'Retained Book search withdrawal control' },
        discoveryKey(),
      );
      expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
      await detail(edge.id, 404);
      expect(await visibleOn(selected.index, [edge.id])).toBe(1);
      const evidence = await withdrawalEvidence();
      expect(evidence.status).not.toBe('settled');
      expect(evidence.withdrawals).toEqual([]);
      for (const listener of [receiver, origin]) {
        const withdrawnPair = await send(1, retainedPair.body.next!, 'originals', listener);
        expect(withdrawnPair.serving.some(({ result }) => result === 'session_reused')).toBe(false);
        expect([
          [409, 'search_restart_required'],
          [503, 'index_not_ready'],
        ]).toContainEqual([withdrawnPair.response.status, withdrawnPair.body.code ?? '']);
        expect(withdrawnPair.body.hits).toBeUndefined();
        expect(withdrawnPair.body.next).toBeUndefined();
      }
      const current = await send(10);
      if (current.response.status === 200) {
        exactHits(page(current, selected.generation).hits, survivors);
      } else {
        expect([
          [503, 'index_not_ready'],
          [409, 'search_restart_required'],
        ]).toContainEqual([current.response.status, current.body.code ?? '']);
        expect(current.body.hits).toBeUndefined();
        expect(current.body.next).toBeUndefined();
      }
    } finally {
      await native.backgroundWork('running');
    }
    try {
      await afterPublication('Normal publication never restored the complete current page', survivors);
      expect(await readSelectedParent()).toEqual(parentBeforeWithdrawal);
      const evidence = await withdrawalEvidence();
      expect(evidence.status).toBe('settled');
      expect(evidence.withdrawals.map(({ id }) => id)).toEqual([edge.id]);
      await afterPublication('Editor query never reached the exact withdrawal result', survivors, undefined, 'editor');
      let next: string | null | undefined;
      for (const id of survivors) {
        const current = page(await send(1, next ?? undefined), selected.generation);
        exactHits(current.hits, [id]);
        next = current.next;
        if (id !== survivors.at(-1)) expect(next).toEqual(expect.any(String));
      }
      expect(next).toBeNull();
      const stale = await send(1, beforeWithdrawal.next!);
      expect([
        [409, 'search_restart_required'],
        [503, 'index_not_ready'],
      ]).toContainEqual([stale.response.status, stale.body.code ?? '']);
      expect(stale.body.hits).toBeUndefined();
      expect(stale.body.next).toBeUndefined();
    } catch (error) {
      try {
        await diagnosePublication('withdrawal');
        const pending = await fixture.inspect(
          `SELECT kind,revision::text,due_at::text,lease_until::text,locator #>> '{retry,reason}' AS retry_reason
           FROM search.public_preparation WHERE partition_no=0 AND prefix=$1
           ORDER BY due_at LIMIT 8`,
          [prefix],
        );
        const home = partitionOf(routeOf(edge.id)!);
        const parent = await fixture.inspect(
          `SELECT h.behind,h.relevant_position::text,h.acknowledged_position::text,
             EXISTS (SELECT FROM semantic.public_filter_effective_homes(v.registration,v.bootstrap,NULL,1)) AS behind_home,
             EXISTS (SELECT FROM search.public_filter_first_change_v1(r.id,r.coverage_generation)) AS changed_home,
             EXISTS (SELECT FROM semantic.public_filter_privacy_pending k
               WHERE k.live AND k.input_key=ANY(d.coverage_keys)) AS pending_privacy,
             EXISTS (SELECT FROM semantic.public_filter_privacy_head WHERE population_fenced) AS population_fenced
           FROM search.discovery_book_view v
           JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
           JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,v.definition)
           LEFT JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,$2)
           WHERE v.partition_no=0 AND v.prefix=$1 AND v.release_digest=$3`,
          [prefix, home, fixture.release.digest],
        );
        const repair = await fixture.inspect(
          `SELECT v.registration IS NOT NULL AS book_view_registration,v.bootstrap=b.bootstrap AS book_view_baseline,
             b.state,h.behind,h.acknowledged_execution IS NOT NULL AS acknowledged_execution,
             s.steps,s.completed,s.verified,s.ack_after
           FROM search.public_filter_registration r
           JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
           JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
           JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
           LEFT JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.registration)=(0,$2,r.id)
           LEFT JOIN LATERAL (
             SELECT count(*)::int AS steps,bool_or(complete) AS completed,
                bool_or(verified_root IS NOT NULL AND verified_next IS NULL) AS verified,max(ack_after) AS ack_after
             FROM semantic.public_filter_repair_step WHERE (partition_no,bootstrap)=(0,b.bootstrap)
           ) s ON true
           WHERE r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
             AND semantic.discovery_book_view_capture(d.capture)
           ORDER BY book_view_registration DESC,r.id LIMIT 8`,
          [selected.index, prefix],
        );
        const withdrawal = await withdrawalEvidence();
        console.info(
          'Book withdrawal recovery observation',
          JSON.stringify({
            hiddenOnPhysicalTarget: await visibleOn(selected.index, [edge.id]),
            localWithdrawal: {
              status: withdrawal.status,
              positions: withdrawal.withdrawals.map(({ home, position, command }) => ({ home, position, command })),
            },
            pending: pending.rows,
            parent: parent.rows,
            repair: repair.rows,
          }),
        );
      } catch (diagnosticError) {
        console.info(
          'Book withdrawal recovery observation failed',
          diagnosticError instanceof Error ? diagnosticError.name : 'unknown',
        );
      }
      throw error;
    }
    console.info(
      'Book journey checks passed before response-time grading',
      JSON.stringify({
        predecessor: predecessor.generation,
        selected: selected.generation,
        published: newBook.id,
        hidden: edge.id,
      }),
    );
    expect(first.ms, 'First correct visitor page after the Book view was ready').toBeLessThan(1000);
    for (const { label, restarts } of publicationRestarts) expect(restarts, label).toBeLessThanOrEqual(1);
  } finally {
    compiler.mockRestore();
    try {
      await fixture.close();
    } finally {
      sql.mockRestore();
    }
  }
}, 1_200_000);
