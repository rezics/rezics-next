import { Value } from 'typebox/value';
import { ZonePagePositionSchema, type ZoneReviewWindow } from './page-position.ts';
import { jsonParameter } from '../database/json.ts';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import {
  decodeListCursor,
  encodeListCursor,
  type ListCursorBinding,
  type ListCursorProfile,
} from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { zoneCursorFailure, zoneDigest, zoneUnavailable, type ZoneWork } from './membership.ts';
import type { ZoneReplayPosition, ZoneUnionPosition } from './union.ts';
import read from './page-work-read.sql';
import save from './page-work-save.sql';
import remove from './page-work-delete.sql';

export type ZonePagePosition = { reads: Record<string, ZoneUnionPosition & { reviews?: ZoneReviewWindow }> };
type Locator = { generation: string; revision: string };
type RetainedWindow = {
  locator: Locator;
  key: string;
  position: ZoneReplayPosition;
  next: string | null;
};
type StoredPosition = ZonePagePosition & { predecessor?: Locator; anchor?: Locator; replay?: RetainedWindow };

export type ZonePageWorkInput = {
  id: string;
  actor: Actor;
  body: unknown;
  basis: string;
  cursor?: string;
  route?: string;
  work: ZoneWork;
  profile?: ListCursorProfile;
  query?: ListCursorBinding['query'];
  unusable?: 'restart' | 'stale';
  retainCompleted?: boolean;
};

function storedPosition(value: unknown): StoredPosition {
  return Value.Decode(ZonePagePositionSchema(), value);
}

/** Thirty-two keyed slots per Zone/viewer bound retained work independently of traversal length.
 * Replacing a slot simply restarts an evicted encrypted cursor under current authorization.
 * The Accounts codec alone supplies token lifetime; there is no Zone token/TTL/permission cache.
 */
export async function zonePageWork(deps: { pool: Pool; tokens: KeyRing; clock: () => Date }, input: ZonePageWorkInput) {
  const profile = input.profile ?? 'search';
  const request = zoneDigest(input.body);
  const key = {
    route: routeOf(input.id)!,
    zone_id: input.id,
    viewer: zoneDigest(input.actor.kind === 'account' ? input.actor.accountId : 'anonymous'),
    slot: Number.parseInt(request.slice(0, 2), 16) % 32,
  };
  const binding: ListCursorBinding = {
    route: input.route ?? 'POST /v1/zones/:id:readPage',
    viewer: input.actor.kind === 'account' ? input.actor.accountId : null,
    query: input.query ?? { zone: input.id, body: request },
  };
  const decoded = input.cursor
    ? await decodeListCursor(deps.tokens, binding, input.cursor, deps.clock(), { profile })
    : null;
  if (input.cursor && input.unusable === 'stale') {
    if (!decoded?.ok) zoneCursorFailure(decoded?.reason === 'expired' ? 'expired' : 'invalid');
  }
  input.work.select('control', 'id', 1);
  // Exact PK reads/writes; nativeRows charges plan bounds, including conflict/Zone-head points.
  const retained = await input.work.bounded({ statements: 1, nativePoints: 1, nativeRows: 1, bytes: 1049600 }, () =>
    read.run(deps.pool, key),
  );
  const bound =
    decoded?.ok &&
    decoded.epoch === 1 &&
    decoded.after.length === 3 &&
    decoded.after[0] === input.basis &&
    retained?.request === request &&
    retained.basis === input.basis;
  const stored = retained ? storedPosition(retained.position) : undefined;
  const matches = (locator?: Locator) =>
    bound && locator && decoded.after[1] === locator.generation && decoded.after[2] === locator.revision;
  const current = matches(retained ?? undefined);
  const predecessor = matches(stored?.predecessor);
  const replay =
    input.retainCompleted && stored?.replay && (matches(stored.replay.locator) || predecessor)
      ? stored.replay
      : undefined;
  const usable = Boolean(current || predecessor || replay || (input.retainCompleted && matches(stored?.anchor)));
  if (input.cursor && input.unusable === 'stale' && decoded?.ok && !usable) zoneCursorFailure('stale');
  const generation = usable ? retained!.generation : randomUUID();
  const position: ZonePagePosition = usable ? { reads: stored!.reads } : { reads: {} };
  const revision = retained?.revision;
  const anchor =
    input.retainCompleted && usable && bound
      ? (stored?.anchor ?? { generation: String(decoded.after[1]), revision: String(decoded.after[2]) })
      : undefined;
  const previous = usable && retained ? { generation: retained.generation, revision: retained.revision } : undefined;
  const nextRevision = String(BigInt(revision ?? '0') + 1n);
  const token = () =>
    encodeListCursor(deps.tokens, binding, { epoch: 1, after: [input.basis, generation, nextRevision] }, deps.clock(), {
      profile,
    });

  async function store(next: StoredPosition) {
    input.work.select('control', 'id', 1);
    const [saved] = await input.work.bounded({ statements: 1, nativePoints: 2, nativeRows: 3, bytes: 1049600 }, () =>
      save.run(deps.pool, {
        ...key,
        request,
        basis: input.basis,
        generation,
        expected: revision ?? '0',
        position: jsonParameter(next),
      }),
    );
    if (saved?.revision !== nextRevision) return zoneUnavailable();
  }

  async function progress(next: ZonePagePosition) {
    if (zoneDigest(next.reads) === zoneDigest(position.reads)) return zoneUnavailable();
    await store({ reads: next.reads, ...(previous ? { predecessor: previous } : {}), ...(anchor ? { anchor } : {}) });
    return token();
  }

  async function finish() {
    if (!previous) return;
    input.work.select('control', 'id', 1);
    await input.work.bounded({ statements: 1, nativePoints: 1, nativeRows: 1 }, () =>
      remove.run(deps.pool, { ...key, ...previous }),
    );
  }

  return {
    position,
    usable,
    replay,
    progress,
    finish,
    async complete(key: string, read: ZoneReplayPosition, following?: ZonePagePosition, completed?: ZonePagePosition) {
      if (replay) return replay.next;
      if (!anchor) {
        if (following) return progress(following);
        await finish();
        return null;
      }
      const next = following ? await token() : null;
      const { basis, rows, exhausted, editionAfter } = read;
      await store({
        // Reopening the terminal window still needs the companion reads' locators for fresh disclosure.
        reads:
          following?.reads ?? Object.fromEntries(Object.entries(completed?.reads ?? {}).filter(([id]) => id !== key)),
        ...(previous ? { predecessor: previous } : {}),
        replay: {
          locator: anchor,
          key,
          position: {
            basis,
            rows: rows.map(({ id, source }) => ({ id, source })),
            exhausted,
            ...(editionAfter ? { editionAfter } : {}),
          },
          next,
        },
      });
      return next;
    },
  };
}
