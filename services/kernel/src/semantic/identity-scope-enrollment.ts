import type { CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import type { NativeCollectionWork } from '../library/collection-native-work.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import page from './identity-scope-enrollment-page.sql';
import advance from './identity-scope-enrollment-advance.sql';

export const enrollmentWidth = 5;

type Address = Readonly<{ partition_no: number; source_key: string; scope_id: string; registration: string }>;
export type Destination = Readonly<{ original: string; home: number; group: string; generation: string }>;
export type Settlement = Destination & Readonly<{ receipt: string }>;
type Forward = {
  original: string | null;
  eligible: boolean | null;
  directory_home: number | null;
  directory_group: string | null;
  directory_generation: string | null;
};

function bound(keys: number, rows: number, points: number, statements: number, kib: number): WorkDimensions {
  return {
    candidateKeys: keys,
    nativeRows: rows,
    nativePoints: points,
    emptySeeks: points,
    statements,
    bytes: kib * 1024,
    witnessKeys: 0,
    identityMetadataRows: 0,
  };
}

// One ordered unresolved range including a miss, checkout and both exits.
const selection = (width: number) => bound(width, 16 + 2 * width, 8 + width, 6, 8);

// Two released reads (hints and committed proofs), two locked Source heads,
// both array writes and the consumer guards. An empty page pays the ready
// command body only. The native hold is composed separately on the same work.
const body = (count: number) =>
  count === 0
    ? bound(0, 64, 24, 6, 64)
    : bound(0, 240 + 512 * count, 128 + 160 * count, 32 + 24 * count, 128 + 128 * count);

const axes = Object.keys(selection(1)) as (keyof WorkDimensions)[];
function debit(work: NativeCollectionWork, cost: WorkDimensions) {
  const operation = work.reserve(cost);
  operation.dispatch();
  operation.settle();
}

/** The current registration entry is already paid. Never infer completion
 * from a zero-width seek or use historical custody to buy the next packet. */
export function fundEnrollment(work: NativeCollectionWork, hooks: number): number {
  if (!Number.isSafeInteger(hooks) || hooks > enrollmentWidth) return 0;
  for (let width = hooks; width > 0; width--) {
    const seek = selection(width);
    const packet = body(width);
    if (axes.every((axis) => work.available(axis) >= seek[axis] + packet[axis])) {
      debit(work, seek);
      return width;
    }
  }
  return 0;
}

export async function readEnrollmentPage(
  tx: CommandTransaction,
  address: Address,
  width: number,
  work: NativeCollectionWork,
) {
  if (!Number.isSafeInteger(width) || width < 1 || width > enrollmentWidth)
    throw new TypeError('Invalid enrollment width');
  const result = await tx.query<Forward>(page.sql, nativeQueryValues(page, { ...address, width }));
  if (result.rows.length > width) throw new TypeError('Enrollment range exceeded its bound');
  debit(work, body(result.rows.length));
  return result.rows;
}

/** Short writes must roll back the command, including all successful siblings. */
export async function writeEnrollment(
  tx: CommandTransaction,
  address: Address,
  entries: readonly (Destination | Settlement)[],
) {
  if (!entries.length || entries.length > enrollmentWidth) return false;
  const originals = entries.map((entry) => entry.original);
  const result = await tx.query<{ original: string }>(
    advance.sql,
    nativeQueryValues(advance, {
      ...address,
      originals,
      homes: entries.map((entry) => entry.home),
      terminals: entries.map((entry) => entry.group),
      generations: entries.map((entry) => entry.generation),
      receipts: entries.map((entry) => ('receipt' in entry ? entry.receipt : '')),
    }),
  );
  const expected = new Set(originals);
  return (
    expected.size === originals.length &&
    result.rowCount === originals.length &&
    result.rows.every((row) => expected.delete(row.original)) &&
    expected.size === 0
  );
}
