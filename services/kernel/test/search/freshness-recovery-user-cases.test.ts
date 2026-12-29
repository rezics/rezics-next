import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { Value } from 'typebox/value';
import { PublicFigureSchema } from '../../src/rating/public-figure-schema.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { parseText } from '../../src/search/text.ts';
import { terminalProfileQuery } from '../../src/search/terminal-postings.ts';
import { type CreatedSubject, type ReleasedDiscoveryFixture } from '../support/released-discovery.ts';
import { observeComposedWarmup } from './support/composed-page-cost.ts';
import type { ReleasedNativeBoundRequest } from './support/released-discovery-runtime.ts';

import assert from 'node:assert/strict';
import {
  PROFILE_FORMAT,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type ZoneConfiguration,
} from '@rezics/composition';
import bookZone from '../../../../packages/definitions/presentation/book/zone.json';
import { fromPlainText } from '@rezics/document';
import { Compile } from 'typebox/compile';
import { ZonePageResponseSchema } from '../../src/zones/contract.ts';
import { ZonePageReadProgressSchema } from '../../src/zones/page-continuation.ts';
import type { FilterDocument } from '@rezics/filter';
import type { CollectionView, DynamicCollectionView } from '../../../../specs/dynamic-collections-driver.ts';
import type { HttpResponse, Subject } from '../../../../specs/semantic-driver.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../../src/command/command.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import type { PublicFilterCost } from '../../src/semantic/public-filter-source-contract.ts';
import type { PublicFilterConsumerOperations } from '../../src/search/public-filter-consumer-contract.ts';
import { KERNEL_WORK_MODULES } from '../support/default-work-modules.ts';
import {
  createReleasedLibraryPopulation,
  type EntryHandle,
  type ReleasedLibraryPopulation,
} from '../library/support/released-library-population.ts';
import { discoveryKey, discoveryStatement, type DiscoveryPersona } from '../support/released-discovery.ts';

let population: ReleasedLibraryPopulation;
const setupMs = 120_000;
beforeAll(async () => {
  const until = Date.now() + setupMs;
  population = await createReleasedLibraryPopulation({ version: 1, search: 'native' });
  fixture = population.base;
  const native = fixture.search!;
  // Worker startup precedes first publication. Keep the new Book's full 15-second check inside setup.
  for (;;) {
    const {
      rows: [job],
    } = await fixture.inspect<{ phase: string; home: number; fenced: boolean }>(
      `SELECT phase,home,fence IS NOT NULL AS fenced FROM search.generation_publication
       WHERE partition_no=0 AND prefix=$1 AND family='subjects' ORDER BY generation DESC LIMIT 1`,
      [native.indexPrefix],
    );
    const behind = job?.phase === 'active' && !job.fenced ? (await native.freshness()).behind : null;
    if (behind === 0) break;
    if (Date.now() >= until - 15_000)
      throw new Error(`Initial Subject publication did not settle: ${JSON.stringify({ job, behind })}`);
    await Bun.sleep(250);
  }
  witness = await fixture.createSubject('schema:Book', timingMarker);
  await native.converge([witness]);
}, setupMs);
beforeEach(async () => {
  // The real five-minute lag outlasts an access token. Cover the longest authenticated
  // case before its first request and leave the suspended actor's original bearer intact.
  const participants = ['editor', 'acceptor', 'alice', 'bob', 'outsider', 'steward'] as const;
  await Promise.all(participants.map((persona) => fixture.renewCredential(persona, 180_000)));
}, 30_000);
afterAll(async () => {
  await population?.close();
}, 180_000);

const marker = (name: string) => `${name}${crypto.randomUUID().replaceAll('-', '')}`;
function status(response: HttpResponse, expected: number) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response;
}
function noCounts(value: unknown): void {
  if (value === null || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    // The mounted Book hit includes the public rating's voter count. Only the
    // closed rating schema can carry that field. Reject list counts at every depth.
    if (key === 'figure' && Value.Check(PublicFigureSchema, child)) continue;
    expect(['count', 'total', 'estimate']).not.toContain(key);
    noCounts(child);
  }
}
function readiness(response: HttpResponse) {
  status(response, 503);
  expect(['index_not_ready', 'semantic_not_ready']).toContain(String(response.body.code));
  expect(response.headers.get('retry-after')).toBe('1');
  for (const field of ['subjects', 'members', 'next', 'count', 'total'])
    expect(response.body).not.toHaveProperty(field);
}
function searchPage(response: HttpResponse, size: number) {
  status(response, 200);
  noCounts(response.body);
  assert(Array.isArray(response.body.subjects));
  assert(response.body.next === null || typeof response.body.next === 'string');
  const rows = response.body.subjects as { id: string }[];
  expect(rows.length).toBeLessThanOrEqual(size);
  if (response.body.next !== null) {
    expect(response.body.next.length).toBeGreaterThan(0);
    expect(rows).toHaveLength(size);
  }
  for (const row of rows) assert(typeof row.id === 'string');
  return { ids: rows.map(({ id }) => id), next: response.body.next as string | null };
}
const words: FilterDocument = {
  and: [
    { type: { in: ['schema:Book'] } },
    { statement: { property: 'schema:wordCount', range: { gte: 1000001, unit: '1' } } },
  ],
};

let moderationGrant: Promise<void> | undefined;
function grantModeration() {
  return (moderationGrant ??= fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT));
}

// Elapsed time measures the public outcome; it never supplies an owner timestamp or clock.
async function searchableWithin60Seconds(
  started: number,
  text: string,
  filter: FilterDocument,
  expected: string[],
  recovery?: { byName: string[] },
) {
  let captures = 0;
  for (;;) {
    const { value: response, stages } = await observeComposedWarmup(() =>
      population.request('anonymous', 'POST', '/v1/subjects:search', {
        text,
        filter,
        sort: 'id',
        limit: 2,
      }),
    );
    captures += stages.filter((stage) => stage.stage !== 'terminal').length;
    const elapsed = performance.now() - started;
    if (elapsed > 60_000) {
      const { rows } = await fixture.inspect(
        `SELECT b.state, b.coverage_after AS enrolled, count(s.step)::integer AS steps,
                max(s.verified_ordinal) AS verified, max(s.ack_after) AS acknowledged
           FROM search.public_filter_registration r
           JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=
             (r.partition_no,substring(r.consumer_bootstrap from 3)::uuid)
           LEFT JOIN semantic.public_filter_repair_step s ON (s.partition_no,s.bootstrap)=(b.partition_no,b.bootstrap)
          WHERE r.partition_no=0 AND r.physical_target LIKE $1 AND r.state='active'
            AND b.publication_job IS NULL AND b.coverage_publication IS NULL
          GROUP BY b.bootstrap,b.state,b.coverage_after LIMIT 8`,
        [fixture.search!.indexPrefix + 'subjects-g%'],
      );
      console.info(
        'Catalogue recovery',
        JSON.stringify({
          elapsed,
          rows,
          captures,
          status: response.status,
          code: response.body.code,
          stages: stages.map(({ stage, candidates, status, reason, sourceReason }) => ({
            stage,
            candidates,
            status,
            reason,
            sourceReason,
          })),
        }),
      );
    }
    expect(elapsed).toBeLessThanOrEqual(60_000);
    if (response.status === 200) {
      const page = searchPage(response, 2);
      // Only additions have a freshness grace. A successful stale page after a hide is a breach.
      if (recovery) expect(page.ids).toEqual(expected);
      if (JSON.stringify(page.ids) === JSON.stringify(expected)) {
        expect(page.next).toBeNull();
        if (recovery) {
          console.info('Withdrawal recovery', JSON.stringify({ elapsed, captures, stage: stages[0]?.stage }));
          if (process.env.KERNEL_SEARCH_CATALOGUE_PROPERTIES?.split(',').includes('schema:keywords')) {
            expect(captures).toBe(0);
            expect(stages.map(({ stage }) => stage)).toEqual(['terminal']);
            // Re-use the same withdrawal and deadline across all four independent queries.
            // A new retained capture on a retry still counts, even if its storage was later reclaimed.
            for (const [sort, predicate, ids] of [
              ['name', filter, recovery.byName],
              ['id', { not: filter }, []],
              ['name', { not: filter }, []],
            ] as const) {
              const visit = await observeComposedWarmup(() =>
                population.request('anonymous', 'POST', '/v1/subjects:search', {
                  text,
                  filter: predicate,
                  sort,
                  limit: 2,
                }),
              );
              if (visit.value.status !== 200)
                console.info(
                  'Withdrawal visit refusal',
                  JSON.stringify({ sort, negative: 'not' in predicate, stages: captureSummary(visit.stages) }),
                );
              expect(searchPage(visit.value, 2)).toEqual({ ids: [...ids], next: null });
              expect(visit.stages.map(({ stage }) => stage)).toEqual(['terminal']);
              expect(visit.stages[0]!.candidates).toBe(expected.length);
            }
            const totalMs = Math.round(performance.now() - started);
            console.info(
              'Withdrawal visits',
              JSON.stringify({ totalMs, queries: 4, captures, candidates: expected.length }),
            );
            expect(totalMs).toBeLessThanOrEqual(60_000);
          }
        }
        return;
      }
    } else readiness(response);
    // The healthy-operation deadline includes every relay/preparation/search request and wait.
    assert(elapsed < 60_000, 'Committed catalogue edit was not searchable within 60 seconds');
    await Bun.sleep(Math.min(25, 60_000 - elapsed));
  }
}

test('healthy public word-count edit becomes filterable within sixty seconds through the actual default worker', async () => {
  const text = marker('Wordfreshness');
  const subject = await population.base.createSubject('schema:Book', text);
  await population.base.catchUp([subject]);
  const before = searchPage(
    await population.request('anonymous', 'POST', '/v1/subjects:search', {
      text,
      filter: words,
      sort: 'id',
      limit: 2,
    }),
    2,
  );
  expect(before).toEqual({ ids: [], next: null });
  const started = performance.now();
  const committed = await population.base.adopt(
    subject,
    discoveryStatement(population.base.meaning.words, { amount: '+1200001', unit: '1' }),
  );
  expect(committed.subject).toBe(subject.id);
  expect(committed.adoptionHead).toBeGreaterThan(0);
  await searchableWithin60Seconds(started, text, words, [subject.id]);
}, 120_000);

test('healthy public harem-tag edit becomes filterable within sixty seconds using the real released Concept', async () => {
  const { harem } = await population.base.classification();
  const text = marker('Tagfreshness');
  const subject = await population.base.createSubject('schema:Book', text);
  const filter: FilterDocument = {
    and: [{ type: { in: ['schema:Book'] } }, { statement: { property: 'schema:keywords', in: [harem.id] } }],
  };
  await population.base.catchUp([subject]);
  expect(
    searchPage(
      await population.request('anonymous', 'POST', '/v1/subjects:search', {
        text,
        filter,
        sort: 'id',
        limit: 2,
      }),
      2,
    ),
  ).toEqual({ ids: [], next: null });
  const started = performance.now();
  const committed = await population.base.adopt(subject, discoveryStatement('schema:keywords', harem.id));
  expect(committed.candidate.length).toBeGreaterThan(0);
  await searchableWithin60Seconds(started, text, filter, [subject.id]);
}, 120_000);

async function everything() {
  const response = status(
    await population.request(
      'alice',
      'GET',
      `/v1/collections?${new URLSearchParams({ curatorAccountId: population.base.personas.alice.accountId })}`,
    ),
    200,
  );
  assert(Array.isArray(response.body.collections));
  const collection = (response.body.collections as { id: string; builtin?: { kind: string } }[]).find(
    (value) => value.builtin?.kind === 'everything',
  );
  assert(collection, 'Native owner discovery must return the stable Everything identity');
  return collection.id;
}

function ownerPage(response: HttpResponse, expected: string[]) {
  if (response.status === 202) {
    expect(response.body).toEqual({ preparing: true });
    expect(response.headers.get('retry-after')).toBe('1');
    return false;
  }
  status(response, 200);
  noCounts(response.body);
  assert(Array.isArray(response.body.members));
  expect(response.body.members.map((row: { subjectId: string }) => row.subjectId)).toEqual([...expected].sort());
  expect(response.body.next).toBeNull();
  return true;
}

async function finishOwnerPage(id: string, expected: string[], first: HttpResponse) {
  const deadline = performance.now() + 60_000;
  let response = first;
  while (!ownerPage(response, expected)) {
    assert(performance.now() < deadline, 'Fixed committed owner input remained preparing');
    await Bun.sleep(25);
    response = await population.request('alice', 'GET', `/v1/collections/${id}/members?sort=id&limit=100`);
  }
}

