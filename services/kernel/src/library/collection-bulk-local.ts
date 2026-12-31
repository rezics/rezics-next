import { isDeepStrictEqual } from 'node:util';
import { partitionOf, routeOf } from '../route/route.ts';
import type { BulkAdmission, TargetCommand, TargetEvidence } from './bulk-contract.ts';

/** Only a target committing its evidence in the same transaction as its
 * initiating manifest can issue this private receipt. Equal partitions alone
 * do not prove that the two resources have the same home. */
export function localBulkEvidence(
  command: TargetCommand,
  action: BulkAdmission['action'],
  value: TargetEvidence,
) {
  const { source, target, receipt } = command;
  const route = source.route;
  const collection = action === 'add_to_collection' || action === 'remove_from_collection';
  if (
    routeOf(source.id) !== route ||
    routeOf(receipt.principalId) !== route ||
    receipt.partition !== partitionOf(route) ||
    receipt.commandKind !== 'library.collectionBulk.target' ||
    receipt.key !== `${source.id}:${target.ordinal}` ||
    target.operationId !== source.id ||
    (target.kind === 'occurrence') !== (action === 'remove_from_collection') ||
    (collection ? !target.collectionId || routeOf(target.collectionId) !== route : target.collectionId !== undefined) ||
    value.transactionId === null ||
    value.operationId !== source.id ||
    value.ordinal !== target.ordinal ||
    value.sourceDigest !== command.sourceDigest ||
    !isDeepStrictEqual(value.receipt, receipt)
  )
    throw new TypeError('Invalid local bulk receipt');
  return { ...value, localTarget: { action, route } };
}

/** A receipt from another route cannot stand in for a locally settled target,
 * including when the two routes are served by the same partition. */
export function matchesBulkReceiptHome(
  command: TargetCommand,
  action: BulkAdmission['action'],
  value: TargetEvidence,
) {
  if (command.target.collectionId && routeOf(command.target.collectionId) !== command.source.route)
    return !Object.hasOwn(value, 'localTarget');
  try {
    return isDeepStrictEqual(localBulkEvidence(command, action, value), value);
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}
