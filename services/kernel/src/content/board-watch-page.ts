import { isDeepStrictEqual } from 'node:util';
import { accessCheck, deadlineClient, within } from './access-port.ts';
import { withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { ContentCommandDependencies } from './commands.ts';
import type { WatchScope } from './schemas.ts';
import { storedWatchChoices, watchScope } from './board-watch-choice.ts';
import readWatch from './board-watch-read.sql';
import { ContentNotFoundError, readBoard } from './reads.ts';
import { requireWatchOwner, type WatchDependencies } from './watch-authority.ts';

type WatchAdvice = 'available' | 'denied' | 'not-applicable';
export type BoardWatchPage = Readonly<{
  boardId: string;
  accountId: string;
  viewer: Readonly<{ state: 'current'; watching: boolean; revision: number; scope?: WatchScope | null }>;
  actions: Readonly<{ watch: WatchAdvice; unwatch: WatchAdvice; replace: WatchAdvice }>;
  source: Readonly<{ epoch: number; position: string }>;
}>;

/** Private companion only: no personal fields are added to the public Board transfer. */
export async function readBoardWatchPage(
  deps: WatchDependencies & ContentCommandDependencies,
  actor: Actor,
  boardId: string,
  deadline: number,
) {
  if (routeOf(boardId) === null) throw new ContentNotFoundError();
  // Owner admission precedes disclosure and never turns failed authentication into revision zero.
  const owner = await requireWatchOwner(deps, actor, deadline);
  const initialBoard = await readBoard(deps, boardId, { actor, deadline });
  if (!initialBoard.value) throw new ContentNotFoundError();

  async function observe() {
    await requireWatchOwner(deps, actor, deadline);
    const update = await accessCheck(deps.access, actor, 'account:update', owner, { pool: deps.pool, deadline });
    return within(deadline, () =>
      withConnection(deps.pool, async (connection) => {
        const client = deadlineClient(connection, deadline);
        const result = await readWatch.run(client, { route: owner.route, owner: owner.id, board: boardId });
        const allowed = await update(client);
        return { state: result ?? { watching: false, revision: 0, choice_ids: [] }, allowed };
      }),
    );
  }

  const initial = await observe();
  const { watching, revision } = initial.state;
  const choiceIds = storedWatchChoices(initial.state.choice_ids);
  const scope = choiceIds.length
    ? await watchScope(
        deps,
        { actor },
        {
          boardId,
          choiceIds,
          realmId: initialBoard.value.realmId,
        },
        deadline,
      )
    : null;
  const current = await observe();
  const finalBoard = await readBoard(deps, boardId, { actor, deadline });
  if (!finalBoard.value) throw new ContentNotFoundError();
  if (!isDeepStrictEqual(initialBoard.value, finalBoard.value) || !isDeepStrictEqual(initial, current))
    throw new ProblemError('conflict');
  const advice = current.allowed ? 'available' : 'denied';
  const value: BoardWatchPage = {
    boardId,
    accountId: owner.id,
    viewer: { state: 'current', watching, revision, ...(choiceIds.length ? { scope } : {}) },
    actions: {
      watch: current.state.watching ? 'not-applicable' : advice,
      unwatch: current.state.watching ? advice : 'not-applicable',
      replace:
        current.state.watching && finalBoard.value.realmId && finalBoard.value.purpose === 'discussion'
          ? advice
          : 'not-applicable',
    },
    source: { epoch: finalBoard.anchor.epoch, position: String(finalBoard.anchor.position) },
  };
  return { value, anchor: finalBoard.anchor };
}
