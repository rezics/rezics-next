import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import {
  CLASSIFICATION_REPAIR_PAGE,
  projectDiscussionClassification,
  repairDiscussionClassificationPage,
} from '../../src/content/classification-maintenance.ts';
import acknowledge from '../../src/content/classification-acknowledge.sql';
import readiness from '../../src/content/classification-ready.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { recordDiscussionPost, seedDiscussionPlace, seedDiscussionThreads } from './support/discussion-place-seed.ts';

test('a retained page and a failed key cannot block another Realm or wrap a repair pass', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { pool, admin } = fixture.database;
  try {
    const author = newId(0x6732);
    const fencedBoard = 0x3031;
    const splitOrigin = 0x0202;
    const activeBoard = 0x2222;
    const origin = 0x0101;
    // The first page has both a source and a damaged board ticket per discussion.
    const blocked = Array.from(
      { length: CLASSIFICATION_REPAIR_PAGE },
      (_, index) => '00000000-0000-7000-8000-' + (index % 2 ? '0202' : '0101') + index.toString(16).padStart(8, '0'),
    );
    const boards = blocked.map((_, index) => newId(index % 2 ? activeBoard : fencedBoard));
    const broken = '00000001-0000-7000-8000-010100000000';
    const healthy = '00000002-0000-7000-8000-010100000000';
    const target = newId(activeBoard);
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await seedDiscussionThreads(
        client,
        author,
        [...blocked, broken, healthy],
        [...boards, newId(activeBoard), target],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    await admin.query(
      `INSERT INTO content.publication_policy_choice(route, board_id, thread_id, choice_id, published_at)
       SELECT route, board_id, thread_id, gen_random_uuid(), now()
       FROM unnest($1::integer[], $2::uuid[], $3::uuid[]) AS keys(route,board_id,thread_id)`,
      [boards.map(routeOf), boards, blocked],
    );
    const tickets = async () =>
      (
        await admin.query(
          `SELECT ticket, xmin::text AS version FROM content.classification_pending
       WHERE thread_id = ANY($1::uuid[]) ORDER BY ticket`,
          [blocked],
        )
      ).rows;
    const before = await tickets();
    expect(before).toHaveLength(2 * CLASSIFICATION_REPAIR_PAGE);
    const receipt = (
      await admin.query(
        `SELECT ticket, generation AS placement FROM content.classification_pending, core.partition_coverage
       WHERE singleton AND source AND thread_id=$1`,
        [blocked[0]],
      )
    ).rows[0]!;
    await admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [
      partitionOf(fencedBoard),
    ]);
    await admin.query("UPDATE core.partition SET node=node || '-remote' WHERE partition_no=$1", [
      partitionOf(splitOrigin),
    ]);
    // A board move between commit and acknowledgement must retain the active origin's ticket.
    await acknowledge.run(pool, { route: origin, board_id: boards[0]!, thread_id: blocked[0]!, ...receipt });
    expect(await tickets()).toEqual(before);
    // Force a transactional failure on the first healthy home. Its neighbour must still commit.
    await admin.query(`ALTER TABLE content.publication_policy_classification
      ADD CONSTRAINT fail_one_listing CHECK (thread_id <> '00000001-0000-7000-8000-010100000000')`);
    const turn = (pass: string | null = null) =>
      repairDiscussionClassificationPage(pool, Date.now() + 30_000, undefined, pass);
    const first = await turn();
    expect(first).toMatchObject({ examined: CLASSIFICATION_REPAIR_PAGE, failures: 0 });
    expect(first.continuation).toBeTruthy();
    expect(await tickets()).toEqual(before);

    // A new invocation resumes the reserved position. Appends wait for the next pass.
    const extra = await seedDiscussionPlace(admin, activeBoard, author);
    const later = await recordDiscussionPost(pool, extra, {
      route: origin,
      author,
      text: 'Beyond the captured upper bound',
      at: '2026-10-25T00:00:00Z',
    });
    expect(await turn()).toEqual({ examined: 2, failures: 1, continuation: null });
    expect(await turn(first.continuation)).toEqual({ examined: 0, failures: 0, continuation: null });
    expect(await tickets()).toEqual(before);
    expect(
      (await admin.query('SELECT thread_id FROM content.publication_policy_classification WHERE board_id=$1', [target]))
        .rows,
    ).toEqual([{ thread_id: healthy }]);
    expect(
      (
        await admin.query(
          'SELECT thread_id, source FROM content.classification_pending WHERE thread_id = ANY($1::uuid[]) ORDER BY thread_id',
          [[broken, healthy, later.id]],
        )
      ).rows,
    ).toEqual([
      { thread_id: broken, source: true },
      { thread_id: later.id, source: true },
    ]);
    expect((await readiness.run(pool, { route: activeBoard, board_id: target }))?.ready).toBe(false);

    await admin.query('ALTER TABLE content.publication_policy_classification DROP CONSTRAINT fail_one_listing');
    await admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [
      partitionOf(fencedBoard),
    ]);
    await admin.query(
      'UPDATE core.partition SET node=(SELECT node FROM core.partition WHERE partition_no=$1) WHERE partition_no=$2',
      [partitionOf(origin), partitionOf(splitOrigin)],
    );
    const retry = await turn();
    expect(retry.continuation).toBeTruthy();
    expect(retry.failures).toBe(0);
    expect(await tickets()).toHaveLength(0);
    expect(await turn(retry.continuation)).toEqual({ examined: 2, failures: 0, continuation: null });
    expect((await readiness.run(pool, { route: activeBoard, board_id: target }))?.ready).toBe(true);
  } finally {
    await fixture.close();
  }
}, 30_000);

