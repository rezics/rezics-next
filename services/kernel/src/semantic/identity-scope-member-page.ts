import { memoizedValue } from '../memoized.ts';
import { NativeCollectionWork } from '../library/collection-native-work.ts';
import { nativeMemberCaptureBound } from '../library/native-source-custody-bounds.ts';
import type { NativeSourceFrontier } from '../library/native-source-custody.ts';
import type { WorkAllowance, WorkDimensions, WorkReceipt } from '../library/contract/work-dimensions.ts';
import type { IdentityScopeKey } from './identity-scope-types.ts';

// The first outer finish already spends one of the 100 raw keys. This is a
// durable page width. A change must still replay previously committed widths.
const width = 99;

export function isCuratedRegistration(key: IdentityScopeKey): boolean {
  return (
    key.scopeId === 'collection-source' &&
    key.source.kind === 'library' &&
    key.source.identity.scope === 'curated' &&
    /^collection-source:[0-9a-f]{64}$/.test(key.source.identity.effectKey)
  );
}

/** Member starts at zero. Only a full page can leave the frontier on member.
 * A lost reply can put native custody exactly one page ahead of this cursor. */
export function memberCaptureLimit(frontier: NativeSourceFrontier | null): number {
  if (frontier === null) return width;
  const { driver, version, scanned } = frontier;
  if (driver !== 'member' || !Number.isSafeInteger(version) || version < 1) return 0;
  if (scanned === String(version)) return 1;
  return scanned === String(BigInt(version) * BigInt(width)) ? width : 0;
}

const axes = [
  'candidateKeys',
  'nativeRows',
  'nativePoints',
  'identityMetadataRows',
  'emptySeeks',
  'witnessKeys',
  'statements',
  'bytes',
] as const;

// A summary has two 4096-byte JSON values, a 2048-byte allowance, a native
// frontier (512/64 characters), fixed scalars and framing. Allow 32 KiB per
// projection or bound JSON write, including the surrounding SQL and binds.
const summaryBytes = 32 * 1024;

function sql(rows: number, points: number, statements: number, bytes: number): WorkDimensions {
  return {
    nativeRows: rows,
    nativePoints: points,
    emptySeeks: points,
    statements,
    bytes,
    candidateKeys: 0,
    witnessKeys: 0,
    identityMetadataRows: 0,
  };
}

/** The entry pays both released head reads including RR setup and both terminal
 * slots. Register also admits owner, insert/conflict, locked head and replacement
 * update with consumer guards. Command controls and associations have their own
 * single-attempt prepayment. Replacement basis composes separately on this ledger. */
export function memberEntry(allowance: WorkAllowance, deadline: number, operation: 'register' | 'repair') {
  const work = new NativeCollectionWork(allowance, deadline);
  const cost = operation === 'register' ? sql(96, 32, 14, 5 * summaryBytes) : sql(32, 8, 10, 2 * summaryBytes);
  if (axes.some((axis) => work.available(axis) < cost[axis])) return null;
  const entry = work.reserve(cost);
  entry.dispatch();
  entry.settle();
  return work;
}

function transferCost(limit: number) {
  // Locked head plus frontier update. Per UUID pay unnest, both guard
  // probes, key conflict and the PK/unresolved writes even on conflict.
  return sql(48 + 16 * limit, 12 + 5 * limit, 3, 2 * summaryBytes + 40 * limit);
}

function pageBound(limit: number) {
  return limit === width
    ? memoizedValue(pageBound, () => nativeMemberCaptureBound(width))
    : nativeMemberCaptureBound(limit);
}

export function canOpenMemberCapture(work: NativeCollectionWork, limit = width): boolean {
  const page = pageBound(limit);
  const transfer = transferCost(limit);
  return axes.every((axis) => work.available(axis) >= page[axis] + transfer[axis]);
}

/** The caller settles this same reservation even on failed native dispatch,
 * serialization failure or lost command response. */
export function memberFailure(work: NativeCollectionWork | undefined) {
  return (error: unknown): never => {
    if (work && error instanceof Error)
      Object.defineProperty(error, 'work', { value: work.receipt(), configurable: true });
    throw error;
  };
}

/** Hold the complete transfer before native custody advances. Charge the
 * transfer only on a returned page, before dispatching the single Source command. */
export async function captureMembers<T extends { status: string; work: WorkReceipt }>(
  work: NativeCollectionWork,
  limit: number,
  capture: (allowance: WorkAllowance) => Promise<T>,
): Promise<T> {
  const transfer = transferCost(limit);
  const group = work.transferChildren({ page: pageBound(limit), transfer });
  try {
    const result = await group.children.page.compose(capture);
    if (result.status === 'pending') {
      const debit = group.children.transfer.reserve(transfer);
      debit.dispatch();
      debit.settle();
    }
    return result;
  } finally {
    group.finish();
  }
}
