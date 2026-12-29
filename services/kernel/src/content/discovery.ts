import { creationDeclares } from '../access/parent-creation.ts';
import {
  authoritativeTimeValue,
  currentCommand,
  type AuthoritativeTime,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import type { RealmDiscoveryBinding } from '../community/discovery-qualification.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { DiscoveryDelta } from './discovery-events.ts';
import { discoverySourceEvent, type DiscoverySourceFact } from './discovery-source.ts';
import create from './discovery-create.sql';

export { readDiscoverySource, type DiscoverySourceFact } from './discovery-source.ts';
export { retractDiscoveryStart } from './discovery-mutation.ts';

/** Only a declared native thread INSERT can establish qualification. Publication,
 * replay and later public state have no creation capability and cannot backfill.
 */
export async function appendDiscoveryStart(
  tx: CommandTransaction,
  input: Readonly<{
    threadId: string;
    boardId: string;
    binding: RealmDiscoveryBinding;
    time: AuthoritativeTime;
  }>,
): Promise<CommandEvent[]> {
  const route = routeOf(input.threadId);
  const command = currentCommand(tx);
  if (
    route === null ||
    command.time !== input.time ||
    command.partition !== partitionOf(route) ||
    !creationDeclares(tx, { route, id: input.threadId })
  )
    throw new Error('Discovery requires native thread creation');
  const row = await create.run(tx, {
    route,
    thread_id: input.threadId,
    board_id: input.boardId,
    realm_id: input.binding.realmId,

    realm_epoch: input.binding.realmEpoch,
    at: authoritativeTimeValue(input.time),
  });
  return row ? [discoverySourceEvent(row)] : [];
}

/** Deterministic apply preparation after a genuine native envelope was read.
 * Consumers assign the absolute state, gated by sourceVersion, rather than add
 * arbitrary/replayed counts. This result supplies no Realm fence clearance.
 */
export function prepareDiscoverySourceApply(
  delta: DiscoveryDelta,
  source: DiscoverySourceFact | null,
  appliedVersion: string | null,
): Readonly<{ source: DiscoverySourceFact; previousVersion: string | null }> | null {
  if (
    !source ||
    source.sourceRoute !== routeOf(source.threadId) ||
    delta.change !== (delta.contributing ? 1 : -1) ||
    BigInt(delta.sourceVersion) > BigInt(source.sourceVersion) ||
    (appliedVersion !== null && BigInt(appliedVersion) >= BigInt(source.sourceVersion))
  )
    return null;
  for (const key of ['threadId', 'sourceRoute', 'boardId', 'realmId', 'realmEpoch', 'creationDay'] as const)
    if (delta[key] !== source[key]) return null;
  if (delta.sourceVersion === source.sourceVersion && delta.contributing !== source.contributing) return null;
  return Object.freeze({ source: Object.freeze({ ...source }), previousVersion: appliedVersion });
}
