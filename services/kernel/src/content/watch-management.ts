import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { authoritativeTimeValue, noEffect, principalCommandIdentity, runCommand } from '../command/command.ts';
import { readRealm } from '../community/realm-read.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { Anchored, BoardRecord, RequestContext } from './model.ts';
import { ContentNotFoundError, observeBoardRecords, readThread } from './reads.ts';
import type { WatchScope, WatchManagementItem, WatchManagementPage } from './schemas.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { storedWatchChoices, watchScope } from './board-watch-choice.ts';
import writeWatch from './board-watch-write.sql';
import {
  declareWatchHistory,
  requireWatchOwner,
  watchAuthorization,
  watchOwner,
  watchReadOptions,
  watchReceipt,
  watchRemoveAdvice,
  type WatchDependencies,
  type WatchKind,
} from './watch-authority.ts';

export const WATCH_MANAGEMENT_RAW_BUDGET = 100;
export const WATCH_MANAGEMENT_PRESENTATION_BUDGET = 20;
const LIST_ROUTE = 'GET /v1/accounts/{accountId}/watches';

type WatchRow = {
  choice_ids: string[];
  watch_id: string;
  resource_id: string;
  created_at: string;
  revision: number;
};
export type ManagedWatch = WatchManagementItem;

type TargetObservation = Readonly<{
  presentation:
    | Readonly<{
        kind: 'thread';
        resourceId: string;
        title: string | null;
        place: Readonly<{ placeId: string; title: string | null }>;
      }>
    | Readonly<{
        kind: 'publication';
        scope?: WatchScope;
        resourceId: string;
        title: string | null;
        place: Readonly<{ placeId: string; title: string | null }>;
      }>
    | null;
  witness: string | null;
  current?: () => Promise<boolean>;
}>;

function selection(kind: WatchKind) {
  if (kind === 'thread')
    return { table: 'content.thread_watch', resource: 'thread_id', choices: "'{}'::uuid[]", active: '', revision: '1' };
  if (kind === 'publication')
    return {
      table: 'content.publication_watch',
      resource: 'board_id',
      choices: 'choice_ids',
      active: ' AND watching',
      revision: 'revision',
    };
  throw new ProblemError('invalid_request');
}

