import { Value } from 'typebox/value';
import { ZonePagePositionSchema } from './page-position.ts';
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
import type { ZoneUnionPosition } from './union.ts';
import read from './page-work-read.sql';
import save from './page-work-save.sql';
import remove from './page-work-delete.sql';

export type ZonePagePosition = { reads: Record<string, ZoneUnionPosition> };
type Coordinate = { generation: string; revision: string };
type DeliveredReads = Record<string, Pick<ZoneUnionPosition, 'basis' | 'rows' | 'exhausted'>>;
type Transition = { origin?: Coordinate } & (
  | { kind: 'preparing'; next: string }
  | { kind: 'page'; next: string | null; reads: DeliveredReads }
);
type RetainedPosition = ZonePagePosition & { predecessor?: Coordinate; transition?: Transition };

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
  replay?: boolean;
};

function storedPosition(value: unknown): RetainedPosition {
  return Value.Decode(ZonePagePositionSchema, value);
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
  const matched =
    decoded?.ok &&
    decoded.epoch === 1 &&
    decoded.after.length === 3 &&
    decoded.after[0] === input.basis &&
    retained?.request === request &&
    retained.basis === input.basis;
  const stored = matched ? storedPosition(retained!.position) : undefined;
  const matches = (coordinate: Coordinate | undefined) =>
    Boolean(
      coordinate && matched && decoded.after[1] === coordinate.generation && decoded.after[2] === coordinate.revision,
    );
  const current = matches(retained ?? undefined);
  const predecessor = matches(stored?.predecessor);
  const transition = stored?.transition;
  const replay = input.replay && (predecessor || matches(transition?.origin)) ? transition : undefined;
  const usable = current || (!input.replay && predecessor);
  if (input.cursor && input.unusable === 'stale' && decoded?.ok && !usable) zoneCursorFailure('stale');
  const generation = usable ? retained!.generation : randomUUID();
  const position: ZonePagePosition = usable || replay?.kind === 'preparing' ? { reads: stored!.reads } : { reads: {} };
  const revision = retained?.revision ?? '0';
  const coordinate = usable ? { generation, revision } : undefined;
  // Web can follow preparation internally while the visit keeps the cursor that opened this window.
  const origin = (transition?.kind === 'preparing' ? transition.origin : undefined) ?? coordinate;
  const originField = origin ? { origin } : {};

  async function savePosition(next: RetainedPosition) {
    input.work.select('control', 'id', 1);
    const [saved] = await input.work.bounded({ statements: 1, nativePoints: 2, nativeRows: 3, bytes: 1049600 }, () =>
      save.run(deps.pool, {
        ...key,
        request,
        basis: input.basis,
        generation,
        expected: revision,
        expected_generation: retained?.generation ?? generation,
        position: jsonParameter(next),
      }),
    );
    if (!saved) return zoneUnavailable();
  }

  function successor() {
    // The CAS either writes exactly this revision or fails without publishing the token.
    return encodeListCursor(
      deps.tokens,
      binding,
      { epoch: 1, after: [input.basis, generation, (BigInt(revision) + 1n).toString()] },
      deps.clock(),
      { profile },
    );
  }

  return {
    position,
    usable,
    replay,
    async progress(next: ZonePagePosition) {
      if (zoneDigest(next.reads) === zoneDigest(position.reads)) return zoneUnavailable();
      const token = await successor();
      await savePosition({
        reads: next.reads,
        ...(coordinate ? { predecessor: coordinate } : {}),
        ...(input.replay ? { transition: { kind: 'preparing', ...originField, next: token } } : {}),
      });
      return token;
    },
    async complete(following: ZonePagePosition | null, delivered: DeliveredReads) {
      if (!following && !usable) return null;
      const token = following ? await successor() : null;
      await savePosition({
        reads: following?.reads ?? {},
        ...(coordinate ? { predecessor: coordinate } : {}),
        ...(coordinate ? { transition: { kind: 'page', ...originField, next: token, reads: delivered } } : {}),
      });
      return token;
    },
    async finish() {
      input.work.select('control', 'id', 1);
      if (usable)
        await input.work.bounded({ statements: 1, nativePoints: 1, nativeRows: 1 }, () =>
          remove.run(deps.pool, { ...key, generation, revision: retained!.revision }),
        );
    },
  };
}
