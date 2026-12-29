import { expect, test } from 'bun:test';
import type { VideoDraft, VideoOperationRequest, VideoPlan } from '@rezics/definitions/video';
import { LOCAL_MEDIA_MAX_OBJECT_BYTES, LOCAL_MEDIA_ROOT } from '../../src/content/local-media.ts';
import { canReadVideoScope, canReadVideoTarget, readVideoTarget } from '../../src/content/video/authority.ts';
import { createVideoStorage, videoKey, videoPrefix } from '../../src/content/video/storage/index.ts';
import { startVideoVerification } from '../../src/content/video/verification/index.ts';
import type { VerificationJob } from '../../src/content/video/verification-work.ts';
import { runVideoWorkPage } from '../../src/content/video/worker.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT as context } from '../../src/semantic/definitions.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

const part = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
const url = 'https://example.org/watch/harbour';

async function trailer(native: Awaited<ReturnType<typeof postPublicationFixture>>) {
  const { subject } = await native.command('/v1/subjects', {
    type: 'rezics:VideoWork',
    labels: { en: 'Harbour trailer' },
    statements: {
      'rezics:watchUrl': [
        {
          ...part('rezics:watchUrl', url),
          references: [{ parts: [part('schema:url', 'https://example.org/releases/harbour')] }],
        },
      ],
    },
  });
  return { id: subject.id as string, statementId: subject.statements['rezics:watchUrl'][0].id as string };
}

test('removing one gallery statement leaves the work, a second placement and its cited destination readable', async () => {
  const native = await postPublicationFixture();
  try {
    const { pool, system, realm } = native;
    const deps = { pool, access: system.access, routeKey: system.routeKey, clock: () => new Date() };
    const guest = { kind: 'anonymous' } as const;
    const deadline = () => Date.now() + 15_000;
    const accountId = system.actors.other.actor.accountId;
    await grantAccountActions(system.kernel, nativeOperator(system), { id: context, route: 0 }, accountId, [
      'moderation:hide',
    ]);
    const work = await trailer(native);
    const placement = async (title: string, purpose: string) => {
      const { subject } = await native.command('/v1/subjects', {
        type: 'schema:VideoGame',
        labels: { en: title },
        statements: {
          'rezics:galleryVideo': [
            {
              ...part('rezics:galleryVideo', work.id),
              qualifiers: [part('rezics:galleryVideoPurpose', purpose)],
            },
          ],
        },
      });
      return { subjectId: subject.id, statementId: subject.statements['rezics:galleryVideo'][0].id };
    };
    const first = await placement('Harbour', 'trailer');
    const second = await placement('Harbour collection', 'promo');
    const target = { subjectId: work.id, context, audience: 'public' } as const;
    const select = (occurrence: typeof first) => readVideoTarget(deps, guest, { ...target, occurrence }, deadline());
    expect(await select(first)).toEqual({
      type: 'rezics:VideoWork',
      purpose: 'trailer',
      watch: [{ statementId: work.statementId, url }],
    });
    expect(await select({ ...first, subjectId: second.subjectId })).toBeNull();
    expect(await canReadVideoTarget(deps, guest, { ...target, subjectId: first.subjectId }, deadline())).toBe(false);
    const moderator = await native.authenticate('other', deadline());
    const scope = { context, realmId: realm.realmId } as const;
    expect(await canReadVideoScope(deps, moderator, { ...scope, audience: 'public' }, deadline())).toBe(true);
    expect(await canReadVideoScope(deps, moderator, { ...scope, audience: 'members' }, deadline())).toBe(false);
    const hidden = await native.call(
      'POST',
      `/v1/subjects/${first.subjectId}/candidates/${first.statementId}:hide`,
      { reason: 'Withdraw this trailer from the game gallery' },
      { other: true },
    );
    expect(hidden.status).toBe(200);
    expect(await select(first)).toBeNull();
    expect(await canReadVideoTarget(deps, moderator, { ...target, occurrence: first }, deadline())).toBe(false);
    expect(await select(second)).toMatchObject({ purpose: 'promo' });
    expect(await canReadVideoTarget(deps, guest, target, deadline())).toBe(true);
  } finally {
    await native.close();
  }
}, 180_000);