test('Alice committed state is reflected on her next OWN read without waiting for public indexing', async () => {
  // Establish the empty owner's current index before the state commit, never between commit and read.
  await fixture.prepareOwnerIndex('alice');
  const id = await everything();
  const state = await population.state();
  const read = status(await population.request('alice', 'GET', `/v1/libraryEntries/${state.subject.id}`), 200);
  expect(read.body.libraryEntry).toMatchObject({
    subjectId: state.subject.id,
    state: state.entry.state,
    revision: state.entry.revision,
  });
  // This is the first owner list read after commit. A stale successful empty list fails immediately.
  await finishOwnerPage(
    id,
    [state.subject.id],
    await population.request('alice', 'GET', `/v1/collections/${id}/members?sort=id&limit=100`),
  );
  for (const persona of ['anonymous', 'bob', 'outsider'] as const)
    status(await population.request(persona, 'GET', `/v1/collections/${id}/members`), 404);
}, 120_000);

test('Alice label-only support and its removal affect the next OWN read without fabricated state or another owner authority', async () => {
  const state = await population.state();
  await fixture.prepareOwnerIndex('alice');
  const id = await everything();
  const subject = await population.base.createSubject('schema:Book', marker('Supportfreshness'));
  const created = status(
    await population.request('alice', 'POST', '/v1/libraryLabels', { name: 'Fresh support' }, discoveryKey()),
    201,
  );
  const label = created.body.label as { id: string };
  assert(typeof label.id === 'string');
  const assigned = status(
    await population.request(
      'alice',
      'POST',
      `/v1/libraryLabels/${label.id}:assign`,
      { subjectId: subject.id },
      discoveryKey(),
    ),
    200,
  );
  const assignment = assigned.body.assignment as { id: string; revision: number };
  await finishOwnerPage(
    id,
    [state.subject.id, subject.id],
    await population.request('alice', 'GET', `/v1/collections/${id}/members?sort=id&limit=100`),
  );
  const removed = status(
    await population.request(
      'alice',
      'POST',
      `/v1/libraryLabels/${label.id}:unassign`,
      { subjectId: subject.id, assignmentId: assignment.id, revision: assignment.revision },
      discoveryKey(),
    ),
    200,
  );
  expect(removed.body).toEqual({ deleted: true });
  await finishOwnerPage(
    id,
    [state.subject.id],
    await population.request('alice', 'GET', `/v1/collections/${id}/members?sort=id&limit=100`),
  );
  const entry = await population.request('alice', 'GET', `/v1/libraryEntries/${subject.id}`);
  status(entry, 404);
  expect(entry.body).not.toHaveProperty('libraryEntry');
  status(await population.request('bob', 'GET', `/v1/collections/${id}/members`), 404);
}, 120_000);

