import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { createWorkClient } from '../../src/work/client.ts';

test('legacy leave discovery matches exact large reservations and leaves a newer unmatched parent alone', async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL must name the Work test database');
  const pool = new Pool({ connectionString: databaseUrl });
  const realmId = crypto.randomUUID();
  const memberAccountId = crypto.randomUUID();
  const prefix = `legacy-wide-reservation:${realmId}`;
  const parent = `${prefix}:parent`;
  const unmatched = `${prefix}:unmatched`;
  const child = `${prefix}:child`;
  const common = Array.from({ length: 256 }, (_, block) =>
    createHash('sha256').update(`${prefix}:${block}`).digest('hex'),
  ).join('');
  const reservationId = `${common}:selected`;
  const locator = `realm:leave:${realmId}:${memberAccountId}`;
  let client: Awaited<ReturnType<typeof createWorkClient>> | undefined;

  async function insert(id: string, name: string, input: object, created: number) {
    await pool.query(
      `INSERT INTO dbos.workflow_status
         (workflow_uuid, status, name, authenticated_roles, recovery_attempts, created_at, updated_at)
       VALUES ($1, 'SUCCESS', $2, '[]', 0, $3, $3)`,
      [id, name, created],
    );
    await pool.query('INSERT INTO dbos.workflow_input(workflow_uuid, inputs) VALUES ($1, $2)', [
      id,
      JSON.stringify({ json: [input], __dbos_serializer: 'superjson' }),
    ]);
  }

  try {
    client = await createWorkClient(databaseUrl, pool);
    await insert(parent, 'community.leave', { realmId, memberAccountId, reservationId }, 1);
    await insert(unmatched, 'community.leave', { realmId, memberAccountId, reservationId: `${common}:different` }, 3);
    await insert(child, 'accounts.membership', { principal: { id: realmId }, memberAccountId, reservationId }, 2);
    await pool.query(
      `INSERT INTO dbos.operation_outputs (workflow_uuid, function_id, function_name)
       VALUES ($1, 1, 'wide-reservation-child')`,
      [child],
    );
    expect(await client.discoverLegacyLeaveChild(locator)).toBe(child);
    const options = { limit: 10, offset: 0 };
    const steps = await client.listWorkflowSteps(child, options);
    expect(steps?.map(({ name }) => name)).toEqual(['wide-reservation-child']);
    expect(await client.listWorkflowSteps(locator, options)).toEqual(steps);
    await pool.query('DELETE FROM dbos.workflow_input WHERE workflow_uuid = $1', [parent]);
    expect(await client.discoverLegacyLeaveChild(locator)).toBeNull();
    expect(await client.listWorkflowSteps(locator, options)).toEqual(await client.listWorkflowSteps(prefix, options));
  } finally {
    try {
      if (client) {
        const ids = [parent, unmatched, child];
        await pool.query('DELETE FROM dbos.operation_outputs WHERE workflow_uuid = $1', [child]);
        await pool.query('DELETE FROM dbos.workflow_input WHERE workflow_uuid = ANY($1::text[])', [ids]);
        await pool.query('DELETE FROM dbos.workflow_status WHERE workflow_uuid = ANY($1::text[])', [ids]);
      }
    } finally {
      try {
        await client?.close();
      } finally {
        await pool.end();
      }
    }
  }
});
