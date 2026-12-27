import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import {
  CLASSIFICATION_REPAIR_PAGE,
  projectDiscussionClassification,
  repairDiscussionClassificationPage,
} from '../../src/content/classification-maintenance.ts';
import readiness from '../../src/content/classification-ready.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { recordDiscussionPost, seedDiscussionPlace, seedDiscussionThreads } from './support/discussion-place-seed.ts';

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
      actions: ['gate:realm_thread_tags'],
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
    expect(await repair()).toBe(1);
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
        asManager: true,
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
    expect(await repair()).toBe(0);

    // Even out-of-band excess rows cannot turn one maintenance transaction into
    // an unbounded delete. Keep the valid choice while draining the obsolete ones.
    await admin.query(
      `INSERT INTO content.publication_policy_choice(route,board_id,thread_id,choice_id,created_at)
       SELECT $1,$2,$3,gen_random_uuid(),now() FROM generate_series(1,34)`,
      key,
    );
    expect(await repair()).toBe(1);
    expect(await selected(second)).toMatchObject({ coverage: 'incomplete', discussions: [{ id, choices: [second] }] });
    expect(await repair()).toBe(1);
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
    expect(await repair()).toBe(1);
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
    expect((await status())?.ready).toBe(true);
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
        expect(await repairDiscussionClassificationPage(database.pool, Date.now() + 10_000, boardId)).toBe(1);
        const after = await status();
        expect(after?.ready).toBe(true);
        expect(after?.generation).not.toBe(before?.generation);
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
    expect(await repair()).toBe(CLASSIFICATION_REPAIR_PAGE);
    expect((await status())?.ready).toBe(false);
    expect(await repair()).toBe(1);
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