test('a delayed Subject reader can claim the prepared first page after the worker finishes', async () => {
  const text = marker('Delayed') + '.glb';
  const assets = [];
  // Six hits fill the 2s + 2 foreground segment exactly. Preparing EOF needs another turn.
  for (let i = 0; i < 6; i++) assets.push(await fixture.createSubject('rezics:CreativeAsset', text));
  await fixture.catchUp(assets);
  const ids: string[] = [];
  let cursor: string | null = null;
  const deadline = performance.now() + 60_000;
  for (;;) {
    assert(performance.now() < deadline, 'A prepared segment restarted on every delayed request');
    const response = await population.request('anonymous', 'POST', '/v1/subjects:search', {
      text: JSON.stringify(text),
      limit: 2,
      ...(cursor && { cursor }),
    });
    if (response.status !== 200) {
      readiness(response);
      // An immediate retry can beat the worker and hide the lost handoff.
      await Bun.sleep(Number(response.headers.get('retry-after')) * 1000);
      continue;
    }
    const page = searchPage(response, 2);
    ids.push(...page.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(assets.length);
    if (!page.next) break;
    cursor = page.next;
  }
  expect(ids.sort()).toEqual(assets.map(({ id }) => id).sort());
}, 120_000);

test('finite sparse native catalogue input yields full deep pages and genuine exhaustion without duplicate IDs or cursor loops', async () => {
  const text = marker('Sparsefreshness');
  const subjects = [];
  const matches: string[] = [];
  for (let index = 0; index < 71; index++) {
    const subject = await population.base.createSubject('schema:Book', `${text} ${String(index).padStart(3, '0')}`);
    subjects.push(subject);
    if (index >= 64) {
      await population.base.adopt(
        subject,
        discoveryStatement(population.base.meaning.words, { amount: '+1200001', unit: '1' }),
      );
      matches.push(subject.id);
    }
  }
  await population.base.catchUp(subjects);
  const ids: string[] = [];
  const cursors = new Set<string>();
  const deadline = performance.now() + 60_000;
  let cursor: string | undefined;
  for (;;) {
    assert(performance.now() <= deadline, 'Fixed finite sparse native input remained preparing');
    const response = await population.request('anonymous', 'POST', '/v1/subjects:search', {
      text,
      filter: words,
      sort: 'name',
      limit: 2,
      ...(cursor ? { cursor } : {}),
    });
    if (response.status !== 200) {
      readiness(response);
      await Bun.sleep(25);
      continue;
    }
    const page = searchPage(response, 2);
    ids.push(...page.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(matches.length);
    expect(ids).toEqual(matches.slice(0, ids.length));
    if (page.next === null) {
      expect(ids).toEqual(matches);
      expect(page.ids).toHaveLength(1);
      break;
    }
    expect(cursors.has(page.next)).toBe(false);
    cursors.add(page.next);
    expect(cursors.size).toBeLessThanOrEqual(3);
    cursor = page.next;
  }
}, 180_000);

function captureSummary(stages: Awaited<ReturnType<typeof observeComposedWarmup>>['stages']) {
  return stages.map(
    ({ stage, coverage, status, reason, sourceReason, inputKeys, candidates, frontierWrites, refusal, atRefusal }) => ({
      stage,
      coverage,
      status,
      reason,
      sourceReason,
      inputKeys,
      candidates,
      frontierWrites,
      refusal,
      atRefusal,
    }),
  );
}

let recoveredCatalogue: { job: string; bootstrap: string } | undefined;

async function receiverState(id: string) {
  const { rows } = await fixture.inspect<{
    job: string;
    bootstrap: string;
    behind: boolean;
    applied: string;
    acknowledged: string;
    visible: boolean;
    subscription_protocol: number;
    ack_protocol: number;
    generation: string;
    exact: boolean;
    confirmed: boolean;
    latest: boolean;
    pending: boolean;
    pinned: boolean;
    tracked: boolean;
    receipts: number;
  }>(
    `SELECT j.job,b.bootstrap,j.subscription_protocol,j.ack_protocol,h.behind,
      h.relevant_position::text AS applied,h.acknowledged_position::text AS acknowledged,
      h.last_change_generation::text AS generation,
      (w.dispatch_state='settled' AND w.writer_token IS NULL AND w.visible_position=w.settled_position
        AND w.visible_transaction_id=w.settled_transaction_id AND w.source_position>=event.position) AS visible,
      (l.cause='subject' AND l.affected=l.impacts AND l.affected->0->>'subject'=$2::text) AS exact,
      (h.acknowledged_execution=j.execution) AS original_execution,
      (h.acknowledged_observation=j.observation) AS original_observation,
      semantic.catalogue_origin_current(b.bootstrap) AS tracked,
      EXISTS (SELECT FROM semantic.catalogue_withdrawal a
        JOIN semantic.catalogue_target t ON t.fingerprint=a.target_hash AND t.claimed_by=a.bootstrap AND NOT t.referenced
        WHERE (a.bootstrap,a.home,a.epoch,a.through_position,a.change_generation,a.reduction)=
          (b.bootstrap,h.source_home,h.source_epoch,n.position,h.last_change_generation,l.transaction_id)
          AND a.target_hash=sha256(uuid_send($2::text::uuid)) AND a.source_position>=event.position
          AND (a.delete_token,a.source_position,a.visible_transaction,a.visible_position)=
              (w.catalogue_delete_token,w.source_position,w.visible_transaction_id,w.visible_position)) AS confirmed,
      (SELECT count(*)::integer FROM semantic.catalogue_withdrawal a WHERE a.bootstrap=b.bootstrap) AS receipts,
      h.acknowledged_settlement IS NOT NULL AS settlement,
      (h.acknowledged_baseline=b.bootstrap AND h.baseline_bootstrap=b.bootstrap) AS pinned,
      (n.position=h.relevant_position AND NOT n.population_fenced) AS latest,
      (h.native_revision IS NULL) AS subjects_only,
      (event.position>en.creation_position) AS after_cut,
      EXISTS (SELECT FROM semantic.public_filter_privacy_pending k WHERE k.live AND k.input_key=ANY(d.coverage_keys)) AS pending
     FROM search.generation_publication j
     JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.publication_job)=(0,j.job)
     JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
     JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,j.observation)
     JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,o.registration,$3)
     JOIN semantic.public_filter_home_enrollment en ON (en.partition_no,en.bootstrap)=(h.source_home,b.bootstrap)
     JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.source_home
     LEFT JOIN semantic.public_filter_privacy_log l ON (l.partition_no,l.position)=(n.partition_no,n.position)
     LEFT JOIN editorial.write_basis event ON (event.partition_no,event.transaction_id)=(n.partition_no,l.transaction_id)
     LEFT JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(h.source_home,j.physical_target,$2::text::uuid)
     WHERE j.partition_no=0 AND j.family='subjects' AND j.phase='active' AND j.prefix=$1`,
    [fixture.search!.indexPrefix, id, partitionOf(routeOf(id)!)],
  );
  assert(rows.length === 1);
  return rows[0]!;
}

test('privacy reduction has no ordinary freshness grace for positive negative ordered and continued native queries', async () => {
  const text = marker('Privacyfreshness');
  const { harem } = await population.base.classification();
  const subjects = [];
  for (let index = 0; index < 3; index++) {
    const subject = await population.base.createSubject('schema:Book', `${text} ${index}`);
    await population.base.adopt(subject, discoveryStatement('schema:keywords', harem.id));
    subjects.push(subject);
  }
  await population.base.catchUp(subjects);
  // A matching title can predate the keyword adoption. Check the actual publisher
  // before requiring the two ordinary positive pages that precede withdrawal.
  const readyBy = Date.now() + 60_000;
  while ((await fixture.search!.freshness()).behind !== 0) {
    assert(Date.now() < readyBy, 'Keyword adoptions did not reach the active Subject index');
    await Bun.sleep(100);
  }
  const positive: FilterDocument = { statement: { property: 'schema:keywords', in: [harem.id] } };
  const cursors = new Map<DiscoveryPersona, string>();
  for (const persona of ['anonymous', 'editor'] as const) {
    const { value, stages } = await observeComposedWarmup(() =>
      population.request(persona, 'POST', '/v1/subjects:search', {
        text,
        filter: positive,
        sort: 'name',
        limit: 2,
      }),
    );
    if (value.status !== 200)
      console.info(
        'Before withdrawal',
        JSON.stringify({
          persona,
          stages: captureSummary(stages),
        }),
      );
    const first = searchPage(value, 2);
    expect(first.ids).toEqual(subjects.slice(0, 2).map(({ id }) => id));
    assert(first.next !== null);
    cursors.set(persona, first.next);
  }
  const hidden = subjects[2]!.id;
  const original = process.env.KERNEL_SEARCH_CATALOGUE_WITHDRAWALS === '1' ? await receiverState(hidden) : undefined;
  if (original) {
    expect(original.tracked).toBe(true);
    expect(original.behind).toBe(false);
    expect(original.pinned).toBe(true);
  }
  await grantModeration();
  const native = population.base.search!;
  const interrupt = process.env.KERNEL_SEARCH_CATALOGUE_RESTART === '1';
  if (interrupt) {
    assert(original, 'Restart verification requires an enrolled catalogue receiver');
    expect(native.workerKind).toBe('owned-child');
  }
  let killed = false;
  let resumed: number;
  await native.indexing('paused');
  try {
    status(
      await population.request(
        'editor',
        'POST',
        `/v1/subjects/${subjects[2]!.id}:hide`,
        { reason: 'Current disclosure control' },
        discoveryKey(),
      ),
      200,
    );
    status(await population.base.read(subjects[2]!), 404);
    for (const persona of ['anonymous', 'editor'] as const) {
      for (const query of [
        { filter: positive, sort: 'id' },
        { filter: { not: positive }, sort: 'id' },
        { filter: positive, sort: 'name' },
        { filter: positive, sort: 'name', cursor: cursors.get(persona)! },
      ])
        readiness(await population.request(persona, 'POST', '/v1/subjects:search', { text, limit: 2, ...query }));
    }
    if (original) {
      const paused = await receiverState(hidden);
      expect(paused.acknowledged).toBe(original.acknowledged);
      expect(paused.receipts).toBe(original.receipts);
      expect(paused.confirmed).toBe(false);
      expect(paused.visible).not.toBe(true);
      if (interrupt) {
        const exit = await native.crash();
        killed = true;
        expect(exit).toEqual({ code: null, signal: 'SIGKILL' });
        expect(await receiverState(hidden)).toEqual(paused);
      }
    }
  } finally {
    resumed = performance.now();
    if (killed) {
      const restarted = await native.restart();
      expect(restarted.searchStarterInvocations).toBe(1);
      expect(restarted.stopped).toBe(false);
      console.info('Catalogue interruption', JSON.stringify({ restartMs: Math.round(performance.now() - resumed) }));
    } else await native.indexing('running');
  }
  await searchableWithin60Seconds(
    resumed,
    text,
    positive,
    subjects
      .slice(0, 2)
      .map(({ id }) => id)
      .sort(),
    { byName: subjects.slice(0, 2).map(({ id }) => id) },
  );
  if (original) {
    const first = await receiverState(hidden);
    console.info('Catalogue receiver after replay', JSON.stringify(first));
    let state = first;
    while (
      (state.behind || !state.exact || !state.visible || state.applied !== state.acknowledged) &&
      performance.now() - resumed < 60_000
    ) {
      await Bun.sleep(250);
      state = await receiverState(hidden);
    }
    console.info(
      'Catalogue receiver close',
      JSON.stringify({ elapsed: Math.round(performance.now() - resumed), state }),
    );
    expect(state.job).toBe(original.job);
    expect(state.bootstrap).toBe(original.bootstrap);
    expect(state.tracked).toBe(true);
    expect(state.pinned).toBe(true);
    expect(state.pending).toBe(false);
    expect(state.latest).toBe(true);
    expect(state.confirmed).toBe(true);
    expect(state.receipts).toBe(original.receipts + 1);
    expect(BigInt(state.generation) > BigInt(original.generation)).toBe(true);
    expect(BigInt(state.acknowledged)).toBe(BigInt(original.acknowledged) + 1n);
    expect(state.behind).toBe(false);
    expect(state.visible).toBe(true);
    expect(state.exact).toBe(true);
    expect(state.acknowledged).toBe(state.applied);
    recoveredCatalogue = { job: original.job, bootstrap: '0:' + original.bootstrap };
    expect(performance.now() - resumed).toBeLessThanOrEqual(60_000);
    // Exercise the clean generation even when keyword reads recovered before its ACK.
    if (first.behind) {
      const byName = subjects.slice(0, 2).map(({ id }) => id);
      await searchableWithin60Seconds(resumed, text, positive, [...byName].sort(), { byName });
    }
    // A new clean receiver may serve a new visit. It must never renew the old page.
    for (const [persona, cursor] of cursors) {
      const old = await population.request(persona, 'POST', '/v1/subjects:search', {
        text,
        filter: positive,
        sort: 'name',
        limit: 2,
        cursor,
      });
      if (old.status === 503) readiness(old);
      else {
        expect([old.status, old.body.code]).toEqual([409, 'search_restart_required']);
        expect(old.body).not.toHaveProperty('subjects');
        expect(old.body).not.toHaveProperty('next');
      }
    }
  }
}, 120_000);

test('native suspended old bearer remains invalid credentials with invalid-token challenge on freshness consumers', async () => {
  await fixture.prepareOwnerIndex('alice');
  const own = await everything();
  for (const [method, path, body] of [
    ['POST', '/v1/subjects:search', { filter: words, sort: 'id', limit: 2 }],
    ['GET', '/v1/subjects:suggest?q=Book', undefined],
    ['GET', `/v1/collections/${own}/members`, undefined],
    ['POST', '/v1/pages:read', { target: { route: '/' } }],
  ] as const) {
    const response = await population.request('suspended' satisfies DiscoveryPersona, method, path, body);
    status(response, 401);
    expect(response.body.code).toBe('invalid_credentials');
    expect(response.headers.get('www-authenticate')).toBe('Bearer error="invalid_token"');
    expect(response.headers.get('content-type')).toContain('application/problem+json');
    for (const field of ['subjects', 'members', 'reads', 'next']) expect(response.body).not.toHaveProperty(field);
  }
});

test('correct-password native suspended sign-in returns ACCOUNT_SUSPENDED without a new session or bearer', async () => {
  const response = status(await population.base.signIn('suspended'), 403);
  expect(response.body).toEqual({ error: 'account_suspended', code: 'ACCOUNT_SUSPENDED' });
  expect(response.headers.getSetCookie()).toEqual([]);
  expect(response.headers.has('authorization')).toBe(false);
  for (const field of ['session', 'session_token', 'access_token', 'refresh_token'])
    expect(response.body).not.toHaveProperty(field);
  const oldBearer = status(
    await population.request('suspended', 'POST', '/v1/subjects:search', { filter: words, limit: 2 }),
    401,
  );
  expect(oldBearer.body.code).toBe('invalid_credentials');
  expect(oldBearer.headers.get('www-authenticate')).toBe('Bearer error="invalid_token"');
});

test('public curated membership reflects a healthy released word edit within sixty seconds without replacing occurrence identity', async () => {
  const subject = await population.base.createSubject('schema:Book', marker('Curatedfreshness'));
  const created = status(
    await population.request(
      'alice',
      'POST',
      '/v1/collections',
      {
        title: marker('Freshnesscollection'),
        visibility: 'public',
      },
      discoveryKey(),
    ),
    201,
  );
  const collection = created.body.collection as CollectionView;
  const added = status(
    await population.request(
      'alice',
      'POST',
      `/v1/collections/${collection.id}/members`,
      {
        target: { family: 'subject', id: subject.id },
        note: 'Retain this occurrence across the public fact edit',
      },
      discoveryKey(),
    ),
    201,
  );
  await population.base.catchUp([subject]);
  await fixture.prepareCollectionSource('alice', collection.id);
  const path = `/v1/collections/${collection.id}/members?${new URLSearchParams({
    filter: JSON.stringify(words),
    sort: 'id',
    limit: '2',
  })}`;
  expect(ownerPage(await population.request('anonymous', 'GET', path), [])).toBe(true);
  const started = performance.now();
  await population.base.adopt(
    subject,
    discoveryStatement(population.base.meaning.words, { amount: '+1200001', unit: '1' }),
  );
  for (;;) {
    const response = await population.request('anonymous', 'GET', path);
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThanOrEqual(60_000);
    if (response.status === 200) {
      noCounts(response.body);
      assert(Array.isArray(response.body.members));
      expect(response.body.next).toBeNull();
      if (response.body.members.length !== 0) {
        expect(response.body.members.map((member: { subjectId: string }) => member.subjectId)).toEqual([subject.id]);
        break;
      }
    } else if (response.status === 202) ownerPage(response, [subject.id]);
    else readiness(response);
    assert(elapsed < 60_000, 'Public curated fact edit exceeded the healthy freshness deadline');
    await Bun.sleep(Math.min(25, 60_000 - elapsed));
  }
  const editor = status(
    await population.request('alice', 'GET', `/v1/collections/${collection.id}/members?limit=100`),
    200,
  );
  expect(editor.body.members).toEqual([added.body.member]);
}, 120_000);

test('accepted-state filtered owner views reflect the next committed state or truthful preparation and conceal both views from Bob', async () => {
  const subject = await population.base.createSubject('schema:Book', marker('Stateviewfreshness'));
  await population.base.adopt(
    subject,
    discoveryStatement(population.base.meaning.words, { amount: '+1200001', unit: '1' }),
  );
  await population.base.catchUp([subject]);
  const { profile } = population.profile('schema:Book');
  const set = profile.entryStateSet;
  assert(set);
  const active = set.states.find((state) => state.role === 'active');
  const completed = set.states.find((state) => state.role === 'completed');
  assert(active && completed);
  const put = status(
    await population.request('alice', 'PUT', `/v1/libraryEntries/${subject.id}`, { state: active.id }, discoveryKey()),
    201,
  );
  await fixture.prepareOwnerIndex('alice');
  const builtins = status(
    await population.request(
      'alice',
      'GET',
      `/v1/collections?${new URLSearchParams({
        curatorAccountId: population.base.personas.alice.accountId,
        limit: '100',
      })}`,
    ),
    200,
  );
  expect(builtins.body.next).toBeNull();
  assert(Array.isArray(builtins.body.collections));
  const views = [active, completed].map((state) => {
    const matches = (builtins.body.collections as CollectionView[]).filter(
      (row): row is DynamicCollectionView =>
        row.membershipKind === 'dynamic' &&
        row.builtin?.kind === 'state' &&
        row.builtin.profileId === profile.id &&
        row.builtin.stateSetId === set.id &&
        row.builtin.stateId === state.id,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.visibility).toBe('private');
    return matches[0]!;
  });
  const filter: FilterDocument = {
    and: [words, { statement: { property: 'schema:wordCount', range: { lte: 1200001, unit: '1' } } }],
  };
  const path = (id: string) =>
    `/v1/collections/${id}/members?${new URLSearchParams({ filter: JSON.stringify(filter), sort: 'id', limit: '100' })}`;
  // The state population contains another Book, but it has no matching released
  // word count. Native filtering, rather than an invented owner inventory, selects this one.
  const settle = async (id: string, expected: string[]) => {
    const deadline = performance.now() + 60_000;
    let response = await population.request('alice', 'GET', path(id));
    while (!ownerPage(response, expected)) {
      assert(performance.now() < deadline, 'Accepted-state owner view remained preparing');
      await Bun.sleep(25);
      response = await population.request('alice', 'GET', path(id));
    }
  };
  await settle(views[0]!.id, [subject.id]);
  await settle(views[1]!.id, []);
  await population.base.search!.indexing('paused');
  try {
    status(
      await population.request(
        'alice',
        'PUT',
        `/v1/libraryEntries/${subject.id}`,
        {
          state: completed.id,
          revision: (put.body.libraryEntry as EntryHandle).revision,
        },
        discoveryKey(),
      ),
      200,
    );
    // Each first read is checked immediately: a stale 200 is never given lag grace.
    await settle(views[0]!.id, []);
    await settle(views[1]!.id, [subject.id]);
    for (const view of views) {
      const denied = status(await population.request('bob', 'GET', path(view.id)), 404);
      for (const field of ['members', 'next', 'count', 'total']) expect(denied.body).not.toHaveProperty(field);
    }
  } finally {
    await population.base.search!.indexing('running');
  }
}, 120_000);

let presentationGrant: Promise<void> | undefined;
function grantPresentation() {
  return (presentationGrant ??= fixture.grant(
    'steward',
    ['presentation:publish', 'presentation:activate'],
    GLOBAL_CONTEXT,
  ));
}

test('configured TypeList uses the native search consumer and exposes a healthy released tag edit within sixty seconds', async () => {
  const { harem } = await population.base.classification();
  const subject = await population.base.createSubject('schema:Book', marker('TypeListfreshness'));
  // A separate actual Concept keeps this page population fixed without adding a
  // query-only field to the configured TypeList transport.
  const tag = await population.base.createSubject('skos:Concept', marker('Freshnesspagetag'));
  await population.base.adopt(subject, discoveryStatement('schema:keywords', tag.id));
  await population.base.catchUp([subject, tag]);
  const filter: FilterDocument = {
    and: [
      { statement: { property: 'schema:keywords', in: [tag.id] } },
      { statement: { property: 'schema:keywords', in: [harem.id] } },
    ],
  };
  const document: CompositionDocument = {
    root: { props: {} },
    content: [
      {
        type: 'TypeList',
        props: {
          id: 'freshness-books',
          title: { en: 'Freshness books' },
          types: ['schema:Book'],
          filter,
          sort: 'name',
          limit: 2,
        },
      },
    ],
  };
  await grantPresentation();
  const published = status(
    await population.request(
      'steward',
      'POST',
      '/v1/presentation/profiles',
      {
        profile: {
          format: PROFILE_FORMAT,
          generic: document,
          bases: [],
          types: [],
          routes: [],
        },
      },
      discoveryKey(),
    ),
    201,
  );
  const active = status(await population.request('anonymous', 'GET', '/v1/presentation/active'), 200);
  status(
    await population.request(
      'steward',
      'POST',
      `/v1/presentation/profiles/${published.body.digest}:activate`,
      {
        expected_head: active.body.head,
      },
      discoveryKey(),
    ),
    200,
  );
  const plan = planReads(platformRegistry, document, { subject: null });
  const readKey = plan.nodes['freshness-books'];
  assert(readKey);
  expect(Object.keys(plan.reads)).toEqual([readKey]);
  const read = async () => {
    const response = status(
      await population.request('anonymous', 'POST', '/v1/pages:read', {
        target: { route: '/freshness-books' },
      }),
      200,
    );
    expect(response.body.profile).toBe(published.body.digest);
    expect(response.body.document).toEqual(document);
    assert(response.body.reads !== null && typeof response.body.reads === 'object');
    expect(Object.keys(response.body.reads)).toEqual([readKey]);
    const reads = response.body.reads as Record<string, { status: number; body: Record<string, unknown> }>;
    const result = reads[readKey];
    assert(result);
    return result;
  };
  const before = await read();
  expect(before.status, JSON.stringify(before.body)).toBe(200);
  expect(before.body.subjects).toEqual([]);
  expect(before.body.next).toBeNull();
  const started = performance.now();
  await population.base.adopt(subject, discoveryStatement('schema:keywords', harem.id));
  for (;;) {
    const result = await read();
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThanOrEqual(60_000);
    noCounts(result.body);
    if (result.status === 200) {
      assert(Array.isArray(result.body.subjects));
      expect(result.body.next).toBeNull();
      if (result.body.subjects.length !== 0) {
        expect(result.body.subjects.map((row: { id: string }) => row.id)).toEqual([subject.id]);
        break;
      }
    } else {
      expect(result.status).toBe(503);
      expect(['index_not_ready', 'semantic_not_ready']).toContain(String(result.body.code));
      for (const field of ['subjects', 'next', 'count', 'total']) expect(result.body).not.toHaveProperty(field);
    }
    assert(elapsed < 60_000, 'Configured TypeList exceeded the healthy freshness deadline');
    await Bun.sleep(Math.min(25, 60_000 - elapsed));
  }
}, 120_000);

test('a native privacy reduction after the actual engine response blocks final HTTP disclosure without freshness grace', async () => {
  const native = population.base.search!;
  const text = marker('Finalprivacyfreshness');
  const { harem } = await population.base.classification();
  const subject = await population.base.createSubject('schema:Book', text);
  await population.base.adopt(subject, discoveryStatement('schema:keywords', harem.id));
  await population.base.catchUp([subject]);
  await grantModeration();
  await native.indexing('paused');
  // This is the real PIT transport path used by the native consumer, including
  // prepared-result materialization. The barrier changes only delivery timing.
  const barrier = native.barrier({
    phase: 'response',
    method: 'POST',
    path: '/_search?allow_partial_search_results=false',
  });
  const pending = population.request('anonymous', 'POST', '/v1/subjects:search', {
    text,
    filter: { statement: { property: 'schema:keywords', in: [harem.id] } },
    sort: 'name',
    limit: 2,
  });
  // Observe both rejection and completion while waiting, so a missing native
  // Source fails as its actual response instead of hanging at an unused barrier.
  const completed = pending.then(
    (response) => ({ response }),
    (error: unknown) => ({ error }),
  );
  try {
    const reached = await Promise.race([
      barrier.reached.then(() => true),
      completed.then((result) => {
        assert.fail(`Native HTTP search completed before engine response: ${JSON.stringify(result)}`);
      }),
    ]);
    expect(reached).toBe(true);
    status(
      await population.request(
        'editor',
        'POST',
        `/v1/subjects/${subject.id}:hide`,
        { reason: 'Reduction between engine execution and final disclosure' },
        discoveryKey(),
      ),
      200,
    );
    status(await population.base.read(subject), 404);
    barrier.release();
    readiness(await pending);
  } finally {
    barrier.release();
    await completed;
    await native.indexing('running');
  }
  await searchableWithin60Seconds(
    performance.now(),
    text,
    { statement: { property: 'schema:keywords', in: [harem.id] } },
    [],
    { byName: [] },
  );
}, 120_000);

function preparationCost(cost: PublicFilterCost) {
  for (const value of Object.values(cost)) {
    expect(Number.isSafeInteger(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(0);
  }
  expect(cost.inputKeys).toBeLessThanOrEqual(1000);
  expect(cost.candidates).toBeLessThanOrEqual(1000);
  expect(cost.resultWrites).toBeLessThanOrEqual(1000);
  expect(cost.frontierWrites).toBeLessThanOrEqual(1);
  expect(cost.engineSearches).toBeLessThanOrEqual(4);
  expect(cost.accessPoints + cost.dependencyPoints).toBeLessThanOrEqual(8 * cost.inputKeys);
}

test('SIGKILL preserves the same retained native prepared results consumed frontier ACK and finite continuation', async () => {
  const native = population.base.search!;
  expect(native.workerKind).toBe('owned-child');
  const text = marker('Restartfreshness');
  const subjects = [];
  for (let index = 0; index < 5; index++)
    subjects.push(await population.base.createSubject('schema:Book', `${text} ${index}`));
  await population.base.catchUp(subjects);
  const expected = subjects.map(({ id }) => id);
  const prefix = native.indexPrefix;
  const originalWorker = await native.workerStats();
  const modules = KERNEL_WORK_MODULES.map(({ name }) => name);
  expect(originalWorker.defaultModules).toEqual(modules);
  expect(originalWorker.registeredModules).toEqual(modules);
  for (const name of modules) expect(originalWorker.registrationCounts[name]).toBe(1);
  expect(originalWorker.stopped).toBe(false);

  await native.indexing('paused');
  let resumed: PublicFilterConsumerOperations | undefined;
  let operations: PublicFilterConsumerOperations | undefined;
  const context = () => ({ deadline: deadlineFor(DEFAULT_REQUEST_DEADLINE_MS) });
  try {
    const bound = await native.bindRequest(
      {
        plan: { filterDocument: undefined, text: parseText(text), sort: 'name', size: 2, pageSize: 2 },
        snapshot: 'prepared',
      },
      context(),
    );
    operations = bound.operations;
    // A required positive needs actual retained native output. Unavailability
    // cannot pass this case, nor can a diagnostic settled job stand in for it.
    expect(bound.capture.status).toBe('captured');
    assert(bound.capture.status === 'captured');
    const captured = bound.capture;
    // Preserve the original capture charge even after the child restarts.
    const captureCost = { ...captured.cost };
    expect(captured.queried.snapshot.kind).toBe('prepared');
    const first = await bound.operations.query(captured.queried, context());
    expect(first.status).toBe('queried');
    assert(first.status === 'queried');
    expect(first.queried).toEqual(captured.queried);
    expect(first.result.hits.map(({ id }) => id)).toEqual(expected.slice(0, 2));
    expect(first.window).toEqual({ positions: [0, 1], examined: 2, exhausted: false });
    const beforeStatus = await bound.operations.readStatus(
      { queried: first.queried, execution: first.execution },
      context(),
    );
    expect(beforeStatus.status).toBe('observed');
    assert(beforeStatus.status === 'observed');
    expect(beforeStatus.pending).toEqual([]);
    expect(beforeStatus.changed).toEqual([]);
    expect(beforeStatus.blocking).toEqual([]);

    const retainedAt = Date.now();
    const id = await native.preparePublic(captured.repair);
    const retainedThrough = Date.now();
    expect(await native.preparePublic(captured.repair)).toBe(id);
    const preparation = await native.readPreparation(id);
    assert(preparation);
    expect(preparation.locator).toEqual({
      kind: 'repair',
      key: JSON.stringify(captured.repair),
      job: captured.repair,
    });
    expect(Number(preparation.expires_at)).toBeGreaterThanOrEqual(retainedAt + 24 * 60 * 60 * 1000);
    expect(Number(preparation.expires_at)).toBeLessThanOrEqual(retainedThrough + 24 * 60 * 60 * 1000);

    // Read only Search-owned retained bytes. Do not decode owner state, derive
    // a frontier from row counts, write SQL, or manufacture a queried locator.
    const retained = await population.base.inspect<{ consumer_work: string; consumer_window: string }>(
      `SELECT o.consumer_work, e.consumer_window
       FROM search.public_filter_observation o
       JOIN search.public_filter_execution e USING (partition_no, observation)
       WHERE o.observation = $1 AND e.id = $2`,
      [first.queried.snapshot.observation, first.execution],
    );
    expect(retained.rows).toHaveLength(1);
    expect(retained.rows[0]!.consumer_work.length).toBeGreaterThan(0);
    expect(retained.rows[0]!.consumer_window.length).toBeGreaterThan(0);
    expect(await native.crash()).toEqual({ code: null, signal: 'SIGKILL' });
    expect(await native.readPreparation(id)).toEqual(preparation);
    const afterCrash = await population.base.inspect<{ consumer_work: string; consumer_window: string }>(
      `SELECT o.consumer_work, e.consumer_window
       FROM search.public_filter_observation o
       JOIN search.public_filter_execution e USING (partition_no, observation)
       WHERE o.observation = $1 AND e.id = $2`,
      [first.queried.snapshot.observation, first.execution],
    );
    expect(afterCrash.rows).toEqual(retained.rows);

    const restarted = await native.restart();
    expect(native.indexPrefix).toBe(prefix);
    expect(restarted.defaultModules).toEqual(modules);
    expect(restarted.registeredModules).toEqual(modules);
    for (const name of modules) expect(restarted.registrationCounts[name]).toBe(1);
    expect(restarted.searchStarterInvocations).toBe(1);
    expect(restarted.stopped).toBe(false);
    // Reopen only the actual queried observation. No bind/capture/rebuild is
    // permitted after the crash, and the first consumed execution is retained.
    resumed = await native.resumeRequest(first.queried, context());
    const afterStatus = await resumed.readStatus({ queried: first.queried, execution: first.execution }, context());
    expect(afterStatus.status).toBe('observed');
    assert(afterStatus.status === 'observed');
    expect(afterStatus.covered).toEqual(beforeStatus.covered);
    expect(afterStatus.pending).toEqual([]);
    expect(afterStatus.changed).toEqual([]);
    expect(afterStatus.blocking).toEqual([]);

    let previous = first;
    const ids = first.result.hits.map(({ id }) => id);
    const executions = new Set([first.execution]);
    const deadline = performance.now() + 60_000;
    for (const length of [2, 1]) {
      assert(performance.now() < deadline, 'Same retained finite native preparation did not finish');
      const page = await resumed.query(first.queried, context(), {
        execution: previous.execution,
        consumed: previous.window.examined,
        size: 2,
      });
      expect(page.status).toBe('queried');
      assert(page.status === 'queried');
      expect(page.queried).toEqual(first.queried);
      expect(page.result.hits).toHaveLength(length);
      expect(page.window.examined).toBe(length);
      expect(page.window.exhausted).toBe(length === 1);
      expect(page.cost.candidates).toBeLessThanOrEqual(2);
      expect(page.cost.engineSearches).toBe(0);
      expect(page.cost.resultWrites).toBe(0);
      expect(executions.has(page.execution)).toBe(false);
      executions.add(page.execution);
      const observed = await resumed.readStatus({ queried: page.queried, execution: page.execution }, context());
      expect(observed.status).toBe('observed');
      assert(observed.status === 'observed');
      expect(observed.covered).toEqual(beforeStatus.covered);
      expect(observed.pending).toEqual([]);
      expect(observed.changed).toEqual([]);
      expect(observed.blocking).toEqual([]);
      ids.push(...page.result.hits.map(({ id }) => id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(expected.slice(0, ids.length));
      previous = page;
    }
    expect(ids).toEqual(expected);
    expect(executions.size).toBe(3);
    // The retained maintenance intent must also finish in the restarted child;
    // successful request-local reads alone do not establish worker recovery.
    await native.indexing('running');
    while (await native.readPreparation(id)) {
      assert(performance.now() < deadline, 'Restarted child did not finish the same retained preparation');
      await Bun.sleep(25);
    }
    await resumed.closeObservation(first.queried, context());
    // An over-budget capture must still fail, after exercising actual crash recovery.
    preparationCost(captureCost);
  } finally {
    await resumed?.close();
    await operations?.close();
    await native.indexing('running');
  }
}, 180_000);

let fixture: ReleasedDiscoveryFixture;
let witness: CreatedSubject;
const timingMarker = `Wallclock${crypto.randomUUID().replaceAll('-', '')}`;
const DAY_MS = 24 * 60 * 60 * 1000;
const SOURCE_LAG_THRESHOLD_MS = 300_000;
// Fixture precondition only: lets a genuinely committed envelope age beyond the existing threshold.
// Request, repair, lease and preparation budgets keep their production values.
const SOURCE_LAG_PRECONDITION_GUARD_MS = SOURCE_LAG_THRESHOLD_MS + 15_000;
const timingContext = () => ({ deadline: Date.now() + 10_000 });

async function databaseNow(): Promise<number> {
  const result = await fixture.inspect<{ now: Date }>('SELECT statement_timestamp() AS now');
  return result.rows[0]!.now.getTime();
}

async function caughtUp(): Promise<void> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const observed = await fixture.search!.freshness();
    if (observed.behind === 0) {
      expect(observed.catchingUp).toBe(false);
      return;
    }
    if (Date.now() >= deadline) throw new Error(`Native consumer did not catch up: ${JSON.stringify(observed)}`);
    await Bun.sleep(25);
  }
}

test('a cold property facet hands its exact prepared capture to the worker before returning readiness', async () => {
  const native = fixture.search!;
  const text = marker('Facetpreparation');
  const request = {
    text,
    filter: { type: { in: ['schema:Book'] } },
    facets: [{ property: 'schema:inLanguage', size: 8 }],
  };
  await native.indexing('paused');
  try {
    let original: string | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await fixture.request('anonymous', 'POST', '/v1/subjects:facets', request);
      readiness(result);
      expect(result.body).not.toHaveProperty('facets');
      const { rows } = await fixture.inspect<{ id: string }>(
        `SELECT q.id FROM search.public_preparation q
         JOIN semantic.public_filter_read_definition d ON d.partition_no=0
           AND d.read_definition=(q.locator#>>'{job,consumer,readDefinition}')::uuid
         JOIN search.public_filter_registration r ON r.partition_no=0 AND r.state='active'
           AND r.physical_target=q.locator#>>'{job,consumer,physicalTarget}'
           AND semantic.public_filter_native_json(r.consumer::jsonb)=q.locator#>'{job,consumer}'
         JOIN semantic.public_filter_bootstrap b ON b.partition_no=0 AND b.read_definition=d.read_definition
           AND ('0:'||b.bootstrap::text)=r.consumer_bootstrap AND b.snapshot_kind='prepared'
         WHERE q.partition_no=0 AND q.prefix=$1 AND q.kind='repair'
           AND q.locator#>>'{job,job}'=('0:bootstrap:0%3A'||b.bootstrap::text)
           AND semantic.public_filter_native_json(d.capture::jsonb)->'text'=$2::jsonb
           AND semantic.public_filter_native_json(d.capture::jsonb)->'overflowProperties'='["schema:inLanguage"]'::jsonb`,
        [native.indexPrefix, JSON.stringify(parseText(text))],
      );
      expect(rows).toHaveLength(1);
      original ??= rows[0]!.id;
      expect(rows[0]!.id).toBe(original);
    }
  } finally {
    await native.indexing('running');
  }
}, 30_000);

test('a genuine explicit retain expiry releases native work without claiming the HTTP 24-hour default elapsed', async () => {
  const native = fixture.search!;
  const bound: ReleasedNativeBoundRequest[] = [];
  const expiryText = marker('Retainexpiry');
  const expirySubject = await fixture.createSubject('schema:Book', expiryText);
  await fixture.catchUp([expirySubject]);
  await grantModeration();
  await native.indexing('paused');
  // Different admitted plans produce distinct native jobs; re-retaining one key must not rewrite its expiry.
  try {
    for (const size of [2, 3]) {
      bound.push(
        await native.bindRequest(
          {
            plan: { filterDocument: undefined, text: parseText(expiryText), sort: 'id', size },
            snapshot: 'pit',
          },
          timingContext(),
        ),
      );
    }
    // Retain the actual pre-reduction executions. A new population START after the
    // withdrawal may already be fenced and cannot establish what a prior reader saw.
    const executions = new Map<ReleasedNativeBoundRequest, string>();
    for (const request of bound) {
      if (request.capture.status !== 'captured') continue;
      const result = await request.operations.query(request.capture.queried, timingContext());
      assert(result.status === 'queried', result.status);
      expect(result.result.hits.map(({ id }) => id)).toEqual([expirySubject.id]);
      executions.set(request, result.execution);
    }
    status(
      await population.request(
        'editor',
        'POST',
        `/v1/subjects/${expirySubject.id}:hide`,
        { reason: 'Actual pending repair retained through its explicit expiry' },
        discoveryKey(),
      ),
      200,
    );
    for (const request of bound) {
      if (request.capture.status === 'captured') {
        const execution = executions.get(request);
        assert(execution);
        const pending = await request.operations.readStatus(
          { queried: request.capture.queried, execution },
          timingContext(),
        );
        expect(pending.status, pending.status === 'unavailable' ? pending.reason : undefined).toBe('observed');
        assert(pending.status === 'observed');
        expect(pending.pending.length).toBeGreaterThan(0);
        expect(pending.blocking.length).toBeGreaterThan(0);
      }
    }
    const [ordinary, short] = bound.map(({ capture }) => {
      if (capture.status !== 'captured' && capture.status !== 'preparing')
        throw new Error(`Original native producer did not admit repair work: ${JSON.stringify(capture)}`);
      return capture.repair;
    });
    if (!ordinary || !short) throw new Error('Expected two actual admitted native repair jobs');
    expect(short).not.toEqual(ordinary);
    try {
      const beforeDefault = Date.now();
      const ordinaryId = await native.preparePublic(ordinary);
      const afterDefault = Date.now();
      const ordinaryRecord = await native.readPreparation(ordinaryId);
      expect(ordinaryRecord).not.toBeNull();
      expect(ordinaryRecord!.locator).toEqual({ kind: 'repair', key: JSON.stringify(ordinary), job: ordinary });
      expect(Number(ordinaryRecord!.expires_at)).toBeGreaterThanOrEqual(beforeDefault + DAY_MS);
      expect(Number(ordinaryRecord!.expires_at)).toBeLessThanOrEqual(afterDefault + DAY_MS);

      for (const expiresAt of [
        NaN,
        Infinity,
        -Infinity,
        0,
        Date.now() - 1,
        Date.now() + 0.5,
        Number.MAX_SAFE_INTEGER + 1,
        Date.now() + DAY_MS + 60_000,
      ]) {
        await expect(native.preparePublic(short, { expiresAt })).rejects.toThrow('safe future instant within 24 hours');
      }

      const expiresAt = Date.now() + 1_000;
      const shortId = await native.preparePublic(short, { expiresAt });
      expect(shortId).not.toBe(ordinaryId);
      const shortRecord = await native.readPreparation(shortId);
      expect(shortRecord).not.toBeNull();
      expect(shortRecord!.locator).toEqual({ kind: 'repair', key: JSON.stringify(short), job: short });
      expect(Number(shortRecord!.expires_at)).toBe(expiresAt);
      expect(shortRecord!.revision).toBe('1');
      // Same-key retain keeps the actual frontier/revision/expiry rather than editing a stored row.
      expect(await native.preparePublic(short)).toBe(shortId);
      expect(await native.readPreparation(shortId)).toEqual(shortRecord);

      const expiryGuard = Date.now() + 5_000;
      while (Date.now() <= expiresAt) {
        if (Date.now() >= expiryGuard) throw new Error('Explicit native retain expiry did not elapse');
        await Bun.sleep(Math.max(1, Math.min(50, expiresAt - Date.now() + 1)));
      }
      // Merely reading an expired locator never deletes it or certifies successful repair.
      expect(await native.readPreparation(shortId)).toEqual(shortRecord);
      expect(await native.readPreparation(ordinaryId)).toEqual(ordinaryRecord);
      expect(Number(ordinaryRecord!.expires_at)).toBeGreaterThan(Date.now());

      await native.indexing('running');
      const cleanupDeadline = Date.now() + 15_000;
      while (await native.readPreparation(shortId)) {
        if (Date.now() >= cleanupDeadline) throw new Error('Native worker did not release the expired preparation');
        await Bun.sleep(25);
      }
      // Expiry of scheduling state is not Source publication, coverage or an expired success response.
      const response = await fixture.request('anonymous', 'POST', '/v1/subjects:search', {
        text: timingMarker,
        limit: 1,
      });
      expect(response.status).toBe(200);
      expect((response.body.subjects as { id: string }[]).map(({ id }) => id)).toEqual([witness.id]);
    } finally {
      await native.indexing('running');
    }
  } finally {
    await native.indexing('running');
    for (const request of bound) {
      try {
        if (request.capture.status === 'captured')
          await request.operations.closeObservation(request.capture.queried, timingContext());
      } finally {
        await request.operations.close();
      }
    }
  }
}, 60_000);

test(
  'actual PostgreSQL Source lag over five minutes gives readiness and recovers through the same native worker',
  async () => {
    const native = fixture.search!;
    const prefix = native.indexPrefix;
    await caughtUp();
    await native.indexing('paused');
    let committed: CreatedSubject;
    try {
      const beforeCommit = await databaseNow();
      committed = await fixture.createSubject('schema:Book', `${timingMarker} delayed`);
      const partition = partitionOf(routeOf(committed.id)!);
      const head = await fixture.inspect<{ position: string }>(
        'SELECT position::text FROM core.partition WHERE partition_no = $1',
        [partition],
      );
      const envelope = await fixture.inspect<{ recorded_at: Date }>(
        'SELECT recorded_at FROM core.outbox WHERE partition_no = $1 AND position = $2 AND event_seq = 0',
        [partition, head.rows[0]!.position],
      );
      const recordedAt = envelope.rows[0]!.recorded_at.getTime();
      expect(recordedAt).toBeGreaterThanOrEqual(beforeCommit);
      expect(recordedAt).toBeLessThanOrEqual(await databaseNow());
      const initial = await native.freshness();
      expect(initial.behind).toBeGreaterThan(0);
      expect(initial.asOf.getTime()).toBeLessThanOrEqual(recordedAt);

      const preconditionDeadline = Date.now() + SOURCE_LAG_PRECONDITION_GUARD_MS;
      for (;;) {
        const observed = await native.freshness();
        const now = await databaseNow();
        expect(observed.behind).toBeGreaterThan(0);
        expect(observed.asOf).toEqual(initial.asOf);
        if (now - recordedAt > SOURCE_LAG_THRESHOLD_MS && Date.now() - recordedAt > SOURCE_LAG_THRESHOLD_MS) {
          expect(now - observed.asOf.getTime()).toBeGreaterThan(SOURCE_LAG_THRESHOLD_MS);
          expect(observed.catchingUp).toBe(true);
          break;
        }
        if (Date.now() >= preconditionDeadline)
          throw new Error(`Real database Source lag did not age past its threshold: ${JSON.stringify(observed)}`);
        await Bun.sleep(Math.min(1_000, Math.max(1, recordedAt + SOURCE_LAG_THRESHOLD_MS + 1 - now)));
      }
      const stale = await fixture.request('anonymous', 'POST', '/v1/subjects:search', {
        text: timingMarker,
        limit: 10,
      });
      expect(stale.status).toBe(503);
      expect(stale.body.code).toBe('index_not_ready');
      expect(stale.headers.get('retry-after')).toBeTruthy();
      expect(stale.body).not.toHaveProperty('subjects');
      expect(stale.body).not.toHaveProperty('as_of');
    } finally {
      await native.indexing('running');
    }
    await native.converge([witness, committed!]);
    await caughtUp();
    const beforeRead = await databaseNow();
    const recovered = await native.freshness();
    expect(recovered).toMatchObject({ behind: 0, catchingUp: false });
    expect(recovered.asOf.getTime()).toBeGreaterThanOrEqual(beforeRead);
    expect(recovered.asOf.getTime()).toBeLessThanOrEqual(await databaseNow());
    expect(native.indexPrefix).toBe(prefix);
    const response = await fixture.request('anonymous', 'POST', '/v1/subjects:search', {
      text: timingMarker,
      limit: 10,
    });
    expect(response.status).toBe(200);
    expect((response.body.subjects as { id: string }[]).map(({ id }) => id).sort()).toEqual(
      [witness.id, committed!.id].sort(),
    );
  },
  SOURCE_LAG_PRECONDITION_GUARD_MS + 60_000,
);

// These are query/assertion helpers over population.base, never another fixture or authority.
// A real public keyword isolates the original catalogue population from the preceding edit controls.
let catalogueInput: Promise<Awaited<ReturnType<typeof originalCatalogueInput>>> | undefined;
async function publicCuratedSource() {
  const sources = await population.sources();
  const curated = sources.sources.find(({ source }) => source.visibility === 'public');
  assert(curated, 'The current producer must supply its actual public curated Collection');
  return curated;
}

// Catalogue queries require the released subjects, independent of private Library session writes.
// Collection and Zone readers still require all the original curated occurrences and controls.
async function originalCatalogueInput() {
  const books = await fixture.books();
  const recipes = await fixture.recipes();
  const filters = fixture.filters(await fixture.classification(), await fixture.diet());
  const group = await fixture.createSubject('skos:Concept', marker('Originalfreshnesspopulation'));
  const subjects = [...Object.values(books.subjects), books.edition, ...Object.values(recipes.subjects)];
  for (const subject of subjects) await fixture.adopt(subject, discoveryStatement('schema:keywords', group.id));
  await fixture.catchUp([...subjects, group]);
  const within = (filter: FilterDocument): FilterDocument => ({
    and: [filter, { statement: { property: 'schema:keywords', in: [group.id] } }],
  });
  // Released labels start with the fixture names. TypeList orders by name, while the
  // catalogue and Collection requests below explicitly order by ID.
  const cases = [
    {
      name: 'word count over one million',
      type: 'schema:Book',
      filter: within(filters.words),
      byName: [books.subjects['B-long'].id],
    },
    {
      name: 'light-novel form and harem',
      type: 'schema:Book',
      filter: within(filters.formHarem),
      byName: (['B-characters', 'B-edge', 'B-long'] as const).map((name) => books.subjects[name].id),
    },
    {
      name: 'combined words form and harem',
      type: 'schema:Book',
      filter: within(filters.combined),
      byName: [books.subjects['B-long'].id],
    },
    {
      name: 'vegetarian cooking within thirty minutes',
      type: 'schema:Recipe',
      filter: within(filters.dietTime),
      byName: (['R-cooked', 'R-edge', 'R-other-cooked', 'R-quick'] as const).map((name) => recipes.subjects[name].id),
    },
  ];
  const jobs = cases.map((job) => ({ ...job, ids: [...job.byName].sort() }));
  // Exercise the universal catalogue across kinds. The exclusion is itself a typed
  // conjunction, so it removes the long Book without dropping any Recipe.
  const mixed = {
    filter: {
      and: [
        { statement: { property: 'schema:keywords', in: [group.id] } },
        { or: [filters.formHarem, filters.dietTime] },
        { not: filters.words },
      ],
    } satisfies FilterDocument,
    ids: [
      books.subjects['B-characters'].id,
      books.subjects['B-edge'].id,
      ...(['R-cooked', 'R-edge', 'R-other-cooked', 'R-quick'] as const).map((name) => recipes.subjects[name].id),
    ].sort(),
  };
  const distributed = {
    filter: {
      and: [{ or: [within(filters.formHarem), within(filters.dietTime)] }, { not: filters.words }],
    } satisfies FilterDocument,
    ids: mixed.ids,
  };
  return { books, recipes, subjects, jobs, mixed, distributed };
}
const catalogueInputForRead = () => (catalogueInput ??= originalCatalogueInput());

function usefulMembers(response: HttpResponse, size: number) {
  status(response, 200);
  noCounts(response.body);
  assert(Array.isArray(response.body.members));
  assert(response.body.next === null || (typeof response.body.next === 'string' && response.body.next.length > 0));
  expect(response.body.members.length).toBeLessThanOrEqual(size);
  if (response.body.next !== null) expect(response.body.members).toHaveLength(size);
  return {
    ids: response.body.members.map((row: { subjectId: string }) => row.subjectId),
    next: response.body.next as string | null,
  };
}

async function exactCollectionPages(id: string, filter: FilterDocument, expected: string[], persona: DiscoveryPersona) {
  const ids: string[] = [];
  const cursors = new Set<string>();
  const deadline = performance.now() + 60_000;
  let cursor: string | undefined;
  for (;;) {
    assert(performance.now() < deadline, 'The fixed finite original Collection population did not complete');
    const query = new URLSearchParams({
      filter: JSON.stringify(filter),
      sort: 'id',
      limit: '2',
      ...(cursor ? { cursor } : {}),
    });
    const response = await population.request(persona, 'GET', `/v1/collections/${id}/members?${query}`);
    if (response.status === 202) {
      expect(response.body).toEqual({ preparing: true });
      expect(response.headers.get('retry-after')).toBe('1');
      await Bun.sleep(25);
      continue;
    }
    const page = usefulMembers(response, 2);
    ids.push(...page.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expected.slice(0, ids.length));
    expect(ids.length).toBeLessThanOrEqual(expected.length);
    if (page.next === null) {
      expect(ids).toEqual(expected);
      return;
    }
    expect(cursors.has(page.next)).toBe(false);
    cursors.add(page.next);
    expect(cursors.size).toBeLessThanOrEqual(Math.ceil(expected.length / 2));
    cursor = page.next;
  }
}

// Each cell calls its actual owner HTTP consumer. Catalogue matching is never used as a substitute.
for (let jobIndex = 0; jobIndex < 6; jobIndex++) {
  const title = [
    'word count over one million',
    'light-novel form and harem',
    'combined words form and harem',
    'vegetarian cooking within thirty minutes',
    'Book form and tag or Recipe diet and duration excluding long Books',
    'the same Book and Recipe union with the shared tag inside each alternative',
  ][jobIndex]!;
  test(`original catalogue baseline: ${title} has full ordered pages and exact exhaustion`, async () => {
    const { jobs, mixed, distributed } = await catalogueInputForRead();
    const job = [...jobs, mixed, distributed][jobIndex]!;
    const {
      rows: [parent],
    } = await fixture.inspect<{ job: string; bootstrap: string; properties: string[] }>(
      `SELECT j.job,j.bootstrap,ARRAY(SELECT k->>'property' FROM jsonb_array_elements(d.dependency_keys) k
                     WHERE k->>'kind'='property' ORDER BY 1) AS properties
       FROM search.generation_publication j
       JOIN semantic.public_filter_read_definition d ON d.partition_no=0 AND d.read_definition=(j.consumer->>'readDefinition')::uuid
       WHERE j.partition_no=0 AND j.family='subjects' AND j.prefix=$1 AND j.phase='active'`,
      [fixture.search!.indexPrefix],
    );
    assert(parent);
    if (recoveredCatalogue) expect({ job: parent.job, bootstrap: parent.bootstrap }).toEqual(recoveredCatalogue);
    let coverage: string | undefined;
    const captures: Array<{ keys: number; writes: number; candidates: number | null }> = [];
    const started = performance.now();
    let firstPageMs: number | undefined;
    const ids: string[] = [];
    const cursors = new Set<string>();
    let cursor: string | undefined;
    do {
      const { value, stages } = await observeComposedWarmup(() =>
        population.request('anonymous', 'POST', '/v1/subjects:search', {
          filter: job.filter,
          sort: 'id',
          limit: 2,
          ...(cursor ? { cursor } : {}),
        }),
      );
      firstPageMs ??= Math.round(performance.now() - started);
      coverage ??= stages[0]?.coverage;
      for (const { inputKeys, frontierWrites, candidates } of stages)
        if (inputKeys !== undefined && frontierWrites !== undefined)
          captures.push({ keys: inputKeys, writes: frontierWrites, candidates: candidates ?? null });
      if (value.status !== 200)
        console.info(
          'Catalogue interruption',
          JSON.stringify({
            jobIndex,
            pages: cursors.size,
            properties: parent.properties,
            coverage,
            stages: captureSummary(stages),
          }),
        );
      const page = searchPage(value, 2);
      ids.push(...page.ids);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(job.ids.slice(0, ids.length));
      expect(ids.length).toBeLessThanOrEqual(job.ids.length);
      cursor = page.next ?? undefined;
      expect(Boolean(cursor)).toBe(ids.length < job.ids.length);
      if (cursor) {
        expect(cursors.has(cursor)).toBe(false);
        cursors.add(cursor);
        expect(cursors.size).toBeLessThanOrEqual(Math.ceil(job.ids.length / 2));
      }
    } while (cursor);
    const elapsedMs = Math.round(performance.now() - started);
    expect(ids).toEqual(job.ids);
    if (process.env.KERNEL_SEARCH_CATALOGUE_WITHDRAWALS === '1') expect(coverage).toBe('published-coverage');
    console.info(
      'Catalogue visit',
      JSON.stringify({
        jobIndex,
        pages: cursors.size + 1,
        results: ids.length,
        firstPageMs,
        elapsedMs,
        captures,
        properties: parent.properties,
        coverage,
      }),
    );
  }, 180_000);

  if (jobIndex >= 4) continue; // Cross-kind controls belong to public Search.
  test(`public curated freshness consumer: ${title} preserves native occurrence identity and useful pages`, async () => {
    const { jobs, books } = await catalogueInputForRead();
    const curated = await publicCuratedSource();
    const job = jobs[jobIndex]!;
    await exactCollectionPages(curated.source.id, job.filter, job.ids, 'anonymous');
    const duplicates = curated.occurrences.filter(({ member }) => member.subjectId === books.subjects['B-long'].id);
    expect(duplicates).toHaveLength(2);
    expect(new Set(duplicates.map(({ member }) => member.id)).size).toBe(2);
    const edit = status(
      await population.request('alice', 'GET', `/v1/collections/${curated.source.id}/members?limit=100`),
      200,
    );
    expect(edit.body.next).toBeNull();
    expect(edit.body.members).toEqual(curated.occurrences.map(({ member }) => member));
  }, 120_000);
}

if (process.env.KERNEL_SEARCH_CATALOGUE_WITHDRAWALS === '1') {
  test('terminal keyword withdrawal accepts the exact catalogue ACK between START and FINAL', async () => {
    const native = fixture.search!;
    const { harem } = await fixture.classification();
    const text = marker('Terminalkeyword');
    const kept = await fixture.createSubject('schema:Book', `${text} kept`);
    const hidden = await fixture.createSubject('schema:Book', `${text} removed`);
    for (const book of [kept, hidden]) await fixture.adopt(book, discoveryStatement('schema:keywords', harem.id));
    await grantModeration();
    await fixture.catchUp([kept, hidden]);
    await caughtUp();

    const original = await receiverState(hidden.id);
    expect(original).toMatchObject({ tracked: true, pinned: true, pending: false, behind: false });
    const { rows } = await fixture.inspect<{ physical_target: string }>(
      "SELECT physical_target FROM search.generation_publication WHERE partition_no=0 AND job=$1 AND phase='active'",
      [original.job],
    );
    const target = rows[0]!.physical_target;
    const profile = new URLSearchParams();
    for (const [key, value] of Object.entries(terminalProfileQuery)) profile.set(key, String(value));
    await native.indexing('paused');
    // Hold the real delete readback. A successful foreground engine dispatch
    // then proves that START saw the dirty home before the receiver could ACK.
    const winner = native.barrier({
      phase: 'response',
      method: 'POST',
      path: `/${target}/_search?allow_partial_search_results=false`,
    });
    const foreground = native.barrier({ phase: 'response', method: 'POST', path: `/${target}/_search?${profile}` });
    let completed: Promise<unknown> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      status(
        await population.request(
          'editor',
          'POST',
          `/v1/subjects/${hidden.id}:hide`,
          { reason: 'Verify a concurrent catalogue acknowledgement' },
          discoveryKey(),
        ),
        200,
      );
      await native.indexing('running');
      await Promise.race([
        winner.reached,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('The receiver did not reach its physical winner')), 60_000);
        }),
      ]);
      const before = await receiverState(hidden.id);
      expect(before).toMatchObject({
        behind: true,
        pending: false,
        visible: true,
        confirmed: false,
        receipts: original.receipts,
        acknowledged: original.acknowledged,
      });
      const pending = observeComposedWarmup(() =>
        population.request('anonymous', 'POST', '/v1/subjects:search', {
          text,
          filter: { statement: { property: 'schema:keywords', in: [harem.id] } },
          sort: 'name',
          limit: 2,
        }),
      );
      completed = pending.catch(() => {});
      await Promise.race([
        foreground.reached,
        pending.then(({ value, stages }) => {
          assert.fail(
            `Terminal search returned ${value.status} before the barrier: ${JSON.stringify(captureSummary(stages))}`,
          );
        }),
      ]);
      winner.release();
      const until = performance.now() + DEFAULT_REQUEST_DEADLINE_MS;
      let closed = await receiverState(hidden.id);
      while (!closed.confirmed && performance.now() < until) {
        await Bun.sleep(10);
        closed = await receiverState(hidden.id);
      }
      expect(closed).toMatchObject({
        job: original.job,
        bootstrap: original.bootstrap,
        generation: before.generation,
        acknowledged: before.applied,
        receipts: original.receipts + 1,
        confirmed: true,
        behind: false,
        pending: false,
      });
      foreground.release();
      const { value, stages } = await pending;
      expect(stages.map(({ stage }) => stage)).toEqual(['terminal']);
      expect(searchPage(value, 2)).toEqual({ ids: [kept.id], next: null });
    } finally {
      clearTimeout(timeout);
      winner.release();
      foreground.release();
      await completed;
      await native.indexing('running');
    }
  }, 120_000);

  test('catalogue withdrawal backlog drains thirteen homes on the original publication within 60 seconds', async () => {
    // Thirteen homes exceed the old one-per-five-second discovery budget.
    const count = 13;
    const native = fixture.search!;
    await grantModeration();
    const homes = new Map<number, CreatedSubject>();
    for (let attempt = 0; homes.size < count && attempt < count * 2; attempt++) {
      const book = await fixture.createSubject('schema:Book', marker('Withdrawalbacklog'));
      homes.set(partitionOf(routeOf(book.id)!), book);
    }
    expect(homes.size).toBe(count);
    const books = [...homes.values()];
    await fixture.catchUp(books);
    const readyBy = performance.now() + 60_000;
    while ((await native.freshness()).behind !== 0) {
      assert(performance.now() < readyBy, 'The original Subject writer did not catch up before the burst');
      await Bun.sleep(100);
    }
    const original = await receiverState(books[0]!.id);
    const { job, bootstrap, receipts } = original;
    const previous = new Map<string, typeof original>();
    for (const { id } of books) {
      const before = await receiverState(id);
      expect(before).toMatchObject({
        job,
        bootstrap,
        receipts,
        tracked: true,
        pinned: true,
        subscription_protocol: 0,
        ack_protocol: 0,
        pending: false,
        behind: false,
        latest: true,
      });
      expect(before.acknowledged).toBe(before.applied);
      previous.set(id, before);
    }

    let resumed: number;
    await native.indexing('paused');
    try {
      for (const { id } of books) {
        status(
          await population.request(
            'editor',
            'POST',
            `/v1/subjects/${id}:hide`,
            { reason: 'Withdraw Book' },
            discoveryKey(),
          ),
          200,
        );
      }
      for (const [id, before] of previous) {
        const paused = await receiverState(id);
        expect(paused).toMatchObject({ job, bootstrap, receipts, exact: true, confirmed: false });
        expect(paused.acknowledged).toBe(before.acknowledged);
        expect(paused.visible).not.toBe(true);
      }
    } finally {
      resumed = performance.now();
      await native.indexing('running');
    }

    const expected = receipts + count;
    for (;;) {
      const progress = await receiverState(books[0]!.id);
      expect(progress.job).toBe(job);
      expect(progress.bootstrap).toBe(bootstrap);
      if (progress.receipts >= expected) break;
      assert(
        performance.now() - resumed < 60_000,
        `Only ${progress.receipts - receipts} of ${count} withdrawals settled`,
      );
      await Bun.sleep(100);
    }
    for (const [id, before] of previous) {
      const after = await receiverState(id);
      expect(after).toMatchObject({
        job,
        bootstrap,
        receipts: expected,
        tracked: true,
        pinned: true,
        pending: false,
        behind: false,
        latest: true,
        exact: true,
        visible: true,
        confirmed: true,
      });
      expect(BigInt(after.generation) > BigInt(before.generation)).toBe(true);
      expect(BigInt(after.acknowledged)).toBe(BigInt(before.acknowledged) + 1n);
      expect(after.applied).toBe(after.acknowledged);
    }
    const elapsedMs = performance.now() - resumed;
    console.info('Catalogue withdrawal backlog', JSON.stringify({ homes: count, elapsedMs: Math.round(elapsedMs) }));
    expect(elapsedMs).toBeLessThanOrEqual(60_000);
  }, 180_000);
}

