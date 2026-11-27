import { expect, test } from 'bun:test';
import { createKernel } from '../../src/http/kernel.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../src/semantic/contract/subject-values.ts';
import { slotId } from '../../src/semantic/slots.ts';
import summaries from '../../src/semantic/summaries-read.sql';
import { costOfPlanEvidence } from '../support/growth-cost.ts';
import { createSemanticDriver } from './outcome-driver.ts';

const commandHeaders = () => ({ 'Idempotency-Key': `"${crypto.randomUUID()}"` });

test('summary label reads stay on current facts as a title is corrected', async () => {
  const driver = await createSemanticDriver(createKernel, { originalCapabilities: true });
  const pool = driver.fixtures.pool;
  try {
    // Give the planner ordinary unrelated facts. Every indexed row is created by the native Book command.
    const aliases = { en: Array.from({ length: 32 }, (_, i) => `Alternate ${i}`) };
    for (let i = 0; i < 48; i++) {
      const result = await driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        { type: 'schema:Book', labels: { en: `Other book ${i}` }, aliases },
        commandHeaders(),
      );
      expect(result.status).toBe(201);
    }
    const created = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: 'First', fr: 'Livre', ja: '本' } },
      commandHeaders(),
    );
    expect(created.status).toBe(201);
    const id = (created.body.subject as { id: string }).id;
    const route = routeOf(id)!;
    const statement = summaries['~standard'].query;
    const factRows: number[] = [];
    let previous = 1;
    for (const revision of [1, 16, 128]) {
      for (let n = previous + 1; n <= revision; n++) {
        const result = await driver.request(
          'editor',
          'PATCH',
          `/v1/subjects/${id}/terms`,
          {
            labels: { en: `Correction ${n}` },
          },
          { ...commandHeaders(), 'If-Match': `"${n - 1}"` },
        );
        expect(result.status).toBe(200);
      }
      previous = revision;
      await pool.query('ANALYZE semantic.fact');
      await pool.query('ANALYZE semantic.term_head');
      const client = await pool.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        await client.query('SET LOCAL plan_cache_mode = force_generic_plan');
        for (const bounded of [false, true]) {
          const input = {
            context_id: GLOBAL_SUBJECT_CONTEXT,
            subjects: [
              {
                id,
                route,
                partition_no: partitionOf(route),
                image: slotId(id, 'schema:image'),
                original: slotId(id, 'schema:inLanguage'),
                publication_date: null,
                representatives: [],
              },
            ],
            label_languages: ['ja'],
            bounded_labels: bounded,
            display_fallback: false,
            publication_date_types: [],
          };
          const result = await summaries.run(client, input);
          expect(result[0]?.labels).toEqual(
            bounded
              ? { ja: '本' }
              : {
                  en: revision === 1 ? 'First' : `Correction ${revision}`,
                  fr: 'Livre',
                  ja: '本',
                },
          );
          const plan = await client.query({
            text: `EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) ${statement.text}`,
            values: [...statement.encode(input)],
          });
          const cost = costOfPlanEvidence(plan.rows[0]['QUERY PLAN'][0].Plan, 'current label history');
          const facts = cost.relationCosts.find(
            ({ identity }) => identity?.schema === 'semantic' && identity.name === 'fact',
          );
          if (!facts) throw new Error('Missing fact scan in the summary plan');
          factRows.push(facts.rows);
        }
      } finally {
        try {
          await client.query('ROLLBACK');
        } finally {
          client.release();
        }
      }
    }
    expect(factRows).toEqual([3, 1, 3, 1, 3, 1]);
  } finally {
    await driver.close();
  }
}, 120_000);
