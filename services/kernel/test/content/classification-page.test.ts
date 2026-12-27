import { expect, test } from 'bun:test';
import linkedProof from '../../src/content/classification-linked.sql';
import page from '../../src/content/classification-page.sql';
import { classificationGroups, type ClassificationField } from '../../src/content/discussion-classification.ts';
import { newId } from '../../src/route/route.ts';
import { openGrowthDatabase } from '../support/growth.ts';

test('a rare linked original or managed group reaches the oldest bug in one bounded window', async () => {
  const db = await openGrowthDatabase();
  try {
    const route = 0x1200;
    const board = newId(route);
    const realm = newId(route);
    const subject = newId(0x2317);
    const bugs = crypto.randomUUID();
    const model = crypto.randomUUID();
    const child = crypto.randomUUID();
    const tag = crypto.randomUUID();
    const ids = Array.from({ length: 1201 }, () => newId(0x4321)).sort();
    const field: ClassificationField = {
      id: crypto.randomUUID(),
      name: 'Triage',
      source: 'assignment',
      required: false,
      maximum: 4,
      options: [bugs, model, child, tag].map((id) => ({
        id,
        label: id,
        managerOnly: false,
        ...(id === child ? { parentId: model } : {}),
      })),
    };
    // Tie consecutive publication times and put all 1,201 within a millisecond.
    await db.admin.query(
      `INSERT INTO content.publication_policy_choice (route,board_id,choice_id,thread_id,published_at)
       SELECT $1,$2,$3,id,timestamptz '2026-12-01 00:00:00Z' + ((ordinal - 1) / 2) * interval '1 microsecond'
       FROM unnest($4::uuid[]) WITH ORDINALITY AS input(id,ordinal)`,
      [route, board, bugs, ids],
    );
    const link = (assigned: string[]) =>
      db.admin.query(
        `INSERT INTO content.realm_subject_candidate
         (route,realm_id,board_id,original_id,terminal_id,identity_epoch,thread_id,thread_created_at,thread_published_at,
          opening_id,revision_id,kind,active,live,source_epoch,source_position)
       SELECT route,$4,board_id,$5,$5,1,thread_id,published_at - interval '1 day',published_at,gen_random_uuid(),gen_random_uuid(),'discussion',true,true,1,1
       FROM content.publication_policy_choice WHERE route=$1 AND board_id=$2
         AND thread_id=ANY($3::uuid[]) AND choice_id=$6 ORDER BY published_at, thread_id`,
        [route, board, assigned, realm, subject, bugs],
      );
    const mark = (choice: string, assigned: string[]) =>
      db.admin.query(
        `INSERT INTO content.publication_policy_choice (route,board_id,choice_id,thread_id,published_at)
       SELECT route,board_id,$4,thread_id,published_at FROM content.publication_policy_choice
       WHERE route=$1 AND board_id=$2 AND choice_id=$3 AND thread_id=ANY($5::uuid[])`,
        [route, board, bugs, choice, assigned],
      );
    type Boundary = { cursor_time: string | null; thread_id: string };
    const window = (
      filters: string[],
      {
        ascending = false,
        linked = false,
        any = false,
        after,
        through,
      }: {
        ascending?: boolean;
        linked?: boolean;
        any?: boolean;
        after?: Boundary;
        through?: Boundary;
      } = {},
    ) => {
      const groups = classificationGroups([field], filters, new Set([bugs, model, child, tag]), {
        descendants: true,
        any,
      });
      return page.run(db.pool, {
        route,
        board_id: board,
        realm_id: realm,
        subject_id: linked ? subject : null,
        ascending,
        choices: groups.flat(),
        groups: groups.flatMap((group, index) => group.map(() => index + 1)),
        through_time: through?.cursor_time ?? 'infinity',
        through_id: through?.thread_id ?? ids[0]!,
        thread_id: after?.thread_id ?? ids[0]!,
        published_at: after?.cursor_time ?? (ascending ? '-infinity' : 'infinity'),
        limit: 13,
      });
    };
    const keys = (rows: Boundary[]) => rows.map((item) => item.thread_id);
    await db.admin.query('INSERT INTO content.realm_subject_generation(route,realm_id) VALUES($1,$2)', [route, realm]);
    const through = { cursor_time: '2026-12-01T00:00:00.000001Z', thread_id: ids[2]! };
    const proof = async (ceiling = through) =>
      (
        await linkedProof.run(db.pool, {
          route,
          board_id: board,
          realm_id: realm,
          subject_id: subject,
          through_time: ceiling.cursor_time,
          through_id: ceiling.thread_id,
        })
      )?.revision;
    await link([ids[0]!]);
    const original = await proof();
    expect(original).toBeTruthy();
    expect(keys(await window([bugs], { linked: true }))).toEqual([ids[0]!]);
    // Without verified Subject coverage, seek ordinary choice keys and recheck references at disclosure.
    expect(keys(await window([bugs]))).toEqual(ids.slice(-13).reverse());
    expect(await window([bugs, tag])).toEqual([]);
    await mark(tag, [ids[0]!]);
    expect(keys(await window([bugs, tag]))).toEqual([ids[0]!]);
    expect(keys(await window([bugs, tag], { any: true }))).toEqual(ids.slice(-13).reverse());

    // Two overlapping branches jointly have fourteen distinct keys. The thirteenth
    // is lookahead, even when it shares a creation instant with key twelve.
    const sparse = [...Array.from({ length: 12 }, (_, i) => ids[i * 100]!), ids[1101]!, ids[1200]!];
    await link(sparse.slice(1));
    // Advancing the Realm fence and appending even to the same original beyond
    // the sealed ceiling leave the selected publication prefix unchanged.
    await db.admin.query(
      'UPDATE content.realm_subject_generation SET revision=revision+1 WHERE route=$1 AND realm_id=$2',
      [route, realm],
    );
    expect(await proof()).toBe(original);
    // The same insertion falls inside a later board ceiling. A tail change
    // within that larger prefix must invalidate it even on a strict link append.
    expect(await proof({ cursor_time: '2026-12-01T00:00:00.000050Z', thread_id: ids[100]! })).not.toBe(original);
    for (const ascending of [true, false]) {
      const inRange = ids.slice(0, 3);
      expect(keys(await window([bugs], { ascending, through }))).toEqual(ascending ? inRange : inRange.reverse());
      expect(keys(await window([bugs], { ascending, through, linked: true }))).toEqual([ids[0]!]);
    }
    await mark(model, sparse.slice(0, 10));
    await mark(child, sparse.slice(4));
    for (const ascending of [true, false]) {
      const expected = ascending ? sparse : sparse.toReversed();
      for (const linked of [false, true]) {
        const filters = linked ? [bugs] : [bugs, model];
        const first = await window(filters, { ascending, linked });
        expect(keys(first)).toEqual(expected.slice(0, 13));
        const last = await window(filters, { ascending, linked, after: first[11]! });
        expect(keys(last)).toEqual(expected.slice(12));
      }
      expect(keys(await window([model, child], { ascending, any: true }))).toEqual(expected.slice(0, 13));
      expect(keys(await window([model, child], { ascending }))).toEqual(
        ascending ? sparse.slice(4) : sparse.slice(4).reverse(),
      );
    }
    // A delayed link within the prefix and a later withdrawal both invalidate
    // the old observation, even when the last visible key returns to its old value.
    await link([ids[1]!]);
    const added = await proof();
    expect(added).not.toBe(original);
    await db.admin.query(
      'UPDATE content.realm_subject_candidate SET active=false WHERE route=$1 AND realm_id=$2 AND original_id=$3 AND thread_id=$4',
      [route, realm, subject, ids[1]],
    );
    expect(await proof()).not.toBe(added);
    expect(await proof()).not.toBe(original);
  } finally {
    await db.close();
  }
});
