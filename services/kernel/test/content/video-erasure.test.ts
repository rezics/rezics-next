import { expect, test } from 'bun:test';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { eraseVideoAccountPage } from '../../src/content/video/erasure.ts';
import { videoKey, type VideoStorage } from '../../src/content/video/storage/index.ts';
import { runVideoWorkPage } from '../../src/content/video/worker.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { createNativeContentSystem } from './support/native-system.ts';

/** Force the worker across a storage page boundary, even for two objects. */
function custody(objects: Set<string>): VideoStorage {
  const unexpected = async (): Promise<never> => {
    throw new Error('Erasure must not start production');
  };
  const list: VideoStorage['list'] = async (prefix, after) => {
    const keys = [...objects].filter((key) => key.startsWith(prefix) && (!after || key > after)).sort();
    return {
      cursor: keys.length > 1 ? keys[0]! : null,
      objects: keys.slice(0, 1).map((key) => ({ key, byteCount: 1, etag: 'object', sha256: null })),
    };
  };
  return {
    list,
    read: unexpected,
    put: unexpected,
    head: unexpected,
    async purge(prefix, after) {
      const page = await list(prefix, after);
      for (const item of page.objects) objects.delete(item.key);
      return { deleted: page.objects.length, cursor: page.cursor };
    },
  };
}

