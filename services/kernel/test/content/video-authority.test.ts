import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  VIDEO_TERRITORY_HINT,
  type VideoDraft,
  type VideoOperationRequest,
  type VideoPlan,
} from '@rezics/definitions/video';
import { LOCAL_MEDIA_MAX_OBJECT_BYTES, LOCAL_MEDIA_ROOT } from '../../src/content/local-media.ts';
import { canReadVideoScope, canReadVideoTarget, readVideoTarget } from '../../src/content/video/authority.ts';
import { eraseVideoAccountPage } from '../../src/content/video/erasure.ts';
import { runVideoOperation } from '../../src/content/video/operations.ts';
import { createVideoStorage, videoKey, videoPrefix } from '../../src/content/video/storage/index.ts';
import { startVideoVerification } from '../../src/content/video/verification/index.ts';
import type { VerificationJob } from '../../src/content/video/verification-work.ts';
import { runVideoWorkPage } from '../../src/content/video/worker.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT as context } from '../../src/semantic/definitions.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

const part = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
const url = 'https://example.org/watch/harbour';

type Publication = Awaited<ReturnType<typeof postPublicationFixture>>;

function watchStatement(href: string, timelineId?: string) {
  return {
    ...part('rezics:watchUrl', href),
    ...(timelineId ? { qualifiers: [part('rezics:watchTimeline', timelineId)] } : {}),
    references: [{ parts: [part('schema:url', 'https://example.org/releases/harbour')] }],
  };
}

async function trailer(native: Publication, timelineId?: string) {
  const { subject } = await native.command('/v1/subjects', {
    type: 'rezics:VideoWork',
    labels: { en: 'Harbour trailer' },
    statements: { 'rezics:watchUrl': [watchStatement(url, timelineId)] },
  });
  return { id: subject.id as string, statementId: subject.statements['rezics:watchUrl'][0].id as string };
}

