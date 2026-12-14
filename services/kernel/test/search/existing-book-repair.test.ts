import { test, expect } from 'bun:test';
import type { Pool } from 'pg';
import { createPool } from '../../src/database/pool.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { createSubjectIndex, subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import { subjectListingSource } from '../../src/library/listing-counts.ts';
import { createDefaultPublicFilterRuntime } from '../../src/search/public-runtime.ts';
import { PUBLIC_PREPARATION_BUDGET_MS } from '../../src/search/public-preparation-store.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createPublicFilterSourceBinding } from '../../src/semantic/public-filter-source-binding.ts';
import { fixture as nativeFixture, statement } from '../semantic/support/public-filter-source.ts';
import {
  bookComparisonDigest,
  originalBookPage,
  reopenOriginalBook,
  type ComparedBook,
} from '../../src/search/existing-book-repair.ts';
import {
  createSearchWriterGuard,
  readPublicFilterRepairPhysicalTarget,
  type SearchRepairWriterReceipt,
} from '../../src/search/writer-guard.ts';
import { decode } from '../../src/search/public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from '../../src/search/public-filter-consumer-contract.ts';
import type { RetainedRepairPage } from '../../src/search/public-filter-custody-contract.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';

// Existing repair-settlement coverage starts with no installed writer and
// proves actual dispatch. Here the generation already contains both winners.
test('cold publication independently compares both physical Book copies before settling two complete locators', async () => {
  let pool!: Pool;
  const fixture = await createReleasedDiscoveryFixture({
    version: 1,
    search: 'native',
    kernelPool(url) {
      const next = createPool(url);
      pool ??= next;
      return next;
    },
  });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const tag = await fixture.createSubject('skos:Concept', 'Original edition');
    const statements = {
      'schema:keywords': [discoveryStatement('schema:keywords', tag.id)],
      'schema:wordCount': [discoveryStatement('schema:wordCount', { amount: '+100000', unit: '1' })],
    };
    const books = [];
    for (let i = 0; i < 4; i++)
      books.push(await fixture.createSubject('schema:Book', 'nativeoriginal' + i, statements));
    const until = Date.now() + 210_000;
    for (;;) {
      const { rowCount } = await fixture.inspect(`
        SELECT 1 FROM search.generation_publication WHERE family='subjects' AND phase='active'
        AND EXISTS (SELECT FROM search.discovery_book_view)`);
      if (rowCount) break;
      if (Date.now() >= until) throw new Error('Original Subject and Discovery publications did not settle');
      await Bun.sleep(1000);
    }
    const search = createOpenSearch(process.env.OPENSEARCH_URL!);
    const rows = await fixture.inspect<{
      queried: string;
      ordinal: number;
      execution: string;
      intent: string;
      receipt: string;
      item: number;
    }>(`SELECT o.queried,p.ordinal,p.execution,p.intent,e.item,e.receipt
       FROM search.public_filter_repair_page p JOIN search.public_filter_observation o USING (partition_no,observation)
       LEFT JOIN search.public_filter_repair_effect e ON
         (e.partition_no,e.observation,e.execution,e.page)=(p.partition_no,p.observation,p.execution,p.ordinal)
       WHERE p.has_repairs ORDER BY p.ordinal`);
    const installed = new Map<string, Set<string>>();
    for (const row of rows.rows) {
      const intent = decode<RetainedRepairPage>(row.intent);
      if (!intent.comparedBook) continue;
      expect(row.item).toBe(0);
      const q = decode<PublicFilterQueriedObservation>(row.queried);
      const proof = decode<ComparedBook>(row.receipt);
      const source = originalBookPage(intent, q)!;
      const family = q.snapshot.kind;
      expect(books.some((book) => book.id === source.subject)).toBeTrue();
      expect(intent.repairs).toHaveLength(2);
      expect(bookComparisonDigest(q, row.execution, row.ordinal, intent, proof)).toBe(intent.comparedBook);
      expect(bookComparisonDigest(q, row.execution, row.ordinal + 1, intent, proof)).not.toBe(intent.comparedBook);
      const reversed = { ...intent, repairs: [...intent.repairs].reverse() };
      expect(bookComparisonDigest(q, row.execution, row.ordinal, reversed, proof)).not.toBe(intent.comparedBook);
      expect(originalBookPage(reversed, q)).toBeUndefined();
      expect(originalBookPage({ ...intent, repairs: intent.repairs.slice(1) }, q)).toBeUndefined();
      const covered = installed.get(family) ?? new Set<string>();
      if (!covered.size) {
        const physical = await readPublicFilterRepairPhysicalTarget(pool, search, q.consumer.physicalTarget);
        const reopen = (next: ComparedBook) => reopenOriginalBook(pool, search, q, source, physical, next);
        expect(await reopen(proof)).toBeTrue();
        expect(await reopen({ ...proof, key: 'other' })).toBeFalse();
        expect(await reopen({ ...proof, body: 'changed' })).toBeFalse();
        expect(await reopen({ ...proof, version: proof.version + 1n })).toBeFalse();
        expect(await reopen({ ...proof, physical: { ...proof.physical, incarnation: 'other' } })).toBeFalse();
      }
      covered.add(source.subject);
      installed.set(family, covered);
    }
    expect(installed.get('prepared')?.size).toBeGreaterThan(0);
    expect(installed.get('pit')?.size).toBeGreaterThan(0);
    const hidden = [...installed.get('prepared')!].find((id) => installed.get('pit')!.has(id));
    if (!hidden) throw new Error('No common original remained in both physical generations');
    await fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
    await fixture.search!.indexing('paused');
    try {
      await fixture.renewCredential('editor', 60_000);
      const response = await fixture.request(
        'editor',
        'POST',
        '/v1/subjects/' + hidden + ':hide',
        { reason: 'Loss of an original Book' },
        discoveryKey(),
      );
      expect(response.status).toBe(200);
      for (const row of rows.rows) {
        const intent = decode<RetainedRepairPage>(row.intent);
        if (!intent.comparedBook || intent.repairs[0]!.source.subject !== hidden) continue;
        const q = decode<PublicFilterQueriedObservation>(row.queried);
        const proof = decode<ComparedBook>(row.receipt);
        const physical = await readPublicFilterRepairPhysicalTarget(pool, search, q.consumer.physicalTarget);
        expect(await reopenOriginalBook(pool, search, q, intent.repairs[0]!.source, physical, proof)).toBeFalse();
      }
    } finally {
      await fixture.search!.indexing('running');
    }
  } finally {
    await fixture.close();
  }
}, 300_000);

