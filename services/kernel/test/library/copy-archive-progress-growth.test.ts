import { afterAll, beforeAll, expect, test } from 'bun:test';
import {
  COMMAND_JSON_CAP,
  createCopyArchiveProgressGrowthFixture,
  entryKey,
  expectNoGrownScans,
  type CopyArchiveProgressGrowthFixture,
} from './support/copy-archive-progress-growth-fixture.ts';

const reviewPool = 80;
let f: CopyArchiveProgressGrowthFixture;
const applied: { reviewId: string; sessionId: string }[] = [];

beforeAll(async () => {
  f = await createCopyArchiveProgressGrowthFixture();
  await f.uploadFor(f.applyOwner);
  f.applyOwner.reviews = await f.addReviews(f.applyOwner, reviewPool);
  await f.uploadFor(f.rejectOwner);
  f.rejectOwner.reviews = await f.addReviews(f.rejectOwner, reviewPool);
}, 360_000);

afterAll(async () => {
  await f?.close();
});

test.serial(
  'scalar apply stays constant at Native64/512/4096 unrelated same-owner Session/unit/History rows',
  async () => {
    const reviews = f.applyOwner.reviews;
    const report = await f.measure('archive progress scalar apply', f.applyOwner, 'aa000001', async (actor) => {
      const reviewId = reviews.shift();
      if (!reviewId || !f.applyOwner.uploadId) throw new Error('Apply review pool exhausted');
      const result = await f.service.applyProgress(actor, f.applyOwner.uploadId, reviewId, entryKey());
      expect(result).toMatchObject({ state: 'applied', acceptedSteps: 10, totalSteps: 10 });
      if (!result.sessionId) throw new Error('Apply omitted the native Session');
      applied.push({ reviewId, sessionId: result.sessionId });
      expect(Buffer.byteLength(JSON.stringify(result), 'utf8')).toBeLessThan(COMMAND_JSON_CAP);
      return result;
    });
    expectNoGrownScans(report);
  },
  600_000,
);

test.serial(
  'lost-ack retry reloads bounded operands and replays the original receipt at Native64/512/4096',
  async () => {
    const reviews = f.applyOwner.reviews;
    let current: { reviewId: string; key: string } | undefined;
    const report = await f.measure(
      'archive progress lost-ack retry',
      f.applyOwner,
      'aa000002',
      async (actor) => {
        if (!current || !f.applyOwner.uploadId) throw new Error('Retry prepare did not bind a review');
        const result = await f.service.applyProgress(actor, f.applyOwner.uploadId, current.reviewId, current.key);
        expect(result).toMatchObject({ state: 'applied', acceptedSteps: 10, totalSteps: 10 });
        return result;
      },
      {
        async prepare(actor) {
          const reviewId = reviews.shift();
          if (!reviewId || !f.applyOwner.uploadId) throw new Error('Retry review pool exhausted');
          const key = entryKey();
          current = { reviewId, key };
          const abort = new AbortController();
          await expect(
            f.service.applyProgress(actor, f.applyOwner.uploadId, reviewId, key, abort.signal, () => abort.abort()),
          ).rejects.toThrow();
          const pending = await f.db.admin.query<{ bytes: number }>(
            `SELECT octet_length(active_command::text)::int AS bytes FROM library.copy_archive_progress_apply
           WHERE account_id=$1 AND upload_id=$2 AND review_id=$3`,
            [actor.accountId, f.applyOwner.uploadId, reviewId],
          );
          expect(pending.rows[0]?.bytes ?? 0).toBeLessThanOrEqual(COMMAND_JSON_CAP);
        },
        bounds: { rows: 'logarithmic' },
      },
    );
    expectNoGrownScans(report);
  },
  600_000,
);

test.serial(
  'progressResult readback is measured apart from apply and stays bounded at Native64/512/4096',
  async () => {
    const target = applied[0];
    if (!target || !f.applyOwner.uploadId) throw new Error('Apply did not leave a Session to read back');
    const report = await f.measure('archive progress result readback', f.applyOwner, 'aa000003', async (actor) => {
      const result = await f.service.progressResult(actor, f.applyOwner.uploadId!, target.reviewId);
      expect(result.application).toMatchObject({ state: 'applied', sessionId: target.sessionId, acceptedSteps: 10 });
      expect(result.progressSession).toMatchObject({ id: target.sessionId, state: 'completed' });
      expect(result.completedEpisodes).toBeNull();
      expect(Buffer.byteLength(JSON.stringify(result), 'utf8')).toBeLessThan(32 * 1024);
      return result;
    });
    expectNoGrownScans(report);
  },
  600_000,
);

test.serial(
  'native rejection records stale after rollback at Native64/512/4096',
  async () => {
    await f.activate(f.staleDigest);
    const reviews = [...f.rejectOwner.reviews];
    try {
      const report = await f.measure('archive progress native rejection', f.rejectOwner, 'aa000004', async (actor) => {
        const reviewId = reviews.shift();
        if (!reviewId || !f.rejectOwner.uploadId) throw new Error('Rejection review pool exhausted');
        const result = await f.service.applyProgress(actor, f.rejectOwner.uploadId, reviewId, entryKey());
        expect(result).toMatchObject({ state: 'stale', acceptedSteps: 0, sessionId: null });
        return result;
      });
      expectNoGrownScans(report);
    } finally {
      await f.activate(f.goodDigest);
    }
  },
  600_000,
);

test.serial(
  'one Trash operation preserves all review operands at Native64/512/4096',
  async () => {
    const person = f.archiveOwner;
    let retained: string[] = [];
    let retainedBytes = 0;
    const report = await f.measure(
      'archive progress moves to Trash',
      person,
      'aa000005',
      async (actor) => {
        const moved = await f.service.trash(actor, person.uploadId!);
        expect(moved.trashed).toBe(true);
        return moved;
      },
      {
        async prepare(actor) {
          await f.uploadFor(person);
          const seeded = await f.seedChildren(
            { actor, uploadId: person.uploadId! },
            { apply: 120, extraReviews: 20, extraRows: 40, commandBytes: 8000 },
          );
          retained = seeded.applyIds.sort();
          const before = await f.knownApplyBytes(actor.accountId, person.uploadId!, retained);
          expect(before.ids).toEqual(retained);
          retainedBytes = before.bytes;
          expect(retainedBytes).toBeGreaterThan(0);
        },
        async verify(actor) {
          const after = await f.knownApplyBytes(actor.accountId, person.uploadId!, retained);
          expect(after.ids).toEqual(retained);
          expect(after.bytes).toBe(retainedBytes);
        },
      },
    );
    expectNoGrownScans(report);
  },
  600_000,
);
