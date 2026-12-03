import type { Partition } from '../partition/partition.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { IdentityMappingEvidence } from './identity-core/mapping.ts';
import identityHomes from './list-identity-homes.sql';
import identityConfirmation from './list-identity-confirmation.sql';

export type ListHome = Partition & { revision?: string | null };
export type HomeReader = (client: AccessClient, homes: number[]) => Promise<readonly ListHome[]>;
export type MappingGuard = {
  homes: { home: number; epoch: number; revision: string }[];
  directories: {
    home: number;
    generation: string;
    original: string;
    state: string | null;
    registration: string | null;
  }[];
};

export const readListHomesWithRevision: HomeReader = async (client, homes) =>
  (
    await client.query<ListHome>({
      name: 'semantic_list_identity_homes_v1',
      text: identityHomes.sql,
      values: [homes],
    })
  ).rows.map((row) => ({ ...row, position: BigInt(row.position) }));

/** All source, control and redirect homes must belong to the same original observation. */
export function makeMappingGuard(
  evidence: IdentityMappingEvidence,
  partitions: ReadonlyMap<number, ListHome>,
): MappingGuard | undefined {
  const needed = new Set([...evidence.sourceOwners, ...evidence.controlOwners].map((row) => row.partition_no));
  for (const row of evidence.currentRows) {
    const route = routeOf(row.terminal);
    if (route === null) return;
    needed.add(partitionOf(route));
  }
  const homes: MappingGuard['homes'] = [];
  for (const home of needed) {
    const row = partitions.get(home);
    if (!row || row.revision == null) return;
    homes.push({ home, revision: row.revision, epoch: row.epoch });
  }
  return {
    homes,
    directories: evidence.currentRows.map((row) => ({
      home: row.partition_no,
      generation: row.generation,
      original: row.requested_original,
      state: row.directory_state,
      registration: row.registration_transaction,
    })),
  };
}

export async function readGuardedListHomes(client: AccessClient, homes: number[], guard: MappingGuard) {
  const rows = (
    await client.query<ListHome & { same: boolean; lineage: string | null }>({
      name: 'semantic_list_identity_confirmation_v2',
      text: identityConfirmation.sql,
      values: [homes, JSON.stringify(guard.homes), JSON.stringify(guard.directories)],
    })
  ).rows;
  return {
    same: rows.length > 0 && rows[0]!.same,
    lineage: rows[0]?.lineage ?? null,
    rows: rows.map((row) => ({ ...row, position: BigInt(row.position) })),
  };
}
