import { expect, test } from 'bun:test';
import { createKernel } from '../../src/http/kernel.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import sourceFacts from '../../src/semantic/search-source-facts.sql';
import descriptivePage from '../../src/semantic/subject-page-publication-phase-descriptive.sql';
import { costOfPlanEvidence } from '../support/growth-cost.ts';
import { createSemanticDriver } from './outcome-driver.ts';

const command = () => ({ 'Idempotency-Key': `"${crypto.randomUUID()}"` });

test('indexing visits the current term slots after multilingual Book edits', async () => {
  const driver = await createSemanticDriver(createKernel, { originalCapabilities: true });
  const pool = driver.fixtures.pool;
  try {
    const labels = Object.fromEntries(Array.from({ length: 48 }, (_, i) => [`en-x-l${i}`, `Title ${i}`]));
    const aliases = Array.from({ length: 16 }, (_, i) => `Alias ${i}`);
    for (let other = 0; other < 20; other++) {
      const book = await driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { ...labels, en: `Other ${other}` },
        },
        command(),
      );
      expect(book.status).toBe(201);
    }
    const created = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { ...labels, en: 'First' },
        aliases: { fr: aliases },
        descriptions: { en: 'Summary' },
        statements: {
          'schema:inLanguage': [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'ja' } }],
        },
      },
      command(),
    );
    expect(created.status).toBe(201);
    const id = (created.body.subject as { id: string }).id;
    const route = routeOf(id)!;
    const input = { routes: [route], subject_ids: [id], partition_no: partitionOf(route) };
    let revision = 1;
    const poolClient = await pool.connect();
    try {
      for (const target of [1, 16, 128]) {
        while (revision < target) {
          const next = revision + 1;
          const reply = await driver.request(
            'editor',
            'PATCH',
            `/v1/subjects/${id}/terms`,
            { labels: { en: `Correction ${next}` } },
            { ...command(), 'If-Match': `"${revision}"` },
          );
          expect(reply.status).toBe(200);
          revision = next;
        }
        await poolClient.query('ANALYZE semantic.fact');
        await poolClient.query('ANALYZE semantic.term_head');
        const current = await poolClient.query(
          'SELECT * FROM semantic.read_current_subject_terms($1, $2) ORDER BY slot_id, log_seq',
          [route, id],
        );
        const reference = await poolClient.query(
          'SELECT * FROM semantic.current_term_fact WHERE route = $1 AND subject_id = $2 ORDER BY slot_id, log_seq',
          [route, id],
        );
        expect(current.rows).toEqual(reference.rows);
        const rows = await sourceFacts.run(poolClient, input);
        expect(rows.filter((row) => row.kind === 'alias').map((row) => row.body)).toEqual(aliases);
        expect(rows.find((row) => row.kind === 'label' && row.language === 'en')?.body).toBe(
          revision === 1 ? 'First' : `Correction ${revision}`,
        );
        expect(rows.filter((row) => row.kind === 'description').map((row) => row.body)).toEqual(['Summary']);
        expect(rows).toHaveLength(66);

        const sql = sourceFacts['~standard'].query;
        const plan = await poolClient.query({
          text: `EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) ${sql.text}`,
          values: [...sql.encode(input)],
        });
        const { relationCosts } = costOfPlanEvidence(plan.rows[0]['QUERY PLAN'][0].Plan, 'index current terms');
        const seen = (table: string) =>
          relationCosts.find(({ identity }) => identity?.schema === 'semantic' && identity.name === table)?.rows;
        // 49 labels, one alias slot and one description. Each slot can read one
        // lookahead. PostgreSQL rounds per-loop actual row counts in JSON plans.
        expect(seen('term_head')).toBeLessThanOrEqual(52);
        expect(seen('fact')).toBeLessThanOrEqual(118);
      }
      const expected = await poolClient.query(
        `SELECT slot_id::text, log_seq, kind, language, property, statement_id::text
         FROM (
           SELECT * FROM semantic.current_term_fact WHERE route = $1 AND subject_id = $2
           UNION ALL
           SELECT * FROM semantic.fact WHERE route = $1 AND subject_id = $2 AND kind = 'statement' AND NOT relation
         ) descriptive ORDER BY slot_id, log_seq`,
        [route, id],
      );
      expect(expected.rows).toHaveLength(67);
      const cursor = {
        route,
        subject_id: id,
        after_slot: '00000000-0000-0000-0000-000000000000',
        after_seq: 0,
        limit: 10,
      };
      const pageQuery = descriptivePage['~standard'].query;
      const pagePlan = await poolClient.query({
        text: `EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) ${pageQuery.text}`,
        values: [...pageQuery.encode(cursor)],
      });
      const costs = costOfPlanEvidence(pagePlan.rows[0]['QUERY PLAN'][0].Plan, 'descriptive publication page');
      expect(
        costs.relationCosts.find(({ identity }) => identity?.schema === 'semantic' && identity.name === 'term_head')
          ?.rows,
      ).toBeLessThanOrEqual(52);
      for (let start = 0; start < expected.rows.length; start += cursor.limit) {
        const page = await descriptivePage.run(poolClient, cursor);
        expect(page).toEqual(expected.rows.slice(start, start + cursor.limit));
        const last = page.at(-1);
        if (!last || last.slot_id === null || last.log_seq === null)
          throw new Error('Missing descriptive publication cursor');
        cursor.after_slot = last.slot_id;
        cursor.after_seq = last.log_seq;
      }
      expect(await descriptivePage.run(poolClient, cursor)).toEqual([]);

      // Advance one head past its last fact. The next slot in index order
      // belongs to another language or term and must never fill the missing slot.
      await poolClient.query('BEGIN');
      try {
        const before = await sourceFacts.run(poolClient, input);
        const firstSlot = before[0]!.slot_id;
        const changed = await poolClient.query(
          'UPDATE semantic.term_head SET first_seq = 34 WHERE route = $1 AND subject_id = $2 AND slot_id = $3',
          [route, id, firstSlot],
        );
        expect(changed.rowCount).toBe(1);
        expect(await sourceFacts.run(poolClient, input)).toEqual(before.filter((term) => term.slot_id !== firstSlot));
      } finally {
        await poolClient.query('ROLLBACK');
      }

      const removed = await driver.request(
        'editor',
        'PATCH',
        `/v1/subjects/${id}/terms`,
        { labels: { en: null }, aliases: { fr: [] } },
        { ...command(), 'If-Match': '"128"' },
      );
      expect(removed.status).toBe(200);
      const remaining = await sourceFacts.run(poolClient, input);
      expect(
        remaining.filter((row) => row.kind === 'alias' || (row.kind === 'label' && row.language === 'en')),
      ).toEqual([]);
      expect(remaining).toHaveLength(49);
    } finally {
      poolClient.release();
    }
  } finally {
    await driver.close();
  }
}, 120_000);