let supported: Promise<string> | undefined;
async function supportOriginalWithoutState() {
  const { subjects } = await catalogueInputForRead();
  const response = status(
    await population.request(
      'alice',
      'POST',
      '/v1/libraryLabels',
      { name: marker('Freshnesssupport') },
      discoveryKey(),
    ),
    201,
  );
  const label = response.body.label as { id: string };
  assert(typeof label.id === 'string');
  for (const subject of subjects) {
    status(
      await population.request(
        'alice',
        'POST',
        `/v1/libraryLabels/${label.id}:assign`,
        { subjectId: subject.id },
        discoveryKey(),
      ),
      200,
    );
    status(await population.request('alice', 'GET', `/v1/libraryEntries/${subject.id}`), 404);
  }
  return everything();
}
for (let jobIndex = 0; jobIndex < 4; jobIndex++) {
  const title = [
    'word count over one million',
    'light-novel form and harem',
    'combined words form and harem',
    'vegetarian cooking within thirty minutes',
  ][jobIndex]!;
  test(`OWN Everything freshness consumer without state: ${title} uses actual label support and hides it from Bob`, async () => {
    const id = await (supported ??= supportOriginalWithoutState());
    const { jobs, subjects } = await catalogueInputForRead();
    const job = jobs[jobIndex]!;
    for (const subject of subjects)
      status(await population.request('alice', 'GET', `/v1/libraryEntries/${subject.id}`), 404);
    await exactCollectionPages(id, job.filter, job.ids, 'alice');
    for (const persona of ['anonymous', 'bob', 'outsider'] as const) {
      const denied = status(
        await population.request(
          persona,
          'GET',
          `/v1/collections/${id}/members?filter=${encodeURIComponent(JSON.stringify(job.filter))}`,
        ),
        404,
      );
      for (const key of ['members', 'next', 'count', 'total']) expect(denied.body).not.toHaveProperty(key);
    }
  }, 120_000);
}

