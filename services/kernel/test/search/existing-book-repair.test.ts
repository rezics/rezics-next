import { test, expect } from 'bun:test';
import type { Pool } from 'pg';
import { createPool } from '../../src/database/pool.ts';
import { createKernelCreditSearchSource } from '../../src/composition/runtime-defaults.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { withScheduledRelay } from '../../src/events/scheduled-checkpoints.ts';
import { createSubjectIndexer } from '../../src/search/indexer.ts';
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
  reopenOriginalBooks,
  type BookReopen,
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
        if (family === 'pit') {
          // A newer home cut can retain a verified older Discovery winner.
          // Replay catches up exactly to that cut before settlement reopens it.
          const db = await pool.connect();
          try {
            await db.query('BEGIN');
            const head = await db.query(
              'UPDATE core.partition SET position=position+1 WHERE partition_no=$1 RETURNING position::text',
              [source.partition],
            );
            const later = { ...source, position: BigInt(head.rows[0].position) };
            const check = (compared: ComparedBook) =>
              reopenOriginalBook(db, search, q, later, physical, compared, () => {
                throw new Error('replacement required');
              });
            expect(later.position).toBeGreaterThan(proof.version);
            expect(await check(proof)).toBeTrue();
            expect(await check({ ...proof, custody: 'changed' })).toBeFalse();
            const advanced = await db.query(
              `UPDATE search.discovery_copy SET position=$1,book_write_attempt=gen_random_uuid()
                WHERE route=$2 AND source_id=$3 AND generation=1 AND kind='schema:Book' AND settled
                  AND prefix || 'discovery-g1'=$4 AND position=$5`,
              [
                String(later.position),
                routeOf(source.subject),
                source.subject,
                q.consumer.physicalTarget,
                String(proof.version),
              ],
            );
            expect(advanced.rowCount).toBe(1);
            await expect(check(proof)).rejects.toThrow('replacement required');
          } finally {
            await db.query('ROLLBACK');
            db.release();
          }
        }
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
  const creditSearch = createKernelCreditSearchSource(f.db.pool, f.config.routeKey);
  let runtime = createDefaultPublicFilterRuntime({ ...f.config, search, prefix, creditSearch });
  let recoveryPool: Pool | undefined;
  const context = () => ({ deadline: Date.now() + PUBLIC_PREPARATION_BUDGET_MS });
  try {
    const tag = await f.create('skos:Concept');
    const book = await f.create('schema:Book', {
      'schema:keywords': [statement('schema:keywords', tag)],
      'schema:wordCount': [statement('schema:wordCount', { amount: '+100000', unit: '1' })],
    });
    // A scalar replacement must not mask skipped or unverified neighbours.
    // Keep four positioned originals and one scheduled reservation in the same execution.
    const neighbours: string[] = [];
    for (let i = 0; i < 4; i++)
      neighbours.push(
        await f.create('schema:Book', {
          'schema:keywords': [statement('schema:keywords', tag)],
          'schema:wordCount': [statement('schema:wordCount', { amount: '+' + String(100001 + i), unit: '1' })],
        }),
      );
    const occupied = new Set(
      (
        await f.db.pool.query<{ partition_no: number }>('SELECT partition_no FROM core.partition WHERE position>0')
      ).rows.map(({ partition_no }) => partition_no),
    );
    let key = crypto.randomUUID();
    for (
      let remaining = 512;
      occupied.has(partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, key).route));
      remaining--
    ) {
      if (!remaining) throw new Error('No fresh original home');
      key = crypto.randomUUID();
    }
    const reserved = await f.create(
      'schema:Book',
      {
        'schema:keywords': [statement('schema:keywords', tag)],
        'schema:wordCount': [statement('schema:wordCount', { amount: '+100005', unit: '1' })],
      },
      key,
    );
    const reservedHome = partitionOf(routeOf(reserved)!);
    const home = partitionOf(routeOf(book)!);
    await createSubjectIndex(search, prefix, 1);
    const options = {
      pool: f.db.pool,
      search,
      index: target,
      consumer: subjectConsumer(prefix, 1),
      source: createRatedSubjectSource(f.db.pool, f.config.routeKey, creditSearch).source,
      listing: subjectListingSource(f.db.pool),
    };
    const writer = createSearchWriterGuard(options);
    for (const subject of [tag, book, ...neighbours]) await writer.write(partitionOf(routeOf(subject)!), [subject], 0n);
    const relay = createSubjectIndexer({
      ...options,
      writer: createSearchWriterGuard({ ...options, recoverRelayEnrollment: true }),
    });
    expect((await withScheduledRelay(f.db.pool, () => relay.run(reservedHome))).status).toBe('read');
    const positioned = await f.db.pool.query(
      `SELECT count(*) FILTER(WHERE reservation_origin IS NULL AND NOT visible_as_observation AND settled_position>source_position)::integer AS positioned,
         count(*) FILTER(WHERE reservation_origin IS NOT NULL AND original_id=$3 AND reservation_position=1
           AND writer_position=1 AND source_position=1 AND settled_position=writer_position AND visible_as_observation)::integer AS reserved
       FROM search.identity_writer WHERE physical_target=$1 AND original_id=ANY($2::uuid[]) AND dispatch_state='settled'`,
      [target, [...neighbours, reserved], reserved],
    );
    expect(positioned.rows).toEqual([{ positioned: neighbours.length, reserved: 1 }]);
    neighbours.push(reserved);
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
        const row = observed.find(({ intent }) => {
          const page = decode<RetainedRepairPage>(intent);
          return page.comparedBook && page.repairs[0]!.source.subject === book;
        });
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
      if (result.status !== 'activated') {
        // Lose the worker after Source completion. A replacement pool has never served a query.
        if (
          !recoveryPool &&
          intermediate &&
          next === 'activate' &&
          result.status === 'preparing' &&
          !result.sourceAdvanced
        ) {
          const held = await f.db.pool.query(
            "SELECT 1 FROM search.generation_publication WHERE partition_no=0 AND job=$1 AND phase='fencing' AND fence IS NOT NULL",
            [job.job],
          );
          if (held.rowCount) {
            await runtime.close();
            recoveryPool = createPool(f.db.url);
            runtime = createDefaultPublicFilterRuntime({
              ...f.config,
              pool: recoveryPool,
              search,
              prefix,
              creditSearch: createKernelCreditSearchSource(recoveryPool, f.config.routeKey),
            });
          }
        } else if (recoveryPool && result.status === 'unready') {
          expect(result.reason).not.toBe('source_pending');
        }
        continue;
      }
      if (!original) throw new Error('No eligible original comparison');
      expect(intermediate).toBeTrue();
      expect(recoveryPool).toBeDefined();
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
      // Independent verification shares a committed subject fold, never the
      // superseded evidence. Different transactions cannot have the same xmin.
      const groups = await f.db.pool.query<{ n: number }>(
        `SELECT count(*)::integer AS n FROM search.public_filter_repair_subject
         WHERE partition_no=0 AND execution=$1 AND subject=ANY($2::uuid[]) AND item=0
         GROUP BY xmin::text`,
        [job.job, neighbours],
      );
      expect(groups.rows.reduce((n, row) => n + row.n, 0)).toBe(neighbours.length);
      expect(groups.rows.some(({ n }) => n > 1)).toBeTrue();
      const distinct: BookReopen[] = observed.flatMap(({ intent, item, receipt }) => {
        const page = decode<RetainedRepairPage>(intent);
        const source = page.repairs[0]?.source;
        return item === 0 && page.comparedBook && source && neighbours.includes(source.subject)
          ? [{ source, proof: decode<ComparedBook>(receipt) }]
          : [];
      });
      expect(distinct).toHaveLength(neighbours.length);
      const q = decode<PublicFilterQueriedObservation>(original.queried);
      const physical = await readPublicFilterRepairPhysicalTarget(f.db.pool, search, target);
      let lookups = 0;
      const transport = {
        ...search,
        request: (async (...args: Parameters<typeof search.request>) => {
          lookups++;
          const response = await search.request<{ hits: { hits: unknown[] } }>(...args);
          response.body.hits.hits.reverse();
          return response;
        }) as typeof search.request,
      };
      const reopen = (inputs: BookReopen[]) => reopenOriginalBooks(f.db.pool, transport, q, physical, inputs);
      expect(await reopen(distinct)).toBeTrue();
      expect(lookups).toBe(1);
      const last = distinct.at(-1)!;
      expect(
        await reopen([...distinct.slice(0, -1), { ...last, proof: { ...last.proof, body: 'changed' } }]),
      ).toBeFalse();
      expect(await reopen([last, last])).toBeFalse();
      // Change one reservation input at a time in a rolled-back transaction.
      // The real visible receipt, writer transaction and all physical hits are unchanged.
      const db = await f.db.admin.connect();
      try {
        for (const assignment of [
          'visible_as_observation=false',
          'reservation_origin=gen_random_uuid()',
          'reservation_revision=pg_current_xact_id()',
          "reserved_at=reserved_at+interval '1 microsecond'",
          'reservation_origin=NULL,reservation_position=NULL,reservation_revision=NULL,reserved_at=NULL',
        ]) {
          await db.query('BEGIN');
          try {
            const updated = await db.query(
              `UPDATE search.identity_writer SET ${assignment}
                WHERE (partition_no,physical_target,original_id)=($1,$2,$3) AND reservation_origin IS NOT NULL`,
              [reservedHome, target, reserved],
            );
            expect(updated.rowCount).toBe(1);
            expect(await reopenOriginalBooks(db, transport, q, physical, distinct)).toBeFalse();
          } finally {
            await db.query('ROLLBACK');
          }
        }
      } finally {
        db.release();
      }
      expect(await reopen(distinct)).toBeTrue();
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
        await recoveryPool?.end();
        await search.request('DELETE', '/' + target);
      } finally {
        await f.close();
      }
    }
  }
}, 420_000);
