import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { runCommand } from '../../src/command/command.ts';
import {
  applyBoardCandidate,
  createBoardEffect,
  readBoardCandidates,
  type BoardCandidate,
} from '../../src/content/board-projection.ts';
import { CONTENT_EVENTS } from '../../src/content/events.ts';
import { registerEffects } from '../../src/events/effects.ts';
import { EVENT_TYPES, readBatch, type CloudEvent } from '../../src/events/log.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { checkStatement } from '../support/partition-binding.ts';
import { recordDiscussionPost, seedDiscussionPlace, seedDiscussionPlaces } from './support/discussion-place-seed.ts';

const db = await openGrowthDatabase();
afterAll(() => db.close());
const sourceRoute = 0x1234;
const boardRoute = 0x5678;
const authorId = newId(0x9abc);
const createdAt = '2026-10-25T00:00:00.000Z';
const created = 'com.rezics.content.thread.created.v1';
const revised = 'com.rezics.content.revision.created.v1';

const place = () => seedDiscussionPlace(db.admin, boardRoute, authorId);

async function source() {
  const destination = await place();
  const { id, post, revision } = await recordDiscussionPost(db.pool, destination, {
    route: sourceRoute,
    author: authorId,
    text: 'private source bytes',
    at: createdAt,
  });
  return { ...destination, threadId: id, itemId: post, revisionId: revision };
}

async function eventFor(subject: string, type = created): Promise<CloudEvent> {
  const events: CloudEvent[] = [];
  const result = await readBatch(db.pool, {
    partition: partitionOf(sourceRoute),
    consumer: `board_${randomUUID().replaceAll('-', '')}`,
    apply: async (envelopes) => {
      events.push(...envelopes.flatMap((envelope) => envelope.events));
    },
  });
  expect(result.status).toBe('read');
  const event = events.find((event) => event.subject === subject && event.type === type);
  if (!event) throw new Error(`Missing ${type} for ${subject}`);
  return event;
}

test('closed content events are registered in the kernel relay catalogue', () => {
  for (const type of [created, revised]) {
    expect(Object.hasOwn(CONTENT_EVENTS(), type)).toBe(true);
    expect(Object.hasOwn(EVENT_TYPES(), type)).toBe(true);
  }
});

test('board effects feed the existing kernel registerEffects contract', () => {
  const effect = createBoardEffect(db.pool);
  expect(effect.types).toContain(created);
  expect(effect.types).toContain(revised);
  expect(() => registerEffects([effect])).not.toThrow();
});

test('real command outbox creation is asynchronously and idempotently projected in the board partition', async () => {
  const fixture = await source();
  const boardId = fixture.policyId;
  const partition = partitionOf(sourceRoute);
  expect(partition).not.toBe(partitionOf(boardRoute));
  const outbox = await db.admin.query(
    'SELECT epoch, position FROM core.outbox WHERE partition_no = $1 AND type = $2 AND subject = $3',
    [partition, created, fixture.threadId],
  );
  expect(outbox.rows).toHaveLength(1);
  const { epoch, position } = outbox.rows[0];
  const event = await eventFor(fixture.threadId);
  expect(event).toMatchObject({
    source: `urn:rezics:log:${partition}.${epoch}`,
    sequence: position.toString().padStart(19, '0'),
    data: {
      threadId: fixture.threadId,
      itemId: fixture.itemId,
      revisionId: fixture.revisionId,
      actorId: authorId,
      placeId: fixture.realmId,
      kind: 'discussion',
    },
  });
  expect((await readBoardCandidates(db.pool, boardId, null, 200)).candidates).toEqual([]);
  // readBatch has released its source transaction before any effect runs.
  const effect = createBoardEffect(db.pool);
  await effect.run(event);
  const first = await readBoardCandidates(db.pool, boardId, null, 200);
  expect(first.candidates).toEqual([
    {
      id: fixture.threadId,
      boardId,
      createdAt,
      epoch,
      position: BigInt(position),
    },
  ]);
  const before = await db.admin.query('SELECT position FROM core.partition WHERE partition_no = $1', [
    partitionOf(boardRoute),
  ]);
  await effect.run(event);
  expect(await readBoardCandidates(db.pool, boardId, null, 200)).toEqual(first);
  const after = await db.admin.query('SELECT position FROM core.partition WHERE partition_no = $1', [
    partitionOf(boardRoute),
  ]);
  expect(after.rows).toEqual(before.rows);
  const projected = await db.admin.query(
    'SELECT route, thread_id FROM content.publication_policy_thread WHERE route = $1 AND board_id = $2',
    [boardRoute, boardId],
  );
  expect(projected.rows).toEqual([{ route: boardRoute, thread_id: fixture.threadId }]);
});

