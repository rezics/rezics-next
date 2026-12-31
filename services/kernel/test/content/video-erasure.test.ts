import { expect, test } from 'bun:test';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { eraseVideoAccountPage } from '../../src/content/video/erasure.ts';
import { videoKey, type VideoStorage } from '../../src/content/video/storage/index.ts';
import { runVideoWorkPage } from '../../src/content/video/worker.ts';
import { newId, partitionOf, PARTITIONS, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT as context } from '../../src/semantic/definitions.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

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

test('video erasure removes work parties across partitions, preserves a newer review and waits for a late writer', async () => {
  const native = await postPublicationFixture();
  try {
    const { system, pool } = native;
    const runtime = accountDeletionRuntime(system);
    const person = await runtime.person();
    const account = person.accountId;
    const route = routeOf(account)!;
    const other = system.actors.author.actor.accountId;
    const staff = system.actors.moderator.actor.accountId;
    const foreign = routeOf(other)!;
    const workRoute = (route + 16) % 65536;
    const subject = newId(workRoute);
    const restrictionRoute = (workRoute + 16) % 65536;
    const unhosted = newId(restrictionRoute);
    const released = newId(route);
    const writing = newId(route);
    const reviews = Array.from({ length: 13 }, () => newId(foreign));
    const reviewed = reviews[0]!;
    const authored = Array.from({ length: 13 }, () => newId(workRoute));
    const operated = Array.from({ length: 13 }, () => newId(restrictionRoute));
    const unrelated = newId(workRoute);
    const delegated = newId(foreign);
    const replaced = newId(foreign);
    const at = new Date().toISOString();

    // Start at the exact stored checkpoint, including a release, a reserved
    // but unconfirmed master and one draft beyond the four-package page.
    await pool.query(
      `INSERT INTO content.video_submission(id,route,owner_id,subject_id,timeline_id,draft,state,review,
         revision,reviewed_by,reviewed_at,reason,digest,reserved_parts,confirmed_parts,verified_parts,
         reserved_bytes,confirmed_bytes,created_at,updated_at)
       SELECT id,home,uploader,$1,id,$7,'ready','approved',20,reviewer,$2,
         CASE WHEN reviewer=$8 THEN 'Private' WHEN id=$9 THEN 'Delegated' ELSE 'Review text' END,
         repeat('a',64),1,1,1,1,1,$2,$2
       FROM unnest($3::uuid[],$4::integer[],$5::uuid[],$6::uuid[]) AS v(id,home,uploader,reviewer)`,
      [
        subject,
        at,
        [released, ...reviews, delegated, replaced],
        [route, ...reviews.map(() => foreign), foreign, foreign],
        [account, ...reviews.map(() => other), other, other],
        [staff, ...reviews.map(() => account), staff, staff],
        {
          context,
          subjectId: subject,
          title: 'Stored title',
          rights: {
            evidence: 'Studio agreement',
            territories: [],
            languages: [],
            allowEmbed: true,
            retainMaster: false,
          },
        },
        account,
        delegated,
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
    await pool.query(
      `INSERT INTO content.video_publication(id,package_id,subject_id,timeline_id,context_id,audience,featured,starts_at)
       VALUES ($1,$2,$3,$2,$4,'public',true,now()), ($5,$6,$3,$6,$4,'public',false,now())`,
      [newId(workRoute), released, subject, context, newId(workRoute), reviewed],
    );
    await pool.query(
      `INSERT INTO content.video_directory(subject_id,package_id,changes,suspended,updated_at)
       VALUES ($1,$2,1,false,now()),($1,$3,1,false,now())`,
      [subject, released, reviewed],
    );
    // The work lives outside the uploader partition. A restriction may have
    // no hosted package at all. Each of its party indexes crosses a full page.
    await pool.query(
      `INSERT INTO content.video_work_decision(id,subject_id,actor_id,principal_id,operation,details,decided_at)
       SELECT id,$1::uuid,$2::uuid,$3::uuid,'moderate','{"reason":"Private"}'::jsonb,now()
         FROM unnest($4::uuid[]) AS a(id)
       UNION ALL
       SELECT id,$7::uuid,$3,$2,'restrict','{"reason":"Delegated"}'::jsonb,now()
         FROM unnest($5::uuid[]) AS d(id)
       UNION ALL
       SELECT $6::uuid,$1,$3,NULL::uuid,'publish','{"credit":"Studio"}'::jsonb,now()`,
      [subject, account, staff, authored, operated, unrelated, unhosted],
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
       SELECT id,13,$2::uuid,NULL::uuid,'review',
              '{"reason":"Private"}'::jsonb,$3::timestamptz FROM unnest($1::uuid[]) AS v(id)
       UNION ALL VALUES
         ($4::uuid,10,$5::uuid,$2,'review','{"reason":"Delegated"}'::jsonb,$3),
         ($6::uuid,7,$7::uuid,$2,'appeal','{"reason":"Delegated appeal"}'::jsonb,$3),
         ($6::uuid,10,$5,$2,'review','{"reason":"Earlier"}'::jsonb,$3),
         ($6::uuid,11,$5,NULL,'review','{"reason":"Review text"}'::jsonb,$3)`,
      [reviews, account, at, delegated, staff, replaced, other],
    );
    await pool.query("UPDATE content.video_submission SET appealed=true,appeal='Delegated appeal' WHERE id=$1", [
      replaced,
    ]);

    await expect(eraseVideoAccountPage(pool, account, 1)).rejects.toThrow('current terminal account step');
    await grantAccountActions(system.kernel, nativeOperator(system), { id: context, route: 0 }, other, [
      'gate:video_upload',
      'video:upload',
    ]);
    const detail = (id: string) => native.command('/v1/videos/read', { id }, 200);
    expect(await detail(reviewed)).toMatchObject({
      reviewedBy: account,
      reason: 'Private',
      publications: [{ packageRevisionId: reviewed, state: 'active' }],
    });
    expect(await detail(delegated)).toMatchObject({ reviewedBy: staff, reason: 'Delegated' });
    expect(await detail(replaced)).toMatchObject({
      reviewedBy: staff,
      reason: 'Review text',
      appeal: 'Delegated appeal',
    });

    await deletePersona({ version: 1, pool, auth: runtime.auth }, person);
    // Nothing has been scrubbed yet. Preserve the release decision without
    // exposing the erased reviewer or the text of a delegated decision.
    for (const id of [reviewed, delegated]) {
      const current = await detail(id);
      expect(current.review).toBe('approved');
      expect(current).not.toHaveProperty('reviewedBy');
      expect(current).not.toHaveProperty('reason');
    }
    const replacement = await detail(replaced);
    expect(replacement).toMatchObject({ reviewedBy: staff, reason: 'Review text' });
    expect(replacement).not.toHaveProperty('appeal');

    await pool.query(
      `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES ($1,$2,now())
       ON CONFLICT (route,account_id) DO UPDATE SET closed_at=now()`,
      [route, account],
    );
    await pool.query(
      `INSERT INTO content.account_erasure_progress(route,account_id,phase,step,erased_at)
       VALUES ($1,$2,'video',1,(SELECT at FROM access.erasure WHERE route=$1 AND account_id=$2))`,
      [route, account],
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
      (await pool.query('SELECT state,owner_id FROM content.video_submission WHERE id=$1', [released])).rows,
    ).toEqual([{ state: 'erased', owner_id: null }]);
    for (let i = 0; i < 4; i++) if ((await advance()).pending) break;
    expect(await advance()).toEqual({ more: true, pending: true });
    const progress = await pool.query(
      'SELECT content_found,delivery_found FROM content.account_erasure_progress WHERE account_id=$1',
      [account],
    );
    expect(progress.rows).toEqual([{ content_found: true, delivery_found: true }]);
    expect(
      (
        await pool.query(
          `SELECT 1 FROM content.file_usage WHERE owner_kind='account' AND owner_id=$1 AND category='video'
         AND used_bytes+reserved_bytes+physical_bytes>0`,
          [account],
        )
      ).rows,
    ).toHaveLength(0);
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
       OR (package_id=ANY($2::uuid[]) AND details<>'{}'::jsonb)`,
          [account, reviews],
        )
      ).rows,
    ).toHaveLength(0);

    const workParties = async (ids: string[]) =>
      (
        await pool.query(
          'SELECT actor_id,principal_id,details FROM content.video_work_decision WHERE id=ANY($1::uuid[])',
          [ids],
        )
      ).rows;
    expect(await workParties(authored)).toEqual(
      authored.map(() => ({ actor_id: null, principal_id: staff, details: {} })),
    );
    expect(await workParties(operated)).toEqual(
      operated.map(() => ({ actor_id: staff, principal_id: null, details: {} })),
    );
    expect(await workParties([unrelated])).toEqual([
      { actor_id: staff, principal_id: null, details: { credit: 'Studio' } },
    ]);

    const survivor = videoKey(reviewed, 't1-1.m4s');
    const objects = new Set([videoKey(released, 't1-1.m4s'), videoKey(released, 'master.m3u8'), survivor]);
    const storage = custody(objects);
    async function drain(now: number) {
      for (let i = 0; i < 32; i++) if (!(await runVideoWorkPage(pool, storage, () => new Date(now)))) return;
      throw new Error('Video erasure did not settle within the fixture bound');
    }
    const now = Date.now() + 60_000;
    // A spent scheduling window may observe a due job but cannot start its
    // purge or take a lease that would delay the next admitted window.
    const manifest = videoKey(released, 'master.m3u8');
    await runVideoWorkPage(pool, storage, () => new Date(now), 0, Date.now());
    expect(objects.has(manifest)).toBe(true);
    // An entire older due page belongs to a fenced home. Start the rotation
    // outside the uploader's half so an empty window must keep work alive.
    const older = Array.from({ length: 8 }, () => newId(restrictionRoute));
    await pool.query(
      `INSERT INTO content.video_submission(id,route,timeline_id,draft,state,created_at,updated_at)
       SELECT id,$2,id,'{}','erased',now()-interval '1 day',now()-interval '1 day' FROM unnest($1::uuid[]) AS v(id)`,
      [older, restrictionRoute],
    );
    await pool.query(
      `INSERT INTO content.video_job(package_id,route,phase,available_at,progress,erasure_account_id)
       SELECT id,$2,'purge',now()-interval '1 day',$3,id FROM unnest($1::uuid[]) AS v(id)`,
      [older, restrictionRoute, { retiredAt: new Date(now - 86_400_000).toISOString() }],
    );
    const frozen = partitionOf(restrictionRoute);
    await pool.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [frozen]);
    try {
      const first = partitionOf(route) < PARTITIONS / 2 ? 16 : 0;
      for (let turn = 0; turn < 32 && objects.has(manifest); turn++) {
        const examined = await runVideoWorkPage(pool, storage, () => new Date(now), first + turn);
        expect(examined).toBeGreaterThan(0);
        if (!turn) expect(objects.has(manifest)).toBe(true);
      }
      expect(objects.has(manifest)).toBe(false);
    } finally {
      await pool.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [frozen]);
    }
    await drain(now);
    expect(
      (
        await pool.query('SELECT id FROM content.video_publication WHERE subject_id=$1 AND package_id=$2', [
          subject,
          released,
        ])
      ).rows,
    ).toHaveLength(0);
    expect(
      (await pool.query('SELECT package_id FROM content.video_directory WHERE subject_id=$1', [subject])).rows,
    ).toEqual([{ package_id: reviewed }]);
    expect([...objects]).toEqual([survivor]);
    expect((await detail(reviewed)).publications).toMatchObject([{ packageRevisionId: reviewed, state: 'active' }]);
    objects.add(videoKey(writing, 't1-1.bin'));
    expect(await advance()).toEqual({ more: true, pending: true });
    expect((await readErasureStatus(pool, account))?.participants.delivery?.outcome).toBe('pending');
    await drain(now + 2 * 60 * 60_000);
    expect([...objects]).toEqual([survivor]);
    expect(await advance()).toEqual({ more: false, pending: false });
  } finally {
    await native.close();
  }
}, 180_000);
