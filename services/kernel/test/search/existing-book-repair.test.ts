import { test, expect } from 'bun:test';
import type { Pool } from 'pg';
import { createPool } from '../../src/database/pool.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import {
  bookComparisonDigest,
  originalBookPage,
  reopenOriginalBook,
  type ComparedBook,
} from '../../src/search/existing-book-repair.ts';
import { readPublicFilterRepairPhysicalTarget } from '../../src/search/writer-guard.ts';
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
