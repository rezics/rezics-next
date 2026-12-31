import { DBOS } from '@dbos-inc/dbos-sdk';
import { registerContentPage } from '../scheduled-page.ts';
import type { Pool } from 'pg';
import { authoritativeTimeValue, noEffect, runCommand } from '../../command/command.ts';
import { newId, partitionOf, PARTITIONS } from '../../route/route.ts';
import type { WorkContext } from '../../work/registry.ts';
import { isActiveKnowledgeAccount, shareAccount } from '../access-port.ts';
import { withWritableNoticeRoute } from '../notices.ts';
import { getCustody, query, read, requireVideoHomes } from './database.ts';
import { trashVideo, scheduleVideo } from './lifecycle.ts';
import { DAY, route, type Submission } from './model.ts';
import { VideoObjectConflict, VideoStorageError, videoPrefix, type VideoStorage } from './storage/index.ts';
import { VideoVerificationError } from './verification/index.ts';
import { inspectBatch, playlistBatch, type CommitBatch, type VerificationJob } from './verification-work.ts';
import due from './due.sql';
import dueHomes from './due-homes.sql';
import claim from './claim.sql';
import lease from './lease.sql';
import canWritePlaylist from './can-write-playlist.sql';
import reschedule from './reschedule.sql';
import complete from './complete-job.sql';
import failed from './failed.sql';
import forgetParts from './forget-parts.sql';
import forgetPlaylists from './forget-playlists.sql';
import forgetReleases from './forget-releases.sql';
import forgetEvidence from './retire-evidence.sql';
import uncharge from './uncharge.sql';

type Ref = { route: number; package_id: string };
type Key = { id: string; route: number; lease: string };
type Clock = () => Date;
type Cleanup = { retiredAt: string; cursor?: string };
type Job = { attempts: number; erasure_account_id: string | null } & (
  | VerificationJob
  | { phase: 'expire'; progress: object }
  | { phase: 'purge' | 'sweep' | 'forget'; progress: Cleanup }
);
const hour = 3600_000;
const writerLease = 10 * 60_000;
const turns = 32;
let homesPerTurn: number | undefined;
const deadline = () => Date.now() + 10_000;

/** Retire first. Repeat from the start after upload, playlist-writer and private byte-cache lifetimes. */
async function purgeBatch(
  storage: VideoStorage,
  s: Submission,
  phase: 'purge' | 'sweep',
  progress: Cleanup,
): Promise<CommitBatch> {
  const prefix = videoPrefix(s.id);
  const page = s.reserved_parts ? await storage.purge(prefix, progress.cursor, 16) : { deleted: 0, cursor: null };
  const empty = phase === 'sweep' && !page.cursor && (await storage.list(prefix, null, 1)).objects.length === 0;
  return async (db, at) => {
    if (page.cursor) await scheduleVideo(db, s, phase, at, { ...progress, cursor: page.cursor });
    else if (!s.reserved_parts || empty) await scheduleVideo(db, s, 'forget', at, { retiredAt: progress.retiredAt });
    else {
      const when = new Date(Math.max(Date.parse(at), Date.parse(progress.retiredAt) + hour)).toISOString();
      await scheduleVideo(db, s, 'sweep', when, { retiredAt: progress.retiredAt });
    }
    return 'continue';
  };
}

function forgetBatch(s: Submission, progress: Cleanup): CommitBatch {
  return async (db, at) => {
    const id = s.id;
    const parts = await query(db)(forgetParts, { id });
    const evidence = await query(db)(forgetEvidence, { id });
    if (parts.rowCount === 256 || evidence.rowCount === 128) {
      await scheduleVideo(db, s, 'forget', at, progress);
      return 'continue';
    }
    await query(db)(forgetPlaylists, { id });
    await query(db)(uncharge, { id, route: s.route });
    return 'done';
  };
}

function onFailure(s: Submission, reason: string): CommitBatch {
  return async (db, at) => {
    await query(db)(failed, { id: s.id, route: s.route, at, reason: reason.slice(0, 512) });
    await scheduleVideo(db, s, 'expire', new Date(Date.parse(at) + 7 * DAY).toISOString());
    return 'continue';
  };
}