// Resume at the durable inspection and playlist checkpoints. One encode
// finishes before account deletion. The other two fall due afterwards.
async function queuedEncodes(
  native: Awaited<ReturnType<typeof postPublicationFixture>>,
  owner: string,
  subjectId: string,
) {
  const route = routeOf(owner)!;
  const id = newId(route);
  const later = newId(route);
  const uninspected = newId(route);
  const ids = [id, later, uninspected];
  const draft = {
    title: 'Harbour trailer',
    context,
    subjectId,
    rights: { evidence: 'Studio agreement', territories: [], languages: [], allowEmbed: true, retainMaster: false },
  } satisfies VideoDraft;
  const track = { id: 1, kind: 'video', width: 640, height: 360 } as const;
  const plan = { durationMs: 4000, tracks: [track] } satisfies VideoPlan;
  const job = {
    phase: 'playlists',
    progress: {
      hash: 'a'.repeat(64),
      next: 0,
      verified: {
        durationMs: plan.durationMs,
        target: 4,
        tracks: [{ ...track, count: 1, seconds: 4, codecs: 'avc1.42001e', channels: 0, peak: 8000, average: 8000 }],
      },
    },
  } satisfies VerificationJob;
  const inspection = {
    phase: 'verify',
    progress: {
      hash: 'c'.repeat(64),
      state: startVideoVerification(plan, [{ trackId: 1, count: 1 }]),
      index: -1,
      track: 0,
    },
  } satisfies VerificationJob;
  const { pool } = native;
  await pool.query(
    `INSERT INTO content.video_submission(id,route,owner_id,subject_id,timeline_id,draft,state,plan,counts,
       reserved_parts,confirmed_parts,verified_parts,reserved_bytes,confirmed_bytes,created_at,updated_at)
     SELECT id,$2,$3,$4,id,$5,'verifying',$6,'[{"trackId":1,"count":1}]',
       2,2,CASE WHEN id=$7 THEN 0 ELSE 2 END,5000,5000,now(),now()
     FROM unnest($1::uuid[]) AS packages(id)`,
    [ids, route, owner, subjectId, draft, plan, uninspected],
  );
  await pool.query(
    `INSERT INTO content.video_part(package_id,part_index,track_id,name,byte_count,sha256,etag,duration)
     SELECT id,idx,1,'t1-'||idx||'.m4s',size,repeat('b',64),'object',CASE WHEN id<>$2 THEN seconds END
     FROM unnest($1::uuid[]) AS packages(id)
     CROSS JOIN (VALUES (0,1000,NULL),(1,4000,4)) AS parts(idx,size,seconds)`,
    [ids, uninspected],
  );
  await pool.query(
    `INSERT INTO content.video_job(package_id,route,phase,available_at,progress)
     VALUES ($1,$3,$4,now()-interval '1 minute',$5),
            ($2,$3,$4,now()+interval '1 day',$5),($6,$3,$7,now()+interval '1 day',$8)`,
    [id, later, route, job.phase, job.progress, uninspected, inspection.phase, inspection.progress],
  );
  return { id, later, ids };
}

