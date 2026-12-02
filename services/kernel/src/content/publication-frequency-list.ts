import { AuthenticationError } from '../access/contract/authentication.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { accessCheck, actorOf } from './access-port.ts';
import { reportBoardPlacement } from './board-report-candidates.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import {
  publicationFrequencySignal,
  type PublicationFrequencyRow,
  type PublicationFrequencySignal,
} from './publication-frequency.ts';
import {
  ContentNotFoundError,
  readBoard,
  readPostMetadata,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';

export const PUBLICATION_FREQUENCY_PAGE_SIZE = 10;
const missing = () => new ProblemError('not_found');

export async function listPublicationFrequencySignals(
  dependencies: ContentReadDependencies,
  boardId: string,
  context: { actor: Actor; deadline: number; request: Request },
  cursor?: string,
) {
  const { actor, deadline, request } = context;
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(boardId);
  if (route === null) throw missing();
  const board = async () => {
    const value = (await readBoard(dependencies, boardId, context)).value;
    if (!value || value.visibility === 'taken_down' || value.availability !== 'available') throw missing();
  };
  const prepare = () =>
    accessCheck(
      dependencies.access,
      actor,
      'moderation:read_reports',
      { route, id: boardId },
      {
        pool: dependencies.pool,
        deadline,
      },
    );
  await board();
  const checkBoard = async (check: Awaited<ReturnType<typeof prepare>>, client: Parameters<typeof check>[0]) => {
    return (
      (await check(client)) &&
      (
        await client.query(
          `SELECT 1 FROM content.board WHERE route=$1 AND board_id=$2 AND visibility IN ('published','protected')`,
          [route, boardId],
        )
      ).rows.length === 1
    );
  };
  const checkInitial = await prepare();
  const initial = await moderationReadSnapshot(dependencies.pool, route, deadline, (client) =>
    checkBoard(checkInitial, client),
  );
  if (!initial.value) throw missing();

  const { tokens, clock } = dependencies;
  const binding: CursorBinding = {
    operation: 'content.publication-frequency-signals.v1',
    parameters: {
      boardId,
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
         to_char(detected_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS detected_at
       FROM content.publication_frequency_signal
       WHERE route=$1 AND board_id=$2 AND (detected_at,signal_id)<($3::timestamptz,$4::uuid)
         AND detected_at>transaction_timestamp()-interval '7 days' AND expires_at>transaction_timestamp()
       ORDER BY detected_at DESC,signal_id DESC LIMIT $5`,
      [route, boardId, after.at, after.id, PUBLICATION_FREQUENCY_PAGE_SIZE + 1],
    );
    return rows;
  });
  if (anchor.epoch !== initial.anchor.epoch) throw missing();
  const candidates = raw.slice(0, PUBLICATION_FREQUENCY_PAGE_SIZE);
  const items: PublicationFrequencySignal[] = [];
  const finish: (() => Promise<PublicationFrequencySignal | null>)[] = [];
  for (const row of candidates) {
    const candidate = publicationFrequencySignal(boardId, row);
    let recheck: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
    try {
      const post = await readPostMetadata(
        dependencies,
        row.thread_id,
        row.post_id,
        context,
        row.revision_id,
        (current) => {
          recheck = current;
        },
      );
      if (post.value?.visibility !== 'published' || !recheck) continue;
    } catch (error) {
      if (error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found'))
        continue;
      throw error;
    }
    const current = recheck;
    finish.push(async () => {
      try {
        let expectedBoard = false;
        const retained = await current(async (client) => {
          expectedBoard = (await reportBoardPlacement(client, { kind: 'post', id: row.post_id })) === boardId;
        });
        return expectedBoard && retained.value?.visibility === 'published' ? candidate : null;
      } catch (error) {
        if (error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found'))
          return null;
        throw error;
      }
    });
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
    if (item) items.push(item);
  }
  await board();
  const checkFinal = await prepare();
  const final = await moderationReadSnapshot(dependencies.pool, route, deadline, (client) =>
    checkBoard(checkFinal, client),
  );
  if (!final.value || final.anchor.epoch !== anchor.epoch) throw missing();

  const last = candidates.at(-1);
  return {
    value: {
      items,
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
