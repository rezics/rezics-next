import { AuthenticationError } from '../access/contract/authentication.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { accessCheck, actorOf } from './access-port.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import {
  preparePublicationSignalInspection,
  requirePublicationSignalBoard,
  retainPublicationSignalTarget,
} from './publication-frequency-disclosure.ts';
import {
  publicationFrequencySignal,
  type PublicationFrequencyRow,
  type PublicationFrequencySignal,
} from './publication-frequency.ts';
import type { ContentReadDependencies } from './reads.ts';

export const PUBLICATION_FREQUENCY_PAGE_SIZE = 10;
export type PublicationFrequencyState = 'pending' | 'reviewed';
const missing = () => new ProblemError('not_found');

export async function listPublicationFrequencySignals(
  dependencies: ContentReadDependencies,
  boardId: string,
  placeId: string,
  context: { actor: Actor; deadline: number; request: Request },
  cursor?: string,
  state: PublicationFrequencyState = 'pending',
) {
  const { actor, deadline, request } = context;
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(boardId);
  if (route === null) throw missing();
  const resource = { route, id: placeId };
  const accessContext = { pool: dependencies.pool, deadline };
  await requirePublicationSignalBoard(dependencies, boardId, context);
  const checkInitial = await preparePublicationSignalInspection(dependencies, actor, resource, boardId, accessContext);
  const initial = await moderationReadSnapshot(dependencies.pool, route, deadline, (client) => checkInitial(client));
  if (!initial.value) throw missing();

  const { tokens, clock } = dependencies;
  const binding: CursorBinding = {
    operation: 'content.publication-frequency-signals.v1',
    parameters: {
      boardId,
      state,
      actor: actor.accountId,
      client: actor.clientId,
      requestedBy: actor.requestedBy,
      authnEpoch: actor.authnEpoch,
      scopes: JSON.stringify([...new Set(actor.scopes)].sort()),
      pageSize: PUBLICATION_FREQUENCY_PAGE_SIZE,
    },
  };
  let after = { at: 'infinity', id: 'ffffffff-ffff-ffff-ffff-ffffffffffff' };
  if (cursor !== undefined) {
    const decoded = decodeCursor(tokens, binding, cursor, clock().getTime());
    if (
      !decoded.ok ||
      decoded.epoch !== initial.anchor.epoch ||
      decoded.after.length !== 2 ||
      typeof decoded.after[0] !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(decoded.after[0]) ||
      !Number.isFinite(Date.parse(decoded.after[0])) ||
      typeof decoded.after[1] !== 'string' ||
      routeOf(decoded.after[1]) === null
    )
      throw new ProblemError('invalid_cursor');
    after = { at: decoded.after[0], id: decoded.after[1] };
  }

  const { value: raw, anchor } = await moderationReadSnapshot(dependencies.pool, route, deadline, async (client) => {
    const { rows } = await client.query<PublicationFrequencyRow>(
      `SELECT signal_id,post_id,thread_id,revision_id,assessment,
         to_char(detected_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS detected_at,
         to_char(reviewed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS reviewed_at
       FROM content.publication_frequency_signal s
       WHERE route=$1 AND board_id=$2 AND (reviewed_at IS NOT NULL)=$3
         AND (detected_at,signal_id)<($4::timestamptz,$5::uuid)
         AND detected_at>transaction_timestamp()-interval '7 days' AND expires_at>transaction_timestamp()
       ORDER BY s.detected_at DESC,s.signal_id DESC LIMIT $6`,
      [route, boardId, state === 'reviewed', after.at, after.id, PUBLICATION_FREQUENCY_PAGE_SIZE + 1],
    );
    return rows;
  });
  if (anchor.epoch !== initial.anchor.epoch) throw missing();
  const candidates = raw.slice(0, PUBLICATION_FREQUENCY_PAGE_SIZE);
  const items: (Omit<PublicationFrequencySignal, 'boardId'> & { placeId: string })[] = [];
  const finish: (() => Promise<PublicationFrequencySignal | null>)[] = [];
  for (const row of candidates) {
    const current = await retainPublicationSignalTarget(dependencies, boardId, row, context);
    if (current) finish.push(async () => ((await current()) ? publicationFrequencySignal(boardId, row) : null));
  }

  // Repeat requester identity, ordinary Board disclosure and the moderation grant near the response.
  let currentActor: Actor;
  try {
    currentActor = await actorOf(dependencies.access, request, { pool: dependencies.pool, deadline });
  } catch (error) {
    if (error instanceof AuthenticationError || (error instanceof ProblemError && error.code === 'account_suspended'))
      throw missing();
    throw error;
  }
  if (JSON.stringify(currentActor) !== JSON.stringify(actor)) throw missing();
  for (const recheck of finish) {
    const item = await recheck();
    if (item) {
      const { boardId: _policy, ...signal } = item;
      items.push({ ...signal, placeId });
    }
  }
  await requirePublicationSignalBoard(dependencies, boardId, context);
  const checkFinal = await preparePublicationSignalInspection(dependencies, actor, resource, boardId, accessContext);
  const markReviewed = await accessCheck(dependencies.access, actor, 'moderation:takedown', resource, accessContext);
  const final = await moderationReadSnapshot(dependencies.pool, route, deadline, async (client) =>
    (await checkFinal(client)) ? { markReviewed: await markReviewed(client) } : null,
  );
  if (final.value === null || final.anchor.epoch !== anchor.epoch) throw missing();

  const last = candidates.at(-1);
  return {
    value: {
      state,
      items,
      viewer: { markReviewed: final.value.markReviewed ? ('permitted' as const) : ('denied' as const) },
      nextCursor:
        raw.length > PUBLICATION_FREQUENCY_PAGE_SIZE && last
          ? encodeCursor(
              tokens,
              binding,
              { epoch: final.anchor.epoch, after: [last.detected_at, last.signal_id] },
              clock().getTime(),
            )
          : null,
    },
    anchor: final.anchor,
  };
}