test('stale or duplicate events cannot regress a per-thread source epoch and position or immutable ordering', async () => {
  const { policyId: targetBoard } = await place();
  const candidate: BoardCandidate = {
    id: newId(sourceRoute),
    boardId: targetBoard,
    createdAt,
    epoch: 1,
    position: 100n,
  };
  await applyBoardCandidate(db.pool, candidate);
  await applyBoardCandidate(db.pool, { ...candidate, epoch: 2, position: 1n });
  await applyBoardCandidate(db.pool, { ...candidate, position: 999n, createdAt: '2030-01-01T00:00:00.000Z' });
  await applyBoardCandidate(db.pool, { ...candidate, epoch: 2, position: 1n });
  const independent: BoardCandidate = { ...candidate, id: newId(sourceRoute), epoch: 1, position: 1n };
  await applyBoardCandidate(db.pool, independent);
  const page = await readBoardCandidates(db.pool, targetBoard, null, 200);
  expect(page.candidates).toEqual(expect.arrayContaining([{ ...candidate, epoch: 2, position: 1n }, independent]));
  expect(page.candidates).toHaveLength(2);
});

test('keyset ties are deterministic and newer insertion between pages cannot duplicate candidates or cross boards', async () => {
  const { policyId: targetBoard } = await place();
  const { policyId: otherBoardId } = await place();
  const ids = Array.from({ length: 4 }, () => newId(sourceRoute))
    .sort()
    .reverse();
  for (const id of ids)
    await applyBoardCandidate(db.pool, { id, boardId: targetBoard, createdAt, epoch: 1, position: 1n });
  await applyBoardCandidate(db.pool, {
    id: newId(sourceRoute),
    boardId: otherBoardId,
    createdAt,
    epoch: 1,
    position: 1n,
  });
  const first = await readBoardCandidates(db.pool, targetBoard, null, 2);
  expect(first.candidates.map((candidate) => candidate.id)).toEqual(ids.slice(0, 2));
  expect(first.next).toEqual({ createdAt, id: ids[1]! });
  await applyBoardCandidate(db.pool, {
    id: newId(sourceRoute),
    boardId: targetBoard,
    createdAt: '2026-10-26T00:00:00.000Z',
    epoch: 1,
    position: 1n,
  });
  const second = await readBoardCandidates(db.pool, targetBoard, first.next, 2);
  expect(second.candidates.map((candidate) => candidate.id)).toEqual(ids.slice(2));
  expect(new Set([...first.candidates, ...second.candidates].map((candidate) => candidate.id)).size).toBe(4);
  expect((await readBoardCandidates(db.pool, otherBoardId, null, 2)).candidates).toHaveLength(1);
  await expect(readBoardCandidates(db.pool, targetBoard, null, 201)).rejects.toThrow(RangeError);
});

test('source references survive edits and erasure and old creation replay cannot restore searchable bytes', async () => {
  const fixture = await source();
  const targetBoard = fixture.policyId;
  const sourceThread = await db.admin.query('SELECT title FROM content.thread WHERE route = $1 AND thread_id = $2', [
    sourceRoute,
    fixture.threadId,
  ]);
  const title = sourceThread.rows[0].title;
  expect(title).toBeTruthy();
  const event = await eventFor(fixture.threadId);
  const effect = createBoardEffect(db.pool);
  await effect.run(event);
  const original = (await readBoardCandidates(db.pool, targetBoard, null, 2)).candidates[0]!;
  const revisionId = newId(sourceRoute);
  await runCommand(db.pool, { partition: partitionOf(sourceRoute) }, async (tx, context) => {
    await tx.query(
      `INSERT INTO content.revision
       (route, thread_id, post_id, revision_id, body, body_sha256, search_text, licence,
        subject_ids, board_id, availability, recorded_transaction_id)
       SELECT route, thread_id, post_id, $4, body, body_sha256, search_text, licence,
         subject_ids, board_id, availability, $5 FROM content.revision
       WHERE route = $1 AND thread_id = $2 AND revision_id = $3`,
      [sourceRoute, fixture.threadId, fixture.revisionId, revisionId, context.transactionId],
    );
    await tx.query('UPDATE content.post SET head_revision_id = $3 WHERE route = $1 AND post_id = $2', [
      sourceRoute,
      fixture.itemId,
      revisionId,
    ]);
    return {
      value: null,
      events: [
        {
          type: revised,
          subject: fixture.itemId,
          data: {
            threadId: fixture.threadId,
            itemId: fixture.itemId,
            revisionId,
            actorId: authorId,
            placeId: fixture.realmId,
            kind: 'discussion',
            subjectIds: [],
            previousSubjectIds: [],
            activityAt: '2026-10-27T00:00:00.000Z',
            threadPublishedAt: createdAt,
          },
        },
      ],
    };
  });
  const revisionEvent = await eventFor(fixture.itemId, revised);
  await effect.run(revisionEvent);
  await db.admin.query(
    `UPDATE content.post SET availability = 'erased', security_revision = security_revision + 1
     WHERE route = $1 AND thread_id = $2 AND post_id = $3`,
    [sourceRoute, fixture.threadId, fixture.itemId],
  );
  await db.admin.query(
    `UPDATE content.revision SET body = NULL, body_sha256 = NULL, search_text = NULL, availability = 'erased'
     WHERE route = $1 AND thread_id = $2 AND revision_id = ANY($3::uuid[])`,
    [sourceRoute, fixture.threadId, [fixture.revisionId, revisionId]],
  );
  await effect.run(event);
  const candidate = (await readBoardCandidates(db.pool, targetBoard, null, 2)).candidates[0]!;
  expect(candidate.id).toBe(original.id);
  expect(candidate.createdAt).toBe(original.createdAt);
  expect(candidate.position).toBeGreaterThan(original.position);
  expect(candidate.position).toBe(BigInt(revisionEvent.sequence));
  const sourceRows = await db.admin.query(
    `SELECT availability, body, body_sha256, search_text FROM content.revision
     WHERE route = $1 AND thread_id = $2 AND revision_id = ANY($3::uuid[])`,
    [sourceRoute, candidate.id, [fixture.revisionId, revisionId]],
  );
  const erased = { availability: 'erased', body: null, body_sha256: null, search_text: null };
  expect(sourceRows.rows).toEqual([erased, erased]);
  const projection = await db.admin.query(
    'SELECT to_jsonb(c) AS value FROM content.publication_policy_thread c WHERE route = $1 AND board_id = $2',
    [boardRoute, targetBoard],
  );
  expect(JSON.stringify(projection.rows)).not.toContain('private source bytes');
  expect(projection.rows).toMatchObject([{ value: { source_revision_id: revisionId } }]);
  expect(JSON.stringify(projection.rows)).not.toContain(title);
});

