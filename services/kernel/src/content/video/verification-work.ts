import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { VideoObjectPart } from '@rezics/definitions/video';
import { jsonArrayParameter, jsonObjectParameter } from '../../database/json.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { query, read } from './database.ts';
import { scheduleVideo } from './lifecycle.ts';
import { DAY, partValue, trackOf, type Part, type Submission } from './model.ts';
import { videoKey, VideoObjectConflict, type VideoStorage } from './storage/index.ts';
import {
  videoVerificationReadSize,
  verifyVideoPart,
  finishVideoVerification,
  VideoVerificationError,
  videoMediaPlaylist,
  videoMasterPlaylist,
  type VideoVerificationState,
  type VerifiedVideoPackage,
} from './verification/index.ts';
import verifyPage from './verify-page.sql';
import measure from './measure.sql';
import checkpoint from './checkpoint.sql';
import durations from './durations.sql';
import savePlaylist from './save-playlist.sql';
import ready from './ready.sql';

type Inspection = { state: VideoVerificationState; hash: string; index: number; track: number };
type Playlists = { verified: VerifiedVideoPackage; hash: string; next: number };
export type VerificationJob = { phase: 'verify'; progress: Inspection } | { phase: 'playlists'; progress: Playlists };
export type CommitBatch = (db: CommandTransaction, at: string) => Promise<'done' | 'continue'>;

function hashRecord(hash: string, record: unknown) {
  return createHash('sha256').update(hash).update(JSON.stringify(record)).digest('hex');
}

async function bytes(storage: VideoStorage, s: Submission, row: Part) {
  const part: VideoObjectPart = { ...partValue(row), kind: trackOf(s, row.track_id).kind };
  const key = videoKey(s.id, row.name);
  const etag = row.etag;
  if (!etag) throw new VideoObjectConflict();
  let length = videoVerificationReadSize(part);
  if (!length) {
    const stored = await storage.head(key);
    if (!stored || stored.etag !== etag || stored.byteCount !== part.byteCount || stored.sha256 !== part.sha256)
      throw new VideoObjectConflict();
    return { part, buffer: new Uint8Array() };
  }
  const start = await storage.read(key, { etag, offset: 0, length });
  if (start.byteLength !== length) throw new VideoObjectConflict();
  length = videoVerificationReadSize(part, start);
  if (length === start.length) return { part, buffer: start };
  if (length < start.length || length > part.byteCount)
    throw new VideoVerificationError('Invalid media inspection size');
  const tail = await storage.read(key, { etag, offset: start.length, length: length - start.length });
  if (tail.length + start.length !== length) throw new VideoObjectConflict();
  const buffer = new Uint8Array(length);
  buffer.set(start);
  buffer.set(tail, start.length);
  return { part, buffer };
}

/** Storage work finishes before the lease is checked again in the commit transaction. */
export async function inspectBatch(
  pool: Pool,
  storage: VideoStorage,
  s: Submission,
  progress: Inspection,
): Promise<CommitBatch> {
  const rows = await read(
    pool,
    Date.now() + 5000,
    async (db) => (await query<Part>(db)(verifyPage, { id: s.id, idx: progress.index, track: progress.track })).rows,
  );
  if (!rows.length) throw new VideoVerificationError('Missing video objects');
  let { state, hash } = progress;
  const entries: { idx: number; track: number; seconds: number }[] = [];
  for (let i = 0; i < rows.length; i += 3) {
    const page = await Promise.all(rows.slice(i, i + 3).map((row) => bytes(storage, s, row)));
    for (const { part, buffer } of page) {
      const result = verifyVideoPart(state, part, buffer);
      state = result.state;
      hash = hashRecord(hash, [part.trackId, part.index, part.kind, part.byteCount, part.sha256]);
      if (result.duration !== null) entries.push({ idx: part.index, track: part.trackId, seconds: result.duration });
    }
  }
  const verified = s.verified_parts + rows.length;
  const last = rows.at(-1)!;
  const final = verified === s.confirmed_parts ? finishVideoVerification(state) : null;
  if (verified > s.confirmed_parts || (final && state.bytes !== Number(s.confirmed_bytes)))
    throw new VideoObjectConflict();
  return async (db, at) => {
    if (
      entries.length &&
      (await query(db)(measure, { id: s.id, entries: jsonArrayParameter(entries) })).rowCount !== entries.length
    )
      throw new VideoObjectConflict();
    await query(db)(checkpoint, { id: s.id, route: s.route, verified, at });
    if (final) await scheduleVideo(db, s, 'playlists', at, { verified: final, hash, next: 0 });
    else await scheduleVideo(db, s, 'verify', at, { state, hash, index: last.part_index, track: last.track_id });
    return 'continue';
  };
}

export async function playlistBatch(
  pool: Pool,
  storage: VideoStorage,
  s: Submission,
  progress: Playlists,
  mayWrite: () => Promise<boolean>,
): Promise<CommitBatch | null> {
  const { verified, next } = progress;
  const track = verified.tracks[next];
  let name: string, content: string;
  if (track) {
    const timing = await read(
      pool,
      Date.now() + 5000,
      async (db) => (await query<{ duration: number | null }>(db)(durations, { id: s.id, track: track.id })).rows,
    );
    if (timing.some((row) => row.duration === null)) throw new VideoVerificationError('Incomplete video timings');
    name = 't' + track.id + '.m3u8';
    content = videoMediaPlaylist(
      verified,
      track.id,
      timing.map((row) => row.duration!),
    );
  } else {
    name = 'master.m3u8';
    content = videoMasterPlaylist(verified);
  }
  const data = new TextEncoder().encode(content);
  // A slow timing read may have outlived its lease. Admit a fresh, bounded writer
  // immediately before I/O, then fence the database commit again after the PUT.
  if (!(await mayWrite())) return null;
  const result = await storage.put(videoKey(s.id, name), data, { mediaType: 'application/vnd.apple.mpegurl' });
  const sha256 = createHash('sha256').update(data).digest('hex');
  if (result.sha256 !== sha256 || result.byteCount !== data.length) throw new VideoObjectConflict();
  const hash = hashRecord(progress.hash, [name, result.byteCount, sha256]);
  return async (db, at) => {
    await query(db)(savePlaylist, { id: s.id, name, etag: result.etag, size: result.byteCount, sha256 });
    if (track) {
      await scheduleVideo(db, s, 'playlists', at, { verified, hash, next: next + 1 });
      return 'continue';
    }
    const plan = {
      ...s.plan!,
      durationMs: verified.durationMs,
      tracks: s.plan!.tracks.map((t) => {
        const measured = verified.tracks.find((item) => item.id === t.id);
        return measured?.width && measured.height ? { ...t, width: measured.width, height: measured.height } : t;
      }),
    };
    const digest = hashRecord(hash, [verified.durationMs, verified.target]);
    const expires = s.draft.galleryStorage ? new Date(Date.parse(at) + 7 * DAY).toISOString() : null;
    const readyPackage = await query(db)(ready, {
      id: s.id,
      route: s.route,
      at,
      digest,
      expires,
      plan: jsonObjectParameter(plan),
    });
    if (!readyPackage.rowCount) throw new VideoObjectConflict();
    if (expires) {
      await scheduleVideo(db, s, 'expire', expires);
      return 'continue';
    }
    return 'done';
  };
}
