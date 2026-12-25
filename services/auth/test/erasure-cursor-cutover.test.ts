import { expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { clientAuthority, completeDeletedClientReductionOwner } from '../src/account-workflows.ts';
import { installNativeRoleProducer } from '../src/erasure-coverage.ts';
import { requireErasureCursorVersion } from '../src/erasure-cursor-cutover.ts';
import type { TrustedAccessPorts } from '../src/index.ts';
import { capture, costOf } from '../../kernel/test/support/growth.ts';
import { openAuthGrowthDatabase } from './support/auth-growth-database.ts';

const id = (n: number) => `owner-${String(n).padStart(6, '0')}`;
const deny = (): never => {
  throw new Error('Denied');
};

test('coverage and reduction resume bounded ordinal pages after an owner disappears', async () => {
  const samples: { statements: number; rows: number }[] = [];
  for (const scale of [128, 1024, 8192]) {
    const fixture = testDatabase();
    const db = await openAuthGrowthDatabase(fixture.url);
    try {
      installNativeRoleProducer(db.pool);
      const marker = (await db.admin.query('SELECT * FROM auth_erasure_cursor_cutover WHERE singleton')).rows[0];
      expect(marker).toMatchObject({ writer_version: 2, phase: 'done', after_key: null, after_client: null });
      expect(marker.completed_at).toBeInstanceOf(Date);

      // Insert in reverse key order so an account-ID seek cannot impersonate an ordinal seek.
      await db.admin.query(
        `INSERT INTO "user" (id,name,"emailVerified")
         SELECT 'owner-'||lpad(i::text,6,'0'),'',false FROM generate_series(1,$1::int) i ORDER BY i DESC`,
        [scale],
      );
      await db.admin.query(`INSERT INTO auth_client(client_id,first_party,scopes) VALUES ('live',false,ARRAY['read']);
        INSERT INTO auth_consent(account_id,client_id,scopes)
          SELECT id,'live',ARRAY['read'] FROM "user" ORDER BY traversal_ordinal`);
      await db.admin.query(
        `INSERT INTO auth_client_coverage(client_id,after_ordinal,ready_after)
         SELECT 'live',traversal_ordinal,now() FROM "user" WHERE id=$1`,
        [id(101)],
      );
      await expect(db.admin.query("UPDATE auth_client_coverage SET legacy_after_account='old-worker'")).rejects.toThrow(
        'version refused',
      );
      const removed = await db.admin.query('DELETE FROM "user" WHERE id=$1 RETURNING traversal_ordinal', [id(101)]);
      await db.admin.query(`INSERT INTO "user"(id,name,"emailVerified") VALUES ('aaa-late','',false)`);
      expect(
        (await db.admin.query('SELECT id FROM "user" WHERE traversal_ordinal=$1', [removed.rows[0].traversal_ordinal]))
          .rows,
      ).toEqual([]);
      await db.admin.query('ANALYZE');

      const { internal } = clientAuthority(db.pool, {} as TrustedAccessPorts, deny, (v) => v as string[]);
      const cover = () => internal.backfillClientIssuance({ clientId: 'live', limit: 100 });
      const coverage = await capture(db, cover);
      const coverageCost = costOf(coverage.capture);
      expect(coverageCost.statements).toBeLessThanOrEqual(10);
      expect(coverageCost.rows).toBeLessThanOrEqual(400);
      expect(coverageCost.blocks).toBeLessThanOrEqual(1600);
      const ordinal = async (owner: string) =>
        (await db.admin.query('SELECT traversal_ordinal FROM "user" WHERE id=$1', [owner])).rows[0].traversal_ordinal;
      expect(coverage.value).toEqual({ next: await ordinal(id(1)), ready: false });
      expect(await cover()).toEqual({ next: null, ready: true });
      expect(
        (await db.admin.query("SELECT after_ordinal FROM auth_client_coverage WHERE client_id='live'")).rows[0],
      ).toEqual({ after_ordinal: await ordinal('aaa-late') });

      // The deleted user's consent survives on its own ordinal until its delayed drain.
      const reduction = { clientId: 'live', operationId: 'live-operation', firstParty: false, scopes: [] };
      await internal.beginClientReduction(reduction);
      const consentOrdinal = async (owner: string) =>
        (
          await db.admin.query("SELECT traversal_ordinal FROM auth_consent WHERE client_id='live' AND account_id=$1", [
            owner,
          ])
        ).rows[0].traversal_ordinal;
      const after = await consentOrdinal(id(102));
      await db.admin.query('UPDATE auth_client_reduction_progress SET after_ordinal=$1 WHERE operation_id=$2', [
        after,
        reduction.operationId,
      ]);
      const measured = await capture(db, () => internal.clientReductionPage({ ...reduction, after, limit: 100 }));
      expect(measured.value.items).toEqual(Array.from({ length: 100 }, (_, i) => id(101 - i)));
      expect(measured.value.next).toBe(await consentOrdinal(id(2)));
      const cost = costOf(measured.capture);
      expect(cost.statements).toBeLessThanOrEqual(10);
      expect(cost.rows).toBeLessThanOrEqual(110);
      expect(cost.blocks).toBeLessThanOrEqual(160);
      samples.push(cost);
    } finally {
      await db.close();
      fixture.close();
    }
  }
  expect(new Set(samples.map((cost) => cost.statements)).size).toBe(1);
  expect(new Set(samples.map((cost) => cost.rows)).size).toBe(1);
}, 180000);

test('DBOS refuses an old recovered worker and persists only ordinal page boundaries', async () => {
  const fixture = testDatabase();
  const pool = new Pool({ connectionString: fixture.url });
  try {
    installNativeRoleProducer(pool);
    await pool.query(`INSERT INTO auth_client(client_id,first_party,scopes) VALUES ('worker',false,ARRAY['read']);
      INSERT INTO auth_client_coverage(client_id,ready) VALUES ('worker',true);
      INSERT INTO "user"(id,name,"emailVerified") VALUES ('z-first','',false),('a-second','',false);
      INSERT INTO auth_consent(account_id,client_id,scopes) VALUES ('z-first','worker',ARRAY['read']),('a-second','worker',ARRAY['read'])`);
    const acknowledgeDeleted = (accountId: string) =>
      completeDeletedClientReductionOwner(pool, async (id) => ({ accountId: id, state: 'deleted' }), {
        clientId: 'worker',
        operationId: 'operation',
        accountId,
      });
    const authority = clientAuthority(pool, {} as TrustedAccessPorts, deny, (v) => v as string[]);
    await authority.internal.beginClientReduction({
      clientId: 'worker',
      operationId: 'operation',
      scopes: [],
      firstParty: false,
    });
    await expect(pool.query('UPDATE auth_client_reduction_progress SET completed=true')).rejects.toThrow(
      'version refused',
    );
    const run = DBOS.registerWorkflow(
      async (version: number) => {
        return DBOS.runStep(
          async () => {
            const connection = await pool.connect();
            try {
              await requireErasureCursorVersion(connection, version);
            } finally {
              connection.release();
            }
            return authority.internal.clientReductionPage({
              clientId: 'worker',
              operationId: 'operation',
              after: '',
              limit: 1,
            });
          },
          { name: 'ordinal-page', retriesAllowed: false },
        );
      },
      { name: 'cursor-worker' },
    );
    DBOS.setConfig({
      name: 'auth-cursor-test',
      systemDatabaseUrl: fixture.url,
      systemDatabaseSchemaName: 'auth_dbos',
      logLevel: 'warn',
    });
    await DBOS.launch();
    const old = await DBOS.startWorkflow(run, { workflowID: 'old-worker' })(1);
    await expect(old.getResult()).rejects.toThrow('version refused');
    const recovered = await DBOS.rewindWorkflow('old-worker', { startStep: 0 });
    await expect(recovered.getResult()).rejects.toThrow('version refused');
    const current = await DBOS.startWorkflow(run, { workflowID: 'current-worker' })(2);
    const page = await current.getResult();
    expect(page.items).toEqual(['z-first']);
    expect(page.next).toMatch(/^\d+$/);
    // A returned boundary cannot skip an owner that has not acknowledged.
    await expect(
      authority.internal.clientReductionPage({
        clientId: 'worker',
        operationId: 'operation',
        after: page.next!,
        limit: 1,
      }),
    ).rejects.toThrow();
    expect(await acknowledgeDeleted('z-first')).toBe(true);
    const last = await authority.internal.clientReductionPage({
      clientId: 'worker',
      operationId: 'operation',
      after: page.next!,
      limit: 1,
    });
    expect(last).toEqual({ items: ['a-second'], next: null });
    await expect(
      authority.internal.finishClientReduction({
        clientId: 'worker',
        operationId: 'operation',
        scopes: [],
        firstParty: false,
      }),
    ).rejects.toThrow();
    expect(await acknowledgeDeleted('a-second')).toBe(true);
    await authority.internal.finishClientReduction({
      clientId: 'worker',
      operationId: 'operation',
      scopes: [],
      firstParty: false,
    });
    const saved = (await pool.query('SELECT * FROM auth_client_reduction_progress')).rows[0];
    expect(saved.completed).toBe(true);
    expect(saved.after_ordinal).toBe(saved.terminal_ordinal);
    expect(JSON.stringify(saved)).not.toContain('z-first');
    expect(JSON.stringify(saved)).not.toContain('a-second');
  } finally {
    await DBOS.shutdown({ deregister: true });
    await pool.end();
    fixture.close();
  }
}, 60000);
