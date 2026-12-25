import { expect, test } from 'bun:test';
import pg from 'pg';
import { installDbosSchema, migrate } from '../../scripts/database.ts';
import { WORKFLOW_RETENTION_SELECTOR_INDEX } from '../../src/work/retention-selector.ts';

test('the migrated SDK table retains the workflow selector through repeated setup', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client(url);
  await client.connect();
  try {
    const selector = async () => {
      const result = await client.query<{ indexdef: string }>(
        `SELECT indexdef FROM pg_indexes
         WHERE schemaname='dbos' AND tablename='workflow_status' AND indexname=$1`,
        [WORKFLOW_RETENTION_SELECTOR_INDEX],
      );
      return result.rows[0]?.indexdef;
    };
    const installed = await selector();
    expect(installed).toContain('(application_name, completed_at, workflow_uuid)');
    for (const status of ['SUCCESS', 'ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED']) {
      expect(installed).toContain(`'${status}'`);
    }
    migrate(url);
    expect(await selector()).toBe(installed);
    installDbosSchema(url);
    expect(await selector()).toBe(installed);
  } finally {
    await client.end();
  }
}, 120_000);