async function placement(native: Publication, work: string, title: string, purpose: string, type = 'schema:VideoGame') {
  const { subject } = await native.command('/v1/subjects', {
    type,
    labels: { en: title },
    statements: {
      'rezics:galleryVideo': [
        { ...part('rezics:galleryVideo', work), qualifiers: [part('rezics:galleryVideoPurpose', purpose)] },
      ],
    },
  });
  return { subjectId: subject.id as string, statementId: subject.statements['rezics:galleryVideo'][0].id as string };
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
    const first = await placement(native, work.id, 'Harbour', 'trailer');
    const second = await placement(native, work.id, 'Harbour collection', 'promo');
    const target = { subjectId: work.id, context, audience: 'public' } as const;
    const select = (occurrence: typeof first) => readVideoTarget(deps, guest, { ...target, occurrence }, deadline());
    expect(await select(first)).toEqual({
      type: 'rezics:VideoWork',
      purpose: 'trailer',
      holderType: 'schema:VideoGame',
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

function draftFor(subjectId: string): VideoDraft {
  return {
    title: 'Harbour trailer',
    context,
    subjectId,
    rights: { evidence: 'Studio agreement', territories: [], languages: [], allowEmbed: true, retainMaster: false },
  };
}

type EncodeOptions = { delayed?: VerificationJob['phase']; retainMaster?: boolean };

// The native HTTP host has no upload backend. Resume a caller-created draft
// at the stored inspection or playlist checkpoint, preserving its chosen cut.
async function queueEncode(native: Publication, id: string, seconds: number, { delayed, retainMaster }: EncodeOptions) {
  const track = { id: 1, kind: 'video', width: 640, height: 360 } as const;
  const tracks = retainMaster ? [track, { id: 2, kind: 'master' } as const] : [track];
  const plan = { durationMs: seconds * 1000, tracks, chapters: [{ startMs: 0, title: 'Opening' }] } satisfies VideoPlan;
  const counts = tracks.map(({ id }) => ({ trackId: id, count: 1 }));
  const hash = createHash('sha256').update(id).digest('hex');
  const job: VerificationJob =
    delayed === 'verify'
      ? {
          phase: 'verify',
          progress: { hash, state: startVideoVerification(plan, counts), index: -1, track: 0 },
        }
      : {
          phase: 'playlists',
          progress: {
            hash,
            next: 0,
            verified: {
              durationMs: plan.durationMs,
              target: seconds,
              tracks: [{ ...track, count: 1, seconds, codecs: 'avc1.42001e', channels: 0, peak: 8000, average: 8000 }],
            },
          },
        };
  const { pool, system } = native;
  const parts = tracks.length + 1;
  await pool.query(
    `UPDATE content.video_submission SET state='verifying',plan=$3,counts=$4,
       revision=revision+CASE WHEN state='draft' THEN 2 ELSE 1 END,
       expires_at=NULL,reserved_parts=$5,confirmed_parts=$5,verified_parts=$6,
       reserved_bytes=$7,confirmed_bytes=$7
     WHERE id=$1 AND owner_id=$2 AND state IN ('draft','uploading')`,
    [
      id,
      system.actors.other.actor.accountId,
      plan,
      JSON.stringify(counts),
      parts,
      job.phase === 'verify' ? 0 : parts,
      retainMaster ? 5100 : 5000,
    ],
  );
  await pool.query(
    `INSERT INTO content.video_part(package_id,part_index,track_id,name,byte_count,sha256,etag,duration)
     VALUES ($1,0,1,'t1-0.m4s',1000,repeat('b',64),'object',NULL),
            ($1,1,1,'t1-1.m4s',4000,repeat('b',64),'object',$2)`,
    [id, job.phase === 'verify' ? null : seconds],
  );
  if (retainMaster)
    await pool.query(
      `INSERT INTO content.video_part(package_id,part_index,track_id,name,byte_count,sha256,etag)
       VALUES ($1,1,2,'t2-1.bin',100,repeat('c',64),'original')`,
      [id],
    );
  await pool.query(
    `UPDATE content.video_job SET phase=$2,available_at=now()+$3::interval,progress=$4
     WHERE package_id=$1 AND phase='expire'`,
    [id, job.phase, delayed ? '1 day' : '-1 minute', job.progress],
  );
}

async function studio(native: Publication) {
  const { pool, system, author } = native;
  const storage = createVideoStorage({
    kind: 'local',
    root: LOCAL_MEDIA_ROOT,
    maxObjectBytes: LOCAL_MEDIA_MAX_OBJECT_BYTES,
  });
  const global = { id: context, route: 0 };
  const grantor = nativeOperator(system);
  await grantAccountActions(system.kernel, grantor, global, author.actor.accountId, [
    'gate:video_review',
    'video:review',
    'gate:video_publish',
    'video:publish',
    'gate:video_view',
    'video:view',
    'gate:video_moderate',
    'video:moderate',
  ]);
  const uploader = system.actors.other;
  const owner = { accountId: uploader.actor.accountId, bearer: uploader.bearer };
  await grantAccountActions(system.kernel, grantor, global, owner.accountId, ['gate:video_upload', 'video:upload']);
  const video = <K extends keyof VideoOperationRequest>(op: K, input: VideoOperationRequest[K], status = 200) =>
    native.command('/v1/videos/' + op, input, status);
  type Upload = 'eligibility' | 'create' | 'edit' | 'read' | 'master' | 'playback-admission' | 'cancel' | 'trash';
  const upload = async <K extends Upload>(op: K, input: VideoOperationRequest[K], status = 200) => {
    const result = await native.call('POST', '/v1/videos/' + op, input, { other: true });
    expect(result.status, JSON.stringify(result.value)).toBe(status);
    return result.value;
  };
  const packages = new Set<string>();
  async function queue(id: string, seconds: number, options: EncodeOptions = {}) {
    packages.add(id);
    await queueEncode(native, id, seconds, options);
  }
  async function finish() {
    await runVideoWorkPage(pool, storage, () => new Date());
    await runVideoWorkPage(pool, storage, () => new Date());
  }
  async function approval(id: string): Promise<VideoOperationRequest['review']> {
    const pending = await video('read', { id });
    expect(pending).toMatchObject({ state: 'ready', review: 'pending' });
    return {
      id,
      revision: pending.revision,
      digest: pending.digest,
      decision: 'approved',
      reason: 'Cleared for exhibition',
    };
  }
  async function review(id: string, status = 200) {
    return video('review', await approval(id), status);
  }
  async function cleanup() {
    for (const id of packages) await storage.purge(videoPrefix(id));
  }
  return { storage, owner, video, upload, queue, finish, approval, review, cleanup };
}

test('Gallery review transfers one package to one game and only staff retire it after release withdrawal', async () => {
  const native = await postPublicationFixture();
  let client: Awaited<ReturnType<typeof studio>> | undefined;
  try {
    client = await studio(native);
    const { pool, system } = native;
    const { storage, owner, video, upload, queue, finish, approval, review } = client;
    const { id: subjectId } = await trailer(native);
    const occurrence = await placement(native, subjectId, 'Harbour', 'promo');
    const second = await placement(native, subjectId, 'Harbour collection', 'demo');
    const editor = await placement(native, subjectId, 'Harbour editor', 'promo', 'schema:SoftwareApplication');
    const interview = await placement(native, subjectId, 'Harbour stories', 'interview');
    const check = (entry: typeof occurrence) => upload('eligibility', { subjectId, occurrence: entry });
    const before = await check(occurrence);
    expect(before).toMatchObject({ eligible: true, purpose: 'trailer' });
    expect(await check(second)).toMatchObject({ eligible: true, purpose: 'gameplay' });
    expect(await check(interview)).toEqual({ eligible: false });
    expect(await check(editor)).toEqual({ eligible: false });
    const draft = { ...draftFor(subjectId), galleryStorage: occurrence };
    await upload('create', { ...draft, galleryStorage: interview }, 404);
    await upload('create', { ...draft, galleryStorage: editor }, 404);
    await upload('create', { ...draft, rights: { ...draft.rights, retainMaster: true } }, 400);
    await upload('create', { ...draft, rights: { ...draft.rights, allowEmbed: false } }, 400);
    // The HTTP fixture lacks an upload backend. Start through the same operation with local storage.
    const launch = async (input: VideoDraft) => {
      const { id, revision } = await upload('create', input);
      const deadline = Date.now() + 15_000;
      return runVideoOperation(
        {
          pool,
          storage,
          tokens: system.tokenKeys,
          access: system.access,
          routeKey: system.routeKey,
          clock: () => new Date(),
        },
        await native.authenticate('other', deadline),
        'start',
        { id, revision, plan: { durationMs: 4000, tracks: [{ id: 1, kind: 'video', width: 640, height: 360 }] } },
        { deadline, idempotencyKey: crypto.randomUUID() },
      );
    };
    const ordinary = await launch(draftFor(subjectId));
    await upload('edit', { id: ordinary.id, revision: ordinary.revision, draft }, 409);
    await upload('cancel', { id: ordinary.id, revision: ordinary.revision });
    const first = await launch(draft);
    await upload('edit', { id: first.id, revision: first.revision, draft: { ...draft, galleryStorage: second } }, 409);
    const next = await launch(draft);
    let id = first.id;
    let pending = next.id;
    const binding = async (key: string) =>
      (
        await pool.query(
          `SELECT r.owner_kind,r.owner_id,r.purpose,b.category,b.contributor_id,b.files,
                   b.reserved_bytes::integer,b.used_bytes::integer,b.physical_bytes::integer
           FROM content.file_binding b JOIN content.file_resource r USING(route,category,resource_id)
           WHERE b.route=$1 AND b.source='video' AND b.id=$2`,
          [routeOf(key), key],
        )
      ).rows[0];
    await queue(id, 4);
    await queue(pending, 4);
    const staged = {
      owner_kind: 'account',
      owner_id: owner.accountId,
      category: 'gallery_pending',
      contributor_id: null,
    };
    expect(await binding(id)).toMatchObject({ ...staged, reserved_bytes: 5000, used_bytes: 0, files: 0 });
    await finish();
    const awaiting = await upload('read', { id });
    expect(awaiting.actions).not.toContain('edit');
    expect(awaiting.expiresAt).toBeDefined();
    await upload('edit', { id, revision: awaiting.revision, draft: draftFor(subjectId) }, 409);
    expect(await check(occurrence)).toEqual(before);

    // A lower allowance at the decision boundary must roll back both approval and its expiry cancellation.
    await pool.query(
      `INSERT INTO content.file_subject_policy(subject_type,subject_id,limit_bytes,limits)
       SELECT subject_type,$1,4999,limits FROM content.file_subject_policy
       WHERE subject_type='schema:VideoGame' AND subject_id='00000000-0000-0000-0000-000000000000'`,
      [occurrence.subjectId],
    );
    await review(id, 413);
    expect(await binding(id)).toMatchObject({ ...staged, used_bytes: 5000, files: 1, reserved_bytes: 0 });
    // The total alone cannot authorize a package above its role's single-file ceiling.
    await pool.query(
      `UPDATE content.file_subject_policy SET limit_bytes=1000000000,
          limits=jsonb_set(limits,'{trailer,maxFileBytes}','4999') WHERE subject_id=$1`,
      [occurrence.subjectId],
    );
    expect(await check(occurrence)).toMatchObject({ maxFileBytes: 4999 });
    await review(id, 413);
    // Both reviewed packages fit the trailer limits. Only one can claim the last 5,000 shared bytes.
    await pool.query(
      `UPDATE content.file_subject_policy SET limit_bytes=5000,
          limits=jsonb_set(limits,'{trailer,maxFileBytes}','5000') WHERE subject_id=$1`,
      [occurrence.subjectId],
    );
    const requests = await Promise.all([approval(id), approval(pending)]);
    const replies = await Promise.all(requests.map((body) => native.call('POST', '/v1/videos/review', body)));
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 413]);
    if (replies[0]!.status === 413) [id, pending] = [pending, id];
    const approved = replies.find((reply) => reply.status === 200)!.value;
    expect(approved.id).toBe(id);
    expect(await binding(pending)).toMatchObject({ ...staged, used_bytes: 5000, files: 1 });
    expect(await check(occurrence)).toMatchObject({ availableBytes: 0 });
    await pool.query('DELETE FROM content.file_subject_policy WHERE subject_id=$1', [occurrence.subjectId]);
    expect(approved).toMatchObject({ subjectId, galleryStorage: occurrence, review: 'approved' });
    expect(approved).not.toHaveProperty('expiresAt');
    const accepted = { owner_kind: 'subject', owner_id: occurrence.subjectId, purpose: 'trailer', category: 'video' };
    expect(await binding(id)).toMatchObject({ ...accepted, contributor_id: owner.accountId, used_bytes: 5000 });
    expect(await check(occurrence)).toMatchObject({
      availableBytes: before.availableBytes - 5000,
      availableFiles: before.availableFiles - 1,
    });
    await upload('trash', { id, revision: approved.revision }, 409);
    const slot = { id, subjectId, context, digest: approved.digest, featured: true, revision: approved.revision };
    await video('publish', { ...slot, audience: 'members', realmId: native.realm.realmId }, 400);
    const published = await video('publish', { ...slot, audience: 'public' });
    const [release] = published.publications;
    const retire = { id, subjectId, digest: approved.digest, reason: 'End the agreed exhibition' };
    await video('retire', { ...retire, revision: published.revision }, 409);

    // Losing the original placement blocks new approvals. It never charges the other game or the uploader.
    await grantAccountActions(system.kernel, nativeOperator(system), { id: context, route: 0 }, owner.accountId, [
      'moderation:hide',
    ]);
    const hidden = await native.call(
      'POST',
      `/v1/subjects/${occurrence.subjectId}/candidates/${occurrence.statementId}:hide`,
      { reason: 'Remove this placement' },
      { other: true },
    );
    expect(hidden.status).toBe(200);
    expect(await check(occurrence)).toEqual({ eligible: false });
    await review(pending, 404);
    await pool.query(
      `WITH expired AS (
         UPDATE content.video_submission SET expires_at=now()-interval '1 minute' WHERE id=$1
         RETURNING id,expires_at
       ) UPDATE content.video_job j SET available_at=e.expires_at FROM expired e WHERE j.package_id=e.id`,
      [pending],
    );
    expect((await video('read', { id: pending })).actions).not.toContain('review');
    await finish();
    expect(await binding(pending)).toMatchObject({ ...staged, used_bytes: 0, files: 0 });
    expect((await binding(pending)).physical_bytes).toBeGreaterThan(5000);
    const target = { reference: { subjectId }, context, use: 'embed', occurrence: second } as const;
    expect((await video('resolve', target)).sources).toMatchObject([{ packageRevisionId: id }]);
    expect(await binding(id)).toMatchObject(accepted);

    const runtime = accountDeletionRuntime(system);
    const route = routeOf(owner.accountId)!;
    await deletePersona({ version: 1, pool, auth: runtime.auth }, owner);
    await pool.query(
      `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES ($1,$2,now())
       ON CONFLICT (route,account_id) DO UPDATE SET closed_at=now()`,
      [route, owner.accountId],
    );
    await pool.query(
      `INSERT INTO content.account_erasure_progress(route,account_id,phase,step,erased_at)
       VALUES ($1,$2,'video',1,(SELECT at FROM access.erasure WHERE route=$1 AND account_id=$2))`,
      [route, owner.accountId],
    );
    await eraseVideoAccountPage(pool, owner.accountId, 1);
    expect(await binding(id)).toMatchObject({ ...accepted, contributor_id: null, used_bytes: 5000 });
    const detached = await video('read', { id });
    expect(detached.rights.evidence).not.toContain(draft.rights.evidence);
    expect(await video('begin', { ...target, publicationId: release.id, revision: release.revision })).toMatchObject({
      subjectId,
      packageRevisionId: id,
    });
    const withdrawn = await video('withdraw', {
      id,
      subjectId,
      revision: detached.revision,
      publicationId: release.id,
      publicationRevision: release.revision,
      reason: retire.reason,
    });
    expect(withdrawn.actions).toContain('retire');
    expect(await video('retire', { ...retire, revision: withdrawn.revision })).toMatchObject({ id, state: 'retired' });
    expect(await binding(id)).toMatchObject({ owner_kind: 'staging', files: 0, used_bytes: 0 });
    await runVideoWorkPage(pool, storage, () => new Date());
    for (let n = 0; n < 2; n++) await runVideoWorkPage(pool, storage, () => new Date(Date.now() + 7_200_000));
    expect(await binding(id)).toBeUndefined();
  } finally {
    try {
      await client?.cleanup();
    } finally {
      await native.close();
    }
  }
}, 180_000);

test('draft expiry pauses storage work and restores the same submission with a fresh revision', async () => {
  const native = await postPublicationFixture();
  let client: Awaited<ReturnType<typeof studio>> | undefined;
  try {
    client = await studio(native);
    const { owner, upload, finish } = client;
    const draft = draftFor((await trailer(native)).id);
    const { id, revision } = await upload('create', draft);
    await native.pool.query("UPDATE content.video_submission SET expires_at=now()-interval '1 minute' WHERE id=$1", [
      id,
    ]);
    await native.pool.query("UPDATE content.video_job SET available_at=now()-interval '1 minute' WHERE package_id=$1", [
      id,
    ]);
    await finish();
    await upload('read', { id }, 404);
    const retained = await native.pool.query(
      `SELECT s.draft,j.phase,j.available_at='infinity' AS paused FROM content.video_submission s
      JOIN content.video_job j ON s.id=j.package_id WHERE s.id=$1 AND s.deleted_at IS NOT NULL`,
      [id],
    );
    expect(retained.rows).toEqual([{ draft, phase: 'expire', paused: true }]);
    const path = '/v1/accounts/' + owner.accountId + '/trash';
    const item = (await native.call('GET', path, undefined, { other: true })).value.items.find(
      (row: { kind: string }) => row.kind === 'video_submission',
    );
    expect((await native.call('POST', path + '/' + item.ticket + '/restore', undefined, { other: true })).status).toBe(
      200,
    );
    const restored = await upload('read', { id });
    expect(restored).toMatchObject({ id, state: 'draft', revision: revision + 2 });
    expect(await upload('cancel', { id, revision: restored.revision })).toMatchObject({ id, state: 'trashed' });
    expect((await native.pool.query('SELECT phase FROM content.video_job WHERE package_id=$1', [id])).rows).toEqual([
      { phase: 'expire' },
    ]);
  } finally {
    await client?.cleanup();
    await native.close();
  }
}, 180_000);

test('work restoration requires a new handle and uploader erasure leaves only the cited external source', async () => {
  const native = await postPublicationFixture();
  let client: Awaited<ReturnType<typeof studio>> | undefined;
  try {
    client = await studio(native);
    const { pool, system } = native;
    const { storage, owner, video, upload, queue, finish, review } = client;
    const work = await trailer(native);
    const subjectId = work.id;
    const runtime = accountDeletionRuntime(system);
    const draft = draftFor(subjectId);
    const { id } = await upload('create', draft);
    const { id: later } = await upload('create', draft);
    const { id: uninspected } = await upload('create', draft);
    await queue(id, 4);
    await queue(later, 4, { delayed: 'playlists' });
    await queue(uninspected, 4, { delayed: 'verify' });
    await finish();
    const approved = await review(id);
    const usage = (
      await pool.query(
        `SELECT used_bytes::integer, reserved_bytes::integer, physical_bytes::integer, files::integer
       FROM content.file_usage WHERE owner_kind='account' AND owner_id=$1 AND category='video'`,
        [owner.accountId],
      )
    ).rows[0]!;
    expect(usage).toMatchObject({ used_bytes: 5000, reserved_bytes: 10000, files: 1 });
    expect(usage.physical_bytes).toBeGreaterThan(15000);
    const slot = { id, subjectId, context, digest: approved.digest, audience: 'public', featured: true } as const;
    const firstEnd = Date.now() + 3_600_000;
    const window = (offset: number) => new Date(firstEnd + offset * 3_600_000).toISOString();
    const release = await video('publish', { ...slot, revision: approved.revision, endsAt: window(0) });
    const [publication] = release.publications;
    // A full future programme must not push the live source off the first page.
    let revision = release.revision;
    for (let index = 0; index < 12; index++) {
      const scheduled = await video('publish', {
        ...slot,
        revision,
        startsAt: window(index),
        endsAt: window(index + 1),
      });
      revision = scheduled.revision;
    }
    const target = { reference: { subjectId }, context, use: 'watch' } as const;
    const watch = [{ statementId: work.statementId, url }];
    const selection = { ...target, publicationId: publication.id, revision: publication.revision };
    expect(await video('resolve', target)).toMatchObject({
      blocked: false,
      watch,
      sources: [{ packageRevisionId: id, publicationId: publication.id, chapters: [{ startMs: 0, title: 'Opening' }] }],
      nextCursor: null,
    });
    const summaries = await video('summaries', { targets: [target] });
    expect(summaries.items[0]!.summary).not.toHaveProperty('chapters');
    expect(summaries).toMatchObject({
      items: [{ summary: { packageRevisionId: id, publicationId: publication.id }, nextCursor: null }],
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

    // A temporarily fenced uploader is not a definitive withdrawal. Neither
    // the external link nor an empty poster may hide an incomplete hosted read.
    const custody = partitionOf(routeOf(id)!);
    await pool.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [custody]);
    try {
      const moved = { code: 'partition_unavailable', retryable: true };
      expect(await video('resolve', target, 503)).toMatchObject(moved);
      expect(await video('summaries', { targets: [target] }, 503)).toMatchObject(moved);
      expect(await video('read', { id }, 503)).toMatchObject(moved);
    } finally {
      await pool.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [custody]);
    }

    const restriction = { context, subjectId, reason: 'Review the distribution agreement' };
    const suspension = await video('restrict', { ...restriction, workRevision: release.workRevision, suspended: true });
    expect(await video('resolve', target)).toEqual({ blocked: true, sources: [], watch: [], nextCursor: null });
    await video('playback-admission', first, 404);
    await video('restrict', { ...restriction, workRevision: suspension.workRevision, suspended: false });
    await video('playback-admission', first, 404);
    const restored = await begin();
    expect(await video('playback-admission', restored)).toMatchObject({ key: master!.key });
    const downloads = await pool.query(
      "SELECT sum(bytes)::integer AS bytes FROM content.file_traffic WHERE category='video' AND operation='download'",
    );
    expect(downloads.rows[0]!.bytes).toBe(2 * master!.byteCount);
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
      await client?.cleanup();
    } finally {
      await native.close();
    }
  }
}, 180_000);

