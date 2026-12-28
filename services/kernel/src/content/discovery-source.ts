import type { CommandEvent } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { DISCOVERY_DELTA, type DiscoveryDelta } from './discovery-events.ts';
import read from './discovery-read.sql';

type SourceRow = NonNullable<Awaited<ReturnType<typeof read.run>>>;
export type DiscoverySourceFact = Readonly<Omit<DiscoveryDelta, 'change'>>;
function fact(row: SourceRow): DiscoverySourceFact {
  return {
    realmId: row.realm_id,

    realmEpoch: row.realm_epoch,
    boardId: row.board_id,
    threadId: row.thread_id,
    sourceRoute: row.route,
    creationDay: row.creation_day,
    sourceVersion: row.source_version,
    contributing: row.contributing,
  };
}
export function discoverySourceEvent(row: SourceRow): CommandEvent {
  const data: DiscoveryDelta = { ...fact(row), change: row.contributing ? 1 : -1 };
  return { type: DISCOVERY_DELTA, subject: row.thread_id, data };
}

/** Exact source read for a later Community consumer, before its own home checkout.
 * Missing means never qualified, not a zero to infer from present-day visibility.
 */
export async function readDiscoverySource(client: AccessClient, threadId: string): Promise<DiscoverySourceFact | null> {
  const route = routeOf(threadId);
  if (route === null) return null;
  const row = await read.run(client, { route, thread_id: threadId });
  return row ? fact(row) : null;
}
