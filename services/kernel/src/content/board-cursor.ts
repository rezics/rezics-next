import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { ReplyStatus } from './discussion-activity-schema.ts';
import type { ReplyResume } from './discussion-activity.ts';
import {
  isBoardCursorKey,
  isBoardPinRevision,
  isBoardRankCursorKey,
  isUtcTimestamp,
  normalizeBoardQuery,
} from './core/index.ts';

export type BoardCursorSort = 'newest' | 'oldest' | 'active' | 'recent' | 'hot';
export type BoardCursorViewer = { kind: 'account'; accountId: string } | { kind: 'anonymous' };

export type BoardCursorBinding = {
  boardId: string;
  query: string;
  sort: BoardCursorSort;
  questionsOnly?: 'yes';
  replyStatus?: ReplyStatus;
  answerRevision?: number;
  reader?: string;
  /** Decimal board-home pin-set counter, read with the candidate range. */
  pinRevision: string;
  /** The caller supplies an authenticated account identity or an anonymous actor. */
  viewer: BoardCursorViewer;
};

export type BoardCursorKey = { publishedAt: string; threadId: string; replyAfter?: ReplyResume };
export type BoardRankCursorKey = { rank: number; threadId: string; replyAfter?: ReplyResume };

export type BoardCursorResult =
  | { ok: true; epoch: number; after: BoardCursorKey }
  | { ok: false; reason: 'expired' | 'invalid' | 'stale' };
export type BoardRankCursorResult =
  | { ok: true; epoch: number; after: BoardRankCursorKey }
  | { ok: false; reason: 'expired' | 'invalid' | 'stale' };

const OPERATION = 'board.threads.list';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export { normalizeBoardQuery };

function coreBinding(binding: BoardCursorBinding): CursorBinding {
  if (binding === null || typeof binding !== 'object' || Array.isArray(binding))
    throw new TypeError('Invalid board cursor binding');
  if (typeof binding.boardId !== 'string') throw new TypeError('Invalid board id');
  if (!isBoardPinRevision(binding.pinRevision)) throw new TypeError('Invalid board pin revision');
  if (typeof binding.query !== 'string') throw new TypeError('Invalid board query');
  if (!['newest', 'oldest', 'active', 'hot'].includes(binding.sort)) throw new TypeError('Invalid board sort');

  let viewer: string | null;
  if (binding.viewer !== null && typeof binding.viewer === 'object' && !Array.isArray(binding.viewer)) {
    if (binding.viewer.kind === 'anonymous') viewer = null;
    else if (binding.viewer.kind === 'account' && typeof binding.viewer.accountId === 'string')
      viewer = binding.viewer.accountId;
    else throw new TypeError('Invalid board cursor viewer');
  } else throw new TypeError('Invalid board cursor viewer');

  return {
    operation: OPERATION,
    parameters: {
      boardId: binding.boardId,
      query: normalizeBoardQuery(binding.query),
      sort: binding.sort,
      ...(binding.questionsOnly === undefined ? {} : { questionsOnly: binding.questionsOnly }),
      ...(binding.replyStatus === undefined ? {} : { replyStatus: binding.replyStatus }),
      viewer,
      ...(binding.answerRevision === undefined ? {} : { answerRevision: binding.answerRevision }),
      ...(binding.reader === undefined ? {} : { reader: binding.reader }),
      representation: 'published-cohort-v3',
      pinRevision: binding.pinRevision,
    },
  };
}

// The shared cursor MAC authenticates every operand. Encrypt the exact scanned
// boundary as well: a sparse page may end on an undisclosed thread or pin.
// Domain-separated keys keep this board representation independent of other lists.
function cipherKey(ring: KeyRing, kid: number): Buffer {
  const key = ring.keys.get(kid);
  if (!key || key.byteLength < 32) throw new TypeError('Invalid board cursor key');
  return createHmac('sha256', key).update('content.board.cursor.encryption.v2').digest();
}

function encodePosition(
  ring: KeyRing,
  binding: BoardCursorBinding,
  epoch: number,
  after: readonly string[],
  now: number,
): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cipherKey(ring, ring.current), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(after), 'utf8'), cipher.final()]);
  const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  return encodeCursor(ring, coreBinding(binding), { epoch, after: [ring.current, payload] }, now);
}

