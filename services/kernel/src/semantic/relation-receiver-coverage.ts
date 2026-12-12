import type { PoolClient } from 'pg';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { partitionReadClients } from '../database/pool.ts';
import { partitionOf } from '../route/route.ts';
import { SubjectProjectionPreparingError } from './contract/subject-errors.ts';
import armReceiver from './arm-relation-receiver.sql';
import currentReceiver from './current-relation-receiver.sql';
import readReceiverMembership from './read-relation-receiver-membership.sql';
import readPendingReceiver from './read-relation-receiver-pending.sql';
import settleReceiver from './settle-relation-receiver.sql';

export type RelationRange = {
  route: number;
  subject: string;
  inbound: boolean;
  property: string | null;
};

export type ReceiverRange = RelationRange & { property: string };
export type RelationPublication = { id: string; generation: number };
export type ReceiverMemberKey = Omit<ReceiverRange, 'inbound'> & {
  context: string;
  statement: string;
  filter: string;
  opposite: string;
} & ({ inbound: true } | { inbound: false; slot: string });

export class RelationReceiverStaleError extends Error {
  constructor() {
    super('The relation receiver no longer owns this publication generation');
  }
}

export function relationRangeInputs(ranges: readonly RelationRange[]) {
  return ranges.map(({ route, subject, inbound, property }) => ({ route, subject_id: subject, inbound, property }));
}

function receiverInput(tx: CommandTransaction, publication: RelationPublication, ranges: readonly ReceiverRange[]) {
  const partition = currentCommand(tx).partition;
  if (ranges.length > 100 || ranges.some(({ route }) => partitionOf(route) !== partition))
    throw new RangeError('Relation receiver changes require a bounded page in the owning partition');
  return {
    publication_id: publication.id,
    generation: publication.generation,
    scopes: [...new Map(relationRangeInputs(ranges).map((range) => [JSON.stringify(range), range])).values()],
  };
}

/** Arm all addressed ranges, or reject the page if identity or a terminal generation prevents it. */
export async function armRelationReceiver(
  tx: CommandTransaction,
  publication: RelationPublication,
  ranges: readonly ReceiverRange[],
) {
  return (await armReceiver.run(tx, receiverInput(tx, publication, ranges)))?.admitted === true;
}

/** Release a completed generation, or retire a provisional request before it can arrive on replay. */
export async function settleRelationReceiver(
  tx: CommandTransaction,
  publication: RelationPublication,
  ranges: readonly ReceiverRange[],
) {
  return (await settleReceiver.run(tx, receiverInput(tx, publication, ranges)))?.settled === true;
}

/**
 * Verify and lock the exact armed generation on the transaction that writes its projection page.
 * A superseded or already settled generation must not write through the range.
 */
export async function relationReceiverCurrent(
  tx: CommandTransaction,
  publication: RelationPublication,
  ranges: readonly ReceiverRange[],
) {
  const input = receiverInput(tx, publication, ranges);
  const current = await currentReceiver.run(tx, input);
  return current.length === input.scopes.length;
}

export async function requireCurrentRelationReceiver(
  tx: CommandTransaction,
  publication: RelationPublication,
  ranges: readonly ReceiverRange[],
) {
  if (ranges.length && !(await relationReceiverCurrent(tx, publication, ranges)))
    throw new RelationReceiverStaleError();
}

/** Read the exact memberships on both receiving homes within the caller's native snapshot. */
export async function relationReceiverMemberships(client: PoolClient, keys: readonly ReceiverMemberKey[]) {
  if (keys.length > 100) throw new RangeError('Relation membership reads require a bounded page');
  if (!keys.length) return [];
  await partitionReadClients(client, [...new Set(keys.map(({ route }) => partitionOf(route)))]);
  const rows = await readReceiverMembership.run(client, {
    keys: keys.map((key) => ({
      context_id: key.context,
      route: key.route,
      subject_id: key.subject,
      inbound: key.inbound,
      property: key.property,
      filter_value: key.filter,
      statement_id: key.statement,
      opposite_id: key.opposite,
      slot_id: key.inbound ? null : key.slot,
    })),
  });
  const byAddress = new Map<number, (typeof rows)[number]>();
  for (const row of rows) {
    if (row.address === null || row.address < 0 || row.address >= keys.length || byAddress.has(row.address))
      throw new Error('Invalid live relation membership address');
    byAddress.set(row.address, row);
  }
  return keys.map((_, address) => {
    const row = byAddress.get(address);
    return (
      row && {
        suppressed: row.suppressed,
        revision: row.source_revision,
        securityRevision: BigInt(row.source_security_revision),
      }
    );
  });
}

/** Use the same snapshot for coverage and the ordered seek. Null property means every property on this anchor. */
export async function pendingRelationRanges(client: Pick<PoolClient, 'query'>, ranges: readonly RelationRange[]) {
  if (!ranges.length) return [];
  return readPendingReceiver.run(client, { scopes: relationRangeInputs(ranges) });
}

export async function requireRelationRanges(
  client: Pick<PoolClient, 'query'>,
  ranges: readonly RelationRange[],
  identity: 'subject' | 'merged-member' = 'subject',
) {
  if ((await pendingRelationRanges(client, ranges)).length > 0)
    throw new SubjectProjectionPreparingError(identity, 'initial', 'context-relation-publication');
}
