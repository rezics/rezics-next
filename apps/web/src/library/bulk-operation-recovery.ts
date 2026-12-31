import { hasAudience, usesCollection } from './bulk-collection-destination';
import type { BulkOperation, BulkOutcomes, BulkOutcomePageRead } from './bulk-operation-recovery-native';

export type LibraryBulkOperation = BulkOperation;
export type LibraryBulkOutcome = BulkOutcomes['outcomes'][number];
export type LibraryBulkCancelIntent = {
  operationId: string;
  sender: string;
  idempotencyKey: string;
  locale: string;
  capture: string;
};
export type LibraryBulkRecoveryRead =
  | { state: 'available'; operation: LibraryBulkOperation; outcomes: LibraryBulkOutcome[]; next: string | null }
  | { state: 'expired' | 'forbidden' | 'invalid' | 'unavailable'; operationId: string };
export type LibraryBulkOutcomePageRead = BulkOutcomePageRead;
export type LibraryBulkRecoveryStatus = 'unattempted' | 'running' | 'skipped' | 'failed' | 'success';

export function bulkRecoveryStatus(outcome: LibraryBulkOutcome): LibraryBulkRecoveryStatus {
  switch (outcome.state) {
    case 'pending':
      return 'unattempted';
    case 'reconciling':
      return 'running';
    case 'applied':
      return 'success';
    case 'no_effect':
    case 'conflict':
    case 'cancelled':
      return 'skipped';
    case 'denied':
    case 'failed':
      return 'failed';
  }
}

/** Recovery only has the original stored operation. Never infer its audience from the current Collection. */
export function hasOperationDestination(operation: BulkOperation) {
  if (!usesCollection(operation)) return true;
  return (
    typeof operation.collectionId === 'string' &&
    !!operation.collectionId.trim() &&
    hasAudience(operation.destinationVisibility)
  );
}

export function retainsOperationDestination(previous: BulkOperation, next: BulkOperation) {
  if (!usesCollection(previous)) return !usesCollection(next);
  return (
    next.action === previous.action &&
    hasOperationDestination(previous) &&
    next.collectionId === previous.collectionId &&
    next.destinationVisibility === previous.destinationVisibility
  );
}

export function canCancelBulkOperation(operation: LibraryBulkOperation): boolean {
  return !operation.cancelRequested && (operation.phase === 'preview' || operation.phase === 'applying');
}

export function isCurrentBulkRecoveryAddress(
  addressOperationId: string,
  requestedOperationId: string,
  authorized: boolean,
): boolean {
  return authorized && addressOperationId === requestedOperationId;
}

/** Accept a page only for the still-current address, authority and native cursor. */
export function appendBulkOutcomePage(input: {
  addressOperationId: string;
  authorized: boolean;
  requestedOperationId: string;
  requestedCursor: string;
  current: LibraryBulkRecoveryRead;
  page: BulkOutcomes;
}): LibraryBulkRecoveryRead {
  const { addressOperationId, authorized, requestedOperationId, requestedCursor, current, page } = input;
  if (
    !authorized ||
    addressOperationId !== requestedOperationId ||
    current.state !== 'available' ||
    current.operation.id !== requestedOperationId ||
    current.next !== requestedCursor
  )
    return current;
  return { ...current, outcomes: page.outcomes, next: page.next };
}

/** Coordinates only; a staged request never changes the accepted path until success. */
export class BulkOutcomeWindows {
  cursor: string | undefined;
  predecessors: Array<string | undefined> = [];
  target: { cursor: string | undefined; kind: 'next' | 'previous' | 'first' | 'refresh' } | undefined;
  stage(kind: 'next' | 'previous' | 'first' | 'refresh', next?: string | null) {
    const cursor =
      kind === 'first'
        ? undefined
        : kind === 'previous'
          ? this.predecessors.at(-1)
          : kind === 'next'
            ? (next ?? undefined)
            : this.cursor;
    this.target = { cursor, kind };
    return this.target;
  }
  commit(target: NonNullable<BulkOutcomeWindows['target']>) {
    if (this.target !== target) return false;
    if (target.kind === 'next') this.predecessors = [...this.predecessors, this.cursor].slice(-8);
    if (target.kind === 'previous') this.predecessors.pop();
    if (target.kind === 'first') this.predecessors = [];
    this.cursor = target.cursor;
    this.target = undefined;
    return true;
  }
}
