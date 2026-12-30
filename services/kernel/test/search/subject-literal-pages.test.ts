import { expect, spyOn, test } from 'bun:test';
import { Client, type Pool } from 'pg';
import { readSubjectIndexUuid, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { drainExpiredServingPits } from '../../src/search/public-filter-custody.ts';
import { bookCharacterFilter } from '@rezics/filter';
import { completeBookContinuationWindow, singlePageControls } from '../../src/search/book-page-controls.ts';
import delivery from '../../src/search/subject-literal-delivery.sql';
import seek from '../../src/search/public-filter-literal-read.sql';
import type { SearchRequest } from '../../src/search/service-contract.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { publishBookOriginals } from './support/book-composition.ts';

function catalogueReader(origin: string | URL, filter: unknown, text: NonNullable<SearchRequest['text']>) {
  return async (cursor?: string) => {
    const response = await fetch(new URL('/v1/subjects:search', origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, filter, languages: ['en'], descriptions: true, limit: 20, cursor }),
    });
    const body = (await response.json()) as { code?: string; next: string | null; subjects: { id: string }[] };
    return { status: response.status, body };
  };
}

type Read = ReturnType<typeof catalogueReader>;
async function firstPage(read: Read) {
  const until = Date.now() + 180_000;
  for (;;) {
    const result = await read();
    if (result.status === 200) return result;
    expect(result.status).toBe(503);
    expect(['index_not_ready', 'semantic_not_ready']).toContain(result.body.code);
    if (Date.now() >= until) throw new Error('Subject score preparation did not publish First');
    await Bun.sleep(250);
  }
}

async function exhaust(read: Read, expected: readonly string[], first?: Awaited<ReturnType<Read>>) {
  let current = first ?? (await firstPage(read));
  for (let offset = 0; ; offset += 20) {
    expect(current.status).toBe(200);
    expect(current.body.subjects.map(({ id }) => id)).toEqual(expected.slice(offset, offset + 20));
    if (offset + 20 >= expected.length) {
      expect(current.body.next).toBeNull();
      return;
    }
    if (!current.body.next) throw new Error('The sealed order ended early');
    current = await read(current.body.next);
  }
}

