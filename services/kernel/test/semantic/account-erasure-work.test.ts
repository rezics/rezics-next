import { expect, test } from 'bun:test';
import { synchronizeAccountAgent } from '../../src/access/account-agent-effect.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { SEMANTIC_ERASURE_SCHEDULED } from '../../src/semantic/account-erasure.ts';
import { advanceSemanticErasureCustody } from '../../src/semantic/account-erasure-custody.ts';
import { accountErasureFixture } from './support/account-erasure-fixture.ts';
import { erasureWorkId } from '../../src/semantic/account-erasure-owner.ts';
import { accountErasureWorker } from './support/account-erasure-worker.ts';
import { pendingCustodyOwners } from './support/pending-custody-owners.ts';

async function until<T>(stage: string, inspect: () => Promise<T | undefined>, timeout = 300_000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const result = await inspect();
    if (result !== undefined) return result;
    if (Date.now() >= deadline) throw new Error(`Semantic erasure did not reach ${stage}`);
    await Bun.sleep(100);
  }
}

test('eight pending custody homes release ordinary effects and a late owner reopens the original account obligation', async () => {
  const f = await accountErasureFixture();
  const holder = await f.db.admin.connect();
  let held = true;
  let worker: Awaited<ReturnType<typeof accountErasureWorker>> | undefined;
  try {
    const creator = await f.author();
    const former = await f.person();
    const response = await f.call(creator, 'POST', '/v1/contexts', { labels: { en: 'Historical owners' } });
    expect(response.status).toBe(201);
    const id = response.body.context.id as string;
    const resource = { route: routeOf(id)!, id };
    const grant = {
      resource,
      subject: { kind: 'account', id: former.accountId },
      role: 'semantic.context.owner',
      valid: '(,)',
    };
    expect((await f.call(creator, 'POST', '/v1/roleGrants', grant)).status).toBe(201);
    const home = partitionOf(resource.route);
    const route = routeOf(former.accountId)!;
    const partition = partitionOf(route);
    // Eight independent homes fill the ordinary effects worker budget if any
    // account holds its worker while waiting indefinitely for custody.
    const homes = new Set([partition]);
    const others: (typeof former)[] = [];
    for (let n = 0; n < 16 && homes.size < 8; n++) {
      const candidate = await f.person();
      const home = partitionOf(routeOf(candidate.accountId)!);
      if (homes.has(home)) continue;
      homes.add(home);
      others.push(candidate);
    }
    expect(homes.size).toBe(8);
    const accounts = [former.accountId, ...others.map((other) => other.accountId)];
    // Hold back the final original-slot receipt in this isolated database. Every account has a
    // real account-agent transaction. Without its custody the owner must release its worker seat.
    for (const accountId of accounts) await synchronizeAccountAgent(f.db.pool, accountId);
    await f.db.admin.query(`CREATE FUNCTION public.hold_final_semantic_copy() RETURNS trigger LANGUAGE plpgsql AS
      $$BEGIN RETURN NULL; END$$;
      CREATE TRIGGER hold_final_semantic_copy BEFORE UPDATE ON semantic.erasure_shared_custody
      FOR EACH ROW WHEN (NEW.state='verified') EXECUTE FUNCTION public.hold_final_semantic_copy()`);
    const inspectRole = () =>
      f.db.admin.query<{ position: string; minimized: boolean; resolved: boolean }>(
        `SELECT l.delivery_position::text AS position,l.state='minimized' AS minimized,
           EXISTS (SELECT FROM semantic.erasure_inbox i
             WHERE i.route=$5 AND i.account_id=l.account_id AND i.source_partition=l.partition_no
               AND i.store=l.store AND i.role=l.role AND i.record_key=l.record_key
               AND i.delivery_position=l.delivery_position AND i.late AND i.state='resolved') AS resolved
         FROM semantic.erasure_locator l JOIN semantic.context c ON c.route=$1 AND c.erasure_key=l.record_key
         WHERE l.partition_no=$2 AND c.context_id=$3 AND l.account_id=$4 AND l.role='owner' AND l.store='context'`,
        [resource.route, home, id, former.accountId, route],
      );
    worker = await accountErasureWorker(f.db.url);
    const initial = await until('enrolled owner', async () => (await inspectRole()).rows[0]);
    // Reproduce a concurrent reader delaying only the exact production
    // Access DELETE. Every enrollment and wake is still a native operation.
    await holder.query('BEGIN');
    const existing = await holder.query(
      `SELECT 1 FROM access.resource_role_grant
       WHERE route=$1 AND resource_id=$2 AND subject_kind='identity' AND subject_id=$3
         AND subject_role='' AND grant_role='semantic.context.owner' AND valid='(,)'::tstzrange FOR KEY SHARE`,
      [resource.route, id, former.accountId],
    );
    expect(existing.rowCount).toBe(1);
    const deletion = await f.tombstone(former);
    const account = [route, former.accountId];
    // Keep the observed owner stable for both claims without holding up the
    // next page or releasing the earlier grant lock after this observation.
    await holder.query('SAVEPOINT observed_owner');
    const observed = await until('active local work', async () => {
      const { rows } = await holder.query<{ workflow_id: string; job_id: string; inputs: string }>(
        `SELECT p.workflow_id,p.job_id,i.inputs::text FROM semantic.erasure_progress p
         JOIN dbos.workflow_status w ON w.workflow_uuid=p.workflow_id
         JOIN dbos.workflow_input i ON i.workflow_uuid=w.workflow_uuid
         WHERE p.route=$1 AND p.account_id=$2 AND p.state='local'
           AND w.name='semantic.erasure.local' AND w.queue_name='effects'
           AND w.queue_partition_key=$3 AND w.status='PENDING' FOR SHARE OF p SKIP LOCKED`,
        [...account, `semantic_erasure_local:${partition}:work`],
      );
      return rows[0];
    });
    expect(observed.inputs).toContain(observed.job_id);
    expect(observed.inputs).not.toContain(former.accountId);
    expect(observed.workflow_id).not.toContain(former.accountId);
    const workflow = erasureWorkId(observed.job_id, 0);
    // A different claimant cannot convert the same pending signal into another local pass.
    expect(await advanceSemanticErasureCustody(f.db.pool, observed.job_id, observed.workflow_id + ':other')).toEqual({
      state: 'pending',
      reason: 'local-cleanup',
    });
    expect(await advanceSemanticErasureCustody(f.db.pool, observed.job_id, observed.workflow_id)).toEqual({
      state: 'pending',
      reason: 'local-cleanup',
      resumeLocal: true,
    });
    await holder.query('ROLLBACK TO SAVEPOINT observed_owner');
    const first = await until('committed initial custody handoff', async () => {
      const [owner] = await pendingCustodyOwners(f.db.admin, [former.accountId]);
      if (owner?.delayed) return owner;
    });
    expect(first.root_id).toBe(workflow);
    expect(first.turn).toBeGreaterThan(0);
    expect((await inspectRole()).rows).toMatchObject([{ position: initial.position, minimized: true }]);
    // The exact authorized interval was still present when the worker
    // sealed the first owner. Its former occurrence cannot predate release.
    const prior = await holder.query(
      `SELECT 1 FROM access.resource_role_grant g
        WHERE g.route=$1 AND g.resource_id=$2 AND g.subject_kind='identity' AND g.subject_id=$3
          AND g.subject_role='' AND g.grant_role='semantic.context.owner' AND g.valid='(,)'::tstzrange
          AND NOT EXISTS(SELECT FROM access.resource_role_provenance p WHERE p.route=g.route
             AND p.resource_id=g.resource_id AND p.account_id=g.subject_id AND p.side='former')`,
      [resource.route, id, former.accountId],
    );
    expect(prior.rowCount).toBe(1);
    const {
      rows: [receipt],
    } = await f.db.admin.query<{ position: string }>(
      'SELECT position::text FROM core.partition WHERE partition_no=$1',
      [partition],
    );

    // Access itself removes the old interval. Its real former occurrence
    // must reopen the native account even after the local frontier was sealed.
    await holder.query('ROLLBACK');
    holder.release();
    held = false;
    await until('committed former owner enrollment', async () => {
      const { rows } = await f.db.admin.query(
        `SELECT 1 FROM access.resource_role_provenance p
           JOIN semantic.context_role_enrollment e USING(route,occurrence)
          WHERE p.route=$1 AND p.resource_id=$2 AND p.account_id=$3 AND p.side='former' AND p.delivery='delivered'
            AND e.side=p.side AND e.source_transaction=p.source_transaction
            AND NOT EXISTS(SELECT FROM access.resource_role_grant g WHERE g.route=p.route AND g.resource_id=p.resource_id
              AND g.subject_kind='identity' AND g.subject_id=p.account_id AND g.grant_role=p.grant_role)
          LIMIT 1`,
        [resource.route, id, former.accountId],
      );
      return rows[0];
    });
    await until('late role delivery', async () => {
      const role = (await inspectRole()).rows[0];
      if (role?.resolved && role.minimized && BigInt(role.position) > BigInt(initial.position)) return true;
    });
    await until('registered late owner relay', async () => {
      const { rows } = await f.db.admin.query(
        `SELECT 1 FROM access.resource_role_provenance p
          JOIN semantic.context_role_enrollment e USING(route,occurrence)
          JOIN editorial.write_basis b ON b.partition_no=$4 AND b.epoch=e.epoch AND b.position=e.position
            AND b.transaction_id=e.enrollment_transaction AND e.source_transaction=p.source_transaction AND e.side=p.side
          JOIN core.outbox o ON o.partition_no=b.partition_no AND o.epoch=b.epoch AND o.position=b.position
          JOIN dbos.workflow_status w ON
            w.workflow_uuid='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':semantic_erasure_locator'
          WHERE p.route=$1 AND p.resource_id=$2 AND p.account_id=$3 AND p.side='former'
            AND o.type='com.rezics.access.context-role-delivery-advanced.v1'
            AND w.name='effect' AND w.queue_name='locator-effects' AND w.status='SUCCESS'
          LIMIT 1`,
        [resource.route, id, former.accountId, home],
      );
      return rows[0];
    });
    await until('short wake completion on the original effect key', async () => {
      const { rows } = await f.db.admin.query(
        `SELECT 1 FROM core.outbox o JOIN dbos.workflow_status w
           ON w.workflow_uuid='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':semantic_erasure_local'
         WHERE o.partition_no=$1 AND o.subject=$2 AND o.type=$3 AND o.position>$4
           AND o.data=jsonb_build_object('jobId',o.subject)
           AND w.name='effect' AND w.queue_name='effects' AND w.queue_partition_key=$5 AND w.status='SUCCESS' LIMIT 1`,
        [
          partition,
          observed.job_id,
          SEMANTIC_ERASURE_SCHEDULED,
          receipt!.position,
          `semantic_erasure_local:${partition}`,
        ],
      );
      return rows[0];
    });
    // A replayed wake must not authorize the right counter with the wrong schedule.
    expect(
      await advanceSemanticErasureCustody(
        f.db.pool,
        observed.job_id,
        erasureWorkId(observed.job_id, first.turn, 'ready'),
      ),
    ).toEqual({ state: 'pending', reason: 'local-cleanup' });
    // A legitimate replay can now span several turns. Follow only the exact
    // successful chain from the observed delayed owner, eight turns at a time.
    let next = first.turn;
    let resumed = false,
      complete = false;
    await until('resumed local page and subsequent custody on the exact account and time', async () => {
      const [owner] = await pendingCustodyOwners(f.db.admin, [former.accountId]);
      if (!owner || owner.root_id !== workflow || owner.turn <= next) return;
      const through = Math.min(owner.turn - 1, next + 7);
      const ids: string[] = [];
      for (let turn = next; turn <= through; turn++) {
        ids.push(
          erasureWorkId(observed.job_id, turn),
          erasureWorkId(observed.job_id, turn, 'ready'),
        );
      }
      const { rows } = await f.db.admin.query<{
        workflow_uuid: string;
        function_name: string;
        result: { state?: string; reason?: string; resumeLocal?: boolean; localComplete?: boolean } | null;
      }>(
        `SELECT w.workflow_uuid,o.function_name,CASE WHEN o.function_name<>'semantic.erasure.custody.defer' THEN o.output::jsonb->'json' END AS result
          FROM unnest($1::text[]) WITH ORDINALITY i(id,n)
          JOIN dbos.workflow_status w ON w.workflow_uuid=i.id
          JOIN dbos.operation_outputs o ON o.workflow_uuid=w.workflow_uuid
          WHERE w.status='SUCCESS' AND w.name='semantic.erasure.local'
            AND w.queue_partition_key=$2 AND w.queue_name='effects' AND o.error IS NULL
            AND o.function_name IN ('semantic.erasure.custody.step','semantic.erasure.local.step','semantic.erasure.custody.defer')
          ORDER BY i.n,o.function_id`,
        [ids, first.queue_partition_key],
      );
      while (next <= through) {
        const delayed = erasureWorkId(observed.job_id, next);
        const ready = erasureWorkId(observed.job_id, next, 'ready');
        const paid = rows.filter((r) => r.workflow_uuid === ready || r.workflow_uuid === delayed);
        if (!paid.length) return;
        expect(new Set(paid.map((r) => r.workflow_uuid)).size).toBe(1);
        if (next === first.turn) expect(paid[0]!.workflow_uuid).toBe(first.owner);
        expect(paid.at(-1)?.function_name).toBe('semantic.erasure.custody.defer');
        const pages = paid.filter(
          (r) => r.function_name === 'semantic.erasure.local.step' || r.result?.reason === 'source-progress',
        );
        expect(pages.length).toBeLessThanOrEqual(8);
        expect(paid.length).toBeLessThanOrEqual(17);
        for (const { function_name, result } of paid) {
          if (function_name === 'semantic.erasure.custody.step' && result?.state === 'pending') {
            if (result.resumeLocal === true) {
              resumed = true;
              complete = false;
            }
            if (complete && (result.reason === 'source-progress' || result.reason === 'producer-contract-unavailable'))
              return true;
          }
          if (resumed && function_name === 'semantic.erasure.local.step' && result?.localComplete === true)
            complete = true;
        }
        next++;
      }
    });
    for (const other of others) await f.tombstone(other);
    await until(
      'eight independently scheduled custody checks',
      async () => {
        const owners = await pendingCustodyOwners(f.db.admin, accounts);
        if (owners.length === 8 && owners.every((owner) => owner.delayed)) return owners;
      },
      600_000,
    );
    // Require a real, unrelated effect that arrived after all active sleeps
    // would have exhausted the executor's ordinary queue.
    const fresh = await f.person();
    await until(
      'ordinary account activation effect',
      async () => {
        const { rows } = await f.db.admin.query(
          `SELECT 1 FROM core.outbox o JOIN dbos.workflow_status w
           ON w.workflow_uuid='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':account_agent'
         WHERE o.partition_no=$1 AND o.subject=$2 AND o.type='com.rezics.access.actor-activated.v1'
           AND w.name='effect' AND w.queue_name='effects' AND w.status='SUCCESS' LIMIT 1`,
          [partitionOf(routeOf(fresh.accountId)!), fresh.accountId],
        );
        return rows[0];
      },
      30_000,
    );
    for (const accountId of accounts) {
      const status = await f.status(accountId);
      expect(status?.participants.semantic).toEqual({ outcome: 'pending', retained: [] });
      expect(status?.completedAt).toBeNull();
    }
    const status = await f.status(former.accountId);
    expect(status?.at).toBe(deletion.status!.at);
    expect(status?.participants.semantic).toEqual({ outcome: 'pending', retained: [] });
    expect(status?.completedAt).toBeNull();
    await f.db.admin.query(`DROP TRIGGER hold_final_semantic_copy ON semantic.erasure_shared_custody;
      DROP FUNCTION public.hold_final_semantic_copy()`);
    await until('custody after the missing native receipt becomes available', async () => {
      const state = await f.status(others[0]!.accountId);
      if (state?.participants.semantic?.outcome === 'erased') return true;
    });
  } finally {
    try {
      if (held) holder.release(true);
      await worker?.crash();
    } finally {
      await f.close();
    }
  }
}, 900_000);