/** A single mechanism over two explicit selections; never a manufactured mixed order. */
export async function listWatches(
  deps: WatchDependencies & ContentCommandDependencies,
  actor: Actor,
  accountId: string,
  input: { kind: WatchKind; limit?: number; cursor?: string },
  deadline: number,
): Promise<WatchManagementPage> {
  const owner = await requireWatchOwner(deps, actor, deadline, accountId);
  const ownerObservation = {
    id: owner.id,
    route: owner.route,
    clientId: owner.actor.clientId,
    requestedBy: owner.actor.requestedBy,
    authnEpoch: owner.actor.authnEpoch,
  };
  const initialAdvice = await watchRemoveAdvice(deps, actor, owner, deadline);
  const source = selection(input.kind);
  const limit = input.limit ?? WATCH_MANAGEMENT_PRESENTATION_BUDGET;
  if (!Number.isInteger(limit) || limit < 1 || limit > WATCH_MANAGEMENT_PRESENTATION_BUDGET)
    throw new ProblemError('invalid_request');
  const generation = await watchGeneration(deps, owner.route, deadline);
  const binding = {
    route: LIST_ROUTE,
    viewer: ownerObservation.id,
    query: {
      kind: input.kind,
      limit,
      clientId: ownerObservation.clientId,
      requestedBy: ownerObservation.requestedBy,
      authnEpoch: ownerObservation.authnEpoch,
    },
  };
  const now = deps.clock();
  let after: [string, string] | null = null;
  if (input.cursor !== undefined) {
    const cursor = await decodeListCursor(deps.tokens, binding, input.cursor, now);
    if (
      !cursor.ok ||
      cursor.epoch !== generation ||
      cursor.after.length !== 2 ||
      typeof cursor.after[0] !== 'string' ||
      !Number.isFinite(Date.parse(cursor.after[0])) ||
      typeof cursor.after[1] !== 'string' ||
      routeOf(cursor.after[1]) !== owner.route
    )
      throw new ProblemError('invalid_cursor');
    after = [cursor.after[0], cursor.after[1]];
  }
  // Only the actor-home indexed range is selected. Its checkout ends before disclosure.
  const rows = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (connection) => {
      const statement =
        after === null
          ? `SELECT watch_id::text,${source.resource}::text AS resource_id,created_at::text,${source.revision} AS revision,${source.choices} AS choice_ids
             FROM ${source.table} AS w
             WHERE route=$1 AND watcher_account_id=$2${source.active}
             ORDER BY w.created_at,w.watch_id LIMIT $3`
          : `SELECT watch_id::text,${source.resource}::text AS resource_id,created_at::text,${source.revision} AS revision,${source.choices} AS choice_ids
             FROM ${source.table} AS w
             WHERE route=$1 AND watcher_account_id=$2${source.active}
               AND (created_at,watch_id)>($3::timestamptz,$4::uuid)
             ORDER BY w.created_at,w.watch_id LIMIT $5`;
      const values =
        after === null
          ? [owner.route, owner.id, WATCH_MANAGEMENT_RAW_BUDGET]
          : [owner.route, owner.id, after[0], after[1], WATCH_MANAGEMENT_RAW_BUDGET];
      const result = await connection.query<WatchRow>(statement, values);
      return result.rows;
    },
    watchReadOptions,
  );
  const retained: { row: WatchRow; initial: TargetObservation }[] = [];
  let scanned = 0;
  let last: WatchRow | undefined;
  for (const row of rows) {
    scanned++;
    last = row;
    const initial = await observeTarget(deps, input.kind, row, actor, deadline);
    const current = await readActiveWatch(deps, source, owner.route, owner.id, row.watch_id, deadline);
    if (!current) continue;
    if (!sameWatchEpisode(row, current)) throw new ProblemError('dependency_unavailable');
    retained.push({ row, initial });
    if (retained.length === limit) break;
  }
  // Finish every retained key's ordinary native disclosure after all first-pass hydrations.
  const finalTargets: TargetObservation[] = [];
  for (const { row } of retained) finalTargets.push(await observeTarget(deps, input.kind, row, actor, deadline));
  const finalItems: ManagedWatch[] = [];
  for (let index = 0; index < retained.length; index++) {
    const { row, initial } = retained[index]!;
    const final = finalTargets[index]!;
    if (initial.witness === null && final.witness !== null) throw new ProblemError('dependency_unavailable');
    if (initial.witness !== null && final.witness !== null && initial.witness !== final.witness)
      throw new ProblemError('dependency_unavailable');
    const presentation = final.current && !(await final.current()) ? null : final.presentation;
    const current = await readActiveWatch(deps, source, owner.route, owner.id, row.watch_id, deadline);
    if (!current) continue;
    if (!sameWatchEpisode(row, current)) throw new ProblemError('dependency_unavailable');
    const identity = {
      id: row.watch_id,
      kind: input.kind,
      revision: row.revision,
      createdAt: new Date(row.created_at).toISOString(),
    };
    const command = { watchId: identity.id, kind: identity.kind, expectedRevision: identity.revision };
    finalItems.push(
      presentation
        ? { ...identity, state: 'available', ...presentation, command }
        : { ...identity, state: 'unavailable', command },
    );
  }
  const finalAdvice = await watchRemoveAdvice(deps, actor, owner, deadline);
  if (finalAdvice !== initialAdvice) throw new ProblemError('dependency_unavailable');
  const finalOwner = await requireWatchOwner(deps, actor, deadline, accountId);
  if (
    finalOwner.id !== ownerObservation.id ||
    finalOwner.route !== ownerObservation.route ||
    finalOwner.actor.clientId !== ownerObservation.clientId ||
    finalOwner.actor.requestedBy !== ownerObservation.requestedBy ||
    finalOwner.actor.authnEpoch !== ownerObservation.authnEpoch
  )
    throw new ProblemError('not_found');
  if ((await watchGeneration(deps, owner.route, deadline)) !== generation)
    throw new ProblemError('partition_unavailable');
  const next =
    last && (scanned < rows.length || rows.length === WATCH_MANAGEMENT_RAW_BUDGET)
      ? await encodeListCursor(
          deps.tokens,
          binding,
          { epoch: generation, after: [last.created_at, last.watch_id] },
          now,
        )
      : null;
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  return {
    viewer: { state: 'current', accountId: ownerObservation.id },
    actions: { remove: finalAdvice },
    items: finalItems,
    next,
  };
}