test('a missing choice makes coverage incomplete and a late filing restores only the live assignment', async () => {
  const w = await realmBoardWorld();
  try {
    const { admin, pool } = w.db;
    const placeId = w.realm.realmId as string;
    const base = '/v1/realms/' + placeId;
    const directory = base + '/discussionClassifications';
    await w.checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: w.owner.accountId },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    });
    await w.checked(
      'PUT',
      base + '/discussionFields',
      {
        policyRevision: 0,
        fields: [
          {
            id: crypto.randomUUID(),
            name: 'Section',
            source: 'assignment',
            required: false,
            maximum: 1,
            options: ['General', 'Translations'].map((label) => ({
              id: crypto.randomUUID(),
              managerOnly: false,
              label,
            })),
          },
        ],
      },
      200,
    );
    const get = (suffix = '') => w.checked('GET', directory + suffix, undefined, 200);
    const field = (await get('?fieldsOnly=yes')).fields[0];
    const first = field.options[0].id;
    const second = field.options[1].id;
    const opening = { placeId, title: 'A translation', body: fromPlainText('How to translate?'), licence: 'MIT' };
    const { thread } = await w.checked('POST', '/v1/threads', {
      ...opening,
      visibility: 'published',
      classification: { policyRevision: 1, choices: [first] },
    });
    const { boardId, id } = thread;
    const key = [routeOf(boardId), boardId, id];
    const activity = async () =>
      (
        await admin.query(
          'SELECT to_jsonb(t) AS entry FROM content.publication_policy_thread t WHERE route=$1 AND board_id=$2 AND thread_id=$3',
          key,
        )
      ).rows;
    const before = await activity();
    expect(before).toHaveLength(1);
    const selected = (choice: string) => get('?filters=' + choice);
    const row = (choice: string) => ({ coverage: 'current', discussions: [{ id, choices: [choice] }] });
    expect(await selected(first)).toMatchObject(row(first));
    const remove = await admin.query(
      'DELETE FROM content.publication_policy_choice WHERE route=$1 AND board_id=$2 AND thread_id=$3',
      key,
    );
    expect(remove.rowCount).toBe(1);
    expect(await selected(first)).toMatchObject({ coverage: 'incomplete', discussions: [] });
    expect((await get('?threadId=' + id)).thread).toMatchObject({ revision: 1, choices: [first] });
    const repair = () => repairDiscussionClassificationPage(pool, Date.now() + 10_000, boardId);
    expect((await repair()).examined).toBe(1);
    expect(await selected(first)).toMatchObject(row(first));

    const event = (
      await admin.query(
        `SELECT id,partition_no,epoch,position::text,type,subject,data,recorded_at FROM core.outbox
       WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.content.thread.classified.v1'`,
        [partitionOf(routeOf(id)!), id],
      )
    ).rows[0]!;
    await w.checked(
      'PUT',
      directory + '/' + id,
      {
        revision: 1,
        policyRevision: 1,
        filingAs: 'manager',
        choices: [second],
        openingRevisionId: thread.firstPost.revisionId,
      },
      200,
    );
    await admin.query(
      'UPDATE content.publication_policy_choice SET choice_id=$4 WHERE route=$1 AND board_id=$2 AND thread_id=$3',
      [...key, first],
    );
    expect(await selected(first)).toMatchObject({ coverage: 'incomplete', discussions: [] });
    await createBoardEffect(pool).run({
      specversion: '1.0',
      type: event.type,
      source: `urn:rezics:log:${event.partition_no}.${event.epoch}`,
      id: event.id,
      subject: event.subject,
      sequence: event.position.padStart(19, '0'),
      time: new Date(event.recorded_at).toISOString(),
      datacontenttype: 'application/json',
      data: event.data,
    });
    expect(await selected(first)).toMatchObject({ coverage: 'current', discussions: [] });
    expect(await selected(second)).toMatchObject(row(second));
    expect(await activity()).toEqual(before);
    expect((await repair()).examined).toBe(0);

    // Even out-of-band excess rows cannot turn one maintenance transaction into
    // an unbounded delete. Keep the valid choice while draining the obsolete ones.
    await admin.query(
      `INSERT INTO content.publication_policy_choice(route,board_id,thread_id,choice_id,published_at)
       SELECT $1,$2,$3,gen_random_uuid(),now() FROM generate_series(1,34)`,
      key,
    );
    expect((await repair()).examined).toBe(1);
    expect(await selected(second)).toMatchObject({ coverage: 'incomplete', discussions: [{ id, choices: [second] }] });
    expect((await repair()).examined).toBe(1);
    expect(await selected(second)).toMatchObject(row(second));

    // No classification event accompanies first publication with an empty assignment.
    const { thread: draft } = await w.checked('POST', '/v1/threads', {
      ...opening,
      title: 'Draft',
      visibility: 'draft',
    });
    const empty = () => get('?emptyFieldId=' + field.id);
    expect(await empty()).toMatchObject({ coverage: 'current', discussions: [] });
    await w.checked(
      'POST',
      '/v1/posts/' + draft.firstPost.id + '/revisions',
      {
        body: fromPlainText('Ready to publish'),
        visibility: 'published',
        licence: 'MIT',
      },
      200,
      { headers: { 'if-match': JSON.stringify(draft.firstPost.revisionId) } },
    );
    expect((await empty()).coverage).toBe('incomplete');
    expect((await repair()).examined).toBe(1);
    expect(await empty()).toMatchObject({ coverage: 'current', discussions: [{ id: draft.id, choices: [] }] });
  } finally {
    await w.close();
  }
});