test('video account erasure waits for the last writer and preserves an unrelated replacement review', async () => {
  const system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  try {
    const { pool } = system.database;
    const runtime = accountDeletionRuntime(system);
    const person = await runtime.person();
    const account = person.accountId;
    const route = routeOf(account)!;
    const other = system.actors.author.actor.accountId;
    const staff = system.actors.moderator.actor.accountId;
    const foreign = routeOf(other)!;
    const subject = newId(foreign);
    const released = newId(route);
    const writing = newId(route);
    const reviewed = newId(foreign);
    const delegated = newId(foreign);
    const replaced = newId(foreign);
    const at = new Date().toISOString();

    // Start at the exact stored checkpoint, including a release, a reserved
    // but unconfirmed master and one draft beyond the four-package page.
    await pool.query(
      `INSERT INTO content.video_submission(id,route,owner_id,subject_id,timeline_id,draft,state,review,
         revision,reviewed_by,reviewed_at,reason,digest,reserved_parts,confirmed_parts,verified_parts,
         reserved_bytes,confirmed_bytes,created_at,updated_at)
       SELECT id,home,uploader,$1,id,'{"title":"Stored title"}','ready','approved',20,reviewer,$2,
         'Review text',repeat('a',64),1,1,1,1,1,$2,$2
       FROM unnest($3::uuid[],$4::integer[],$5::uuid[],$6::uuid[]) AS v(id,home,uploader,reviewer)`,
      [
        subject,
        at,
        [released, reviewed, delegated, replaced],
        [route, foreign, foreign, foreign],
        [account, other, other, other],
        [staff, account, staff, staff],
      ],
    );
    await pool.query(
      `INSERT INTO content.video_submission(id,route,owner_id,timeline_id,draft,state,reserved_parts,reserved_bytes,
         created_at,updated_at,expires_at)
       SELECT id,$1,$2,id,'{}',CASE WHEN id=$3 THEN 'uploading' ELSE 'draft' END,
         (id=$3)::integer,(id=$3)::integer,now(),now(),now()+interval '1 day'
       FROM unnest($4::uuid[]) AS v(id)`,
      [route, account, writing, [writing, newId(route), newId(route), newId(route)]],
    );
    await pool.query('INSERT INTO content.video_quota(owner_id,reserved_bytes) VALUES ($1,2)', [account]);
    await pool.query(
      `INSERT INTO content.video_publication(id,package_id,subject_id,timeline_id,context_id,audience,featured,starts_at)
       VALUES ($1,$2,$3,$2,$4,'public',true,now())`,
      [newId(route), released, subject, '00000000-0000-0000-0000-000000000000'],
    );
    await pool.query(
      `INSERT INTO content.video_part(package_id,part_index,track_id,name,byte_count,sha256,etag)
       VALUES ($1,1,1,'t1-1.m4s',1,repeat('a',64),'object'),($2,1,1,'t1-1.bin',1,repeat('b',64),NULL)`,
      [released, writing],
    );
    // More than twelve actor links. A delegated reason is also copied onto
    // the submission. Two decisions can have the same timestamp.
    await pool.query(
      `INSERT INTO content.video_decision(package_id,revision,actor_id,principal_id,operation,details,decided_at)
       SELECT $1::uuid,i,$2::uuid,NULL::uuid,CASE WHEN i=13 THEN 'review' ELSE 'withdraw' END,
              '{"reason":"Private"}'::jsonb,$3::timestamptz FROM generate_series(1,13) AS i
       UNION ALL VALUES
         ($4::uuid,10,$5::uuid,$2,'review','{"reason":"Delegated"}'::jsonb,$3),
         ($6::uuid,7,$7::uuid,$2,'appeal','{"reason":"Delegated appeal"}'::jsonb,$3),
         ($6::uuid,10,$5,$2,'review','{"reason":"Earlier"}'::jsonb,$3),
         ($6::uuid,11,$5,NULL,'review','{"reason":"Review text"}'::jsonb,$3)`,
      [reviewed, account, at, delegated, staff, replaced, other],
    );
    await pool.query("UPDATE content.video_submission SET appealed=true,appeal='Delegated appeal' WHERE id=$1", [
      replaced,
    ]);

    await expect(eraseVideoAccountPage(pool, account, 1)).rejects.toThrow('current terminal account step');
    const obligation = await deletePersona({ version: 1, pool, auth: runtime.auth }, person);
    await pool.query(
      `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES ($1,$2,now())
       ON CONFLICT (route,account_id) DO UPDATE SET closed_at=now()`,
      [route, account],
    );
    await pool.query(
      `INSERT INTO content.account_erasure_progress(route,account_id,phase,step,erased_at)
       VALUES ($1,$2,'video',1,$3)`,
      [route, account, obligation.at],
    );
    let step = 1;
    const advance = async () => {
      const result = await eraseVideoAccountPage(pool, account, step);
      await pool.query('UPDATE content.account_erasure_progress SET step=step+1 WHERE route=$1 AND account_id=$2', [
        route,
        account,
      ]);
      step++;
      return result;
    };
    const owners = async () =>
      (await pool.query('SELECT id FROM content.video_submission WHERE owner_id=$1', [account])).rows;
    // Lose the reply before the outer progress compare-and-swap.
    expect(await eraseVideoAccountPage(pool, account, step)).toEqual({ more: true, pending: false });
    expect(await owners()).toHaveLength(1);
    expect(await advance()).toEqual({ more: true, pending: false });
    expect(await owners()).toHaveLength(0);
    expect(
      (await pool.query('SELECT package_id FROM content.video_job WHERE erasure_account_id=$1', [account])).rows,
    ).toHaveLength(5);
    expect(
      (await pool.query('SELECT withdrawn_at FROM content.video_publication WHERE package_id=$1', [released])).rows[0]
        .withdrawn_at,
    ).toBeTruthy();
    for (let i = 0; i < 4; i++) if ((await advance()).pending) break;
    expect(await advance()).toEqual({ more: true, pending: true });
    const progress = await pool.query(
      'SELECT content_found,delivery_found FROM content.account_erasure_progress WHERE account_id=$1',
      [account],
    );
    expect(progress.rows).toEqual([{ content_found: true, delivery_found: true }]);
    expect((await pool.query('SELECT 1 FROM content.video_quota WHERE owner_id=$1', [account])).rows).toHaveLength(0);
    const mirrors = async (id: string) =>
      (
        await pool.query(
          'SELECT owner_id,reviewed_by,reason,review,appealed,appeal FROM content.video_submission WHERE id=$1',
          [id],
        )
      ).rows[0];
    expect(await mirrors(reviewed)).toMatchObject({
      owner_id: other,
      reviewed_by: null,
      reason: null,
      review: 'approved',
    });
    expect(await mirrors(delegated)).toMatchObject({ reviewed_by: staff, reason: null });
    expect(await mirrors(replaced)).toMatchObject({
      reviewed_by: staff,
      reason: 'Review text',
      appealed: true,
      appeal: null,
    });
    expect(
      (
        await pool.query(
          `SELECT 1 FROM content.video_decision WHERE actor_id=$1 OR principal_id=$1
       OR (package_id=$2 AND details<>'{}'::jsonb)`,
          [account, reviewed],
        )
      ).rows,
    ).toHaveLength(0);

    const survivor = videoKey(reviewed, 't1-1.m4s');
    const objects = new Set([videoKey(released, 't1-1.m4s'), videoKey(released, 'master.m3u8'), survivor]);
    const storage = custody(objects);
    async function drain(now: number) {
      for (let i = 0; i < 32; i++) if (!(await runVideoWorkPage(pool, storage, () => new Date(now)))) return;
      throw new Error('Video erasure did not settle within the fixture bound');
    }
    const now = Date.now() + 60_000;
    await drain(now);
    expect([...objects]).toEqual([survivor]);
    objects.add(videoKey(writing, 't1-1.bin'));
    expect(await advance()).toEqual({ more: true, pending: true });
    expect((await readErasureStatus(pool, account))?.participants.delivery?.outcome).toBe('pending');
    await drain(now + 2 * 60 * 60_000);
    expect([...objects]).toEqual([survivor]);
    expect(await advance()).toEqual({ more: false, pending: false });
  } finally {
    await system.close();
  }
}, 180_000);
