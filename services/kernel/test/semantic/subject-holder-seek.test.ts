import { expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import readSubject from '../../src/semantic/read-subject.sql';
import { costOfPlanEvidence } from '../support/growth-cost.ts';

test('a generic public Detail plan visits only the requested holder on a crowded route', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name a migrated test database');
  const pool = createPool(url, { max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL plan_cache_mode = force_generic_plan');
    // Use the native holder shape and indexes. Keep the rest of the real reader and its relations intact.
    await client.query('CREATE TEMP TABLE holder_seek (LIKE semantic.subject INCLUDING ALL EXCLUDING DEFAULTS)');
    await client.query(`
      INSERT INTO pg_temp.holder_seek
        (route, subject_id, type, recorded_transaction_id, visibility, security_revision,
         current_facts, current_release, projection_pending, erasure_key)
      SELECT route, ('aaaa0000-0000-7000-8000-' || lpad(to_hex(route),4,'0') || lpad(to_hex(i),8,'0'))::uuid,
        'schema:Book', '00000000-0000-7000-8000-000000000001'::uuid,
        'visible', 0, 0, 'sha256:' || repeat('0',64), false, -i
      FROM generate_series(1,8192) AS g(i)
      CROSS JOIN LATERAL (SELECT CASE WHEN i<=4096 THEN 13392 ELSE i END AS route) AS home
    `);
    await client.query('ANALYZE pg_temp.holder_seek');
    const statement = readSubject['~standard'].query;
    const text = statement.text.replace('FROM semantic.subject AS subject', 'FROM pg_temp.holder_seek AS subject');
    expect(text).not.toBe(statement.text);
    await client.query(`PREPARE holder_seek_plan AS ${text}`);
    for (const subjectId of ['aaaa0000-0000-7000-8000-345000000001', 'ffffffff-ffff-7fff-bfff-3450ffffffff']) {
      const params = statement.encode({
        route: 13392,
        subject_id: subjectId,
        probe_global_properties: true,
        public_detail: true,
        include_term_sources: true,
      });
      const literals = [...params].map((value) => client.escapeLiteral(String(value))).join(', ');
      const plan = await client.query(
        `EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) EXECUTE holder_seek_plan(${literals})`,
      );
      const root = plan.rows[0]['QUERY PLAN'][0].Plan;
      const { relationCosts } = costOfPlanEvidence(root, 'public Detail holder');
      const holder = relationCosts.find(({ identity }) => identity?.name === 'holder_seek');
      expect(holder).toBeDefined();
      expect(holder!.rows).toBeLessThanOrEqual(1);
    }
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }
  }
});
