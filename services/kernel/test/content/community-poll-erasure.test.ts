import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { globalPolicyId } from './support/global-publication-policy.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { noEffect, runCommand } from '../../src/command/command.ts';
import {
  COMMUNITY_POLL_BALLOT_COMMAND,
  createCommunityPollBallotLocatorEffect,
  declareCommunityPollBallotHistory,
  eraseCommunityPollBallotsPage,
  prepareCommunityPollBallotErasure,
} from '../../src/content/community-poll-erasure.ts';
import {
  insertCommunityPoll,
  readCommunityPoll,
  setCommunityPollBallot,
} from '../../src/content/community-poll-store.ts';
import { closeErasureFence } from '../../src/content/erasure-fence.ts';
import { COMMUNITY_POLL_BALLOT_CHANGED } from '../../src/content/events.ts';
import { projectBatch, type CloudEvent } from '../../src/events/log.ts';
import { registerCommunityPollHistoryConsumers } from '../../src/history/adapters/community-poll-consumers.ts';
import { minimizeHistoryOutbox } from '../../src/history/adapters/outbox.ts';
import { minimizeHistoryReceipt } from '../../src/history/adapters/receipt.ts';
import { bindCommandHistoryEvidence } from '../../src/history/application/index.ts';
import { ACCOUNT_ROLE_BITS, HistoryRegistry, type HistoryBarrier } from '../../src/history/contract/index.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase } from '../support/growth.ts';

let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
const pollRoute = 0x2710;

beforeAll(async () => {
  db = await openGrowthDatabase();
}, 60_000);

afterAll(async () => await db?.close());