/** Access evidence is request-scoped; recheck the session fence after asynchronous target disclosure. */
export async function requireCurrentWatchSession(
  deps: WatchDependencies,
  actor: Actor,
  route: number,
  accountId: string,
  deadline: number,
): Promise<void> {
  if (actor.kind !== 'account') throw new ProblemError('not_found');
  const current = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (connection) => {
      const result = await connection.query<{
        state: string;
        fenced: boolean;
        minimum_authn_epoch: string;
      }>(
        `SELECT state,authn_fenced AS fenced,minimum_authn_epoch::text AS minimum_authn_epoch
         FROM access.account WHERE route=$1 AND account_id=$2`,
        [route, accountId],
      );
      return result.rows[0];
    },
    watchReadOptions,
  );
  if (
    !current ||
    current.state !== 'active' ||
    current.fenced ||
    BigInt(actor.authnEpoch) < BigInt(current.minimum_authn_epoch)
  )
    throw new ProblemError('not_found');
}

async function watchGeneration(deps: WatchDependencies, route: number, deadline: number): Promise<number> {
  return withBoundedReadConnection(
    deps.pool,
    deadline,
    async (connection) => {
      const state = await readPartition(connection, partitionOf(route));
      if (!state || state.writeState === 'moved') throw new ProblemError('partition_unavailable');
      return state.epoch;
    },
    watchReadOptions,
  );
}

async function observeTarget(
  deps: WatchDependencies & ContentCommandDependencies,
  kind: WatchKind,
  row: WatchRow,
  actor: Actor,
  deadline: number,
): Promise<TargetObservation> {
  const resourceId = row.resource_id;
  try {
    if (kind === 'thread') {
      let finishThread: (() => Promise<Awaited<ReturnType<typeof readThread>>>) | undefined;
      const result = await readThread(deps, resourceId, { actor, deadline }, (finish) => {
        finishThread = finish;
      });
      if (!result.value) return { presentation: null, witness: null };
      const targetWitness = nativeTargetWitness('thread', result);
      const target = { kind: 'thread' as const, resourceId: result.value.id, title: result.value.title };
      const placeId = result.value.placeId;
      const realm = placeId === GLOBAL_CONTEXT ? null : await readRealm(deps, actor, placeId, { deadline });
      if (placeId !== GLOBAL_CONTEXT && !realm) return { presentation: null, witness: null };
      const placeWitness = JSON.stringify(realm);
      const presentation = { ...target, place: { placeId, title: realm?.title ?? null } };
      if (!finishThread) throw new ProblemError('dependency_unavailable');
      const current = await finishThread();
      if (!current.value) return { presentation: null, witness: null };
      if (nativeTargetWitness('thread', current) !== targetWitness) throw new ProblemError('dependency_unavailable');
      // Both page rounds compare these originals; the finalizer never replaces their anchors.
      return { presentation, witness: JSON.stringify([targetWitness, placeWitness]) };
    }
    const board = await observeBoardRecords(deps, [resourceId], { actor, deadline });
    const result = board.records[0]!;
    if (!result.value) return { presentation: null, witness: null };
    const target = result.value;
    const realm = target.realmId === null ? null : await readRealm(deps, actor, target.realmId, { deadline });
    if (target.realmId !== null && !realm) return { presentation: null, witness: null };
    const choiceIds = storedWatchChoices(row.choice_ids);
    const scope = choiceIds.length
      ? await watchScope(
          deps,
          { actor },
          {
            realmId: target.realmId,
            boardId: target.id,
            choiceIds,
          },
          deadline,
        )
      : null;
    if (choiceIds.length && !scope) return { presentation: null, witness: null };
    const realmWitness = JSON.stringify(realm);
    // Realm disclosure runs outside the native checkout; keep the original Board across that await.
    if (!(await board.current())) return { presentation: null, witness: null };
    return {
      presentation: {
        kind,
        resourceId: target.id,
        title: target.title,
        ...(scope ? { scope } : {}),
        place: { placeId: realm?.realmId ?? GLOBAL_CONTEXT, title: realm?.title ?? null },
      },
      // Both page rounds keep the disclosed Realm source and the Board's original partition/epoch.
      witness: JSON.stringify([nativeTargetWitness(kind, result), realmWitness, scope]),
      async current() {
        try {
          const currentRealm =
            target.realmId === null ? null : await readRealm(deps, actor, target.realmId, { deadline });
          if (target.realmId !== null && !currentRealm) return false;
          if (JSON.stringify(currentRealm) !== realmWitness) throw new ProblemError('dependency_unavailable');
          if (scope) {
            const latest = await watchScope(
              deps,
              { actor },
              {
                realmId: target.realmId,
                boardId: target.id,
                choiceIds,
              },
              deadline,
            );
            if (!latest) return false;
            if (JSON.stringify(latest) !== JSON.stringify(scope)) throw new ProblemError('dependency_unavailable');
          }
          return await board.current();
        } catch (error) {
          if (!(error instanceof ContentNotFoundError)) throw error;
          return false;
        }
      },
    };
  } catch (error) {
    if (!(error instanceof ContentNotFoundError)) throw error;
    return { presentation: null, witness: null };
  }
}

