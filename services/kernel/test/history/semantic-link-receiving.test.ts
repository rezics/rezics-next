import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { withConnection } from '../../src/database/pool.ts';
import { minimizeHistoryOutbox } from '../../src/history/adapters/outbox.ts';
import { recordHistoryReceivingProof, verifyCurrentHistoryReceiving } from '../../src/history/adapters/receiving.ts';
import {
  observeSemanticLinkOutboxReadiness,
  registerSemanticLinkHistoryConsumer,
} from '../../src/history/adapters/semantic-link-consumer.ts';
import { encodeLocator, HistoryRegistry } from '../../src/history/contract/index.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { LINKS_CHANGED } from '../../src/semantic/events.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { accountErasureFixture } from '../semantic/support/account-erasure-fixture.ts';
import { startIdentityWorkProcess } from '../support/identity-work-process.ts';
import { testRouteKey } from '../support/test-kernel.ts';

test('account History closes an exact relation slot using the committed coordinate-only effects', async () => {
  const f = await accountErasureFixture();
  try {
    const author = await f.author();
    const person = await f.call(author, 'POST', '/v1/subjects', {
      type: 'schema:Person',
      labels: { en: 'Link target' },
    });
    expect(person.status).toBe(201);
    const route = routeOf(author.accountId)!;
    const partition = partitionOf(route);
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

    const worker = await startIdentityWorkProcess({
      databaseUrl: f.db.url,
      routeKey: Buffer.from(routeKey).toString('base64url'),
      searchPrefix: `link-proof-${randomUUID().replaceAll('-', '')}`,
      executorId: `link-receiving-${randomUUID()}`,
      workModules: ['semantic'],
      effectsRelay: true,
    });
    try {
      const deadline = Date.now() + 30_000;
      let readiness = await observeSemanticLinkOutboxReadiness(f.db.pool, locator);
      while (!readiness.ready && Date.now() < deadline) {
        await Bun.sleep(25);
        readiness = await observeSemanticLinkOutboxReadiness(f.db.pool, locator);
      }
      expect(readiness).toEqual({ ready: true });
    } finally {
      await worker.stop();
    }
    await f.tombstone(author);
    const [erasure] = (
      await f.db.admin.query<{ version: number; at: string }>(
        'SELECT version,at::text FROM access.erasure WHERE route=$1 AND account_id=$2',
        [route, author.accountId],
      )
    ).rows;
    const barrier = { accountId: author.accountId, accountRoute: route, ...erasure! };
    const registry = new HistoryRegistry();
    registerSemanticLinkHistoryConsumer(registry);
    await withConnection(f.db.pool, async (tx) => {
      await tx.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      try {
        const job = { partition_no: partition, account_route: route, account_id: author.accountId };
        await tx.query('SAVEPOINT full_effect_input');
        const priorReceipt = await tx.query(
          `UPDATE core.history_event_consumer SET coordinate_only=false
           WHERE partition_no=$1 AND position=$2 AND event_seq=$3 AND consumer='semantic_erasure_locator'`,
          [partition, event!.position, locator.eventSeq],
        );
        expect(priorReceipt.rowCount).toBe(1);
        expect(await minimizeHistoryOutbox(tx, job, encoded, registry, barrier)).toBe(
          'semantic-link-effect-receipts-pending',
        );
        await tx.query('ROLLBACK TO SAVEPOINT full_effect_input');
        expect(await minimizeHistoryOutbox(tx, job, encoded, registry, barrier)).toBeNull();
        expect(await recordHistoryReceivingProof(tx, barrier, partition, locator)).toBeNull();
        await tx.query('COMMIT');
      } catch (error) {
        await tx.query('ROLLBACK');
        throw error;
      }
    });
    const verified = await runCommand(f.db.pool, { partition }, async (tx) =>
      noEffect(await verifyCurrentHistoryReceiving(tx, barrier, { partition, locator, accounts })),
    );
    expect(verified.value).toBe(true);
  } finally {
    await f.close();
  }
}, 120_000);