// A retirement immediately makes every handle ineligible. Dispose of the work's
// rows in a separate idempotent command before advancing the first object page.
async function forgetDirectory(pool: Pool, s: Submission, clock: Clock) {
  const subject = s.subject_id;
  if (!subject || s.state !== 'erased') return;
  await runCommand(
    pool,
    { maintenance: true, partition: partitionOf(route(subject)), deadline: deadline(), clock },
    async (db) => {
      await requireVideoHomes(db, s.id, subject);
      const current = await getCustody(db, s.id);
      if (current.state !== 'erased' || current.subject_id !== subject) return noEffect(null);
      const result = await query<{ changed: boolean }>(db)(forgetReleases, { subject, id: s.id });
      if (!result.rows[0]?.changed) return noEffect(null);
      return { value: null, events: [{ type: 'com.rezics.content.video.changed.v1', subject, data: {} }] };
    },
  );
}

async function prepare(
  pool: Pool,
  storage: VideoStorage,
  s: Submission,
  job: Job,
  key: Key,
  clock: Clock,
): Promise<CommitBatch | null> {
  switch (job.phase) {
    case 'expire':
      return async (db, at) => {
        if (s.expires_at && s.expires_at.getTime() > Date.parse(at))
          await scheduleVideo(db, s, 'expire', s.expires_at.toISOString());
        else if (
          s.state === 'failed' ||
          s.state === 'uploading' ||
          s.state === 'draft' ||
          (s.state === 'ready' && s.draft.galleryStorage && s.review !== 'approved')
        )
          await trashVideo(db, s, at);
        else throw new Error('Unexpected video expiry state');
        return 'continue';
      };
    case 'purge':
      if (!job.progress.cursor) await forgetDirectory(pool, s, clock);
      return purgeBatch(storage, s, job.phase, job.progress);
    case 'sweep':
      return purgeBatch(storage, s, job.phase, job.progress);
    case 'forget':
      return forgetBatch(s, job.progress);
    case 'verify':
      return inspectBatch(pool, storage, s, job.progress);
    case 'playlists':
      return playlistBatch(pool, storage, s, job.progress, () =>
        read(
          pool,
          deadline(),
          async (db) =>
            !!s.owner_id &&
            (await query(db)(canWritePlaylist, { ...key, at: clock().toISOString() })).rowCount === 1 &&
            (await isActiveKnowledgeAccount(db, s.route, s.owner_id)),
        ),
      );
  }
}