for (let jobIndex = 0; jobIndex < 4; jobIndex++) {
  const title = [
    'word count over one million',
    'light-novel form and harem',
    'combined words form and harem',
    'vegetarian cooking within thirty minutes',
  ][jobIndex]!;
  test(`OWN accepted-state freshness consumer: ${title} reflects the commit or prepares on the very next read`, async () => {
    const { jobs, subjects } = await catalogueInputForRead();
    const job = jobs[jobIndex]!;
    const { profile } = population.profile(job.type);
    const set = profile.entryStateSet;
    assert(set);
    const active = set.states.find(({ role }) => role === 'active');
    const completed = set.states.find(({ role }) => role === 'completed');
    assert(active && completed);
    for (const subject of subjects.filter(({ id }) => job.ids.includes(id))) {
      const prior = await population.request('alice', 'GET', `/v1/libraryEntries/${subject.id}`);
      expect([200, 404]).toContain(prior.status);
      const revision = prior.status === 200 ? (prior.body.libraryEntry as EntryHandle).revision : undefined;
      status(
        await population.request(
          'alice',
          'PUT',
          `/v1/libraryEntries/${subject.id}`,
          { state: active.id, ...(revision ? { revision } : {}) },
          discoveryKey(),
        ),
        prior.status === 200 ? 200 : 201,
      );
    }
    const list = status(
      await population.request(
        'alice',
        'GET',
        `/v1/collections?${new URLSearchParams({ curatorAccountId: fixture.personas.alice.accountId, limit: '100' })}`,
      ),
      200,
    );
    expect(list.body.next).toBeNull();
    assert(Array.isArray(list.body.collections));
    const views = (list.body.collections as CollectionView[]).filter(
      (row): row is DynamicCollectionView =>
        row.membershipKind === 'dynamic' &&
        row.builtin?.kind === 'state' &&
        row.builtin.profileId === profile.id &&
        row.builtin.stateSetId === set.id &&
        row.builtin.stateId === active.id,
    );
    expect(views).toHaveLength(1);
    const id = views[0]!.id;
    await exactCollectionPages(id, job.filter, job.ids, 'alice');
    const changed = job.ids[0]!;
    const prior = status(await population.request('alice', 'GET', `/v1/libraryEntries/${changed}`), 200);
    await fixture.search!.indexing('paused');
    try {
      status(
        await population.request(
          'alice',
          'PUT',
          `/v1/libraryEntries/${changed}`,
          { state: completed.id, revision: (prior.body.libraryEntry as EntryHandle).revision },
          discoveryKey(),
        ),
        200,
      );
      await exactCollectionPages(
        id,
        job.filter,
        job.ids.filter((value) => value !== changed),
        'alice',
      );
      status(await population.request('bob', 'GET', `/v1/collections/${id}/members`), 404);
    } finally {
      await fixture.search!.indexing('running');
    }
  }, 120_000);
}