test('a late exact Book title wins one sealed 51-page order and old cursors cannot advance it', async () => {
  const deadline = Date.now() + 600_000;
  const { fixture, waitForPublication } = await publishBookOriginals(deadline, 60_000, {
    searchWorker: 'owned-child',
    writeRateOverrides: JSON.stringify({ 'new-account': { write: { maximum: 6000, seconds: 60 } } }),
  });
  try {
    await fixture.setup.openFeatures(['search']);
    await fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
    const search = fixture.search!;
    const origin = await search.startDefaultSearchServer(() => {});
    const count = (amount: string) => ({
      'rezics:characterCount': [discoveryStatement('rezics:characterCount', { amount, unit: '1' })],
    });
    const ties: string[] = [];
    for (let i = 0; i < 1000; i++) {
      await fixture.renewCredential('editor', 30_000);
      const book = await fixture.createSubject('schema:Book', 'Atlas 世界', count('+100000'));
      ties.push(book.id);
    }
    // Publish all lower-scoring titles before the final posting is even written.
    await waitForPublication(ties, deadline);
    await fixture.renewCredential('editor', 30_000);
    const exact = await fixture.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: '世界' }, statements: count('+1000000') },
      discoveryKey(),
    );
    expect(exact.status).toBe(201);
    const expected = [(exact.body.subject as { id: string }).id, ...ties.sort()];
    await waitForPublication(expected, deadline);

    const type = { type: { in: ['schema:Book'] } };
    const bandFilter = { and: [type, bookCharacterFilter(['100k-200k', '1m-plus'])] };
    const read = catalogueReader(origin, type, '世界');
    // Corrupt one received frontier without touching the worker's sealed build.
    // The failed attempt must leave exactly that delivery available for retry.
    let interrupted: string | undefined;
    let retried = false;
    async function observePage(cursor?: string) {
      type Call = { name?: string; text?: string; values?: unknown[] };
      const native = Client.prototype.query;
      const sql = spyOn(Client.prototype, 'query');
      try {
        let refused = false;
        if (!interrupted)
          sql.mockImplementation(function (this: Client, ...args: unknown[]) {
            const reply = Reflect.apply(native, this, args);
            const query = args[0] as Call | string;
            if (!(typeof query === 'string' ? query : query.text)?.includes(delivery.sql)) return reply;
            return Promise.resolve(reply).then((result: unknown) => {
              const row = (result as { rows: { queried: string; source_cursor: string }[] }).rows[0];
              if (row) {
                interrupted = row.queried;
                refused = true;
                row.source_cursor = 'incomplete';
              }
              return result;
            });
          });
        const result = await read(cursor);
        if (refused) expect(result.status).toBe(503);
        if (result.status !== 200) return result;
        const calls = sql.mock.calls.map(([query]: readonly unknown[]): Call =>
          typeof query === 'string' ? { text: query } : (query as Call),
        );
        const claim = calls.findIndex(({ text }) => text?.includes(delivery.sql));
        const window = calls.findIndex(({ text }) => text?.includes(seek.sql));
        expect(calls.filter(({ text }) => text?.includes(delivery.sql))).toHaveLength(cursor ? 0 : 1);
        expect(window).toBeGreaterThan(claim);
        if (claim >= 0) {
          const opening = calls.slice(claim, window);
          if (!retried) {
            expect(interrupted).toBeString();
            expect(opening[0]?.values?.includes(interrupted)).toBe(true);
            retried = true;
          }
          expect(opening.filter(({ name }) => name === 'semantic_filter_bootstrap_v2')).toHaveLength(1);
          expect(opening.filter(({ name }) => name === 'semantic_filter_source_definition_v3')).toHaveLength(1);
        }
        const closing = calls.slice(window + 1);
        expect(closing.some(({ name }) => name === completeBookContinuationWindow.name)).toBe(true);
        expect(closing.some(({ name }) => name === singlePageControls.consume.name)).toBe(false);
        // All 41 candidates were paid. Only 20 enter the finished tail.
        expect(closing.find(({ name }) => name === singlePageControls.seal.name)?.values?.[5]).toBe(20);
        expect(closing.some(({ name }) => name === 'semantic_filter_bootstrap_v2')).toBe(true);
        return result;
      } finally {
        sql.mockRestore();
      }
    }
    let current = await firstPage(observePage);
    for (let offset = 0; offset < expected.length; offset += 20) {
      expect(current.status).toBe(200);
      expect(current.body.subjects.map(({ id }) => id)).toEqual(expected.slice(offset, offset + 20));
      const cursor = current.body.next;
      if (offset === 1000) {
        expect(cursor).toBeNull();
        break;
      }
      if (offset === 980) {
        // Before EOF retires the observation, prove there was one build, one
        // completed page per delivery, and no replacement on Next or replay.
        const { rows } = await fixture.inspect(
          `SELECT count(*)::int AS pages, max(p.ceiling) AS ceiling, max(p.charged) AS charged,
                  max(p.rounds) AS rounds, min(p.tail_consumed) AS consumed
           FROM search.public_filter_prepared b
           JOIN search.public_filter_observation o ON (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
             =(b.partition_no,b.registration,b.build,b.generation)
           JOIN search.public_filter_coverage_page p ON (p.partition_no,p.observation)=(o.partition_no,o.observation)
           JOIN search.public_filter_preparation_segment s ON (s.partition_no,s.registration,s.build,s.generation)
             =(b.partition_no,b.registration,b.build,b.generation)
           WHERE b.partition_no=0 AND b.literal_rank AND b.population_job IS NULL AND b.raw_exhausted
             AND b.segment_state='complete' AND s.literal_subject=$1::uuid AND s.raw_ordinal>=100
             AND b.raw_count=1001 AND b.output_count=1001 AND o.state='open' AND p.state='finished'
           GROUP BY o.observation`,
          [expected[0]],
        );
        expect(rows).toEqual([{ pages: 50, ceiling: 42, charged: 41, rounds: 1, consumed: 20 }]);
      }
      if (!cursor) throw new Error('The sealed order ended early');
      current = offset === 0 ? await observePage(cursor) : await read(cursor);
      if (offset === 0) {
        // The replay must not consume or retire the successful second page.
        expect(await read(cursor)).toMatchObject({ status: 409, body: { code: 'search_restart_required' } });
      }
    }

    // The last posting wins a different scored plan. All 1,001 Book counts qualify.
    // A generic build would stop before sealing this result. Preserve both disjoint bands on Next.
    await exhaust(catalogueReader(origin, bandFilter, '世界'), expected);
    // Pay for the same rejected prefix before the only survivor and before empty EOF.
    for (const band of ['1m-plus', '500k-1m'] as const) {
      const filter = { and: [type, bookCharacterFilter([band])] };
      await exhaust(catalogueReader(origin, filter, '世界'), band === '1m-plus' ? expected.slice(0, 1) : []);
    }
    // A phrase has no individually certified posting. Prove the same order through the type union.
    await exhaust(catalogueReader(origin, type, { kind: 'phrase', value: '世界' }), expected);

    // Withdraw the first unused lookahead while it still belongs to the reader's sealed order.
    const opening = await firstPage(observePage);
    expect(opening.body.subjects.map(({ id }) => id)).toEqual(expected.slice(0, 20));
    if (!opening.body.next) throw new Error('Missing withdrawal cursor');
    await fixture.renewCredential('editor', 30_000);
    const hidden = await fixture.request(
      'editor',
      'POST',
      `/v1/subjects/${expected[20]}:hide`,
      { reason: 'Withdraw a retained title' },
      discoveryKey(),
    );
    expect(hidden.status).toBe(200);
    const next = await read(opening.body.next);
    if (next.status === 200) await exhaust(read, expected.slice(21), next);
    else
      expect([
        [409, 'search_restart_required'],
        [503, 'index_not_ready'],
        [503, 'semantic_not_ready'],
      ]).toContainEqual([next.status, next.body.code]);
    // A replacement First must not acquire the withdrawn window or lose its unused suffix.
    await exhaust(
      read,
      expected.filter((_, index) => index !== 20),
    );
  } finally {
    await fixture.close();
  }
}, 1_080_000);