async function account(route: number) {
  const id = newId(route);
  await db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)`,
    [route, id],
  );
  return id;
}

async function poll(authorId: string) {
  const threadId = newId(pollRoute);
  const boardId = await globalPolicyId(db.pool);
  const postId = newId(pollRoute);
  const revisionId = newId(pollRoute);
  const body = Buffer.from(serializeDocument(fromPlainText('Choose your favourite character.')));
  await runCommand(db.pool, { maintenance: true, partition: partitionOf(pollRoute) }, async (tx, command) => {
    await tx.query(
      `INSERT INTO content.thread(route,thread_id,author_account_id,board_id,title,visibility,security_revision,
                                  recorded_transaction_id,first_post_id, publication_place_id)
       VALUES ($1,$2,$3,$4,'Favourite character','published',1,$5,$6,$7)`,
      [pollRoute, threadId, authorId, boardId, command.transactionId, postId, GLOBAL_CONTEXT],
    );
    await tx.query(
      `INSERT INTO content.post(route,thread_id,post_id,author_account_id,head_revision_id,visibility,
                                security_revision,recorded_transaction_id)
       VALUES ($1,$2,$3,$4,$5,'published',1,$6)`,
      [pollRoute, threadId, postId, authorId, revisionId, command.transactionId],
    );
    await tx.query(
      `INSERT INTO content.revision(route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,
                                    subject_ids,board_id,availability,recorded_transaction_id)
       VALUES ($1,$2,$3,$4,$5,sha256($5),'Choose your favourite character.','MIT','{}',$6,'available',$7)`,
      [pollRoute, threadId, postId, revisionId, body, boardId, command.transactionId],
    );
    await insertCommunityPoll(tx, pollRoute, threadId, {
      question: 'Who is your favourite?',
      options: [
        { kind: 'text', label: 'Viola' },
        { kind: 'text', label: 'Olivia' },
      ],
    });
    return noEffect(null);
  });
  return threadId;
}

const read = async (threadId: string, accountId: string | null) =>
  (
    await runCommand(db.pool, { maintenance: true, partition: partitionOf(pollRoute) }, async (tx) =>
      noEffect(await readCommunityPoll(tx, pollRoute, threadId, accountId)),
    )
  ).value;

async function cast(
  threadId: string,
  accountId: string,
  optionId: string | null,
  revision: number,
  deadline: number,
): Promise<CloudEvent> {
  const data = { accountId, threadId };
  const outcome = await runCommand(
    db.pool,
    { maintenance: true, partition: partitionOf(pollRoute), deadline },
    async (tx) => {
      const result = await setCommunityPollBallot(tx, pollRoute, threadId, accountId, revision, optionId, new Date());
      if (result.state !== 'changed') throw new Error(`Ballot mutation was ${result.state}`);
      return { value: result, events: [{ type: COMMUNITY_POLL_BALLOT_CHANGED, subject: threadId, data }] };
    },
  );
  const {
    rows: [event],
  } = await db.admin.query<{ id: string; epoch: number; position: string; recorded_at: Date }>(
    `SELECT id,epoch,position,recorded_at FROM core.outbox
     WHERE partition_no=$1 AND position=$2 AND type=$3`,
    [partitionOf(pollRoute), outcome.position.toString(), COMMUNITY_POLL_BALLOT_CHANGED],
  );
  if (!event) throw new Error('Changed ballot did not emit a private event');
  return {
    specversion: '1.0',
    id: event.id,
    source: `urn:rezics:log:${partitionOf(pollRoute)}.${event.epoch}`,
    sequence: String(event.position).padStart(19, '0'),
    type: COMMUNITY_POLL_BALLOT_CHANGED,
    subject: threadId,
    time: event.recorded_at.toISOString(),
    datacontenttype: 'application/json',
    data,
  };
}

async function fence(accountId: string) {
  const route = routeOf(accountId)!;
  await db.admin.query(`INSERT INTO access.erasure(route,account_id,version,at) VALUES ($1,$2,1,clock_timestamp())`, [
    route,
    accountId,
  ]);
  await runCommand(db.pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
    await closeErasureFence(tx, accountId);
    return noEffect(null);
  });
}

test('account erasure waits for an admitted ballot, then removes only that account and cannot recreate its locator on replay', async () => {
  const voter = await account(0x6231);
  const other = await account(0x4b65);
  const threadId = await poll(other);
  const optionId = (await read(threadId, null))!.options[0]!.id;
  const deadline = Date.now() + 30_000;
  expect(await prepareCommunityPollBallotErasure(db.pool, voter, threadId, deadline)).toBe(true);
  expect(await prepareCommunityPollBallotErasure(db.pool, other, threadId, deadline)).toBe(true);
  await cast(threadId, other, optionId, 0, deadline);

  await fence(voter);
  expect(await prepareCommunityPollBallotErasure(db.pool, voter, threadId, deadline)).toBe(false);
  const inFlight = await eraseCommunityPollBallotsPage(db.pool, voter);
  expect(inFlight.more).toBe(true);
  expect(inFlight.delayMs).toBeGreaterThan(0);

  // The admitted command can still settle while the account home is fenced. Its original
  // effect has not delivered yet. The actor-home locator already protects the ballot.
  const event = await cast(threadId, voter, optionId, 0, deadline);
  expect((await read(threadId, voter))?.options[0]?.count).toBe(2);
  const expired = await db.admin.query(
    `UPDATE content.community_poll_ballot_locator SET write_until=clock_timestamp()-interval '1 millisecond'
     WHERE route=$1 AND account_id=$2 AND thread_id=$3`,
    [routeOf(voter), voter, threadId],
  );
  expect(expired.rowCount).toBe(1);
  expect(await eraseCommunityPollBallotsPage(db.pool, voter)).toEqual({ more: false, delayMs: 0 });
  expect((await read(threadId, voter))?.ballot).toEqual({ optionId: null, revision: 0 });
  expect((await read(threadId, other))?.ballot).toEqual({ optionId, revision: 1 });
  expect((await read(threadId, null))?.options[0]?.count).toBe(1);
  await createCommunityPollBallotLocatorEffect(db.pool).run(event);
  const locators = await db.admin.query(
    `SELECT 1 FROM content.community_poll_ballot_locator
     WHERE route=$1 AND account_id=$2 AND thread_id=$3`,
    [routeOf(voter), voter, threadId],
  );
  expect(locators.rowCount).toBe(0);
});

test('a delayed locator event at a closed account fence disposes its poll-home copy before resolving Access late work', async () => {
  const voter = await account(0x6232);
  const author = await account(0x4b66);
  const threadId = await poll(author);
  const optionId = (await read(threadId, null))!.options[0]!.id;
  const event = await cast(threadId, voter, optionId, 0, Date.now() + 10_000);
  await fence(voter);

  const effect = createCommunityPollBallotLocatorEffect(db.pool);
  await effect.run(event);
  await effect.run(event);
  expect((await read(threadId, voter))?.ballot).toEqual({ optionId: null, revision: 0 });
  expect((await read(threadId, null))?.options[0]?.count).toBe(0);
  const late = await db.admin.query<{ resolved: boolean }>(
    `SELECT resolved_at IS NOT NULL AS resolved FROM access.erasure_late_item
     WHERE route=$1 AND account_id=$2 AND participant='content' AND locator=$3`,
    [routeOf(voter), voter, `poll-ballot:${threadId}`],
  );
  expect(late.rows).toEqual([{ resolved: true }]);
});

test('a scoped ballot receipt and event minimize independently of the surviving tally after effect settlement', async () => {
  const accountRoute = 0x6233;
  const voter = await account(accountRoute);
  const author = await account(0x4b67);
  const threadId = await poll(author);
  const optionId = (await read(threadId, null))!.options[0]!.id;
  const partition = partitionOf(pollRoute);
  const deadline = Date.now() + 10_000;
  expect(await prepareCommunityPollBallotErasure(db.pool, voter, threadId, deadline)).toBe(true);
  const result = await runCommand(
    db.pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: voter },
      deadline,
      partition,
      receipt: {
        kind: COMMUNITY_POLL_BALLOT_COMMAND,
        key: crypto.randomUUID(),
        digest: new Uint8Array(32),
      },
    },
    async (tx) => {
      bindCommandHistoryEvidence(tx, [{ accountId: voter, accountRoute, roles: ACCOUNT_ROLE_BITS.actor }]);
      const outcome = await setCommunityPollBallot(tx, pollRoute, threadId, voter, 0, optionId, new Date());
      expect(outcome.state).toBe('changed');
      await declareCommunityPollBallotHistory(tx, voter, true);
      return {
        value: null,
        events: [{ type: COMMUNITY_POLL_BALLOT_CHANGED, subject: threadId, data: { accountId: voter, threadId } }],
      };
    },
  );
  await fence(voter);
  const {
    rows: [erasure],
  } = await db.admin.query<{ at: string; version: number }>(
    'SELECT at::text,version FROM access.erasure WHERE route=$1 AND account_id=$2',
    [accountRoute, voter],
  );
  if (!erasure) throw new Error('Missing ballot history erasure barrier');
  const barrier: HistoryBarrier = { accountId: voter, accountRoute, ...erasure };
  const { rows: locators } = await db.admin.query<{ artifact_type: string; locator: Buffer }>(
    'SELECT artifact_type,locator FROM core.history_locator WHERE partition_no=$1 AND account_route=$2 AND account_id=$3',
    [partition, accountRoute, voter],
  );
  const event = locators.find((locator) => locator.artifact_type === 'outbox-event/v1')!;
  const receipt = locators.find((locator) => locator.artifact_type === 'command-receipt/v1')!;
  expect(event).toBeDefined();
  expect(receipt).toBeDefined();

  const registry = new HistoryRegistry();
  registerCommunityPollHistoryConsumers(registry);
  const job = { partition_no: partition, account_route: accountRoute, account_id: voter };
  const minimizeEvent = async () =>
    (
      await runCommand(db.pool, { maintenance: true, partition }, async (tx) =>
        noEffect(await minimizeHistoryOutbox(tx, job, event.locator, registry, barrier)),
      )
    ).value;
  expect(await minimizeEvent()).toBe('outbox-effects-not-dispatched');
  const disposition = await runCommand(db.pool, { maintenance: true, partition }, async (tx) =>
    noEffect(await minimizeHistoryReceipt(tx, job, receipt.locator, registry, barrier)),
  );
  expect(disposition.value).toBeNull();
  const receiptSource = await db.admin.query(
    'SELECT payload_state,response FROM core.receipt WHERE partition_no=$1 AND principal_id=$2 AND command_kind=$3',
    [partition, voter, COMMUNITY_POLL_BALLOT_COMMAND],
  );
  expect(receiptSource.rows).toEqual([{ payload_state: 'minimized', response: null }]);

  const effect = createCommunityPollBallotLocatorEffect(db.pool);
  const delivered = await projectBatch(db.pool, {
    consumer: 'effects',
    partition,
    async apply(envelopes) {
      for (const item of envelopes.flatMap((envelope) => envelope.events))
        if (item.type === COMMUNITY_POLL_BALLOT_CHANGED) await effect.run(item);
    },
  });
  expect(delivered).toMatchObject({ status: 'read', position: result.position });
  expect(await minimizeEvent()).toBeNull();
  const history = await db.admin.query(
    `SELECT payload_state,data,subject FROM core.outbox
     WHERE partition_no=$1 AND position=$2 AND event_seq=0`,
    [partition, result.position.toString()],
  );
  expect(history.rows).toEqual([{ payload_state: 'minimized', data: {}, subject: null }]);
  expect((await read(threadId, null))?.options[0]?.count).toBe(1);
});
