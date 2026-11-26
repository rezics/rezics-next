import { createProfileEntryFixture, type NativeProfileFixture } from './support/profile-entry-fixture.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { GrantDeniedError } from '../../src/access/contract/errors.ts';
import { routeOf } from '../../src/route/route.ts';
import { createVoteCommands, STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { createBangumiImport } from '../../src/library/list-import-bangumi.ts';
import { purgeExpiredBangumiUploadPage } from '../../src/library/list-import-bangumi-retention.ts';
import { testRouteKey } from '../support/test-kernel.ts';
let f: NativeProfileFixture;
let matched: string;
const root = '/v1/libraryImports/bangumi';
const providerId = 815432;
const upload = (collections: unknown[]) => ({
  upload: JSON.stringify({ format: 'rezics.bangumi-collection.v1', collections }),
});
const sample = JSON.parse(`{"subject_type":2,"type":1,"rate":0,"ep_status":0,"vol_status":2,"tags":["personal"],
  "comment":"private note sentinel","private":true,"updated_at":"2022-06-19T18:44:13.6140127+08:00",
  "started_date":"2021-03","custom":{"priority":4}}`);
const record = (subject_id = providerId) => ({ ...sample, subject_id });
const send = (method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown) =>
  f.send('owner', method, root + path, body);
async function ok(response: Response) {
  expect(response.status).toBe(200);
  return response.json();
}
async function preview(records: unknown[]) {
  return ok(await send('POST', ':preview', upload(records)));
}
async function review(id: string, ordinal: number, target?: string) {
  return (await ok(await send('POST', `/${id}:review`, { ordinal, ...(target ? { target } : {}) }))).review;
}
const choice = (
  ordinal: number,
  r: { token: string },
  state: 'omit' | 'preserve' | 'replace' = 'preserve',
  skip = false,
) => ({
  ordinal,
  reviewToken: r.token,
  state,
  skip,
});
async function apply(id: string, rows: unknown[]) {
  return ok(await send('POST', `/${id}:apply`, { rows }));
}
async function setState(state: string) {
  const e = await f.commands.readEntry(f.owner.actor, matched);
  await f.commands.putEntry(
    f.owner.actor,
    matched,
    { state, revision: e.revision, incarnationId: e.incarnationId },
    randomUUID(),
  );
}
async function voteOwner() {
  const identity = await f.identity([...f.owner.actor.scopes, 'rating:vote'], 0);
  await f.grantLibraryGate(identity.actor.accountId);
  return identity;
}
function voteFixture(voter: Awaited<ReturnType<typeof voteOwner>>) {
  return {
    pool: f.pool,
    access: f.access,
    tokens: f.tokens,
    commands: f.commands,
    owner: voter,
    recapture: () => f.recaptureMappedHomes(),
    admitSubjectMerge: (canonical: string, selected: string) => f.admitSubjectMerge(canonical, selected),
    createSubject: (_vertical = 'game') => f.createHomeSubject('game', voter),
    send: (persona: string, method: string, path: string, body?: unknown) =>
      f.send(persona === 'owner' ? voter.bearer : persona, method, path, body),
  };
}
async function admitBangumiClaim(externalId: number, label: string, digest = 'a'.repeat(64), revision = 'v0') {
  const importer = await f.identity(['subject:batch_write', 'subject:create', 'subject:read'], 0);
  await f.grantAccountActions(importer.actor.accountId, ['subject:batch_write', 'subject:create']);
  const made = await f.send(importer.bearer, 'POST', '/v1/subjects:batchWrite', {
    commands: [
      {
        op: 'create',
        key: f.homeKey(importer.actor.accountId),
        source: {
          source: 'bangumi',
          external_id: String(externalId),
          record_revision: revision,
          digest,
          converter_revision: 'fixture',
          field_group: 'facts',
        },
        subject: { type: 'ex:Child', labels: { en: label } },
      },
    ],
  });
  expect(made.status).toBe(200);
  const result = (await made.json()).results[0];
  expect(result).toMatchObject({ status: 201 });
  return result.value.id as string;
}
beforeAll(async () => {
  f = await createProfileEntryFixture({ openLibraryPortability: true });
  matched = await admitBangumiClaim(providerId, 'Source title');
  await f.awaitCurrentIdentity(matched);
}, 120000);
afterAll(async () => {
  await f?.close();
});
test.serial(
  'own native HTTP preview, identifier match, explicit unmatched target, skip and private losses',
  async () => {
    const facts = async () => {
      const { receipts: _r, events: _e, partition: _p, ...facts } = await f.inspect();
      return facts;
    };
    const before = await facts();
    const rows = [record(), { ...record(999999), subject_type: 1 }, { subject_type: 999, type: 88 }, { type: 2 }];
    const { uploadId } = await preview(rows);
    const page = await ok(await send('GET', `/${uploadId}`));
    expect(page.rows[0].evidence.source).toEqual(record());
    const fields = Object.fromEntries(page.rows[0].evidence.fields.map((v: { field: string }) => [v.field, v]));
    expect(fields.rate.reason).toContain('unrated');
    expect(fields.ep_status.reason).toContain('episodes');
    expect(fields.custom.meaning).toBe('unknown');
    expect(page.rows[2].evidence.fields.some((v: { field: string }) => v.field === 'rate')).toBe(false);
    expect(await facts()).toEqual(before);
    const a = await review(uploadId, 0);
    expect(a).toMatchObject({ match: 'matched', candidates: [matched], target: matched, proposedState: 'planned' });
    expect(a.score.native.admission).toEqual({ status: 'unavailable', reason: 'native_vote_scope_required' });
    expect((await review(uploadId, 1)).match).toBe('unmatched');
    const selected = await f.createSubject('game');
    const b = await review(uploadId, 1, selected),
      c = await review(uploadId, 2),
      d = await review(uploadId, 3);
    const confirmed = [choice(0, a), choice(1, b), choice(2, c), choice(3, d, 'omit', true)];
    const result = await apply(uploadId, confirmed);
    expect(result.outcomes.map((o: { status: string }) => o.status).join(',')).toBe(
      'applied,applied,unsupported,skipped',
    );
    expect(result.outcomes[0].applied).toEqual(['type']);
    expect((await f.commands.readEntry(f.owner.actor, matched)).state).toBe('planned');
    const after = await f.inspect();
    expect(await apply(uploadId, confirmed)).toEqual(result);
    expect(await f.inspect()).toEqual(after);
    expect((await f.send('other', 'GET', `${root}/${uploadId}`)).status).toBe(404);
    expect((await f.send('other', 'POST', `${root}/${uploadId}:apply`, { rows: confirmed })).status).toBe(404);
  },
);

// Given an owner previously applied a Bangumi export for the same matched Subject,
// When the owner reviews and applies a changed export,
// Then the original Library Entry incarnation receives the new state rather than a duplicate.
test.serial('changed Bangumi re-import updates the same Entry incarnation', async () => {
  const firstUpload = await preview([record()]);
  const firstReview = await review(firstUpload.uploadId, 0);
  expect(firstReview.target).toBe(matched);
  expect((await apply(firstUpload.uploadId, [choice(0, firstReview, 'replace')])).outcomes[0]).toMatchObject({
    status: 'applied',
    applied: ['type'],
  });
  const before = await f.commands.readEntry(f.owner.actor, matched);

  const changedUpload = await preview([{ ...record(), type: 2 }]);
  const changedReview = await review(changedUpload.uploadId, 0);
  expect(changedReview).toMatchObject({ target: matched, proposedState: 'completed' });
  const changed = await apply(changedUpload.uploadId, [choice(0, changedReview, 'replace')]);
  const after = await f.commands.readEntry(f.owner.actor, matched);

  expect(changed.outcomes[0]).toMatchObject({ status: 'applied', applied: ['type'] });
  expect(after.state).toBe('completed');
  expect(after.incarnationId).toBe(before.incarnationId);
  await f.commands.putEntry(
    f.owner.actor,
    matched,
    { state: before.state, revision: after.revision, incarnationId: after.incarnationId },
    randomUUID(),
  );
});

test.serial('Bangumi applies independently selected tags without a state command', async () => {
  const subject = await f.createSubject('game');
  const { uploadId } = await preview([{ ...record(900201), tags: ['personal bangumi'] }]);
  const sourceReview = await review(uploadId, 0, subject);
  const labels = await ok(
    await send('POST', `/${uploadId}:reviewLabels`, {
      ordinal: 0,
      rowRevision: sourceReview.token,
      mappings: [{ index: 0, target: { name: 'Independent Bangumi tag' } }],
    }),
  );
  const applied = await ok(
    await send('POST', `/${uploadId}:applyLabels`, {
      ordinal: 0,
      reviewToken: labels.labels.review.token,
    }),
  );
  expect(applied.outcomes[0].status).toBe('assigned');
  expect(applied.remaining).toEqual([]);
  await expect(f.commands.readEntry(f.owner.actor, subject)).rejects.toThrow();
});

test.serial(
  'metadata review uses explicit field consent and keeps one selection per confirmation',
  async () => {
    const { uploadId } = await preview([record()]),
      sourceReview = await review(uploadId, 0),
      metadata = await ok(
        await send('POST', `/${uploadId}:reviewMetadata`, {
          ordinal: 0,
          sourceReviewToken: sourceReview.token,
        }),
      ),
      view = await ok(await send('GET', `/${uploadId}/metadata/0?reviewToken=${metadata.reviewToken}`));
    expect(view).toMatchObject({
      status: 'current',
      proposals: { note: { state: 'value', value: 'private note sentinel' } },
    });

    const fields = [{ field: 'note', action: 'adopt' }],
      request = { ordinal: 0, reviewToken: metadata.reviewToken, fields },
      first = await ok(await send('POST', `/${uploadId}:applyMetadata`, request));
    expect(first).toMatchObject({ fields: [{ field: 'note', status: 'applied' }] });
    expect(await ok(await send('POST', `/${uploadId}:applyMetadata`, request))).toEqual(first);
    expect(
      (
        await send('POST', `/${uploadId}:applyMetadata`, {
          ...request,
          fields: [{ field: 'privacy', action: 'adopt' }],
        })
      ).status,
    ).toBe(409);

    const entry = (await ok(await send('GET', `/v1/libraryEntries/${matched}/personal`))).personalEntry;
    expect(entry.note).toBe('private note sentinel');
    expect(entry.sourceObservations.some((item: { provider: string }) => item.provider === 'bangumi')).toBe(false);
  },
  120000,
);

test.serial(
  'mounted metadata retries recover only exact receipts after evidence expiry and never admit a started intent',
  async () => {
    const { uploadId } = await preview([record()]),
      sourceReview = await review(uploadId, 0),
      metadata = await ok(
        await send('POST', `/${uploadId}:reviewMetadata`, {
          ordinal: 0,
          sourceReviewToken: sourceReview.token,
        }),
      ),
      fields = [{ field: 'note', action: 'adopt' }],
      request = { ordinal: 0, reviewToken: metadata.reviewToken, fields };
    const accepted = await ok(await send('POST', `/${uploadId}:applyMetadata`, request));
    expect(accepted.fields).toEqual([{ field: 'note', status: 'applied' }]);
    const personalEntry = async () =>
      (await ok(await f.send('owner', 'GET', `/v1/libraryEntries/${matched}/personal`))).personalEntry;
    expect((await personalEntry()).note).toBe('private note sentinel');

    // Model a committed native annotation whose result checkpoint and HTTP response were lost.
    await f.pool.query(
      `UPDATE library.bangumi_upload_row r SET review=jsonb_set(r.review,'{metadata}',
       (SELECT jsonb_agg(CASE WHEN m->>'token'=$5
         THEN m #- '{confirmation,outcome}' #- '{confirmation,annotationStatus}' ELSE m END)
        FROM jsonb_array_elements(r.review->'metadata') m),true)
     WHERE r.route=$1 AND r.account_id=$2 AND r.upload_id=$3 AND r.ordinal=$4::integer`,
      [routeOf(f.owner.actor.accountId), f.owner.actor.accountId, uploadId, 0, metadata.reviewToken],
    );
    const expires = await f.pool.query<{ route: number; expiresAt: string }>(
      `UPDATE library.bangumi_upload SET expires_at=clock_timestamp()-interval '1 second'
     WHERE route=$1 AND account_id=$2 AND upload_id=$3
     RETURNING route,expires_at::text AS "expiresAt"`,
      [routeOf(f.owner.actor.accountId), f.owner.actor.accountId, uploadId],
    );
    expect((await send('GET', `/${uploadId}/metadata/0?reviewToken=${metadata.reviewToken}`)).status).toBe(404);
    expect((await f.send('other', 'POST', `${root}/${uploadId}:applyMetadata`, request)).status).toBe(404);
    expect(await ok(await send('POST', `/${uploadId}:applyMetadata`, request))).toEqual(accepted);

    const page = {
      ...expires.rows[0]!,
      accountId: f.owner.actor.accountId,
      uploadId,
      stage: 'source' as const,
      dueAt: expires.rows[0]!.expiresAt,
      page: 0,
    };
    expect(await purgeExpiredBangumiUploadPage({ pool: f.pool }, page)).toEqual({ removed: 1, complete: true });
    const scrubbed = await f.pool.query<{ evidence: string; review: string }>(
      `SELECT evidence::text AS evidence,review::text AS review FROM library.bangumi_upload_row
     WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=0`,
      [routeOf(f.owner.actor.accountId), f.owner.actor.accountId, uploadId],
    );
    expect(scrubbed.rows[0]?.evidence).toBe('{}');
    expect(scrubbed.rows[0]?.review).not.toContain('private note sentinel');
    expect(scrubbed.rows[0]?.review).not.toContain('annotationInput');
    expect(scrubbed.rows[0]?.review).toContain('annotationReceiptDigest');
    expect(await ok(await send('POST', `/${uploadId}:applyMetadata`, request))).toEqual(accepted);

    const { uploadId: unresolvedId } = await preview([{ ...record(), comment: 'unadmitted private note' }]),
      unresolvedSource = await review(unresolvedId, 0),
      unresolved = await ok(
        await send('POST', `/${unresolvedId}:reviewMetadata`, {
          ordinal: 0,
          sourceReviewToken: unresolvedSource.token,
        }),
      ),
      controller = new AbortController();
    controller.abort();
    const engine = createBangumiImport({
      pool: f.pool,
      access: f.access,
      tokens: f.tokens,
      routeKey: testRouteKey(),
      votes: createVoteCommands({ pool: f.pool, access: f.access }),
    });
    const unresolvedFields = [{ field: 'note', action: 'adopt' }];
    expect(
      (
        await engine.applyMetadata(
          f.owner.actor,
          unresolvedId,
          0,
          unresolved.reviewToken,
          unresolvedFields,
          controller.signal,
        )
      ).fields,
    ).toEqual([{ field: 'note', status: 'unattempted' }]);
    await f.pool.query(
      `UPDATE library.bangumi_upload_row r SET review=jsonb_set(r.review,'{metadata}',
       (SELECT jsonb_agg(CASE WHEN m->>'token'=$5
         THEN jsonb_set(m,'{confirmation,annotationStarted}','true'::jsonb) ELSE m END)
        FROM jsonb_array_elements(r.review->'metadata') m),true)
     WHERE r.route=$1 AND r.account_id=$2 AND r.upload_id=$3 AND r.ordinal=$4::integer`,
      [routeOf(f.owner.actor.accountId), f.owner.actor.accountId, unresolvedId, 0, unresolved.reviewToken],
    );
    await f.pool.query(
      "UPDATE library.bangumi_upload SET expires_at=clock_timestamp()-interval '1 second' WHERE route=$1 AND account_id=$2 AND upload_id=$3",
      [routeOf(f.owner.actor.accountId), f.owner.actor.accountId, unresolvedId],
    );
    expect(
      await ok(
        await send('POST', `/${unresolvedId}:applyMetadata`, {
          ordinal: 0,
          reviewToken: unresolved.reviewToken,
          fields: unresolvedFields,
        }),
      ),
    ).toMatchObject({ fields: [{ field: 'note', status: 'unattempted' }] });
    expect((await personalEntry()).note).toBe('private note sentinel');
  },
  120000,
);
test.serial('conflict preservation, guarded replacement, stale review refresh and original command retry', async () => {
  const { uploadId } = await preview([{ ...record(), type: 2 }]);
  const initial = await review(uploadId, 0);
  expect(initial.conflict).toBe(true);
  expect((await apply(uploadId, [choice(0, initial)])).outcomes[0].status).toBe('skipped');
  const { uploadId: replace } = await preview([{ ...record(), type: 2 }]);
  const stale = await review(replace, 0);
  await setState('paused');
  expect((await apply(replace, [choice(0, stale, 'replace')])).outcomes[0].status).toBe('stale');
  const refreshed = await review(replace, 0);
  const oldRetry = { rows: [choice(0, stale, 'replace')] };
  expect((await send('POST', `/${replace}:apply`, oldRetry)).status).toBe(409);
  const confirmed = [choice(0, refreshed, 'replace')];
  const result = await apply(replace, confirmed);
  expect(result.outcomes[0].status).toBe('applied');
  expect((await f.commands.readEntry(f.owner.actor, matched)).state).toBe('completed');
  await setState('planned');
  expect(await apply(replace, confirmed)).toEqual(result);
  expect((await f.commands.readEntry(f.owner.actor, matched)).state).toBe('planned');
  const { uploadId: release } = await preview([record()]);
  const old = await review(release, 0);
  await f.activate(f.replacementDigest);
  expect((await apply(release, [choice(0, old, 'replace')])).outcomes[0].status).toBe('stale');
  await f.activate(f.originalDigest);
});
test.serial(
  'lost native acknowledgement replays the original receipt and a changed provider claim stales fresh adoption',
  async () => {
    const replayId = 900201;
    const replayTarget = await admitBangumiClaim(replayId, 'Replay subject');
    const { uploadId } = await preview([record(replayId)]);
    const reviewed = await review(uploadId, 0);
    expect(reviewed.target).toBe(replayTarget);
    const confirmed = [choice(0, reviewed)];
    const accepted = await apply(uploadId, confirmed);
    expect(accepted.outcomes[0].status).toBe('applied');
    const current = await f.commands.readEntry(f.owner.actor, replayTarget);
    await f.commands.putEntry(
      f.owner.actor,
      replayTarget,
      { state: 'paused', revision: current.revision, incarnationId: current.incarnationId },
      randomUUID(),
    );
    await f.pool.query(
      `UPDATE library.bangumi_upload_row SET outcome=NULL
     WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=0`,
      [routeOf(f.owner.actor.accountId), f.owner.actor.accountId, uploadId],
    );
    expect(await apply(uploadId, confirmed)).toEqual(accepted);
    expect((await f.commands.readEntry(f.owner.actor, replayTarget)).state).toBe('paused');

    const lateId = 900103;
    const changedTarget = await f.createSubject('game');
    const unbound = await preview([record(lateId)]);
    const lateReview = await review(unbound.uploadId, 0, changedTarget);
    await admitBangumiClaim(lateId, 'Late canonical provider subject', 'b'.repeat(64), 'v1');
    expect((await apply(unbound.uploadId, [choice(0, lateReview)])).outcomes[0].status).toBe('stale');
  },
);
test.serial(
  'partial state application can stop after one accepted row and cancellation preserves that native fact',
  async () => {
    const targets = [await f.createSubject('game'), await f.createSubject('game')];
    const { uploadId } = await preview([record(920001), record(920002)]);
    const reviews = [await review(uploadId, 0, targets[0]), await review(uploadId, 1, targets[1])];
    const importer = createBangumiImport({
      pool: f.pool,
      access: f.access,
      tokens: f.tokens,
      routeKey: testRouteKey(),
      votes: createVoteCommands({ pool: f.pool, access: f.access }),
    });
    let probes = 0;
    const interrupted = {
      get aborted() {
        return probes++ > 0;
      },
    } as AbortSignal;
    const result = await importer.apply(
      f.owner.actor,
      uploadId,
      [choice(0, reviews[0]!), choice(1, reviews[1]!)],
      interrupted,
      Date.now() + 120000,
    );
    expect(result.outcomes.map((item) => item.status)).toEqual(['applied']);
    expect(result.remaining).toEqual([1]);
    await ok(await send('POST', `/${uploadId}:cancel`));
    expect((await f.commands.readEntry(f.owner.actor, targets[0]!)).state).toBe('planned');
    await expect(f.commands.readEntry(f.owner.actor, targets[1]!)).rejects.toThrow();
  },
);
test.serial(
  'absolute expiry denies fresh source work while scheduled cleanup scrubs then deletes bounded pages with receipt replay',
  async () => {
    const expire = async (id: string) =>
      f.pool.query(
        "UPDATE library.bangumi_upload SET expires_at=clock_timestamp()-interval '1 second' WHERE route=$1 AND account_id=$2 AND upload_id=$3",
        [routeOf(f.owner.actor.accountId), f.owner.actor.accountId, id],
      );
    const beforeReview = await preview([record(900101)]);
    await expire(beforeReview.uploadId);
    expect((await send('GET', `/${beforeReview.uploadId}`)).status).toBe(404);
    expect((await send('POST', `/${beforeReview.uploadId}:review`, { ordinal: 0 })).status).toBe(404);

    const beforeApply = await preview([record(900102)]);
    const reviewed = await review(beforeApply.uploadId, 0);
    await expire(beforeApply.uploadId);
    expect((await send('POST', `/${beforeApply.uploadId}:apply`, { rows: [choice(0, reviewed)] })).status).toBe(404);

    const labels = await preview([{ ...record(900104), tags: ['expires before adoption'] }]);
    const labelReview = await review(labels.uploadId, 0, await f.createSubject('game'));
    const labelMapping = await ok(
      await send('POST', `/${labels.uploadId}:reviewLabels`, {
        ordinal: 0,
        rowRevision: labelReview.token,
        mappings: [{ index: 0, target: { name: 'Expired label' } }],
      }),
    );
    await expire(labels.uploadId);
    expect((await send('GET', `/${labels.uploadId}/rows/0/tags`)).status).toBe(404);
    expect(
      (
        await send('POST', `/${labels.uploadId}:applyLabels`, {
          ordinal: 0,
          reviewToken: labelMapping.labels.review.token,
        })
      ).status,
    ).toBe(404);

    const many = await preview(Array.from({ length: 100 }, (_, index) => record(910000 + index)));
    await expire(many.uploadId);
    const cursor = (
      await f.pool.query<{ route: number; expiresAt: string }>(
        `SELECT route,expires_at::text AS "expiresAt" FROM library.bangumi_upload
       WHERE account_id=$1 AND upload_id=$2`,
        [f.owner.actor.accountId, many.uploadId],
      )
    ).rows[0]!;
    const page = {
      ...cursor,
      accountId: f.owner.actor.accountId,
      uploadId: many.uploadId,
      dueAt: cursor.expiresAt,
      stage: 'source' as const,
    };
    const first = await purgeExpiredBangumiUploadPage({ pool: f.pool }, { ...page, page: 0 });
    expect(first).toEqual({ removed: 99, complete: false });
    expect(await purgeExpiredBangumiUploadPage({ pool: f.pool }, { ...page, page: 0 })).toEqual(first);
    expect(await purgeExpiredBangumiUploadPage({ pool: f.pool }, { ...page, page: 1 })).toEqual({
      removed: 1,
      complete: true,
    });
    const recovery = await f.pool.query<{ recoveryUntil: string }>(
      `UPDATE library.bangumi_upload SET recovery_until=clock_timestamp()-interval '1 second'
     WHERE account_id=$1 AND upload_id=$2 RETURNING recovery_until::text AS "recoveryUntil"`,
      [f.owner.actor.accountId, many.uploadId],
    );
    const finalPage = { ...page, dueAt: recovery.rows[0]!.recoveryUntil, stage: 'recovery' as const };
    expect(await purgeExpiredBangumiUploadPage({ pool: f.pool }, { ...finalPage, page: 0 })).toEqual({
      removed: 99,
      complete: false,
    });
    expect(await purgeExpiredBangumiUploadPage({ pool: f.pool }, { ...finalPage, page: 1 })).toEqual({
      removed: 2,
      complete: true,
    });
    expect(
      (
        await f.pool.query('SELECT 1 FROM library.bangumi_upload WHERE account_id=$1 AND upload_id=$2', [
          f.owner.actor.accountId,
          many.uploadId,
        ])
      ).rows,
    ).toEqual([]);
  },
);
test.serial('score review retains source scale and native vote while requiring separate consent', async () => {
  const score = voteFixture(await voteOwner());
  {
    const setTarget = await score.createSubject('game');
    const clearTarget = await score.createSubject('game');
    const unsupportedTarget = await score.createSubject('game');
    const votes = createVoteCommands({ pool: score.pool, access: score.access });
    for (const targetId of [setTarget, clearTarget])
      await votes.putVoteOutcome(
        score.owner.actor,
        { questionId: STANDARD_QUESTION_ID, targetId, units: 7 },
        randomUUID(),
      );
    await score.commands.putEntry(score.owner.actor, setTarget, { state: 'paused' }, randomUUID());
    const rows = [
      { ...record(900001), subject_type: 4, rate: 8 },
      { ...record(900002), subject_type: 4, rate: 0 },
      Object.fromEntries(Object.entries({ ...record(900003), subject_type: 4 }).filter(([field]) => field !== 'rate')),
      { ...record(900004), subject_type: 4, rate: 10.5 },
    ];
    const created = await score.send('owner', 'POST', `${root}:preview`, upload(rows));
    const { uploadId } = await ok(created);
    const reviews = [];
    const targets = [setTarget, clearTarget, setTarget, unsupportedTarget];
    for (let ordinal = 0; ordinal < rows.length; ordinal++) {
      const response = await score.send('owner', 'POST', `${root}/${uploadId}:review`, {
        ordinal,
        target: targets[ordinal],
        score:
          ordinal === 0
            ? { action: 'set', units: 0 }
            : ordinal === 3
              ? { action: 'set', units: 13 }
              : ordinal === 1
                ? { action: 'clear' }
                : { action: 'preserve' },
      });
      reviews.push((await ok(response)).review);
    }
    expect(reviews.map((review) => review.score.source.state)).toEqual(['score', 'unrated', 'absent', 'unsupported']);
    expect(reviews[0].score).toMatchObject({
      source: { state: 'score', value: 8, scale: { minimum: 1, maximum: 10 } },
      native: {
        questionId: STANDARD_QUESTION_ID,
        question: { id: STANDARD_QUESTION_ID, revision: 1, scale: { minimum: 0, maximum: 20, step: 1 } },
        currentVote: { state: 'set', units: 7 },
        selection: { action: 'set', units: 0 },
        admission: { status: 'reviewed', reason: 'native_review_observed' },
      },
    });
    expect(reviews[0].score.native.question.meaning).toBeNull();
    expect(reviews[0].score.native.question.label).toEqual(expect.any(String));
    expect(reviews[3].score.source.reason).toContain('integer');

    const missingConsent = await score.send('owner', 'POST', `${root}/${uploadId}:apply`, {
      rows: [
        {
          ordinal: 0,
          reviewToken: reviews[0].token,
          state: 'preserve',
          skip: false,
          score: { action: 'set', units: 0 },
        },
      ],
    });
    expect(missingConsent.status).toBe(400);
    const preserved = await score.send('owner', 'POST', `${root}/${uploadId}:apply`, {
      rows: [{ ordinal: 2, reviewToken: reviews[2].token, state: 'omit', skip: false }],
    });
    expect((await ok(preserved)).outcomes[0].score).toMatchObject({ action: 'preserve', status: 'skipped' });
    const changedChoice = await score.send('owner', 'POST', `${root}/${uploadId}:apply`, {
      rows: [
        {
          ordinal: 0,
          reviewToken: reviews[0].token,
          state: 'preserve',
          skip: false,
          score: { action: 'set', units: 1, consent: true },
        },
      ],
    });
    expect(changedChoice.status).toBe(409);
    const applied = await score.send('owner', 'POST', `${root}/${uploadId}:apply`, {
      rows: [
        {
          ordinal: 0,
          reviewToken: reviews[0].token,
          state: 'replace',
          skip: false,
          score: { action: 'set', units: 0, consent: true },
        },
      ],
    });
    expect((await ok(applied)).outcomes[0]).toMatchObject({
      status: 'applied',
      applied: ['type', 'rate'],
      score: { action: 'set', status: 'applied', vote: { units: 0 } },
    });
    expect(await score.commands.readEntry(score.owner.actor, setTarget)).toMatchObject({ state: 'planned' });
    expect(await votes.readVoteReview(score.owner.actor, STANDARD_QUESTION_ID, setTarget)).toMatchObject({
      currentVote: { state: 'counted', units: 0 },
    });
    const preservedAfterSet = await score.send('owner', 'POST', `${root}/${uploadId}:apply`, {
      rows: [{ ordinal: 2, reviewToken: reviews[2].token, state: 'omit', skip: false }],
    });
    expect((await ok(preservedAfterSet)).outcomes[0].score).toMatchObject({
      action: 'preserve',
      status: 'skipped',
      reason: 'existing_native_vote_preserved',
    });
    const clear = await score.send('owner', 'POST', `${root}/${uploadId}:apply`, {
      rows: [
        {
          ordinal: 1,
          reviewToken: reviews[1].token,
          state: 'omit',
          skip: false,
          score: { action: 'clear', consent: true },
        },
      ],
    });
    expect((await ok(clear)).outcomes[0].score).toMatchObject({
      action: 'clear',
      status: 'applied',
    });
    expect(await votes.readVoteReview(score.owner.actor, STANDARD_QUESTION_ID, clearTarget)).toMatchObject({
      currentVote: { state: 'clear' },
    });
    const unsupported = await score.send('owner', 'POST', `${root}/${uploadId}:apply`, {
      rows: [
        {
          ordinal: 3,
          reviewToken: reviews[3].token,
          state: 'omit',
          skip: false,
          score: { action: 'set', units: 13, consent: true },
        },
      ],
    });
    expect((await ok(unsupported)).outcomes[0].score).toMatchObject({
      action: 'set',
      status: 'applied',
      vote: { units: 13 },
    });
    // A changed re-import is a fresh review: the new Bangumi score sits beside the current native vote.
    const changedUpload = (
      await ok(await score.send('owner', 'POST', `${root}:preview`, upload([{ ...rows[0], rate: 9 }])))
    ).uploadId;
    const changedReview = (
      await ok(
        await score.send('owner', 'POST', `${root}/${changedUpload}:review`, {
          ordinal: 0,
          target: setTarget,
          score: { action: 'preserve' },
        }),
      )
    ).review;
    expect(changedReview.score).toMatchObject({
      source: { state: 'score', value: 9 },
      native: { currentVote: { state: 'set', units: 0 }, admission: { status: 'reviewed' } },
    });
  }
});
test.serial('native redirect requires a deliberate review of the canonical Bangumi target', async () => {
  const score = voteFixture(await voteOwner());
  {
    const subjects = [await score.createSubject('game'), await score.createSubject('game')].sort();
    const canonical = subjects[0]!;
    const selected = subjects[1]!;
    const native = createVoteCommands({ pool: score.pool, access: score.access });
    let redirected = false;
    const importer = createBangumiImport({
      pool: score.pool,
      access: score.access,
      tokens: score.tokens,
      routeKey: testRouteKey(),
      votes: {
        ...native,
        async readVoteReview(actor, questionId, targetId) {
          if (!redirected) {
            await score.admitSubjectMerge(canonical, selected);
            redirected = true;
          }
          return native.readVoteReview(actor, questionId, targetId);
        },
      },
    });
    const { uploadId } = await importer.preview(
      score.owner.actor,
      upload([{ ...record(900007), subject_type: 4, rate: 8 }]).upload,
      randomUUID(),
    );
    const first = await importer.review(
      score.owner.actor,
      uploadId,
      0,
      selected,
      { action: 'set', units: 13 },
      randomUUID(),
    );
    expect(first.review!.score!.native.admission).toEqual({
      status: 'unavailable',
      reason: 'identity_observation_unavailable',
    });
    await score.recapture();
    const unavailable = await importer.apply(
      score.owner.actor,
      uploadId,
      [{ ...choice(0, first.review!, 'omit'), score: { action: 'set', units: 13, consent: true } }],
      new AbortController().signal,
      Date.now() + 120000,
    );
    expect(unavailable.outcomes[0]!.score).toMatchObject({
      action: 'set',
      status: 'unavailable',
      reason: 'identity_observation_unavailable',
    });
    const stored = (
      await score.pool.query(
        'SELECT review FROM library.bangumi_upload_row WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=0',
        [routeOf(score.owner.actor.accountId), score.owner.actor.accountId, uploadId],
      )
    ).rows[0]!;
    expect(stored.review.scoreNativeGuard).toBeNull();

    const reviewed = await importer.review(
      score.owner.actor,
      uploadId,
      0,
      canonical,
      { action: 'set', units: 13 },
      randomUUID(),
    );
    expect(reviewed.review!.score!.native.admission).toEqual({ status: 'reviewed', reason: 'native_review_observed' });
    await score.recapture();
    const applied = await importer.apply(
      score.owner.actor,
      uploadId,
      [{ ...choice(0, reviewed.review!, 'omit'), score: { action: 'set', units: 13, consent: true } }],
      new AbortController().signal,
      Date.now() + 120000,
    );
    expect(applied.outcomes[0]).toMatchObject({ status: 'applied', score: { action: 'set', status: 'applied' } });
    expect(await native.readVoteReview(score.owner.actor, STANDARD_QUESTION_ID, canonical)).toMatchObject({
      currentVote: { state: 'counted', units: 13 },
    });
  }
});
test.serial(
  'uncertain score delivery retains exact native operands and a changed own vote is stale on retry',
  async () => {
    const score = voteFixture(await voteOwner());
    {
      const target = await score.createSubject('game');
      const native = createVoteCommands({ pool: score.pool, access: score.access });
      const attempts: {
        actor: Parameters<typeof native.putVoteOutcome>[0];
        input: Parameters<typeof native.putVoteOutcome>[1];
        key: Parameters<typeof native.putVoteOutcome>[2];
      }[] = [];
      const admissions: unknown[] = [];
      const importer = createBangumiImport({
        pool: score.pool,
        access: score.access,
        tokens: score.tokens,
        routeKey: testRouteKey(),
        votes: {
          ...native,
          preparePutVote(actor, input, key, admission) {
            admissions.push(admission?.input);
            return native.preparePutVote(actor, input, key, admission);
          },
          async putVoteOutcome(actor, input, key, admission) {
            attempts.push({ actor, input, key });
            if (attempts.length === 1) throw new Error('delivery unknown');
            return native.putVoteOutcome(actor, input, key, admission);
          },
        },
      });
      const { uploadId } = await importer.preview(
        score.owner.actor,
        upload([{ ...record(900005), subject_type: 4, rate: 8 }]).upload,
        randomUUID(),
      );
      const reviewed = await importer.review(
        score.owner.actor,
        uploadId,
        0,
        target,
        { action: 'set', units: 0 },
        randomUUID(),
      );
      const selected = [
        { ...choice(0, reviewed.review!, 'omit'), score: { action: 'set' as const, units: 0, consent: true as const } },
      ];
      const run = async () => {
        await score.recapture();
        return importer.apply(score.owner.actor, uploadId, selected, new AbortController().signal, Date.now() + 120000);
      };
      await expect(run()).rejects.toThrow('delivery unknown');
      await expect(
        importer.review(score.owner.actor, uploadId, 0, target, { action: 'preserve' }, randomUUID()),
      ).rejects.toMatchObject({ code: 'conflict' });
      const stored = (
        await score.pool.query(
          'SELECT choice,review FROM library.bangumi_upload_row WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=0',
          [routeOf(score.owner.actor.accountId), score.owner.actor.accountId, uploadId],
        )
      ).rows[0]!;
      expect(attempts[0]!.input.guard).toEqual(stored.review.scoreNativeGuard);
      expect(stored.choice.scorePlan.command.input.guard).toEqual(attempts[0]!.input.guard);
      expect(stored.choice.scorePlan.command.input.observation).toEqual(stored.review.scoreObservation);
      expect(stored.choice.scorePlan.commandActor).toEqual(score.owner.actor);
      expect(attempts[0]!.key).toBe(stored.choice.scorePlan.command.receipt.requestKey);
      expect(admissions[0]).toMatchObject({
        provider: 'bangumi',
        uploadId,
        ordinal: 0,
        reviewToken: reviewed.review!.token,
        sourceDigest: stored.choice.scorePlan.sourceDigest,
        reviewDigest: stored.choice.scorePlan.reviewDigest,
        match: stored.review.guard,
      });
      expect(stored.choice.scorePlan.units).toBe(0);
      expect(Buffer.byteLength(JSON.stringify(stored.choice))).toBeLessThanOrEqual(8192);
      expect(Buffer.byteLength(JSON.stringify(stored.review))).toBeLessThanOrEqual(71680);
      expect(JSON.stringify(reviewed)).not.toContain('scoreNativeGuard');
      await native.putVoteOutcome(
        score.owner.actor,
        { questionId: STANDARD_QUESTION_ID, targetId: target, units: 7 },
        randomUUID(),
      );
      const result = await run();
      expect(result.outcomes[0]).toMatchObject({
        status: 'stale',
        score: { action: 'set', status: 'stale', reason: 'own_vote_changed' },
      });
      expect(attempts[1]).toEqual(attempts[0]);
      expect(await native.readVoteReview(score.owner.actor, STANDARD_QUESTION_ID, target)).toMatchObject({
        currentVote: { state: 'counted', units: 7 },
      });
      const refreshed = await importer.review(
        score.owner.actor,
        uploadId,
        0,
        target,
        { action: 'clear' },
        randomUUID(),
      );
      expect(refreshed.review!.score!.native.currentVote).toMatchObject({ state: 'set', units: 7 });
      await score.recapture();
      const cleared = await importer.apply(
        score.owner.actor,
        uploadId,
        [
          {
            ...choice(0, refreshed.review!, 'omit'),
            score: { action: 'clear' as const, consent: true as const },
          },
        ],
        new AbortController().signal,
        Date.now() + 120000,
      );
      expect(cleared.outcomes[0]).toMatchObject({ status: 'applied', score: { action: 'clear', status: 'applied' } });
      expect(await native.readVoteReview(score.owner.actor, STANDARD_QUESTION_ID, target)).toMatchObject({
        currentVote: { state: 'clear' },
      });
    }
  },
);
test.serial(
  'source scrub retains only a started vote receipt and reconciles it with current Rating readback',
  async () => {
    const score = voteFixture(await voteOwner());
    {
      const target = await score.createSubject('game');
      const native = createVoteCommands({ pool: score.pool, access: score.access });
      const interrupted = createBangumiImport({
        pool: score.pool,
        access: score.access,
        tokens: score.tokens,
        routeKey: testRouteKey(),
        votes: {
          ...native,
          async putVoteOutcome(actor, input, key, admission) {
            await native.putVoteOutcome(actor, input, key, admission);
            throw new Error('Lost Bangumi score acknowledgement');
          },
        },
      });
      const { uploadId } = await interrupted.preview(
        score.owner.actor,
        upload([{ ...record(900008), subject_type: 4, rate: 8 }]).upload,
        randomUUID(),
      );
      await score.recapture();
      const reviewed = await interrupted.review(
        score.owner.actor,
        uploadId,
        0,
        target,
        { action: 'set', units: 0 },
        randomUUID(),
      );
      expect(reviewed.review!.score!.native.admission).toEqual({
        status: 'reviewed',
        reason: 'native_review_observed',
      });
      const selected = [
        { ...choice(0, reviewed.review!, 'omit'), score: { action: 'set' as const, units: 0, consent: true as const } },
      ];
      await expect(
        interrupted.apply(score.owner.actor, uploadId, selected, new AbortController().signal, Date.now() + 120000),
      ).rejects.toThrow('Lost Bangumi score acknowledgement');

      const frozen = (
        await score.pool.query(
          'SELECT choice FROM library.bangumi_upload_row WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=0',
          [routeOf(score.owner.actor.accountId), score.owner.actor.accountId, uploadId],
        )
      ).rows[0]!.choice;
      const receipt = frozen.scorePlan.command.receipt;
      expect(frozen.scorePlan).toMatchObject({ started: true, command: { receipt } });
      expect((await native.reconcilePutVote(score.owner.actor, receipt))?.vote).toMatchObject({ units: 0 });

      const expired = await score.pool.query<{ route: number; expiresAt: string }>(
        `UPDATE library.bangumi_upload SET expires_at=clock_timestamp()-interval '1 second'
       WHERE route=$1 AND account_id=$2 AND upload_id=$3 RETURNING route,expires_at::text AS "expiresAt"`,
        [routeOf(score.owner.actor.accountId), score.owner.actor.accountId, uploadId],
      );
      const expiry = {
        ...expired.rows[0]!,
        accountId: score.owner.actor.accountId,
        uploadId,
        stage: 'source' as const,
        dueAt: expired.rows[0]!.expiresAt,
        page: 0,
      };
      expect(await purgeExpiredBangumiUploadPage({ pool: score.pool }, expiry)).toEqual({ removed: 1, complete: true });
      const scrubbed = (
        await score.pool.query<{ evidence: string; choice: string }>(
          `SELECT evidence::text AS evidence,choice::text AS choice FROM library.bangumi_upload_row
         WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=0`,
          [routeOf(score.owner.actor.accountId), score.owner.actor.accountId, uploadId],
        )
      ).rows[0]!;
      expect(scrubbed.evidence).toBe('{}');
      expect(JSON.parse(scrubbed.choice)).toEqual({
        ordinal: 0,
        reviewToken: reviewed.review!.token,
        state: 'omit',
        skip: false,
        score: { action: 'set', units: 0, consent: true },
        scorePlan: { receiptOnly: true, action: 'set', started: true, receipt },
      });
      expect(scrubbed.choice).not.toContain('commandActor');
      expect(scrubbed.choice).not.toContain('observation');

      const recovery = createBangumiImport({
        pool: score.pool,
        access: score.access,
        tokens: score.tokens,
        routeKey: testRouteKey(),
        votes: native,
      });
      // Recovery repeats current vote authority before it looks up or discloses the historical receipt.
      await score.recapture();
      await expect(
        recovery.apply(
          { ...score.owner.actor, scopes: score.owner.actor.scopes.filter((scope) => scope !== 'rating:vote') },
          uploadId,
          selected,
          new AbortController().signal,
          Date.now() + 120000,
        ),
      ).rejects.toBeInstanceOf(GrantDeniedError);
      const before = await native.readVoteReview(score.owner.actor, STANDARD_QUESTION_ID, target);
      await score.recapture();
      const result = await recovery.apply(
        score.owner.actor,
        uploadId,
        selected,
        new AbortController().signal,
        Date.now() + 120000,
      );
      const after = await native.readVoteReview(score.owner.actor, STANDARD_QUESTION_ID, target);
      expect(result.outcomes[0]).toMatchObject({
        status: 'applied',
        applied: ['rate'],
        score: { action: 'set', status: 'applied', vote: { units: 0 } },
      });
      expect(after.currentVote).toEqual(before.currentVote);
    }
  },
);
test.serial('bounds, invalid values, cancellation, deletion and terminal authority denial', async () => {
  for (const body of [
    { upload: '{' },
    upload([]),
    upload(Array(101).fill({})),
    { upload: 'x'.repeat(262145) },
    upload([{ comment: 'x'.repeat(8193) }]),
    upload([{ api_token: 'private note sentinel' }]),
  ]) {
    const response = await send('POST', ':preview', body);
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('private note sentinel');
  }
  const { uploadId } = await preview([{ type: 123, subject_type: 999, rate: -1, ep_status: null }, record()]);
  const view = await ok(await send('GET', `/${uploadId}`));
  expect(view.rows[0].evidence.fields.map((v: { meaning: string }) => v.meaning).join(',')).toBe(
    'unknown,unknown,invalid,invalid',
  );
  const r = await review(uploadId, 1);
  expect((await send('POST', `/${uploadId}:apply`, { rows: Array(6).fill(choice(1, r)) })).status).toBe(400);
  await ok(await send('POST', `/${uploadId}:cancel`));
  expect((await send('POST', `/${uploadId}:apply`, { rows: [choice(1, r)] })).status).toBe(409);
  await ok(await send('DELETE', `/${uploadId}`));
  expect((await send('GET', `/${uploadId}`)).status).toBe(404);
  const terminal = await preview([record()]);
  const t = await review(terminal.uploadId, 0);
  await f.revokeIdentity(f.owner.actor.accountId);
  for (const [method, path, body] of [
    ['GET', `/${terminal.uploadId}`, undefined],
    ['POST', `/${terminal.uploadId}:apply`, { rows: [choice(0, t, 'replace')] }],
    ['POST', ':preview', upload([record()])],
  ] as const) {
    expect([401, 403]).toContain((await send(method, path, body)).status);
  }
});
