import { expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import readHolders from '../../src/semantic/list-relation-checkpoint-holders.sql';
import { costOfPlanEvidence } from '../support/growth-cost.ts';
import { walkPlanTree } from '../support/growth-plan-walk.ts';

test('prepared public list holder reads seek exact keys and report checkpoints independently', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name a migrated test database');
  const pool = createPool(url, { max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Clone the native relation layout, including its partial indexes, without using persistent defaults or data.
    await client.query(
      'CREATE TEMP TABLE list_holder_seek (LIKE semantic.outbound_link INCLUDING ALL EXCLUDING DEFAULTS)',
    );
    await client.query(`
      INSERT INTO pg_temp.list_holder_seek
        (route, subject_id, property, filter_value, order_key, target_subject_id, statement_id, slot_id, relation,
         source_type, source_order_key, source_revision, source_security_revision, target_revision, target_type,
         value, present, recorded_transaction_id, context_id, suppressed, erasure_key, erasure_roles)
      SELECT route, ('aaaa0000-0000-7000-8000-' || lpad(to_hex(route),4,'0') || lpad(to_hex(holder),8,'0'))::uuid,
        'test:related', zero, '', zero, ('bbbb0000-0000-7000-8000-' || lpad(to_hex(i),12,'0'))::uuid, zero, false,
        '', '', 1, 0, 0, '', 'value', present, zero, zero, true, -i, '[]'::jsonb
      FROM (
        SELECT i, CASE WHEN i <= 4096 THEN 13392 ELSE i END AS route, i AS holder, true AS present
        FROM generate_series(1,8192) AS g(i)
        UNION ALL
        SELECT i, 13392, 0, false FROM generate_series(8193,8448) AS g(i)
        UNION ALL
        VALUES (8449, 13392, 1, true), (8450, 13408, 1, true)
      ) AS fixture
      CROSS JOIN (SELECT '00000000-0000-0000-0000-000000000000'::uuid AS zero) AS constants
    `);
    await client.query('ANALYZE pg_temp.list_holder_seek');
    await client.query(`
      CREATE TEMP TABLE list_checkpoint_seek (LIKE core.consumer_checkpoint INCLUDING ALL);
      INSERT INTO pg_temp.list_checkpoint_seek (partition_no, consumer, epoch, position) VALUES
        (837, 'semantic_links', 2, 9007199254740993), (837, 'other_consumer', 4, 7),
        (838, 'other_consumer', 5, 8), (839, 'semantic_links', NULL, 0), (840, 'semantic_links', 6, 9)
    `);

    const statement = readHolders.sql;
    const text = statement
      .replace('core.consumer_checkpoint', 'pg_temp.list_checkpoint_seek')
      .replace('semantic.outbound_link', 'pg_temp.list_holder_seek');
    expect(text).not.toContain('core.consumer_checkpoint');
    expect(text).not.toContain('semantic.outbound_link');
    expect(text).toContain('pg_temp.list_checkpoint_seek');
    expect(text).toContain('pg_temp.list_holder_seek');
    const positive = 'aaaa0000-0000-7000-8000-345000000001';
    const falseOnly = 'aaaa0000-0000-7000-8000-345000000000';
    const missing = 'ffffffff-ffff-7fff-bfff-3450ffffffff';
    const noCheckpoint = 'aaaa0000-0000-7000-8000-346000000001';
    const holders = [
      { route: 13392, id: positive, has_present: true },
      { route: 13392, id: falseOnly, has_present: false },
      { route: 13392, id: missing, has_present: false },
      { route: 13392, id: noCheckpoint, has_present: false },
      { route: 13408, id: noCheckpoint, has_present: true },
    ];
    const args = [
      'ARRAY[837,838,839]',
      "'semantic_links'",
      `ARRAY[${holders.map(({ route }) => route).join(',')}]`,
      `ARRAY[${holders.map(({ id }) => client.escapeLiteral(id)).join(',')}]::uuid[]`,
    ].join(', ');
    const execute = `EXECUTE list_holder_seek_plan(${args})`;
    await client.query(`PREPARE list_holder_seek_plan AS ${text}`);
    const result = [
      {
        section: 0,
        partition_no: 837,
        epoch: 2,
        position: '9007199254740993',
        route: null,
        id: null,
        has_present: null,
      },
      { section: 0, partition_no: 839, epoch: null, position: '0', route: null, id: null, has_present: null },
      ...holders.map((holder) => ({ section: 1, partition_no: null, epoch: null, position: null, ...holder })),
    ];
    for (const mode of ['force_generic_plan', 'force_custom_plan']) {
      await client.query(`SET LOCAL plan_cache_mode = ${mode}`);
      const { rows } = await client.query(execute);
      expect(rows).toHaveLength(result.length);
      expect(rows).toEqual(expect.arrayContaining(result));
      const plan = await client.query(`EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) ${execute}`);
      const root = plan.rows[0]['QUERY PLAN'][0].Plan;
      const { relationCosts } = costOfPlanEvidence(root, `public list holder ${mode}`);
      const holder = relationCosts.find(({ identity }) => identity?.name === 'list_holder_seek');
      expect(holder).toBeDefined();
      expect(holder!.rows).toBeLessThanOrEqual(holders.length);
      const scans = [...walkPlanTree(root)].filter(({ node }) => node['Relation Name'] === 'list_holder_seek');
      expect(scans).toHaveLength(1);
      const { node } = scans[0]!;
      expect(node['Node Type']).toMatch(/^Index (Only )?Scan$/);
      expect(node['Actual Loops']).toBe(holders.length);
      expect(node['Index Cond']).toMatch(/\broute\s*=/);
      expect(node['Index Cond']).toMatch(/\bsubject_id\s*=/);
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