test('Series and Edition keep late exact titles and all tied results beyond the ordinary raw limit', async () => {
  const deadline = Date.now() + 900_000;
  const { fixture, database, createSubject, waitForPublication } = await publishBookOriginals(deadline, 60_000, {
    searchWorker: 'owned-child',
    writeRateOverrides: JSON.stringify({ 'new-account': { write: { maximum: 6000, seconds: 60 } } }),
  });
  try {
    await fixture.setup.openFeatures(['search']);
    const origin = await fixture.search!.startDefaultSearchServer(() => {});
    const mixed: string[] = [];
    for (const [type, text] of [
      ['schema:BookSeries', 'North Star'],
      ['bf:Instance', '北海渡口'],
    ] as const) {
      const earlier: string[] = [];
      for (let index = 0; index < 1000; index++) earlier.push((await createSubject(type, 'Atlas Meridian ' + text)).id);
      mixed.push(...earlier);
      await waitForPublication(earlier, deadline);
      // The fixture normally appends a suffix. Write an actual exact title after the earlier batch.
      await fixture.renewCredential('editor', 30_000);
      const winner = await fixture.request(
        'editor',
        'POST',
        '/v1/subjects',
        { type, labels: { en: text } },
        discoveryKey(),
      );
      expect(winner.status).toBe(201);
      const expected = [(winner.body.subject as { id: string }).id, ...earlier.sort()];
      await waitForPublication(expected, deadline);
      const filter = { type: { in: [type] } };
      const read = catalogueReader(origin, filter, text);
      const first = await firstPage(read);
      if (type === 'schema:BookSeries') {
        // Abandon one reader after First. Its due queue must not erase its replacement.
        expect(first.body.subjects.map(({ id }) => id)).toEqual(expected.slice(0, 20));
        expect(first.body.next).toBeString();
        const retire = await abandonedOrder(database.pool, fixture.search!.indexPrefix, expected[0]!);
        const replacement = await firstPage(read);
        await retire();
        await exhaust(read, expected, replacement);
        const late = await createSubject(type, 'North Orion');
        await waitForPublication([late.id], deadline);
        // Every earlier title matches the mandatory first term. A full empty batch cannot imply EOF.
        await exhaust(catalogueReader(origin, filter, 'North Orion'), [late.id]);
        await exhaust(catalogueReader(origin, filter, 'North Quasar'), []);
      } else await exhaust(read, expected, first);
    }

    // Both types have long tied runs. The exact Meridian title sorts beyond all earlier nominations.
    const native = fixture.search!;
    const prefix = native.indexPrefix;
    const types = ['schema:BookSeries', 'bf:Instance'];
    const text = 'Meridian';
    await fixture.renewCredential('editor', 30_000);
    const last = await fixture.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: types[0], labels: { en: text } },
      discoveryKey(),
    );
    expect(last.status).toBe(201);
    const winner = (last.body.subject as { id: string }).id;
    const prior = await waitForPublication([winner, ...mixed], deadline);
    const filter = { type: { in: types } };
    // Run both HTTP reads with the successor configuration. The allocation actually held
    // by the PIT determines how many successful shards must participate in each search.
    await native.restart(2);
    const current = await native.startDefaultSearchServer(() => {});
    const read = catalogueReader(current, filter, text);
    const old = await firstPage(read);
    expect(old.body.subjects[0]?.id).toBe(winner);
    if (!old.body.next) throw new Error('Missing pre-rebuild continuation');
    const retire = await abandonedOrder(database.pool, prefix, winner);
    const rebuilt = await native.rebuildFromCommand();
    const engine = createOpenSearch(process.env.OPENSEARCH_URL!);
    expect(rebuilt.previous).toBe(prior.generation);
    expect(await readSubjectIndexUuid(engine, prefix, rebuilt.generation)).not.toBe(prior.uuid);
    expect(await read(old.body.next)).toMatchObject({ status: 409, body: { code: 'search_restart_required' } });

    // Shard-local statistics can separate otherwise identical titles. Use one independent
    // native ranking over this fixed fixture as the oracle, including the UUID tie key.
    const index = subjectIndexName(prefix, rebuilt.generation);
    const { body } = await engine.request<{
      _shards: { total: number; successful: number; failed: number; skipped: number };
      hits: { total: { value: number; relation: string }; hits: { _id: string; sort: [number, string] }[] };
    }>('POST', '/' + index + '/_search', {
      query: {
        bool: {
          must: { match: { search_text: { query: text, operator: 'and' } } },
          filter: { terms: { type: types } },
          should: [
            { term: { 'names.exact': { value: text, boost: 10 } } },
            { match_phrase: { names: { query: text, boost: 3 } } },
          ],
        },
      },
      _source: false,
      size: mixed.length + 1,
      sort: [{ _score: 'desc' }, { id: 'asc' }],
      track_total_hits: true,
    });
    expect(body._shards).toMatchObject({ total: 2, successful: 2, failed: 0, skipped: 0 });
    expect(body.hits.total).toEqual({ value: mixed.length + 1, relation: 'eq' });
    const hits = body.hits.hits;
    const expected = hits.map((hit) => hit._id);
    expect(expected[0]).toBe(winner);
    expect(expected.slice(1).sort()).toEqual(mixed.sort());
    expect(
      hits.some(
        ({ sort: [score, id] }, n) => n > 0 && n % 100 === 0 && hits[n - 1]!.sort[0] === score && hits[n - 1]!._id < id,
      ),
    ).toBe(true);
    const fresh = await firstPage(read);
    await retire();
    await exhaust(read, expected, fresh);
  } finally {
    await fixture.close();
  }
}, 2_160_000);

