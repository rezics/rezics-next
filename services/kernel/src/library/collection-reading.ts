import type { CollectionReading, ReadingChoice } from '@rezics/operations/resource';
import type { PoolClient } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { destinationOf, requireDestinations } from './collection-destinations.ts';
import { readableMemberTargets, type MemberDependencies } from './member-target.ts';
import readingMember from './collection-reading-member.sql';
import advance from './collection-reading-advance.sql';
import clear from './collection-reading-clear.sql';
import select from './collection-reading-select.sql';
import state from './collection-reading-state.sql';

type Parent = { visibility: string; curatorAccountId: string | null; membershipKind: string };
type Address = { route: number; account_id: string; collection_id: string };
export type ReadingUpdate = {
  readingRevision: number;
  choice: ReadingChoice | 'current' | 'clear';
  continueAtMemberId?: string;
};

export function readingOwner(viewer: Actor, parent: Parent) {
  return viewer.kind === 'account' &&
    (viewer.requestedBy === null || viewer.requestedBy === viewer.accountId) &&
    viewer.scopes.includes('collection:read') &&
    viewer.scopes.includes('collection:update') &&
    parent.membershipKind === 'curated' &&
    parent.visibility === 'private' &&
    parent.curatorAccountId === viewer.accountId
    ? viewer.accountId
    : null;
}

export async function readCollectionReading(
  client: Pick<PoolClient, 'query'>,
  collectionId: string,
  accountId: string,
): Promise<CollectionReading> {
  const result = await state.run(client, {
    route: routeOf(collectionId)!,
    account_id: accountId,
    collection_id: collectionId,
  });
  if (!result) throw new ProblemError('not_found');
  return result;
}

export async function startPlan(tx: CommandTransaction, address: Address, memberId: string) {
  await select.run(tx, { ...address, member_id: memberId, choice: 'current' });
}

// Prepare catalogue access for exactly the two placements. The revision guard binds
// these coordinates to the list and both choices to the same private reading state.
export async function prepareContinuation(
  deps: MemberDependencies & { routeKey?: Uint8Array },
  actor: Actor,
  collectionId: string,
  source: string,
  target: string,
  deadline: number,
) {
  const stops = await Promise.all(
    [source, target].map(async (member_id) => {
      const row = await readingMember.run(deps.pool, {
        route: routeOf(collectionId)!,
        collection_id: collectionId,
        member_id,
        reading_account: null,
      });
      if (row?.targetFamily !== 'subject' || !row.destination) throw new ProblemError('conflict');
      return { subjectId: row.targetId, destination: destinationOf(row.destination) };
    }),
  );
  const visible = await readableMemberTargets(
    deps,
    actor,
    stops.map(({ subjectId }) => ({ family: 'subject', id: subjectId })),
    deadline,
  );
  if (!visible[0] || !visible[1]) throw new ProblemError('not_found');
  await requireDestinations(deps, actor, stops, deadline);
}

/** Serialize the pointer and addressed choice on their own revision. No edit to the guide or hosted progress. */
export async function setReadingChoice(
  tx: CommandTransaction,
  address: Address,
  memberId: string,
  revision: number,
  { readingRevision, choice, continueAtMemberId }: ReadingUpdate,
) {
  const key = { ...address, member_id: memberId };
  if (
    !(await advance.run(tx, {
      ...key,
      revision,
      reading_revision: readingRevision,
      continue_at: continueAtMemberId ?? null,
    }))
  )
    throw new ProblemError('conflict');
  await clear.run(tx, { ...key, select_current: choice === 'current' });
  if (choice !== 'clear') await select.run(tx, { ...key, choice });
  if (continueAtMemberId) await startPlan(tx, address, continueAtMemberId);
  const value = await readCollectionReading(tx, address.collection_id, address.account_id);
  const event = {
    type: 'com.rezics.library.collection.reading.changed.v1',
    subject: address.collection_id,
    data: { collectionId: address.collection_id },
  };
  return { value, events: [event] };
}