test('package restoration keeps expired history and requires fresh preview and master locations', async () => {
  const native = await postPublicationFixture();
  let client: Awaited<ReturnType<typeof studio>> | undefined;
  try {
    client = await studio(native);
    const { owner, video, upload, queue, finish, review } = client;
    const { system } = native;
    await grantAccountActions(system.kernel, nativeOperator(system), { id: context, route: 0 }, owner.accountId, [
      'gate:video_master',
      'video:master',
    ]);
    const { id: subjectId } = await trailer(native);
    const draft = draftFor(subjectId);
    const { id } = await upload('create', { ...draft, rights: { ...draft.rights, retainMaster: true } });
    await queue(id, 4, { retainMaster: true });
    await finish();
    const approved = await review(id);
    const exact = { id, digest: approved.digest };
    const scope = { ...exact, subjectId, context, audience: 'public', featured: true } as const;
    const now = Date.now();
    await system.clock.setCommandTime(new Date(now).toISOString());
    const endsAt = new Date(now + 10_000).toISOString();
    const first = await video('publish', { ...scope, revision: approved.revision, endsAt });
    const [expired] = first.publications;
    await system.clock.setCommandTime(endsAt);
    await video(
      'withdraw',
      {
        id,
        subjectId,
        revision: first.revision,
        publicationId: expired.id,
        publicationRevision: expired.revision,
        reason: 'The window ended before confirmation',
      },
      412,
    );
    const active = await video('publish', { ...scope, revision: first.revision });
    const preview = async () => {
      const { manifestUrl } = await video('preview', exact);
      return { handle: manifestUrl.split('/').at(-2), name: 'master.m3u8' };
    };
    const original = async () => {
      const { baseUrl, trackId } = await upload('master', exact);
      return { handle: baseUrl.split('/').at(-2), name: 't' + trackId + '-1.bin' };
    };
    const screen = await preview();
    const source = await original();
    await video('playback-admission', screen);
    await upload('playback-admission', source);
    await video('playback-admission', { ...screen, name: source.name }, 404);

    const hold = { id, subjectId, reason: 'Check original distribution rights' };
    const stopped = await video('moderate', { ...hold, revision: active.revision, suspended: true });
    const restored = await video('moderate', { ...hold, revision: stopped.revision, suspended: false });
    expect(restored.publications).toContainEqual({ ...expired, state: 'expired' });
    expect(restored.publications).toContainEqual(expect.objectContaining({ state: 'withdrawn' }));
    await video('playback-admission', screen, 404);
    await upload('playback-admission', source, 404);
    await video('playback-admission', await preview());
    await upload('playback-admission', await original());
  } finally {
    try {
      await client?.cleanup();
    } finally {
      await native.close();
    }
  }
}, 180_000);

