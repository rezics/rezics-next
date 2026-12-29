import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { verifyCurrentHistoryReceiving } from '../../src/history/adapters/receiving.ts';
import { observeSemanticLinkOutboxReadiness } from '../../src/history/adapters/semantic-link-consumer.ts';
import { encodeLocator } from '../../src/history/contract/index.ts';
import { anchorRoute, partitionOf, routeOf } from '../../src/route/route.ts';
import { LINKS_CHANGED } from '../../src/semantic/events.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { accountErasureFixture } from '../semantic/support/account-erasure-fixture.ts';
import { startIdentityWorkProcess } from '../support/identity-work-process.ts';
import { testRouteKey } from '../support/test-kernel.ts';

async function until<T>(read: () => Promise<T>, ready: (value: T) => boolean, seconds = 30): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  let current = await read();
  while (!ready(current) && Date.now() < deadline) {
    await Bun.sleep(25);
    current = await read();
  }
  return current;
}

test('default account History stages an exact relation behind a pending receipt and resumes after restart', async () => {
  const f = await accountErasureFixture();
  try {
    const registrationRouteKey = new Uint8Array(32).fill(91);
    const registrationKey = Array.from({ length: 32768 }, (_, i) => `link_author_${i}`).find(
      (key) => partitionOf(anchorRoute(registrationRouteKey, `access.registration:${key}`)) === 0,
    );
    expect(registrationKey).toBeDefined();
    const author = await f.author(registrationKey);
    const person = await f.call(author, 'POST', '/v1/subjects', {
      type: 'schema:Person',
      labels: { en: 'Link target' },
    });
    expect(person.status).toBe(201);
    const route = routeOf(author.accountId)!;
    const partition = partitionOf(route);
    expect(partition).toBe(0);
    const routeKey = testRouteKey();
    let key: string | undefined;
    for (let attempt = 0; attempt < 100_000; attempt++) {
      const candidate = randomUUID();
      if (partitionOf(subjectTarget(routeKey, author.accountId, candidate).route) === partition) {
        key = candidate;
        break;
      }
    }
    expect(key).toBeDefined();
    const book = await f.call(
      author,
      'POST',
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: 'Account History relation' },
        statements: {
          'schema:author': [
            { property: { id: 'schema:author' }, value: { type: 'value', content: person.body.subject.id } },
          ],
        },
      },
      { 'idempotency-key': JSON.stringify(key) },
    );
    expect(book.status).toBe(201);
    const [event] = (
      await f.db.admin.query<{ position: string; event_seq: number }>(
        'SELECT position::text,event_seq FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type=$3',
        [partition, book.body.subject.id, LINKS_CHANGED],
      )
    ).rows;
    const locator = {
      artifactType: 'outbox-event/v1' as const,
      partitionNo: partition,
      position: BigInt(event!.position),
      eventSeq: event!.event_seq,
    };
    const encoded = Buffer.from(encodeLocator(locator));
    const { rows: accounts } = await f.db.admin.query<{ accountRoute: number; accountId: string; roles: number }>(
      `SELECT account_route AS "accountRoute",account_id AS "accountId",roles FROM core.history_locator
       WHERE partition_no=$1 AND artifact_type='outbox-event/v1' AND locator=$2`,
      [partition, encoded],
    );
    expect(accounts).toContainEqual(expect.objectContaining({ accountId: author.accountId, accountRoute: route }));

    const searchPrefix = `link-proof-${randomUUID().replaceAll('-', '')}`;
    const start = (modules: readonly string[]) =>
      startIdentityWorkProcess({
        databaseUrl: f.db.url,
        routeKey: Buffer.from(routeKey).toString('base64url'),
        searchPrefix,
        executorId: `link-receiving-${randomUUID()}`,
        workModules: modules,
        effectsRelay: true,
      });
    const worker = await start(['semantic']);
    try {
      const readiness = await until(
        () => observeSemanticLinkOutboxReadiness(f.db.pool, locator),
        (state) => state.ready,
      );
      expect(readiness).toEqual({ ready: true });
    } finally {
      await worker.stop();
    }
    // The Link slot is a transfer. Its proof of completed local custody
    // belongs to the same-position original, even after a process restart.
    const coordinateReceipt = (enabled: boolean) =>
      f.db.admin.query(
        `UPDATE core.history_event_consumer h SET coordinate_only=$4
           FROM semantic.erasure_delivery d, core.history_event_consumer companion
          WHERE (h.partition_no,h.position,h.event_seq,h.consumer)=($1,$2,0,'semantic_erasure_locator')
            AND h.state='completed' AND h.coordinate_only <> $4
            AND (d.partition_no,d.source_position)=(h.partition_no,h.position)
            AND d.complete AND d.original_transaction_id IS NOT NULL
            AND (companion.partition_no,companion.position,companion.event_seq,companion.consumer)=
                (h.partition_no,h.position,$3,h.consumer) AND companion.state='transferred'`,
        [partition, event!.position, locator.eventSeq, enabled],
      );
    expect((await coordinateReceipt(false)).rowCount).toBe(1);
    expect(await observeSemanticLinkOutboxReadiness(f.db.pool, locator)).toEqual({
      ready: false,
      gap: 'semantic-link-effect-receipts-pending',
    });
    await f.tombstone(author);
    const [erasure] = (
      await f.db.admin.query<{ version: number; at: string }>(
        'SELECT version,at::text FROM access.erasure WHERE route=$1 AND account_id=$2',
        [route, author.accountId],
      )
    ).rows;
    const barrier = { accountId: author.accountId, accountRoute: route, ...erasure! };
    const retryPending = async () =>
      (
        await f.db.admin.query(
          `SELECT work.next_attempt > now() AS waiting, job.scan_locator
       FROM core.preference_history_job job JOIN core.local_history_work work USING(job_id)
       WHERE job.account_route=$1 AND job.account_id=$2 AND work.receiver='semantic-link' AND work.locator=$3`,
          [route, author.accountId, encoded],
        )
      ).rows[0];
    const readSlot = async () =>
      (
        await f.db.admin.query(
          'SELECT payload_state,subject,data FROM core.outbox WHERE partition_no=$1 AND position=$2 AND event_seq=$3',
          [partition, event!.position, locator.eventSeq],
        )
      ).rows[0];
    const unresolvedReceipt = () =>
      f.db.admin.query(
        `SELECT 1 FROM core.history_locator WHERE partition_no=$1 AND account_route=$2 AND account_id=$3
       AND artifact_type='command-receipt/v1' AND state='pending' LIMIT 1`,
        [partition, route, author.accountId],
      );
    const firstHistoryWorker = await start(['shared_history']);
    try {
      expect(await until(retryPending, (row) => row?.waiting === true)).toMatchObject({ waiting: true });
      expect(await readSlot()).toMatchObject({ payload_state: 'present', subject: book.body.subject.id });
      expect((await unresolvedReceipt()).rows).toHaveLength(1);
    } finally {
      await firstHistoryWorker.stop();
    }
    expect((await coordinateReceipt(true)).rowCount).toBe(1);
    expect(await observeSemanticLinkOutboxReadiness(f.db.pool, locator)).toEqual({ ready: true });
    const restarted = await start(['shared_history']);
    try {
      expect(await until(readSlot, (row) => row?.payload_state === 'minimized')).toEqual({
        payload_state: 'minimized',
        subject: null,
        data: {},
      });
    } finally {
      await restarted.stop();
    }
    expect(await retryPending()).toBeUndefined();
    expect((await unresolvedReceipt()).rows).toHaveLength(1);
    const verified = await runCommand(f.db.pool, { maintenance: true, partition }, async (tx) =>
      noEffect(await verifyCurrentHistoryReceiving(tx, barrier, { partition, locator, accounts })),
    );
    expect(verified.value).toBe(true);
  } finally {
    await f.close();
  }
}, 180_000);
