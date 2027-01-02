import { createHash } from 'node:crypto';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { ProblemError } from '../http/problem-error.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  FEED_CURSOR_BYTES,
  FEED_PAGE_LIMIT,
  FEED_RECENT_PRIVATE_LIMIT,
  isContentUuid,
  type FeedPosition,
  type FeedSelection,
} from './contract/index.ts';
export const fingerprint = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function feedBinding(
  actor: Actor,
  stream: string,
  limit: number,
  languages: readonly string[],
  kind?: string,
  selection: FeedSelection = {},
): ListCursorBinding {
  return {
    route: 'GET /v1/feedItems/v1',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: {
      stream,
      limit,
      languages: languages.join(','),
      authority: fingerprint(actor),
      ...(kind === undefined ? {} : { kind }),
      ...(stream === 'home' && { subjectIntroductions: 'global-about-v1' }),
      ...selection,
    },
  };
}

// A fixed-size exact UUID and owner tag keep 64 keys small even when the
// request also carries a full set of UTF-8 focus phrases.
const privateOwners = ['semantic', 'content', 'commerce'] as const;
function packObject(object: string) {
  const [owner, id] = object.split(':');
  const tag = privateOwners.findIndex((name) => name === owner);
  if (tag < 0 || !isContentUuid(id)) throw new ProblemError('dependency_unavailable');
  return tag + Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url');
}

function unpackObject(key: string) {
  if (typeof key !== 'string' || !/^[012][A-Za-z0-9_-]{22}$/.test(key)) throw new Error();
  const owner = privateOwners[Number(key[0])];
  const id = Buffer.from(key.slice(1), 'base64url').toString('hex');
  return owner + ':' + [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join('-');
}

/** Each bounded part uses the existing encrypted, authenticated native envelope. The digest and
 * part/count bindings prevent splicing. Retain only owner positions and bounded object keys, never hydrated data. */
export async function encodeFeedCursor(
  tokens: KeyRing,
  binding: ListCursorBinding,
  position: FeedPosition,
  now: Date,
): Promise<string> {
  const wire = position.recentPrivate
    ? { ...position, recentPrivate: position.recentPrivate.map(packObject) }
    : position;
  const json = JSON.stringify(wire);
  const digest = fingerprint(wire);
  const bytes = Buffer.from(json).toString('base64url');
  const parts: string[] = bytes.match(/.{1,1800}/g) ?? [];
  if (parts.length > 12) throw new ProblemError('dependency_unavailable');
  const encoded = await Promise.all(
    parts.map((part: string, index: number) =>
      encodeListCursor(
        tokens,
        { ...binding, query: { ...binding.query, digest, index, count: parts.length } },
        { epoch: 1, after: [part] },
        now,
        { profile: 'search' },
      ),
    ),
  );
  const result = [digest, ...encoded].join('.');
  if (result.length > FEED_CURSOR_BYTES) throw new ProblemError('dependency_unavailable');
  return result;
}

export async function decodeFeedCursor(
  tokens: KeyRing,
  binding: ListCursorBinding,
  cursor: string,
  now: Date,
): Promise<FeedPosition> {
  if (cursor.length > FEED_CURSOR_BYTES) throw new ProblemError('invalid_cursor');
  const [digest, ...parts] = cursor.split('.');
  if (!digest || !/^[0-9a-f]{64}$/.test(digest) || parts.length < 1 || parts.length > 12)
    throw new ProblemError('invalid_cursor');
  const chunks = await Promise.all(
    parts.map(async (part, index) => {
      const decoded = await decodeListCursor(
        tokens,
        { ...binding, query: { ...binding.query, digest, index, count: parts.length } },
        part,
        now,
        { profile: 'search' },
      );
      if (!decoded.ok) throw new ProblemError(decoded.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
      if (decoded.epoch !== 1 || decoded.after.length !== 1 || typeof decoded.after[0] !== 'string')
        throw new ProblemError('invalid_cursor');
      return decoded.after[0];
    }),
  );
  try {
    const value: FeedPosition = JSON.parse(Buffer.from(chunks.join(''), 'base64url').toString('utf8'));
    if (
      fingerprint(value) !== digest ||
      !Number.isFinite(Date.parse(value.boundary)) ||
      !Number.isInteger(value.turn) ||
      value.turn < 0 ||
      value.turn > 2 ||
      !['discovery', 'following', 'continue'].every((key) => {
        const entry = value[key as 'discovery'];
        return entry === null || entry === false || typeof entry === 'string';
      }) ||
      (value.resume !== null &&
        (typeof value.resume?.fingerprint !== 'string' || typeof value.resume.after !== 'string')) ||
      (value.followingEvent !== undefined &&
        (typeof value.following !== 'string' ||
          typeof value.followingEvent !== 'string' ||
          !/^\d{1,4}\.\d{1,10}\.\d{1,19}\.\d{1,3}$/.test(value.followingEvent))) ||
      (value.recentPrivate !== undefined &&
        (!Array.isArray(value.recentPrivate) || value.recentPrivate.length > FEED_RECENT_PRIVATE_LIMIT)) ||
      (value.ratingQuestionRevision !== undefined &&
        (!Number.isSafeInteger(value.ratingQuestionRevision) || value.ratingQuestionRevision < 1)) ||
      (value.ratingQuestionAfter !== undefined &&
        (value.ratingQuestionRevision === undefined ||
          !binding.query.ratingQuestionId ||
          !value.ratingQuestionAfter ||
          typeof value.ratingQuestionAfter !== 'object' ||
          Array.isArray(value.ratingQuestionAfter) ||
          // Explore can admit two Discovery windows and four Following items.
          Object.keys(value.ratingQuestionAfter).length > FEED_PAGE_LIMIT * 2 + 4 ||
          Object.entries(value.ratingQuestionAfter).some(
            ([id, thread]) => routeOf(id) === null || routeOf(thread) === null,
          )))
    )
      throw new Error();
    return value.recentPrivate ? { ...value, recentPrivate: value.recentPrivate.map(unpackObject) } : value;
  } catch {
    throw new ProblemError('invalid_cursor');
  }
}