async function turn(pool: Pool, storage: VideoStorage, clock: Clock, ref: Ref) {
  const key: Key = { id: ref.package_id, route: ref.route, lease: newId(ref.route) };
  const selected = await withWritableNoticeRoute(
    pool,
    key.route,
    async (db) => {
      const s = await getCustody(db, key.id, true);
      if (s.deleted_at) return null;
      const now = clock();
      const job = (
        await query<Job>(db)(claim, {
          ...key,
          at: now.toISOString(),
          expires: new Date(now.getTime() + writerLease).toISOString(),
        })
      ).rows[0];
      if (!job) return null;
      if (
        (job.phase === 'verify' || job.phase === 'playlists' || job.phase === 'expire') &&
        (!s.owner_id || !(await isActiveKnowledgeAccount(db, s.route, s.owner_id)))
      ) {
        // Keep the lease until a retry. Account retirement supersedes any lease.
        return null;
      }
      return { s, job };
    },
    deadline(),
  );
  if (!selected) return;
  const { s, job } = selected;
  const verifying = job.phase === 'verify' || job.phase === 'playlists';
  if (
    (verifying && s.state !== 'verifying') ||
    (!verifying &&
      job.phase !== 'expire' &&
      (s.state !== 'erased' || s.owner_id || (!job.erasure_account_id && !s.gallery_purpose)))
  )
    throw new Error('Video job outside custody state');
  let batch: CommitBatch;
  try {
    const prepared = await prepare(pool, storage, s, job, key, clock);
    if (!prepared) return;
    batch = prepared;
  } catch (error) {
    if (verifying && (error instanceof VideoVerificationError || error instanceof VideoObjectConflict))
      batch = onFailure(s, error.message);
    else if (verifying && error instanceof VideoStorageError && job.attempts >= 9)
      batch = onFailure(s, 'Storage repeatedly unavailable');
    else {
      // Never report successful erasure while the store is unavailable. A late lease cannot put itself back.
      const delay = Math.min(hour, 30_000 * 2 ** Math.min(7, job.attempts));
      const at = new Date(clock().getTime() + delay).toISOString();
      await withWritableNoticeRoute(pool, key.route, (db) => query(db)(reschedule, { ...key, at }), deadline());
      if (!(error instanceof VideoStorageError) && !(error instanceof VideoObjectConflict)) throw error;
      return;
    }
  }
  await runCommand(
    pool,
    { maintenance: true, partition: partitionOf(key.route), deadline: deadline(), clock },
    async (db, { time }) => {
      if (verifying || job.phase === 'expire') {
        if (!s.owner_id || !(await isActiveKnowledgeAccount(db, s.route, s.owner_id))) return noEffect(null);
        await shareAccount(db, s.owner_id);
      }
      await getCustody(db, key.id, true);
      const at = authoritativeTimeValue(time);
      if (!(await query(db)(lease, { ...key, at })).rowCount) return noEffect(null);
      const result = await batch(db, at);
      if (result === 'done') await query(db)(complete, key);
      return { value: null, events: [{ type: 'com.rezics.content.video.changed.v1', subject: s.id, data: {} }] };
    },
  );
}

/** Finish an admitted pair. Remaining jobs keep their due times without taking a lease. */
export async function runVideoWorkPage(
  pool: Pool,
  storage: VideoStorage,
  clock: Clock,
  window = 0,
  stopAt = Infinity,
): Promise<number> {
  const { jobs, examined } = await read(pool, deadline(), async (db) => {
    const at = clock().toISOString();
    const prefix = (await query<Ref & { active: boolean | null }>(db)(due, { at })).rows;
    const jobs: Ref[] = prefix.filter((row) => row.active);
    if (prefix.length && !jobs.length) {
      // A frozen prefix must neither starve other homes nor force an unbounded skip.
      homesPerTurn ??= PARTITIONS / turns;
      const first_home = (window % turns) * homesPerTurn;
      jobs.push(...(await query<Ref>(db)(dueHomes, { at, first_home, last_home: first_home + homesPerTurn })).rows);
    }
    return { jobs, examined: prefix.length };
  });
  let failure: unknown;
  for (let i = 0; i < jobs.length && Date.now() < stopAt; i += 2) {
    const results = await Promise.allSettled(jobs.slice(i, i + 2).map((job) => turn(pool, storage, clock, job)));
    for (const result of results) if (result.status === 'rejected') failure ??= result.reason;
  }
  if (failure) throw failure;
  return examined;
}

export async function registerVideoWork(context: WorkContext, storage: VideoStorage) {
  const name = 'content.video.process';
  // A slow storage pair may outlast its minute. Leave the other local maintenance
  // slot available. The database lease still arbitrates work across processes.
  let busy = false;
  const next = registerContentPage(
    async (window: number, stopAt: number) => {
      if (busy || Date.now() >= stopAt) return false;
      busy = true;
      try {
        const examined = await runVideoWorkPage(context.pool, storage, context.clock, window, stopAt);
        return examined > 0 && Date.now() < stopAt;
      } finally {
        busy = false;
      }
    },
    { name: name + '.page' },
  );
  DBOS.registerWorkflow(
    async (scheduledAt: Date) => {
      const first = Math.floor(scheduledAt.getTime() / 60_000) % turns;
      const stopAt = scheduledAt.getTime() + 45_000;
      for (let iteration = 0; iteration < turns; iteration++) if (!(await next(first + iteration, stopAt))) return;
    },
    { name },
  );
  await context.client.applySchedules([
    {
      scheduleName: name + '.every-minute',
      workflowName: name,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}