test('work restoration requires a new handle and uploader erasure leaves only the cited external source', async () => {
  const native = await postPublicationFixture();
  const storage = createVideoStorage({
    kind: 'local',
    root: LOCAL_MEDIA_ROOT,
    maxObjectBytes: LOCAL_MEDIA_MAX_OBJECT_BYTES,
  });
  const { pool, system, author } = native;
  const packages: string[] = [];
  try {
    const work = await trailer(native);
    const subjectId = work.id;
    const runtime = accountDeletionRuntime(system);
    const owner = await runtime.person();
    await grantAccountActions(
      system.kernel,
      nativeOperator(system),
      { id: context, route: 0 },
      author.actor.accountId,
      [
        'gate:video_review',
        'video:review',
        'gate:video_publish',
        'video:publish',
        'gate:video_view',
        'video:view',
        'gate:video_moderate',
        'video:moderate',
      ],
    );
    const { id, later, ids } = await queuedEncodes(native, owner.accountId, subjectId);
    packages.push(...ids);
    await runVideoWorkPage(pool, storage, () => new Date());
    await runVideoWorkPage(pool, storage, () => new Date());

    const video = <K extends keyof VideoOperationRequest>(op: K, input: VideoOperationRequest[K], status = 200) =>
      native.command('/v1/videos/' + op, input, status);
    const pending = await video('read', { id });
    expect(pending).toMatchObject({ state: 'ready', review: 'pending' });
    const approved = await video('review', {
      id,
      revision: pending.revision,
      digest: pending.digest,
      decision: 'approved',
      reason: 'Cleared for exhibition',
    });
    const release = await video('publish', {
      id,
      subjectId,
      context,
      revision: approved.revision,
      digest: approved.digest,
      audience: 'public',
      featured: true,
    });
    const [publication] = release.publications;
    const target = { reference: { subjectId }, context, use: 'watch' } as const;
    const watch = [{ statementId: work.statementId, url }];
    const selection = { ...target, publicationId: publication.id, revision: publication.revision };
    expect(await video('resolve', target)).toMatchObject({
      blocked: false,
      watch,
      sources: [{ packageRevisionId: id, publicationId: publication.id }],
    });
    const external = { subjectId, sourceId: work.statementId };
    const hosted = { subjectId, sourceId: publication.id };
    expect(await video('resolve', { ...target, reference: external })).toEqual({
      blocked: false,
      watch,
      sources: [],
      nextCursor: null,
    });
    expect(await video('resolve', { ...target, reference: hosted })).toMatchObject({
      watch: [],
      sources: [{ publicationId: publication.id }],
    });
    await video('begin', { ...selection, reference: external }, 404);
    const guest = await native.call('POST', '/v1/videos/resolve', target, { anonymous: true });
    expect(guest.status).toBe(200);
    expect(guest.value).toEqual({ sources: [], watch, blocked: false, nextCursor: null });
    const begin = async () => {
      const { manifestUrl } = await video('begin', selection);
      return { handle: manifestUrl.split('/').at(-2), name: 'master.m3u8' };
    };
    const first = await begin();
    const master = await storage.head(videoKey(id, first.name));
    expect(master).not.toBeNull();
    expect(await video('playback-admission', first)).toMatchObject({ key: master!.key, sha256: master!.sha256 });

    const restriction = { context, subjectId, reason: 'Review the distribution agreement' };
    const suspension = await video('restrict', { ...restriction, workRevision: release.workRevision, suspended: true });
    expect(await video('resolve', target)).toEqual({ blocked: true, sources: [], watch: [], nextCursor: null });
    await video('playback-admission', first, 404);
    await video('restrict', { ...restriction, workRevision: suspension.workRevision, suspended: false });
    await video('playback-admission', first, 404);
    const restored = await begin();
    expect(await video('playback-admission', restored)).toMatchObject({ key: master!.key });
    expect((await video('list', { queue: 'managed', subjectId })).items).toMatchObject([{ id }]);

    // Stop at the Access tombstone, before Content retires the packages.
    await deletePersona({ version: 1, pool, auth: runtime.auth }, owner);
    await video('read', { id }, 404);
    expect((await video('list', { queue: 'managed', subjectId })).items).toEqual([]);
    await video('playback-admission', restored, 404);
    expect(await video('resolve', target)).toEqual({ blocked: false, sources: [], watch, nextCursor: null });
    expect(await video('resolve', { ...target, reference: hosted })).toEqual({
      blocked: false,
      watch: [],
      sources: [],
      nextCursor: null,
    });
    // Observe the real storage boundary. Both jobs are due, but a deleted
    // owner's source must not be read or used to create a playlist.
    const reads: string[] = [];
    const examined = await runVideoWorkPage(
      pool,
      {
        ...storage,
        read(key, options) {
          reads.push(key);
          return storage.read(key, options);
        },
      },
      () => new Date(Date.now() + 2 * 86_400_000),
    );
    expect(examined).toBe(2);
    expect(reads).toEqual([]);
    expect((await storage.list(videoPrefix(later))).objects).toEqual([]);
  } finally {
    try {
      for (const id of packages) await storage.purge(videoPrefix(id));
    } finally {
      await native.close();
    }
  }
}, 180_000);
