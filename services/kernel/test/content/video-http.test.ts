import { expect, test } from 'bun:test';
import {
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_TRACKS,
  videoPartName,
  type VideoSubmission,
} from '@rezics/definitions/video';
import { Value } from 'typebox/value';
import { checkPlan } from '../../src/content/video/rules.ts';
import { videoSchemas } from '../../src/content/video/schemas.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { mountedOperations } from '../../src/http/operation-adapter.ts';
import { GLOBAL_CONTEXT as context } from '../../src/semantic/contract/global-context.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const id = '00000000-0000-7000-8000-000000000001';
const subjectId = '00000000-0000-7000-8000-000000000002';
const timelineId = '00000000-0000-7000-8000-000000000003';
const digest = 'a'.repeat(64);

test('guests can discover resolution while private reads and each type of playback retain their own authority', async () => {
  const pool = createPool('postgres://kernel.invalid/video');
  try {
    const kernel = createKernel({ pool, routeKey: new Uint8Array(32), receiptKeys: testReceiptKeys() });
    const routes = kernel.routes.filter(({ path }) => path.startsWith('/v1/videos/'));
    const catalogue = mountedOperations(routes, { app: kernel });
    expect(
      catalogue
        .all()
        .filter((op) => op.audience === 'public')
        .map((op) => op.operationId),
    ).toEqual(['video.appearances', 'video.resolve']);
    expect(catalogue.get('video.summaries')?.exposure).toBe('gate:video_view');
    expect(catalogue.get('video.preview')?.exposure).toBe('gate:video_review');
    expect(catalogue.get('video.begin')?.exposure).toBe('gate:video_view');
    expect(catalogue.get('video.master')?.exposure).toBe('gate:video_master');
    expect(catalogue.get('video.eligibility')).toMatchObject({ exposure: 'gate:video_upload', readOnly: true });
    expect(catalogue.get('video.retire')).toMatchObject({ exposure: 'gate:video_moderate', action: 'video:moderate' });
    expect(catalogue.get('video.playback_admission')).toMatchObject({ action: 'account:read', readOnly: true });
    for (const op of ['video.reserve', 'video.confirm'])
      expect(catalogue.get(op)?.rateLimit?.family).toBe('video_part');

    const response = await kernel.handle(
      new Request('http://kernel.test/v1/videos/capabilities', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toMatchObject({ code: 'authentication_required', effect_status: 'not_applicable' });
  } finally {
    await pool.end();
  }
});

test('a timed gallery selection cannot drop its cut or switch to standalone authority', () => {
  const { videoRequests } = videoSchemas();
  const passage = { subjectId, timelineId, startMs: 42_000, endMs: 49_000 };
  const gallery = { reference: passage, context, occurrence: { subjectId: id, statementId: timelineId }, use: 'embed' };
  expect(Value.Check(videoRequests.resolve, gallery)).toBe(true);
  const long = { ...gallery, reference: { subjectId, timelineId, startMs: 7 * 3600000, endMs: 7 * 3600000 + 10000 } };
  expect(Value.Check(videoRequests.resolve, long)).toBe(true);
  const post = { threadId: subjectId, postId: id, revisionId: timelineId, nodeId: 'opening' };
  const citation = { reference: passage, context, post, use: 'embed' };
  expect(Value.Check(videoRequests.summaries, { targets: [gallery, citation] })).toBe(true);
  expect(Value.Check(videoRequests.summaries, { targets: Array(9).fill(gallery) })).toBe(false);
  expect(Value.Check(videoRequests.resolve, { ...gallery, post })).toBe(false);
  expect(Value.Check(videoRequests.resolve, { ...citation, use: 'watch' })).toBe(false);
  expect(Value.Check(videoRequests.resolve, { ...gallery, reference: { subjectId, startMs: 42_000 } })).toBe(false);
  const begin = { ...gallery, publicationId: id, revision: 2 };
  expect(Value.Check(videoRequests.begin, begin)).toBe(true);
  expect(Value.Check(videoRequests.begin, { ...begin, reference: long.reference })).toBe(false);
  expect(Value.Check(videoRequests.begin, { ...begin, use: 'watch' })).toBe(false);
  expect(Value.Check(videoRequests.begin, { ...begin, audience: 'public' })).toBe(false);
});

test('moderation of a work and replacement of a release cannot rely on the submission revision alone', () => {
  const { videoRequests } = videoSchemas();
  const change = { id, revision: 2 };
  const hold = { subjectId, context, suspended: true, reason: 'Rights dispute' };
  expect(Value.Check(videoRequests.restrict, { ...hold, workRevision: 0 })).toBe(true);
  expect(Value.Check(videoRequests.restrict, hold)).toBe(false);
  expect(Value.Check(videoRequests.moderate, { ...hold, ...change })).toBe(false);
  const release = { ...change, subjectId, context, digest, featured: true, audience: 'members', realmId: subjectId };
  expect(Value.Check(videoRequests.publish, { ...release, replace: { id: timelineId, revision: 1 } })).toBe(true);
  expect(Value.Check(videoRequests.publish, { ...release, replace: { id: timelineId } })).toBe(false);
  const { realmId: _realm, ...global } = release;
  expect(Value.Check(videoRequests.publish, { ...global, audience: 'public' })).toBe(true);
  expect(Value.Check(videoRequests.publish, { ...global, audience: 'public', context: timelineId })).toBe(false);
});

test('the transport accepts a bounded part without accepting a storage key or a caller-created playlist', () => {
  const { videoRequests } = videoSchemas();
  const part = { trackId: 1, index: 0, byteCount: VIDEO_MAX_PART_BYTES, sha256: digest };
  const parts = Array.from({ length: 32 }, (_, index) => ({ ...part, index }));
  expect(Value.Check(videoRequests.reserve, { id, parts })).toBe(true);
  expect(Value.Check(videoRequests.reserve, { id, parts: [...parts, { ...part, index: 32 }] })).toBe(false);
  expect(Value.Check(videoRequests.reserve, { id, parts: [{ ...part, byteCount: part.byteCount + 1 }] })).toBe(false);
  const request = { packageRevisionId: id, name: 't1-0.m4s' };
  expect(Value.Check(videoRequests['upload-admission'], request)).toBe(true);
  const allowed = (trackId: number, index: number) =>
    Value.Check(videoRequests['upload-admission'], {
      ...request,
      name: videoPartName({ kind: 'video', trackId, index }),
    });
  expect(allowed(VIDEO_MAX_TRACKS, VIDEO_MAX_PARTS)).toBe(true);
  expect(allowed(VIDEO_MAX_TRACKS + 1, 1)).toBe(false);
  expect(allowed(1, VIDEO_MAX_PARTS + 1)).toBe(false);
  expect(Value.Check(videoRequests['upload-admission'], { ...request, name: 'master.m3u8' })).toBe(false);
  const confirm = { ...request, etag: 'measured', byteCount: 128, sha256: digest };
  expect(Value.Check(videoRequests.confirm, confirm)).toBe(true);
  expect(Value.Check(videoRequests.confirm, { ...confirm, etag: '"quoted"' })).toBe(false);
  expect(Value.Check(videoRequests.confirm, { ...confirm, key: 'other-object' })).toBe(false);
});

test('a transfer must contain exactly the private source copy the uploader selected', () => {
  const video = { id: 1, kind: 'video', width: 640, height: 360 } as const;
  const delivery = { durationMs: 4000, tracks: [video] };
  const archive = { ...delivery, tracks: [video, { id: 2, kind: 'master' } as const] };
  const local = { evidence: 'Trailer', languages: [], territories: [], allowEmbed: false, retainMaster: false };
  const retained = { ...local, retainMaster: true };
  expect(() => checkPlan(delivery, retained)).toThrow(/retention/);
  expect(() => checkPlan(archive, local)).toThrow(/retention/);
  expect(() => checkPlan(archive, retained)).not.toThrow();
});

test('erasure acknowledges the exact change without returning private submission fields', () => {
  const { videoResponses } = videoSchemas();
  const draft = {
    id,
    revision: 6,
    state: 'draft',
    context,
    title: 'Unannounced release',
    rights: { evidence: 'Private agreement', territories: [], languages: [], allowEmbed: false, retainMaster: false },
    packageRevisionId: id,
    timelineId,
    review: 'pending',
    createdAt: '2026-12-29T01:02:03.000Z',
    updatedAt: '2026-12-29T02:02:03.000Z',
    reservedParts: 0,
    confirmedParts: 0,
    confirmedBytes: 0,
    verifiedParts: 0,
    suspended: false,
    workSuspended: false,
    workRevision: 0,
    actions: ['trash'],
    publications: [],
  } satisfies VideoSubmission;
  const erased = { id, revision: 7, state: 'trashed' };
  expect(Value.Check(videoResponses.read, draft)).toBe(true);
  expect(Value.Check(videoResponses.trash, erased)).toBe(true);
  expect(Value.Check(videoResponses.trash, { ...erased, rights: draft.rights })).toBe(false);
  expect(Value.Check(videoResponses.read, { ...draft, ...erased })).toBe(false);
});

test('a withheld target discloses no continuation and playback cannot expose retained media', () => {
  const { videoResponses } = videoSchemas();
  const cut = { subjectId, timelineId, packageRevisionId: id, durationMs: 50_000, tracks: [{ id: 1, kind: 'video' }] };
  const source = {
    ...cut,
    publicationId: id,
    revision: 1,
    featured: true,
    label: 'Trailer',
    chapters: [{ startMs: 0, title: 'Opening' }],
    chapterPreview: { baseUrl: '/media/video/play/chapter-images/', trackId: 2, intervalMs: 5000, count: 10 },
  };
  const page = { sources: [source], watch: [], nextCursor: null, blocked: false };
  expect(Value.Check(videoResponses.resolve, page)).toBe(true);
  const outside = { ...source, chapterPreview: { ...source.chapterPreview, baseUrl: 'https://outside.test/' } };
  expect(Value.Check(videoResponses.resolve, { ...page, sources: [outside] })).toBe(false);
  expect(Value.Check(videoResponses.resolve, { ...page, blocked: true })).toBe(false);
  expect(Value.Check(videoResponses.resolve, { sources: [], watch: [], blocked: false, nextCursor: 'continue' })).toBe(
    true,
  );
  expect(Value.Check(videoResponses.resolve, { ...page, sources: [], blocked: true, nextCursor: 'continue' })).toBe(
    false,
  );
  expect(
    Value.Check(videoResponses.resolve, {
      sources: [],
      watch: [{ statementId: source.subjectId, url: 'https://screen.example/watch' }],
      blocked: true,
      nextCursor: null,
    }),
  ).toBe(false);
  const playback = {
    ...cut,
    manifestUrl: '/media/video/play/short-lived/master.m3u8',
    expiresAt: '2026-12-30T01:02:03.000Z',
    previews: [],
    subtitles: [],
  };
  expect(Value.Check(videoResponses.begin, playback)).toBe(true);
  const tracks = [...cut.tracks, { id: 2, kind: 'master' }];
  expect(Value.Check(videoResponses.begin, { ...playback, tracks })).toBe(false);
  expect(Value.Check(videoResponses.preview, { ...playback, posterUrl: 'https://outside.test/1.jpg' })).toBe(false);
});