function decodePosition(
  ring: KeyRing,
  binding: BoardCursorBinding,
  token: string,
  expectedEpoch: number,
  now: number,
): { ok: true; epoch: number; after: unknown[] } | { ok: false; reason: 'invalid' | 'expired' | 'stale' } {
  const decoded = decodeCursor(ring, coreBinding(binding), token, now);
  if (!decoded.ok) return decoded;
  if (decoded.epoch !== expectedEpoch) return { ok: false, reason: 'stale' };
  if (decoded.after.length !== 2) return { ok: false, reason: 'invalid' };
  const [kid, payload] = decoded.after;
  if (typeof kid !== 'number' || !Number.isInteger(kid) || typeof payload !== 'string')
    return { ok: false, reason: 'invalid' };
  const bytes = Buffer.from(payload, 'base64url');
  if (bytes.length < 29 || bytes.toString('base64url') !== payload) return { ok: false, reason: 'invalid' };
  const cipher = createDecipheriv('aes-256-gcm', cipherKey(ring, kid), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  const after: unknown = JSON.parse(
    Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'),
  );
  if (!Array.isArray(after)) return { ok: false, reason: 'invalid' };
  return { ok: true, epoch: decoded.epoch, after };
}

// Store the partial proof inside the same protected position as the board key.
function replyPosition(after: unknown[]): { replyAfter?: ReplyResume } {
  if (after.length === 2) return {};
  const [, threadId, at, postId, source] = after;
  if (
    after.length !== 5 ||
    typeof threadId !== 'string' ||
    !isUtcTimestamp(at) ||
    typeof postId !== 'string' ||
    !UUID.test(postId) ||
    typeof source !== 'string' ||
    !/^[1-9]\d{0,15}\.\d{1,20}$/.test(source)
  )
    throw new TypeError('Invalid board reply position');
  return { replyAfter: { threadId, at, postId, source } };
}

function replySuffix(key: BoardCursorKey | BoardRankCursorKey) {
  const reply = key.replyAfter;
  if (reply && reply.threadId !== key.threadId) throw new TypeError('Invalid board reply position');
  return reply ? [reply.at, reply.postId, reply.source] : [];
}

/** Encode the last scanned row using the shared signed cursor format and lifetime. */
export function encodeBoardCursor(
  ring: KeyRing,
  binding: BoardCursorBinding,
  epoch: number,
  after: BoardCursorKey,
  now: number,
): string {
  if (binding.sort !== 'newest' && binding.sort !== 'oldest') throw new TypeError('Invalid board sort');
  if (!isBoardCursorKey(after)) throw new TypeError('Invalid board cursor key');
  return encodePosition(ring, binding, epoch, [after.publishedAt, after.threadId, ...replySuffix(after)], now);
}

/** Decode for the caller's current epoch; malformed tokens and bindings return a typed failure. */
export function decodeBoardCursor(
  ring: KeyRing,
  binding: BoardCursorBinding,
  token: string,
  expectedEpoch: number,
  now: number,
): BoardCursorResult {
  try {
    if (binding.sort !== 'newest' && binding.sort !== 'oldest') return { ok: false, reason: 'invalid' };
    if (!Number.isSafeInteger(expectedEpoch) || expectedEpoch < 1) return { ok: false, reason: 'invalid' };
    const decoded = decodePosition(ring, binding, token, expectedEpoch, now);
    if (!decoded.ok) return decoded;
    if (!isUtcTimestamp(decoded.after[0]) || typeof decoded.after[1] !== 'string' || !UUID.test(decoded.after[1]))
      return { ok: false, reason: 'invalid' };
    return {
      ok: true,
      epoch: decoded.epoch,
      after: { publishedAt: decoded.after[0], threadId: decoded.after[1], ...replyPosition(decoded.after) },
    };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

/** Encode a rank position using a cursor binding that includes active or hot sort. */
export function encodeBoardRankCursor(
  ring: KeyRing,
  binding: BoardCursorBinding,
  epoch: number,
  after: BoardRankCursorKey,
  now: number,
): string {
  if (binding.sort !== 'active' && binding.sort !== 'hot') throw new TypeError('Invalid ranked board sort');
  if (!isBoardRankCursorKey(after)) throw new TypeError('Invalid board rank cursor key');
  return encodePosition(ring, binding, epoch, [String(after.rank), after.threadId, ...replySuffix(after)], now);
}

/** Decode a rank position only for its bound sort, board, query, viewer and epoch. */
export function decodeBoardRankCursor(
  ring: KeyRing,
  binding: BoardCursorBinding,
  token: string,
  expectedEpoch: number,
  now: number,
): BoardRankCursorResult {
  try {
    if (binding.sort !== 'active' && binding.sort !== 'hot') return { ok: false, reason: 'invalid' };
    if (!Number.isSafeInteger(expectedEpoch) || expectedEpoch < 1) return { ok: false, reason: 'invalid' };
    const decoded = decodePosition(ring, binding, token, expectedEpoch, now);
    if (!decoded.ok) return decoded;
    const rank = typeof decoded.after[0] === 'string' ? Number(decoded.after[0]) : Number.NaN;
    const threadId = decoded.after[1];
    if (!Number.isFinite(rank) || rank < 0 || typeof threadId !== 'string' || !UUID.test(threadId))
      return { ok: false, reason: 'invalid' };
    return { ok: true, epoch: decoded.epoch, after: { rank, threadId, ...replyPosition(decoded.after) } };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}