function nativeTargetWitness(
  kind: WatchKind,
  result: Awaited<ReturnType<typeof readThread>> | Anchored<BoardRecord | null>,
): string {
  const value = result.value!;
  return JSON.stringify([
    result.anchor.partition.partitionNo,
    result.anchor.epoch,
    value.id,
    value.route,
    value.title,
    value.visibility,
    value.securityRevision,
    value.availability,
    value.createdAt,
    kind === 'thread' && 'placeId' in value ? value.placeId : null,
    kind === 'publication' && 'realmId' in value ? value.realmId : null,
    'firstPost' in value && 'revisionId' in value.firstPost ? value.firstPost.revisionId : null,
  ]);
}

async function readActiveWatch(
  deps: WatchDependencies,
  source: ReturnType<typeof selection>,
  route: number,
  accountId: string,
  watchId: string,
  deadline: number,
): Promise<WatchRow | null> {
  return withBoundedReadConnection(
    deps.pool,
    deadline,
    async (connection) => {
      const result = await connection.query<WatchRow>(
        `SELECT watch_id::text,${source.resource}::text AS resource_id,created_at::text,${source.revision} AS revision,${source.choices} AS choice_ids
         FROM ${source.table}
         WHERE route=$1 AND watcher_account_id=$2 AND watch_id=$3${source.active}`,
        [route, accountId, watchId],
      );
      return result.rows[0] ?? null;
    },
    watchReadOptions,
  );
}

function sameWatchEpisode(original: WatchRow, current: WatchRow): boolean {
  return (
    original.choice_ids.length === current.choice_ids.length &&
    original.choice_ids.every((choice, index) => choice === current.choice_ids[index]) &&
    original.watch_id === current.watch_id &&
    original.resource_id === current.resource_id &&
    original.created_at === current.created_at &&
    original.revision === current.revision
  );
}

/** The opaque personal identity remains sufficient for removal after a ban or deletion. */
export async function removeWatch(
  deps: WatchDependencies,
  actor: Actor,
  accountId: string,
  input: { kind: WatchKind; watchId: string; expectedRevision: number },
  context: RequestContext,
) {
  const owner = watchOwner(actor, accountId);
  const source = selection(input.kind);
  if (
    routeOf(input.watchId) !== owner.route ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 1
  )
    throw new ProblemError('invalid_request');
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(owner.route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization: watchAuthorization(deps, actor, context.deadline),
      receipt: watchReceipt(actor, 'content.watch.remove', context.idempotencyKey, [
        input.kind,
        input.watchId,
        input.expectedRevision,
      ]),
    },
    async (tx, command) => {
      const result = await tx.query<{ revision: number; resource_id: string }>(
        `SELECT ${source.revision} AS revision, ${source.resource} AS resource_id FROM ${source.table}
       WHERE route=$1 AND watcher_account_id=$2 AND watch_id=$3${source.active} FOR UPDATE`,
        [owner.route, owner.id, input.watchId],
      );
      const current = result.rows[0];
      if (current && current.revision !== input.expectedRevision) throw new ProblemError('conflict');
      await declareWatchHistory(tx, 'content.watch.remove', owner, !!current);
      if (!current) return noEffect({ removed: true });
      if (input.kind === 'thread') {
        await tx.query('DELETE FROM content.thread_watch WHERE route=$1 AND watcher_account_id=$2 AND watch_id=$3', [
          owner.route,
          owner.id,
          input.watchId,
        ]);
      } else {
        const stopped = await writeWatch.run(tx, {
          route: owner.route,
          owner: owner.id,
          board: current.resource_id,
          watch_id: input.watchId,
          watching: false,
          expected: input.expectedRevision,
          created_at: authoritativeTimeValue(command.time),
          choices: [],
        });
        if (!stopped) throw new ProblemError('conflict');
      }
      return {
        value: { removed: true },
        events: current
          ? [
              {
                type: 'com.rezics.content.watch.removed.v1',
                subject: owner.id,
                data: { accountId: owner.id, kind: input.kind, watchId: input.watchId },
              },
            ]
          : [],
      };
    },
  );
}