let zoneSetup: Promise<void> | undefined;
function enableZoneSources() {
  return (zoneSetup ??= fixture
    .grant('editor', ['zone:create'], GLOBAL_CONTEXT)
    .then(() => fixture.setup.openFeatures(['zone_sources'])));
}

function originalListDocument(filter: FilterDocument, type: string): CompositionDocument {
  return {
    root: { props: {} },
    content: [
      {
        type: 'TypeList',
        props: {
          id: 'original-outcome',
          title: { en: 'Original discovery outcome' },
          types: [type],
          filter,
          sort: 'name',
          limit: 2,
        },
      },
    ],
  };
}

for (let jobIndex = 0; jobIndex < 4; jobIndex++) {
  const title = [
    'word count over one million',
    'light-novel form and harem',
    'combined words form and harem',
    'vegetarian cooking within thirty minutes',
  ][jobIndex]!;
  test(`public mounted Zone freshness consumer: ${title} unions overlapping actual sources without duplicates`, async () => {
    const { jobs } = await catalogueInputForRead();
    const curated = await publicCuratedSource();
    const job = jobs[jobIndex]!;
    const current = status(await population.request('alice', 'GET', `/v1/collections/${curated.source.id}`), 200);
    expect((current.body.collection as CollectionView).revision).toBeGreaterThan(curated.source.revision);
    const memberSource = { kind: 'collection', id: curated.source.id } as const;
    const document = originalListDocument(job.filter, job.type);
    const configuration: ZoneConfiguration = { ...structuredClone(bookZone), primaryLanguage: 'en' };
    expect(configuration.scope).toContain('book/all');
    configuration.pages = [{ id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document }];
    await enableZoneSources();
    const created = status(
      await population.request(
        'editor',
        'POST',
        '/v1/zones',
        { configuration, mounts: [memberSource.id], visibility: 'private' },
        discoveryKey(),
      ),
      201,
    );
    const zone = created.body.zone as { id: string; revision: string };
    const published = status(
      await population.request(
        'editor',
        'POST',
        `/v1/zones/${zone.id}:publish`,
        { visibility: 'public' },
        { ...discoveryKey(), 'if-match': `"${zone.revision}"` },
      ),
      200,
    );
    const revision = (published.body.zone as { revision: string }).revision;
    const ids: string[] = [];
    const cursors = new Set<string>();
    const deadline = performance.now() + 60_000;
    let cursor: string | undefined;
    for (;;) {
      assert(performance.now() < deadline, 'Fixed finite original mounted Zone remained unfinished');
      const answer = await population.request(
        'anonymous',
        'POST',
        `/v1/zones/${zone.id}:readPage${cursor ? `?${new URLSearchParams({ cursor })}` : ''}`,
        { target: { route: '' }, languages: ['en'] },
      );
      expect(answer.headers.get('cache-control')).toBe('private, no-store');
      if (answer.status === 202) {
        expect(Compile(ZonePageReadProgressSchema()).Check(answer.body), JSON.stringify(answer.body)).toBe(true);
        const next = answer.body.next as string;
        expect(cursors.has(next)).toBe(false);
        cursors.add(next);
        cursor = next;
        continue;
      }
      status(answer, 200);
      expect(Compile(ZonePageResponseSchema()).Check(answer.body), JSON.stringify(answer.body)).toBe(true);
      expect(answer.body.document).toEqual(document);
      expect(answer.body.zone).toMatchObject({ id: zone.id, revision });
      expect(JSON.stringify(answer.body)).not.toContain('Second occurrence with a distinct note');
      const key = planReads(platformRegistry, document, { subject: null }).nodes['original-outcome'];
      assert(key);
      const result = (answer.body.reads as Record<string, { status: number; body: Record<string, unknown> }>)[key];
      assert(result);
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      noCounts(result.body);
      assert(Array.isArray(result.body.subjects));
      ids.push(...result.body.subjects.map((row: { id: string }) => row.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(job.byName.slice(0, ids.length));
      expect(ids.length).toBeLessThanOrEqual(job.byName.length);
      assert(result.body.next === null || typeof result.body.next === 'string');
      if (result.body.next === null) {
        expect(ids).toEqual(job.byName);
        break;
      }
      expect(result.body.subjects).toHaveLength(2);
      const next = result.body.next;
      expect(cursors.has(next)).toBe(false);
      cursors.add(next);
      cursor = next;
    }
    // The Zone grants no new rights to its source; source owner discovery remains independent.
    status(await population.request('anonymous', 'GET', `/v1/collections/${memberSource.id}`), 200);
  }, 120_000);

  test(`configured TypeList freshness consumer: ${title} uses native aggregate continuation and exact released facts`, async () => {
    const { jobs, subjects, recipes } = await catalogueInputForRead();
    const job = jobs[jobIndex]!;
    const document = originalListDocument(job.filter, job.type);
    await grantPresentation();
    const published = status(
      await population.request(
        'steward',
        'POST',
        '/v1/presentation/profiles',
        { profile: { format: PROFILE_FORMAT, generic: document, bases: [], types: [], routes: [] } },
        discoveryKey(),
      ),
      201,
    );
    const current = status(await population.request('anonymous', 'GET', '/v1/presentation/active'), 200);
    status(
      await population.request(
        'steward',
        'POST',
        `/v1/presentation/profiles/${published.body.digest}:activate`,
        { expected_head: current.body.head },
        discoveryKey(),
      ),
      200,
    );
    const ids: string[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const continuation = cursor ? { node: 'original-outcome', cursor } : undefined;
      const response = status(
        await population.request('anonymous', 'POST', '/v1/pages:read', {
          target: { route: '/original-outcome' },
          ...(continuation ? { continuation } : {}),
        }),
        200,
      );
      expect(response.body.profile).toBe(published.body.digest);
      expect(response.body.document).toEqual(document);
      const plan = planReads(platformRegistry, document, { subject: null, ...(continuation ? { continuation } : {}) });
      const key = plan.nodes['original-outcome'];
      assert(key);
      const reads = response.body.reads as Record<string, { status: number; body: Record<string, unknown> }>;
      expect(Object.keys(reads)).toEqual([key]);
      const result = reads[key]!;
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      noCounts(result.body);
      assert(Array.isArray(result.body.subjects));
      assert(result.body.next === null || typeof result.body.next === 'string');
      expect(result.body.subjects.length).toBeLessThanOrEqual(2);
      if (result.body.next !== null) expect(result.body.subjects).toHaveLength(2);
      ids.push(...result.body.subjects.map((row: { id: string }) => row.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(job.byName.slice(0, ids.length));
      expect(ids.length).toBeLessThanOrEqual(job.byName.length);
      cursor = (result.body.next as string | null) ?? undefined;
      if (cursor) {
        expect(seen.has(cursor)).toBe(false);
        seen.add(cursor);
      }
    } while (cursor);
    expect(ids).toEqual(job.byName);
    for (const subject of subjects.filter(({ id }) => job.ids.includes(id))) {
      const disclosed = status(await fixture.read(subject), 200).body.subject as Subject;
      expect(disclosed).toMatchObject({ id: subject.id, type: job.type, release: subject.release });
      const values = (property: string) => disclosed.statements[property]?.map(({ value }) => value.content);
      if (job.type === 'schema:Book') {
        if (jobIndex === 0 || jobIndex === 2)
          expect(values(fixture.meaning.words)).toEqual([{ amount: '+1200001', unit: '1' }]);
        if (jobIndex === 1 || jobIndex === 2) {
          const classification = await fixture.classification();
          expect(values(fixture.meaning.form)).toContain(classification.lightNovel.id);
          expect(values('schema:keywords')).toContain(classification.harem.id);
        }
      } else {
        expect(values(fixture.meaning.diet)).toContain((await fixture.diet()).vegetarian.id);
        const minutes =
          subject.id === recipes.subjects['R-quick'].id ? 25 : subject.id === recipes.subjects['R-edge'].id ? 30 : 20;
        expect(values(fixture.meaning.time)).toEqual([{ amount: `+${minutes}`, unit: fixture.meaning.minuteStorage }]);
        expect(values('schema:recipeIngredient')).toEqual([
          { language: 'en', text: 'Controlled authored ingredients; no diet inference.' },
        ]);
        const instructions = values('schema:recipeInstructions');
        assert(instructions?.length === 1);
        const reference = instructions[0];
        assert(reference && typeof reference === 'object' && !Array.isArray(reference));
        assert(typeof reference.document === 'string');
        const document = status(
          await population.request('anonymous', 'GET', `/v1/documents/${reference.document}`),
          200,
        );
        expect(document.body.document).toMatchObject({
          subjectId: subject.id,
          availability: 'available',
          language: 'en',
          licence: 'CC-BY-4.0',
          body: fromPlainText('Simmer the controlled test ingredients, then serve.'),
        });
      }
    }
  }, 120_000);
}

for (const owner of ['imported Source tuple', 'native statement consent'] as const) {
  test(`${owner}: actual positive negative ordering and retained executions lose disclosure immediately and recover only after native FOREIGN repair`, async () => {
    const native = fixture.search!;
    const imported = owner === 'imported Source tuple' ? await fixture.importedHarem() : undefined;
    const consent = owner === 'native statement consent' ? await fixture.statementConsent() : undefined;
    if (consent) status(await consent.disclose(), 200);
    const subject = imported?.subject ?? consent!.subject;
    const positive: FilterDocument = imported
      ? { statement: { property: 'schema:keywords', in: [imported.sourceConcept] } }
      : { statement: { property: 'rezics:penNameOf', in: [consent!.target] } };
    const dependency = imported?.dependency ?? consent!.dependency;
    expect(dependency.kind).toBe(imported ? 'sourceTuple' : 'consent');
    if (imported) {
      expect(imported.bulk.length).toBeGreaterThan(0);
      expect(imported.current.next).toBeNull();
      expect(imported.current.adoption?.mode).toBe('replace');
      expect(imported.current.candidates.some((candidate) => candidate.id === imported.candidate)).toBe(true);
    }
    const deadline = performance.now() + 60_000;
    for (;;) {
      const response = await population.request('anonymous', 'POST', '/v1/subjects:search', {
        filter: positive,
        sort: 'id',
        limit: 2,
      });
      if (response.status === 200) {
        const page = searchPage(response, 2);
        if (page.ids.includes(subject)) {
          expect(page.next).toBeNull();
          break;
        }
      } else readiness(response);
      assert(performance.now() < deadline, `${owner} required native positive never became searchable`);
      await Bun.sleep(25);
    }
    const requests: ReleasedNativeBoundRequest[] = [];
    const executions: {
      request: ReleasedNativeBoundRequest;
      query: Extract<Awaited<ReturnType<PublicFilterConsumerOperations['query']>>, { status: 'queried' }>;
    }[] = [];
    const context = () => ({ deadline: deadlineFor(DEFAULT_REQUEST_DEADLINE_MS) });
    await native.indexing('paused');
    try {
      for (const [filter, sort] of [
        [positive, 'id'],
        [{ not: positive }, 'id'],
        [positive, 'name'],
      ] as const) {
        const bound = await native.bindRequest(
          { plan: { filterDocument: filter, text: undefined, sort, size: 2, pageSize: 2 }, snapshot: 'pit' },
          context(),
        );
        requests.push(bound);
        expect(bound.capture.status).toBe('captured');
        assert(bound.capture.status === 'captured');
        const query = await bound.operations.query(bound.capture.queried, context());
        expect(query.status).toBe('queried');
        assert(query.status === 'queried');
        if (filter === positive) expect(query.result.hits.map(({ id }) => id)).toEqual([subject]);
        else expect(query.result.hits.map(({ id }) => id)).not.toContain(subject);
        const start = await bound.operations.readStatus(
          { queried: query.queried, execution: query.execution },
          context(),
        );
        expect(start.status).toBe('observed');
        assert(start.status === 'observed');
        expect(start.pending).toEqual([]);
        expect(start.changed).toEqual([]);
        expect(start.blocking).toEqual([]);
        executions.push({ request: bound, query });
      }
      status(imported ? await imported.takedown() : await consent!.retract(), 200);
      const reductions = [];
      for (const { request, query } of executions) {
        const reduced = await request.operations.readStatus(
          { queried: query.queried, execution: query.execution },
          context(),
        );
        expect(reduced.status).toBe('observed');
        assert(reduced.status === 'observed');
        expect(reduced.pending.length).toBeGreaterThan(0);
        expect(reduced.blocking.length).toBeGreaterThan(0);
        reductions.push(reduced.pending);
      }
      for (const persona of ['anonymous', 'editor'] as const)
        for (const [filter, sort] of [
          [positive, 'id'],
          [{ not: positive }, 'id'],
          [positive, 'name'],
        ] as const)
          readiness(await population.request(persona, 'POST', '/v1/subjects:search', { filter, sort, limit: 2 }));
      // The real owner returns these repair locators. No caller ACK, Source tuple or safety cut is invented.
      for (const { request } of executions) {
        assert(request.capture.status === 'captured');
        for (;;) {
          assert(performance.now() < deadline, `${owner} finite native repair never settled`);
          const repaired = await request.operations.repairStep(request.capture.repair, context());
          expect(['progress', 'settled']).toContain(repaired.status);
          assert(repaired.status === 'progress' || repaired.status === 'settled');
          expect(repaired.job).toEqual(request.capture.repair);
          preparationCost(repaired.cost);
          if (repaired.status === 'settled') break;
        }
      }
      // Repair must not erase a retained execution's start-to-final privacy change.
      for (let index = 0; index < executions.length; index++) {
        const { request, query } = executions[index]!;
        const old = await request.operations.readStatus(
          { queried: query.queried, execution: query.execution },
          context(),
        );
        expect(old.status).toBe('observed');
        assert(old.status === 'observed');
        for (const head of reductions[index]!) expect(old.changed).toContainEqual(head);
        expect(old.blocking.length).toBeGreaterThan(0);
      }
    } finally {
      for (const request of requests) {
        try {
          if (request.capture.status === 'captured')
            await request.operations.closeObservation(request.capture.queried, context());
        } finally {
          await request.operations.close();
        }
      }
      await native.indexing('running');
    }
    const recovered = searchPage(
      await population.request('anonymous', 'POST', '/v1/subjects:search', { filter: positive, sort: 'id', limit: 2 }),
      2,
    );
    expect(recovered).toEqual({ ids: [], next: null });
    const fresh = await native.bindRequest(
      { plan: { filterDocument: positive, text: undefined, sort: 'id', size: 2, pageSize: 2 }, snapshot: 'pit' },
      context(),
    );
    try {
      expect(fresh.capture.status).toBe('captured');
      assert(fresh.capture.status === 'captured');
      const current = await fresh.operations.query(fresh.capture.queried, context());
      expect(current.status).toBe('queried');
      assert(current.status === 'queried');
      expect(current.result.hits).toEqual([]);
      expect(current.window.exhausted).toBe(true);
      const observed = await fresh.operations.readStatus(
        { queried: current.queried, execution: current.execution },
        context(),
      );
      expect(observed.status).toBe('observed');
      assert(observed.status === 'observed');
      expect(observed.pending).toEqual([]);
      expect(observed.changed).toEqual([]);
      expect(observed.blocking).toEqual([]);
      await fresh.operations.closeObservation(current.queried, context());
    } finally {
      await fresh.operations.close();
    }
  }, 180_000);
}
