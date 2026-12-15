import { expect, test } from 'bun:test';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { SEMANTIC_ERASURE_SCHEDULED } from '../../src/semantic/account-erasure.ts';
import { readSemanticErasureCustody } from '../../src/semantic/account-erasure-custody.ts';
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
    const workflow = await until('active local work', async () => {
      const { rows } = await f.db.admin.query<{ workflow_id: string }>(
        `SELECT p.workflow_id FROM semantic.erasure_progress p
         JOIN dbos.workflow_status w ON w.workflow_uuid=p.workflow_id
         WHERE p.route=$1 AND p.account_id=$2 AND p.state='local'
           AND w.name='semantic.erasure.local' AND w.queue_name='effects'
           AND w.queue_partition_key=$3 AND w.status='PENDING'`,
        [...account, `semantic_erasure_local:${partition}:work`],
      );
      return rows[0]?.workflow_id;
    });
    // A different claimant cannot convert the same pending signal into another local pass.
    expect(await readSemanticErasureCustody(f.db.pool, former.accountId, workflow + ':other')).toEqual({
      state: 'pending',
      reason: 'local-cleanup',
    });
    expect(await readSemanticErasureCustody(f.db.pool, former.accountId, workflow)).toEqual({
      state: 'pending',
      reason: 'local-cleanup',
      resumeLocal: true,
    });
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
           AND w.name='effect' AND w.queue_name='effects' AND w.queue_partition_key=$5 AND w.status='SUCCESS' LIMIT 1`,
        [
          partition,
          former.accountId,
          SEMANTIC_ERASURE_SCHEDULED,
          receipt!.position,
          `semantic_erasure_local:${partition}`,
        ],
      );
      return rows[0];
    });
    await until('resumed local page and subsequent custody on the exact account and time', async () => {
      const [owner] = await pendingCustodyOwners(f.db.admin, [former.accountId]);
      if (!owner || owner.root_id !== workflow || owner.turn < first.turn) return;
      const candidates = [owner.owner];
      if (owner.turn > first.turn) candidates.push(erasureWorkId(former.accountId, owner.at, owner.turn - 1));
      const { rows } = await f.db.admin.query(
        `SELECT 1 FROM dbos.operation_outputs cue
         WHERE cue.workflow_uuid=ANY($1::text[]) AND cue.function_name='semantic.erasure.custody.step'
           AND cue.error IS NULL AND cue.output::jsonb->'json'->>'resumeLocal'='true'
           AND EXISTS (SELECT FROM dbos.operation_outputs local_page
             WHERE local_page.workflow_uuid=cue.workflow_uuid AND local_page.function_id>cue.function_id
               AND local_page.function_name='semantic.erasure.local.step' AND local_page.error IS NULL
               AND local_page.output::jsonb->'json'->>'localComplete'='true'
               AND EXISTS (SELECT FROM dbos.operation_outputs settled
                 WHERE settled.workflow_uuid=cue.workflow_uuid AND settled.function_id>local_page.function_id
                   AND settled.function_name='semantic.erasure.custody.step' AND settled.error IS NULL
                   AND settled.output::jsonb->'json'->>'reason' IN ('source-progress','producer-contract-unavailable')))
         LIMIT 1`,
        [candidates],
      );
      return rows[0];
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
  } finally {
    try {
      if (held) holder.release(true);
      await worker?.crash();
    } finally {
      await f.close();
    }
  }
}, 900_000);