test('an external cut keeps its duration across replacement without moving a source pin', async () => {
  const native = await postPublicationFixture();
  let client: Awaited<ReturnType<typeof studio>> | undefined;
  try {
    client = await studio(native);
    const { owner, video, upload, queue, finish, review } = client;
    const timelineId = crypto.randomUUID();
    const { id: subjectId, statementId } = await trailer(native, timelineId);
    const reference = { subjectId, timelineId };
    const target = { reference, context, use: 'watch' } as const;
    const pinned = (sourceId: string) => ({ ...target, reference: { ...reference, sourceId } });
    const watch = [{ statementId, url, timelineId }];
    const empty = { blocked: false, watch: [], sources: [], nextCursor: null };
    expect(await video('resolve', target)).toEqual({ ...empty, watch });

    const draft = draftFor(subjectId);
    const adopted = { ...draft, timelineId };
    const unknown = { ...draft, timelineId: crypto.randomUUID() };
    await upload('create', unknown, 404);
    const original = await upload('create', adopted);
    expect(original.timelineId).toBe(timelineId);
    await upload('edit', { id: original.id, revision: original.revision, draft: unknown }, 404);
    const fresh = await upload('edit', { id: original.id, revision: original.revision, draft });
    expect(fresh.timelineId).not.toBe(timelineId);
    const restored = await upload('edit', { id: original.id, revision: fresh.revision, draft: adopted });
    expect(restored.timelineId).toBe(timelineId);

    // Both reviews finish before the first publication binds a duration.
    const longer = await upload('create', adopted);
    const regional = await upload('create', { ...adopted, rights: { ...adopted.rights, territories: ['JP'] } });
    await queue(regional.id, 4);
    await queue(original.id, 4);
    await queue(longer.id, 5);
    await finish();
    const first = await review(original.id);
    const conflicting = await review(longer.id);
    const scope = { subjectId, context, audience: 'public', featured: true } as const;
    const release = await video('publish', { ...scope, id: first.id, revision: first.revision, digest: first.digest });
    const [live] = release.publications;
    // A region-specific alternate must not occupy an action or a poster slot
    // when the media host cannot establish an eligible country.
    const regionalReview = await review(regional.id);
    const regionalRelease = await video('publish', {
      ...scope,
      featured: false,
      id: regional.id,
      revision: regionalReview.revision,
      digest: regionalReview.digest,
    });
    const [limited] = regionalRelease.publications;
    const regionalTarget = pinned(limited.id);
    expect(await video('resolve', regionalTarget)).toEqual(empty);
    expect(await video('summaries', { targets: [regionalTarget] })).toEqual({
      items: [{ summary: null, nextCursor: null }],
    });
    await video('begin', { ...regionalTarget, publicationId: limited.id, revision: limited.revision }, 404);
    const offered = await native.system.kernel.handle(
      new Request('https://content.test/v1/videos/resolve', {
        method: 'POST',
        body: JSON.stringify(regionalTarget),
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + native.author.bearer,
          [VIDEO_TERRITORY_HINT]: 'JP',
        },
      }),
    );
    expect(offered.status).toBe(200);
    expect(await offered.json()).toMatchObject({ sources: [{ publicationId: limited.id }] });
    const replace = { id: live.id, revision: live.revision };
    await video(
      'publish',
      {
        ...scope,
        id: conflicting.id,
        revision: conflicting.revision,
        digest: conflicting.digest,
        replace,
      },
      409,
    );
    expect(await video('resolve', target)).toMatchObject({
      watch,
      sources: [{ publicationId: live.id, timelineId, durationMs: 4000 }],
    });
    expect(await video('resolve', pinned(statementId))).toEqual({ ...empty, watch });
    expect(await video('resolve', pinned(live.id))).toMatchObject({ watch: [], sources: [{ publicationId: live.id }] });

    // The two URLs identify one provider video but name different cuts.
    // The first work's published timeline cannot settle this work's conflict.
    const { subject: alternate } = await native.command('/v1/subjects', {
      type: 'rezics:VideoWork',
      labels: { en: 'Harbour alternate trailer' },
      statements: {
        'rezics:watchUrl': [
          watchStatement('https://youtu.be/HarbourTest', timelineId),
          watchStatement('https://www.youtube.com/watch?v=HarbourTest', crypto.randomUUID()),
        ],
      },
    });
    const alternatives = await video('resolve', { ...target, reference: { subjectId: alternate.id } });
    expect(alternatives.watch).toHaveLength(2);
    for (const source of alternatives.watch) expect(source).not.toHaveProperty('timelineId');
    await upload('create', { ...adopted, subjectId: alternate.id }, 404);

    // Once the watch statement is hidden only the published cut can authorize reuse.
    await grantAccountActions(
      native.system.kernel,
      nativeOperator(native.system),
      { id: context, route: 0 },
      owner.accountId,
      ['moderation:hide'],
    );
    const hidden = await native.call(
      'POST',
      `/v1/subjects/${subjectId}/candidates/${statementId}:hide`,
      { reason: 'Retire the provider listing' },
      { other: true },
    );
    expect(hidden.status).toBe(200);
    expect(await video('resolve', pinned(statementId))).toEqual(empty);
    const next = await upload('create', adopted);
    const mismatch = await upload('create', adopted);
    await queue(next.id, 4);
    await queue(mismatch.id, 5);
    await finish();
    await review(mismatch.id, 409);
    const approved = await review(next.id);
    const replacement = await video('publish', {
      ...scope,
      id: approved.id,
      revision: approved.revision,
      digest: approved.digest,
      replace,
    });
    const [current] = replacement.publications;
    expect(await video('resolve', target)).toMatchObject({
      watch: [],
      sources: [{ publicationId: current.id, packageRevisionId: next.id, timelineId }],
    });
    expect(await video('resolve', pinned(live.id))).toEqual(empty);
    const selection = { publicationId: current.id, revision: current.revision };
    expect(await video('begin', { ...pinned(current.id), ...selection })).toMatchObject({
      packageRevisionId: next.id,
      timelineId,
    });
    await video('begin', { ...pinned(live.id), ...selection }, 404);
    const previous = await upload('read', { id: first.id });
    expect(previous.revision).toBeGreaterThan(release.revision);
    expect(previous.publications).toMatchObject([{ id: live.id, state: 'withdrawn' }]);
    await video(
      'moderate',
      {
        id: first.id,
        subjectId,
        revision: release.revision,
        suspended: true,
        reason: 'Observed before replacement',
      },
      412,
    );
  } finally {
    try {
      await client?.cleanup();
    } finally {
      await native.close();
    }
  }
}, 180_000);
