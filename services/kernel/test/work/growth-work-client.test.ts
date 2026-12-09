import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createWorkClient, type WorkClient } from '../../src/work/client.ts';
import { checkGrowth, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

const scales = [64, 512, 4096] as const;
const historyRowsPerUnit = 16;
const pageLimit = 10;
const seededStepCount = pageLimit + 2;
const repetitions = 1;
// Keep checkGrowth's default one warm-up; every warm-up and measured run gets its own probe.
const probesPerScale = repetitions + 1;
const readPrefix = `work-client-read-growth:${crypto.randomUUID()}:`;
const absencePrefix = `work-client-absent-growth:${crypto.randomUUID()}:`;
const samePartition = `work-client-growth-partition:${crypto.randomUUID()}`;
const otherPartitionPrefix = `work-client-growth-other:${crypto.randomUUID()}:`;
const genericRealm = 'aaaaaaaa-0000-7000-8000-000000000001';
const genericMember = 'bbbbbbbb-0000-7000-8000-000000000002';
const serializedNull = JSON.stringify({ json: null, __dbos_serializer: 'superjson' });

let db: GrowthDatabase;
let client: WorkClient;

const workflowId = (repetition: number, prefix = readPrefix) => `${prefix}probe:workflow:${repetition}`;

beforeAll(async () => {
  db = await openGrowthDatabase(databaseUrl);
  client = await createWorkClient(databaseUrl, db.pool);
});

afterAll(async () => {
  try {
    if (db) for (const prefix of [readPrefix, absencePrefix]) await deleteFixture(prefix);
  } finally {
    await client?.close();
    await db?.close();
  }
});

function inputJson(value: unknown): string {
  return JSON.stringify({ json: [value], __dbos_serializer: 'superjson' });
}

async function seedScale(growth: GrowthDatabase, prefix: string, scale: number, previous: number): Promise<void> {
  const scaleIndex = scales.indexOf(scale as (typeof scales)[number]);
  if (scaleIndex < 0) throw new RangeError('Unexpected Work growth scale');
  const probeRows = Array.from({ length: probesPerScale }, (_, index) => {
    const id = workflowId(scaleIndex * probesPerScale + index, prefix);
    return {
      workflow_uuid: id,
      name: 'work.client.growth.probe',
      created_at: 1_700_000_000_000 + index,
      queue_partition_key: samePartition,
      inputs: inputJson({ probe: id }),
      step_count: seededStepCount,
    };
  });

  const itemCte = `WITH history AS (
       SELECT n,
              $1 || 'history:parent:' || lpad(n::text, 8, '0') AS workflow_uuid,
              'community.leave'::text AS name,
              2000000000000::bigint + n AS created_at,
              CASE WHEN n % 10 = 0 THEN $5::text ELSE $6::text || (n % 31)::text END AS queue_partition_key,
              jsonb_build_object(
                'json', jsonb_build_array(jsonb_build_object(
                  'realmId', $7::text,
                  'memberAccountId', $8::text,
                  'reservationId', $1 || 'reservation:' || n::text
                )),
                '__dbos_serializer', 'superjson'
              )::text AS inputs,
              1::int AS step_count
       FROM generate_series($2::int, $3::int) AS history_item(n)
       UNION ALL
       SELECT n,
              $1 || 'history:child:' || lpad(n::text, 8, '0') AS workflow_uuid,
              'accounts.membership'::text AS name,
              2000000000000::bigint + n AS created_at,
              CASE WHEN n % 10 = 0 THEN $5::text ELSE $6::text || (n % 31)::text END AS queue_partition_key,
              jsonb_build_object(
                'json', jsonb_build_array(jsonb_build_object(
                  'principal', jsonb_build_object('id', $7::text),
                  'memberAccountId', $8::text,
                  'reservationId', $1 || 'reservation:' || n::text
                )),
                '__dbos_serializer', 'superjson'
              )::text AS inputs,
              1::int AS step_count
       FROM generate_series($2::int, $3::int) AS history_item(n)
     ), probes AS (
       SELECT *
       FROM jsonb_to_recordset($4::jsonb) AS p(
         workflow_uuid text,
         name text,
         created_at bigint,
         queue_partition_key text,
         inputs text,
         step_count integer
       )
     ), items AS (
       SELECT workflow_uuid, name, created_at, queue_partition_key, inputs, step_count FROM history
       UNION ALL
       SELECT workflow_uuid, name, created_at, queue_partition_key, inputs, step_count FROM probes
     )`;
  const parameters = [
    prefix,
    previous * historyRowsPerUnit + 1,
    scale * historyRowsPerUnit,
    JSON.stringify(probeRows),
    samePartition,
    otherPartitionPrefix,
    genericRealm,
    genericMember,
    serializedNull,
  ];

  await growth.admin.query(
    `${itemCte}
     INSERT INTO dbos.workflow_status (
       workflow_uuid, status, name, queue_name, authenticated_user, assumed_role, authenticated_roles,
       executor_id, application_id, created_at, updated_at, completed_at, recovery_attempts, inputs,
       queue_partition_key, serialization, application_name
     )
     SELECT workflow_uuid, 'SUCCESS', name, 'work-client-growth', '', '', '[]', '', 'rezics-kernel',
            created_at, created_at, created_at, 0, inputs, queue_partition_key, 'js_superjson', 'rezics-kernel'
     FROM items`,
    parameters.slice(0, 8),
  );
  await growth.admin.query(
    `${itemCte}
     INSERT INTO dbos.workflow_input (workflow_uuid, inputs)
     SELECT workflow_uuid, inputs FROM items`,
    parameters.slice(0, 8),
  );
  await growth.admin.query(
    `${itemCte}
     INSERT INTO dbos.workflow_output (workflow_uuid, output, error)
     SELECT workflow_uuid, $9::text, NULL FROM items`,
    parameters.slice(0, 9),
  );
  await growth.admin.query(
    `${itemCte}
     INSERT INTO dbos.operation_outputs (workflow_uuid, function_id, function_name, output, error)
     SELECT items.workflow_uuid, generated.step_id, 'growth.work_client.step', $9::text, NULL
     FROM items
     CROSS JOIN LATERAL generate_series(1, items.step_count) AS generated(step_id)`,
    parameters,
  );
}

async function deleteFixture(prefix: string): Promise<void> {
  for (const relation of ['operation_outputs', 'workflow_input', 'workflow_output', 'workflow_status']) {
    await db.admin.query(`DELETE FROM dbos.${relation} WHERE workflow_uuid LIKE $1`, [`${prefix}%`]);
  }
}

async function runStatusAndSteps(repetition: number): Promise<void> {
  const id = workflowId(repetition);
  expect(await client.getWorkflow(id)).toMatchObject({ workflowID: id, status: 'SUCCESS' });
  expect(await client.listWorkflowSteps(id, { limit: pageLimit, offset: 0 })).toHaveLength(pageLimit);
  expect(await client.listWorkflowSteps(id, { limit: pageLimit, offset: pageLimit })).toHaveLength(
    seededStepCount - pageLimit,
  );
}

test('Work client status and step reads stay within their bound as workflow history grows', async () => {
  const report = await checkGrowth(db, {
    name: 'work client status and step reads',
    scales,
    repetitions,
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    grow: (growth, scale, previous) => seedScale(growth, readPrefix, scale, previous),
    warmup: (_growth, _scale, repetition) => runStatusAndSteps(repetition),
    operation: (_growth, _scale, repetition) => runStatusAndSteps(repetition),
  });
  expect(report.samples).toHaveLength(scales.length);
  console.log(
    report.name,
    JSON.stringify(
      report.samples.map(({ scale, cost: { rows, blocks, statements } }) => ({ scale, rows, blocks, statements })),
    ),
  );
}, 180_000);

test('Work step reads treat nonexistent IDs and superseded Realm aliases as absent', async () => {
  await seedScale(db, absencePrefix, scales[0], 0);
  expect(await client.listWorkflowSteps(workflowId(0, absencePrefix), { limit: pageLimit })).toHaveLength(pageLimit);
  expect(await client.listWorkflowSteps(workflowId(100, absencePrefix), { limit: pageLimit })).toBeUndefined();
  expect(
    await client.listWorkflowSteps(`realm:leave:${genericRealm}:${genericMember}`, { limit: pageLimit }),
  ).toBeUndefined();
}, 30_000);
