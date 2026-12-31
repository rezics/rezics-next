import { limit, orderBy, where } from 'reylo';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClientObservation } from '../database/pool.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import { systemClock } from '../clock.ts';
import { admitGroup, readAccount, readPublicViews } from './access-port.ts';
import { withCollectionReadSnapshot } from './collection-read-connection.ts';
import { admitPersonalPopulation } from './collection-private-reads.ts';
import { readOwnerIndexWorkFrontier, readOwnerFactPresence } from './owner-index.ts';
import type { LibraryPresentationDependencies } from './adapters/presentation.ts';
import { fullView } from './views.ts';
import entries from './record-entries.sql';
import everything from './record-everything.sql';

type Selection = {
  subjectId?: string;
  afterSubjectId?: string;
  audience?: 'public' | 'private';
  state?: string;
  profileId?: string;
  cursor?: string;
  limit?: number;
  scope?: 'tracked' | 'everything';
};

const maxSize = 20;
const start = '00000000-0000-0000-0000-000000000000';

function pageQuery({ audience, state, profileId, subjectId }: Selection) {
  const order = orderBy`${entries.$subjectId} ASC`;
  const take = limit(maxSize + 1);
  if (subjectId) return entries.extend(where`${entries.$subjectId} = ${subjectId}::uuid`, order, limit(1));
  if (state && profileId) {
    return audience
      ? entries.extend(
          where`${entries.$profileId} = ${profileId}::text AND ${entries.$state} = ${state}::text AND ${entries.$audience} = ${audience}::text`,
          order,
          take,
        )
      : entries.extend(
          where`${entries.$profileId} = ${profileId}::text AND ${entries.$state} = ${state}::text`,
          order,
          take,
        );
  }
  if (state && audience)
    return entries.extend(
      where`${entries.$state} = ${state}::text AND ${entries.$audience} = ${audience}::text`,
      order,
      take,
    );
  if (state) return entries.extend(where`${entries.$state} = ${state}::text`, order, take);
  if (audience) return entries.extend(where`${entries.$audience} = ${audience}::text`, order, take);
  return entries.extend(order, take);
}

