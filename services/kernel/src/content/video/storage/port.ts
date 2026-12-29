import { createHash } from 'node:crypto';
import { VIDEO_MAX_PART_BYTES, VIDEO_MAX_PARTS, VIDEO_MAX_TRACKS } from '@rezics/definitions/video';
import { MediaStorageError } from '../../r2-transport.ts';

export type VideoObject = { key: string; byteCount: number; etag: string; sha256: string | null };
export type VideoRead = { offset: number; length: number; etag: string };
export type VideoPage = { objects: VideoObject[]; cursor: string | null };

export interface VideoStorage {
  head(key: string): Promise<VideoObject | null>;
  read(key: string, options: VideoRead): Promise<Uint8Array>;
  put(key: string, bytes: Uint8Array, options: { mediaType: string }): Promise<VideoObject>;
  list(prefix: string, cursor?: string | null, limit?: number): Promise<VideoPage>;
  purge(prefix: string, cursor?: string | null, limit?: number): Promise<{ deleted: number; cursor: string | null }>;
}

export class VideoObjectConflict extends Error {
  constructor() {
    super('The stored video object does not match the frozen inventory');
    this.name = 'VideoObjectConflict';
  }
}

const revision = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const resource = /^t([1-9]\d?)(?:\.m3u8|-(0|[1-9]\d{0,4})\.(m4s|bin|jpg|vtt))$/;

export function videoPrefix(packageRevisionId: string): string {
  if (!revision.test(packageRevisionId)) throw new RangeError('Invalid video package revision');
  return 'v/' + packageRevisionId + '/';
}

export function videoKey(packageRevisionId: string, name: string): string {
  const match = resource.exec(name);
  if (
    name !== 'master.m3u8' &&
    (!match ||
      Number(match[1]) > VIDEO_MAX_TRACKS ||
      Number(match[2] ?? 0) > VIDEO_MAX_PARTS ||
      (match[2] === '0' && match[3] !== 'm4s'))
  )
    throw new RangeError('Invalid video object name');
  return videoPrefix(packageRevisionId) + name;
}

export function parseVideoKey(key: string) {
  const [, id = '', name = ''] = key.split('/');
  if (videoKey(id, name) !== key) throw new RangeError('Invalid video object key');
  return { id, name };
}

export function checkedPage(prefix: string, cursor: string | null, limit: number) {
  const id = prefix.split('/')[1] ?? '';
  if (videoPrefix(id) !== prefix || !Number.isInteger(limit) || limit < 1 || limit > 256)
    throw new RangeError('Invalid video page');
  if (cursor === null) return { id, continuation: undefined };
  const continuation = cursor.slice(prefix.length);
  if (!cursor.startsWith(prefix) || !continuation || continuation.length > 4096)
    throw new RangeError('Invalid video cursor');
  return { id, continuation };
}

export function validLength(value: number) {
  return Number.isSafeInteger(value) && value > 0 && value <= VIDEO_MAX_PART_BYTES;
}

export function checkedRead(key: string, { offset, length, etag }: VideoRead) {
  parseVideoKey(key);
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !validLength(length) ||
    !validLength(offset + length) ||
    !/^[\w.-]{1,128}$/.test(etag)
  )
    throw new RangeError('Invalid video byte range or validator');
}

export function manifest(key: string, bytes: Uint8Array, mediaType: string) {
  const { name } = parseVideoKey(key);
  if (!name.endsWith('.m3u8') || mediaType !== 'application/vnd.apple.mpegurl' || !validLength(bytes.byteLength))
    throw new RangeError('Expected a bounded video playlist');
  const body = new Uint8Array(bytes);
  return { body, sha256: createHash('sha256').update(body).digest('hex') };
}

/** Resolve a lost server PUT response only against the already committed, immutable version. */
export async function reconcilePlaylist(storage: VideoStorage, key: string, byteCount: number, sha256: string) {
  const existing = await storage.head(key);
  if (!existing) throw new MediaStorageError();
  if (existing.byteCount !== byteCount) throw new VideoObjectConflict();
  const digest =
    existing.sha256 ??
    createHash('sha256')
      .update(await storage.read(key, { offset: 0, length: byteCount, etag: existing.etag }))
      .digest('hex');
  if (digest !== sha256) throw new VideoObjectConflict();
  return { ...existing, sha256 };
}