test('classification repair and readiness stay bounded as unrelated Realms accumulate pending discussions', async () => {
  const db = await openGrowthDatabase();
  try {
    const route = 0x5641;
    const origin = 0x1282;
    const author = newId(0x6732);
    const place = await seedDiscussionPlace(db.admin, route, author);
    const boardId = place.policyId;
    const source = await recordDiscussionPost(db.pool, place, {
      route: origin,
      author,
      text: 'Published without a filing',
      at: '2026-10-25T00:00:00.123456Z',
    });
    const status = () => readiness.run(db.pool, { route, board_id: boardId });
    expect((await status())?.ready).toBe(false);
    await projectDiscussionClassification(db.pool, boardId, source.id);
    const current = await status();
    expect(current?.ready).toBe(true);
    // A crash between board commit and acknowledgement leaves only the source ticket.
    await db.admin.query(
      'INSERT INTO content.classification_pending(route,board_id,thread_id,source) VALUES($1,$2,$3,true)',
      [origin, boardId, source.id],
    );
    expect((await status())?.ready).toBe(false);
    await projectDiscussionClassification(db.pool, boardId, source.id);
    expect(await status()).toEqual(current);
    // Delivery order differs from first publication order by just one microsecond.
    const delayed = await recordDiscussionPost(db.pool, place, {
      route: origin,
      author,
      text: 'Delivered after a newer publication',
      at: '2026-10-25T00:00:00.123455Z',
    });
    await projectDiscussionClassification(db.pool, boardId, delayed.id);
    const caughtUp = await status();
    expect(caughtUp?.ready).toBe(true);
    expect(caughtUp?.continuation).not.toBe(current?.continuation);
    expect(caughtUp?.high_time).toBe('2026-10-25T00:00:00.123456Z');
    expect(caughtUp?.high_thread_id).toBe(source.id);
    const report = await checkGrowth(db, {
      name: 'classification repair and readiness under unrelated Realm growth',
      scales: [32, 256, 2048],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      async grow(database, scale, previous) {
        const ids = Array.from({ length: scale - previous }, () => newId(origin));
        const client = await database.admin.connect();
        try {
          await client.query('BEGIN');
          await seedDiscussionThreads(
            client,
            author,
            ids,
            ids.map(() => newId(route)),
          );
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      },
      async operation(database) {
        const before = await status();
        expect(before?.ready).toBe(true);
        await database.pool.query(
          'DELETE FROM content.publication_policy_classification WHERE route=$1 AND board_id=$2 AND thread_id=$3',
          [route, boardId, source.id],
        );
        expect((await status())?.ready).toBe(false);
        expect((await repairDiscussionClassificationPage(database.pool, Date.now() + 10_000, boardId)).examined).toBe(
          1,
        );
        const after = await status();
        expect(after?.ready).toBe(true);
        expect(after?.generation).not.toBe(before?.generation);
        expect(after?.continuation).not.toBe(before?.continuation);
      },
    });
    expect(report.samples).toHaveLength(3);
    // Multiple turns consume durable source keys without manufacturing activity.
    for (let i = 0; i <= CLASSIFICATION_REPAIR_PAGE; i++)
      await recordDiscussionPost(db.pool, place, {
        route: origin,
        author,
        text: 'Another published discussion',
        at: '2026-10-25T00:00:00.123456Z',
      });
    const repair = () => repairDiscussionClassificationPage(db.pool, Date.now() + 10_000, boardId);
    expect((await repair()).examined).toBe(CLASSIFICATION_REPAIR_PAGE);
    expect((await status())?.ready).toBe(false);
    expect((await repair()).examined).toBe(1);
    expect((await status())?.ready).toBe(true);
    expect(
      (
        await db.admin.query('SELECT 1 FROM content.publication_policy_thread WHERE route=$1 AND board_id=$2', [
          route,
          boardId,
        ])
      ).rowCount,
    ).toBe(0);
  } finally {
    await db.close();
  }
}, 60_000);