/** A profile request always selects the public index, even for the profile owner. */
export async function readLibraryRecords(
  deps: LibraryPresentationDependencies,
  actor: Actor,
  selection: Selection,
  deadline: number,
  profileAccountId?: string,
) {
  const profile = profileAccountId !== undefined;
  const size = profile ? maxSize : (selection.limit ?? maxSize);
  if (!Number.isSafeInteger(size) || size < 1 || size > maxSize) throw new ProblemError('invalid_request');
  const accountId = profileAccountId ?? (actor.kind === 'account' ? actor.accountId : '');
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('not_found');
  if (selection.subjectId !== undefined) {
    if (
      profile ||
      selection.scope === 'everything' ||
      selection.cursor ||
      selection.state ||
      selection.audience ||
      selection.profileId ||
      routeOf(selection.subjectId) === null
    )
      throw new ProblemError('invalid_request');
    if (actor.kind !== 'account' || !actor.scopes.includes('library_entry:read')) throw new GrantDeniedError();
  }
  const scope = selection.scope ?? 'tracked';
  // A private review can outlive a page cursor. This is an exclusive lower bound on
  // the live owner index, including when the previously seen entry has gone away.
  if (
    selection.afterSubjectId !== undefined &&
    (profile ||
      scope !== 'tracked' ||
      selection.subjectId !== undefined ||
      selection.cursor !== undefined ||
      routeOf(selection.afterSubjectId) === null)
  )
    throw new ProblemError('invalid_request');
  if ((selection.profileId && !selection.state) || (scope === 'everything' && selection.state))
    throw new ProblemError('invalid_request');
  if (!profile && scope === 'everything') {
    if (actor.kind !== 'account' || !actor.scopes.includes('collection:read')) throw new GrantDeniedError();
    await admitGroup({
      pool: deps.pool,
      access: () => deps.access,
      actor,
      group: 'collections',
      clientAction: 'collection:read',
      deadline,
      clock: deps.clock ?? systemClock,
    });
    if (selection.audience !== 'public') await admitPersonalPopulation(deps, actor, 'everything', deadline);
  }
  const audience = profile ? 'public' : selection.audience;
  const binding = {
    operation: profile ? 'account.library_records' : 'library_record.list',
    parameters: {
      accountId,
      scope,
      ...(size !== maxSize && { size }),
      state: selection.state ?? null,
      profileId: selection.profileId ?? null,
      audience: audience ?? 'all',
      viewer: actor.kind === 'account' ? actor.accountId : null,
      authnEpoch: actor.kind === 'account' ? actor.authnEpoch : null,
    },
  };
  const cursor = selection.cursor === undefined ? null : decodeCursor(deps.tokens, binding, selection.cursor);
  if (
    cursor &&
    (!cursor.ok ||
      cursor.after.length !== 1 ||
      typeof cursor.after[0] !== 'string' ||
      routeOf(cursor.after[0]) === null)
  )
    throw new ProblemError('invalid_cursor');
  const after = cursor?.ok ? String(cursor.after[0]) : (selection.afterSubjectId ?? start);
  const read = () =>
    withCollectionReadSnapshot(deps.pool, deadline, async (client) => {
      if (profile) {
        if (!(await readPublicViews(client, [accountId])).get(accountId)?.collections)
          throw new ProblemError('not_found');
      } else {
        if (actor.kind !== 'account' || !actor.scopes.includes('library_entry:list')) throw new GrantDeniedError();
        const owner = await readAccount(client, route, accountId);
        if (
          !owner ||
          owner.kind !== 'actor' ||
          owner.state !== 'active' ||
          owner.fenced ||
          !Number.isSafeInteger(actor.authnEpoch) ||
          actor.authnEpoch < 1 ||
          owner.minimumAuthnEpoch > BigInt(actor.authnEpoch)
        )
          throw new GrantDeniedError();
      }
      const { partition } = await partitionReadClientObservation(client, partitionOf(route));
      if (partition.writeState !== 'active' || partition.movedTo !== null)
        throw new ProblemError('dependency_unavailable');
      if (cursor?.ok && cursor.epoch !== partition.epoch) throw new ProblemError('stale_cursor');
      const input = { route, account_id: accountId, after_subject: after };
      // Only an owner's Everything view can consult private non-state support. The candidate
      // window is bounded before excluding public rows, so an empty window can still continue.
      if (scope === 'everything' && audience !== 'public') {
        const frontier = await readOwnerIndexWorkFrontier(client, accountId);
        if (frontier?.phase === 'ready') return { epoch: partition.epoch, rows: await everything.run(client, input) };
        const presence = await readOwnerFactPresence(client, accountId);
        if (presence.label || presence.session || presence.copy || presence.personal)
          throw new ProblemError('dependency_unavailable');
      }
      const rows = await nativeSourceQuery(
        client,
        pageQuery({ ...selection, ...(audience ? { audience } : {}) }),
        input,
      );
      return { epoch: partition.epoch, rows };
    });
  const observed = await read();
  const candidates = observed.rows.slice(0, size);
  const records = candidates.flatMap((row) => {
    if (audience && row.audience !== audience) return [];
    const visibility = row.audience === 'public' ? ('public' as const) : ('private' as const);
    return [
      {
        subjectId: row.subjectId,
        state: row.state,
        audience: visibility,
        ...(!profile && row.revision !== null ? { revision: row.revision, incarnationId: row.incarnationId } : {}),
      },
    ];
  });
  const presented = await fullView(deps, actor, 'FULL', { records }, { deadline, withholdChangedSource: true });
  const current = await read();
  if (JSON.stringify(current) !== JSON.stringify(observed)) throw new ProblemError('stale_cursor');
  const last = candidates.at(-1);
  if (selection.subjectId && presented.records.length !== records.length)
    throw new ProblemError('dependency_unavailable');
  return {
    records: presented.records,
    next:
      last && observed.rows.length > size
        ? encodeCursor(deps.tokens, binding, { epoch: observed.epoch, after: [last.subjectId] })
        : null,
  };
}
