import { expect, spyOn, test } from 'bun:test';
import { Client } from 'pg';
import { bookCharacterFilter } from '@rezics/filter';
import { completeBookContinuationWindow, singlePageControls } from '../../src/search/book-page-controls.ts';
import delivery from '../../src/search/subject-literal-delivery.sql';
import seek from '../../src/search/public-filter-literal-read.sql';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { publishBookOriginals } from './support/book-composition.ts';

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
    async function read(cursor?: string, bands = false) {
      const response = await fetch(new URL('/v1/subjects:search', origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: '世界',
          filter: bands ? bandFilter : type,
          languages: ['en'],
          descriptions: true,
          limit: 20,
          cursor,
        }),
      });
      const body = (await response.json()) as { code?: string; next: string | null; subjects: { id: string }[] };
      return { status: response.status, body };
    }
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
    async function first(bands = false) {
      const until = Date.now() + 180_000;
      for (;;) {
        const result = bands ? await read(undefined, true) : await observePage();
        if (result.status === 200) return result;
        expect(result.status).toBe(503);
        expect(['index_not_ready', 'semantic_not_ready']).toContain(result.body.code);
        if (Date.now() >= until) throw new Error('Subject literal preparation did not publish First');
        await Bun.sleep(250);
      }
    }

    let current = await first();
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
    const filtered = await first(true);
    expect(filtered.body.subjects.map(({ id }) => id)).toEqual(expected.slice(0, 20));
    if (!filtered.body.next) throw new Error('Missing band cursor');
    const continued = await read(filtered.body.next, true);
    expect(continued.status).toBe(200);
    expect(continued.body.subjects.map(({ id }) => id)).toEqual(expected.slice(20, 40));

    // Withdraw the first unused lookahead while it still belongs to the reader's sealed order.
    const opening = await first();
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
    if (next.status === 200) expect(next.body.subjects.map(({ id }) => id)).toEqual(expected.slice(21, 41));
    else
      expect([
        [409, 'search_restart_required'],
        [503, 'index_not_ready'],
        [503, 'semantic_not_ready'],
      ]).toContainEqual([next.status, next.body.code]);
  } finally {
    await fixture.close();
  }
}, 1_080_000);