// An ordinary writer can publish a later external version after the
// comparison has committed. Every locator must then obtain a real receipt.
test('a superseding writer reopens every original obligation before the generation can activate', async () => {
  const f = await nativeFixture({ isolated: true, bookSearchFacets: true });
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `compared-renew-${crypto.randomUUID().slice(0, 8)}-`;
  const target = subjectIndexName(prefix, 1);
  const runtime = createDefaultPublicFilterRuntime({ ...f.config, search, prefix });
  const context = () => ({ deadline: Date.now() + PUBLIC_PREPARATION_BUDGET_MS });
  try {
    const tag = await f.create('skos:Concept');
    const book = await f.create('schema:Book', {
      'schema:keywords': [statement('schema:keywords', tag)],
      'schema:wordCount': [statement('schema:wordCount', { amount: '+100000', unit: '1' })],
    });
    const home = partitionOf(routeOf(book)!);
    await createSubjectIndex(search, prefix, 1);
    const writer = createSearchWriterGuard({
      pool: f.db.pool,
      search,
      index: target,
      consumer: subjectConsumer(prefix, 1),
      source: createRatedSubjectSource(f.db.pool, f.config.routeKey).source,
      listing: subjectListingSource(f.db.pool),
    });
    for (const subject of [tag, book]) await writer.write(partitionOf(routeOf(subject)!), [subject], 0n);
    const started = await runtime.preparePublication(1, context());
    if (started.status !== 'preparing') throw new Error(started.reason);
    const { job } = started;
    const receipts = async () =>
      (
        await f.db.pool.query<{
          page: number;
          item: number;
          receipt: string;
          intent: string;
          queried: string;
          bootstrap: string;
        }>(
          `SELECT e.page,e.item,e.receipt,p.intent,o.queried,j.bootstrap FROM search.generation_publication j
       JOIN search.public_filter_observation o USING(partition_no,observation)
       JOIN search.public_filter_repair_effect e USING(partition_no,observation,execution)
       JOIN search.public_filter_repair_page p ON
         (p.partition_no,p.observation,p.execution,p.ordinal)=(e.partition_no,e.observation,e.execution,e.page)
       WHERE (j.partition_no,j.job)=(0,$1) ORDER BY e.page,e.item`,
          [job.job],
        )
      ).rows;
    let original: Awaited<ReturnType<typeof receipts>>[number] | undefined;
    let next: 'step' | 'activate' = 'step';
    let intermediate = false;
    for (let turn = 0; turn < 900; turn++) {
      if (next === 'step') {
        const result = await runtime.publication.step(job, context(), { enrollSource: true });
        if (result.status === 'reconciled') next = 'activate';
        continue;
      }
      const result = await runtime.publication.activate(job, context());
      if (result.status === 'preparing' && result.next) next = result.next;
      const observed = await receipts();
      if (!original) {
        const row = observed.find(({ intent }) => decode<RetainedRepairPage>(intent).comparedBook);
        if (row) {
          expect(row.item).toBe(0);
          expect(decode<ComparedBook>(row.receipt).key).toBe(book);
          original = row;
          await writer.write(home, [book], 0n);
          expect((await subjectGenerations(search, prefix)).active).toBeNull();
        }
      } else {
        const current = observed.filter(({ page }) => page === original!.page);
        expect(current[0]).toEqual(original);
        if (current.length === 2 && !intermediate) {
          expect((await subjectGenerations(search, prefix)).active).toBeNull();
          intermediate = true;
        }
      }
      if (result.status !== 'activated') continue;
      if (!original) throw new Error('No eligible original comparison');
      expect(intermediate).toBeTrue();
      const current = observed.filter(({ page }) => page === original!.page);
      expect(current.map(({ item }) => item)).toEqual([0, 1, 2]);
      let prior = decode<ComparedBook>(original.receipt).version;
      for (const row of current.slice(1)) {
        const receipt = decode<SearchRepairWriterReceipt>(row.receipt);
        expect(receipt.subject).toBe(book);
        expect(receipt.enrollment.position).toBeGreaterThan(prior);
        expect(receipt.completion.position).toBeGreaterThan(receipt.enrollment.position);
        prior = receipt.completion.position;
      }
      expect((await subjectGenerations(search, prefix)).active).toBe(1);
      const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
      const request = {
        queried: decode<PublicFilterQueriedObservation>(original.queried),
        bootstrap: original.bootstrap,
        execution: job.job,
        predecessor: decode<RetainedRepairPage>(original.intent).predecessor,
      };
      // The independent Source proof cannot acknowledge the old projection
      // after an actual withdrawal, even with new native writer receipts.
      expect((await binding.readRepairStep(request, context())).status).toBe('verified');
      await f.post('/v1/subjects/' + book + ':hide', { reason: 'Revoke the original owner evidence' });
      await writer.write(home, [book], 0n);
      expect((await binding.readRepairStep(request, context())).status).not.toBe('verified');
      return;
    }
    throw new Error(
      `Publication stalled after ${(await receipts()).length} effects (comparison=${!!original}, partial=${intermediate})`,
    );
  } finally {
    try {
      await runtime.close();
    } finally {
      try {
        await search.request('DELETE', '/' + target);
      } finally {
        await f.close();
      }
    }
  }
}, 420_000);