// Expire only the selected fixture observation and its original input. Drive the same
// bounded worker units until both observations and the indexed witnesses have drained.
async function abandonedOrder(pool: Pool, prefix: string, winner: string) {
  const orders = await pool.query<{ observation: string; build: string; input: string; registration: string }>(
    `SELECT o.observation, o.registration, o.prepared_build AS build,
            semantic.public_filter_native_json(o.prepared_rows::jsonb)->>'materializing' AS input
       FROM search.public_filter_observation o JOIN search.public_filter_preparation_segment s
         ON (s.partition_no,s.registration,s.build,s.generation) =
            (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
      WHERE o.partition_no=0 AND o.literal_prefix=$1 AND o.state='open' AND s.literal_subject=$2`,
    [prefix, winner],
  );
  expect(orders.rowCount).toBe(1);
  const { observation, build, input, registration } = orders.rows[0]!;
  const engine = createOpenSearch(process.env.OPENSEARCH_URL!);
  return async () => {
    const expires = Date.now() - 1;
    const keys = [observation, input];
    await pool.query(
      'UPDATE search.public_filter_observation SET expires_at=$2 WHERE partition_no=0 AND observation=ANY($1::text[])',
      [keys, expires],
    );
    for (let turn = 0; turn < 4; turn++) {
      await pool.query(
        'UPDATE search.public_filter_observation SET window_retry_after=$2 WHERE partition_no=0 AND observation=$1',
        [observation, expires],
      );
      await drainExpiredServingPits(pool, engine, prefix, { deadline: Date.now() + 5000 });
      const held = await pool.query(
        'SELECT FROM search.public_filter_observation WHERE partition_no=0 AND observation=ANY($1::text[])',
        [keys],
      );
      if (held.rowCount === 0) {
        const inventory = await pool.query(
          `SELECT FROM search.public_filter_prepared WHERE (partition_no,registration,build,generation)=(0,$2,$1,1)
           UNION ALL SELECT FROM search.public_filter_preparation_segment
           WHERE (partition_no,registration,build,generation)=(0,$2,$1,1) LIMIT 1`,
          [build, registration],
        );
        expect(inventory.rowCount).toBe(0);
        return;
      }
    }
    throw new Error('The abandoned score order retained inventory');
  };
}