test('board projection SQL is partition bound and candidate pages do not join source partitions', async () => {
  for (const name of ['board-rank-upsert', 'page-board-threads', 'page-board-thread-keys']) {
    const { default: query } = await import(`../../src/content/${name}.sql`);
    expect(await checkStatement(db.admin, query)).toMatchObject({ bound: true });
    expect(query.sql).not.toMatch(/\b(?:JOIN|OFFSET|COUNT)\b/i);
  }
});

test('checkGrowth proves the declared three-scale machine-independent bound', async () => {
  const { policyId: targetBoard } = await place();
  const id = newId(sourceRoute);
  async function grow(database: GrowthDatabase, scale: number, previous: number) {
    // Setup is outside measurement. Grow both the exact board and same-route other boards.
    const rows = Array.from({ length: scale - previous }, () => ({
      thread_id: newId(sourceRoute),
      other_id: newId(sourceRoute),
      other_board: newId(boardRoute),
    }));
    await seedDiscussionPlaces(
      database.admin,
      authorId,
      rows.map((row) => row.other_board),
    );
    await database.admin.query(
      `INSERT INTO content.publication_policy_thread (route, board_id, thread_id, created_at, source_epoch, source_position)
       SELECT $1::integer, $2::uuid, x.thread_id, '2020-01-01'::timestamptz, 1::integer, 1::bigint
       FROM jsonb_to_recordset($3::jsonb) x(thread_id uuid)
       UNION ALL SELECT $1::integer, x.other_board, x.other_id, '2020-01-01'::timestamptz, 1::integer, 1::bigint
       FROM jsonb_to_recordset($3::jsonb) x(other_board uuid, other_id uuid)`,
      [boardRoute, targetBoard, JSON.stringify(rows)],
    );
    await database.admin.query('VACUUM (ANALYZE) content.publication_policy_thread');
  }
  const report = await checkGrowth(db, {
    name: 'board candidate upsert and fixed keyset page',
    scales: [32, 256, 2048],
    grow,
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    operation: async (database, _scale, repetition) => {
      // A fresh source position changes every write's identity, so a receipt cannot replace the effect.
      await applyBoardCandidate(database.pool, {
        id,
        boardId: targetBoard,
        createdAt,
        epoch: 1,
        position: BigInt(repetition + 1),
      });
      const page = await readBoardCandidates(database.pool, targetBoard, { createdAt, id }, 8);
      expect(page.candidates).toHaveLength(8);
    },
  });
  expect(report.samples.map((sample) => sample.scale)).toEqual([32, 256, 2048]);
  for (const { cost } of report.samples) {
    expect(cost.rows).toBeGreaterThan(0);
    expect(cost.statements).toBeGreaterThan(0);
    expect(cost.controlStatements).toBeGreaterThan(0);
    expect(cost.requestBytes).toBeGreaterThan(0);
    expect(cost.responseBytes).toBeGreaterThan(0);
    expect(cost.relations?.['content.publication_policy_thread']?.rows ?? 0).toBeGreaterThan(0);
  }
  console.info('Board projection GrowthReport', JSON.stringify(report));
}, 60_000);
