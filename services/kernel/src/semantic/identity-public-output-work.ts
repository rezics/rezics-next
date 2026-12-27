import { memoizedValue } from '../memoized.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import type { NativeCollectionWork } from '../library/collection-source-work.ts';
import {
  NATIVE_PUBLIC_OUTPUT_JOURNEYS,
  nativePublicOutputWorkDimensions,
} from '../library/native-public-output-bounds.ts';
import { repeatBound, sumBounds } from '@rezics/bounds';
import { nativePublicOutputFootprint } from '../library/native-public-output-work.ts';
import selectedCaptureSQL from './identity-public-output-selected-capture.sql';
import readableOriginalsSQL from './identity-public-output-readable-originals.sql';
import resumeSQL from './identity-public-output-resume.sql';
import supersededSQL from './identity-public-output-superseded.sql';
import releaseSizeSQL from './identity-public-output-release-size.sql';
import s0 from './identity-public-output-accepted.sql';
import s1 from './identity-public-output-insert.sql';
import s2 from './identity-public-output-progress.sql';
import s3 from './identity-public-output-progress-start.sql';
import s4 from './identity-public-output-component.sql';
import s5 from './identity-public-output-plan.sql';
import s6 from './identity-public-output-page.sql';
import s7 from './identity-public-output-original.sql';
import s8 from './identity-public-output-advance.sql';
import s9 from './identity-public-output-scope-start.sql';
import s10 from './identity-public-output-scope.sql';
import scopeReadSQL from './identity-public-output-scope-read.sql';
import s11 from './identity-public-output-scope-seal.sql';
import s12 from './identity-public-output-seal.sql';
import s13 from './identity-public-output-seal-insert.sql';
import s14 from './identity-public-output-fence.sql';
import s15 from './identity-public-output-fence-insert.sql';
import s16 from './identity-public-output-prefix.sql';
import s17 from './identity-public-output-membership.sql';
import s18 from './identity-public-output-definition-size.sql';
import s19 from './identity-public-output-mapping.sql';
import s20 from './identity-public-output-cut-group.sql';
import s21 from './identity-public-output-cut-group-read.sql';
import s22 from './identity-public-output-cut-slot.sql';
import s23 from './identity-public-output-cut-slot-lock.sql';
import s24 from './identity-public-output-cut-bridge.sql';
import s25 from './identity-public-output-cut-bridge-lock.sql';
import s26 from './identity-public-output-cut-member.sql';
import s27 from './identity-public-output-cut-insert.sql';
import s28 from './identity-public-output-cut.sql';
import s29 from './identity-public-output-cut-release.sql';
import s30 from './identity-public-output-cut-released.sql';
import s31 from './identity-public-output-release-setting.sql';
import s32 from './identity-public-output-disposition.sql';
import s33 from './identity-public-output-disposition-insert.sql';
import s34 from './identity-public-output-transition.sql';
import s35 from './identity-public-output-admissions.sql';
import s36 from './identity-public-output-consumer.sql';
import s37 from './identity-public-output-plans.sql';
import s38 from './identity-public-output-close-progress.sql';
import existingSQL from './identity-public-output-existing.sql';
import dispositionLocatorSQL from './identity-public-output-disposition-locator.sql';
import cutLiveSQL from './identity-public-output-cut-live.sql';
import inverseCommitSQL from './deletion/platform-native-inverse-commit.sql';
import inversePrearmSQL from './deletion/platform-native-inverse-prearm.sql';
import inverseScopeSQL from './deletion/platform-native-inverse-scope.sql';
import prearmAttemptSQL from './identity-public-output-prearm-attempt.sql';
import prearmUnsafeSQL from './identity-public-output-prearm-unsafe.sql';
import prearmAttemptInsertSQL from './identity-public-output-prearm-attempt-insert.sql';
import prearmReceiptInsertSQL from './identity-public-output-prearm-receipt-insert.sql';
import prearmReceiptSQL from './identity-public-output-prearm-receipt.sql';
import prearmCancelledSQL from './identity-public-output-prearm-cancelled.sql';
import ticketSQL from './identity-epoch-prearm-ticket.sql';
import gateStartSQL from './identity-public-output-gate-start.sql';
import gateCloseSQL from './identity-public-output-gate-close.sql';
import gateSQL from './identity-public-output-gate.sql';
import stageSQL from './identity-public-output-stage.sql';
import timeSQL from '../command/time.sql';
import initializeTimeSQL from '../command/initialize-time.sql';
import fenceSQL from '../command/fence.sql';
import noEffectFenceSQL from '../command/no-effect-fence.sql';
import nativeSQL from './identity-epoch-store-insert-native-commit.sql';
import regSQL from './public-filter-source-binding-register.sql';
import defineSQL from './public-filter-source-binding-define.sql';
import lookupSQL from './public-filter-source-binding-lookup.sql';
import definitionSQL from './public-filter-source-binding-definition.sql';
import existsSQL from './definitions-exists.sql';
import releaseSQL from './definitions-read.sql';
import readStatementTimeout from './read-statement-timeout.sql';
import restoreStatementTimeout from './restore-statement-timeout.sql';
import ownersSQL from './identity-epoch-read-owners.sql';
import sourcesSQL from './identity-epoch-read-sources.sql';
import pendingSQL from './identity-epoch-read-pending.sql';
import currentSQL from './identity-terminal-closure-current.sql';

export const sealedVisitorLimit = 150; // Includes the EOF probe.
const maxDefinitionBytes = 2097152;
const acceptedOverhead = 16384 + 1024; // Binding and scalar columns.
const acceptedKey = (partition: number, captureId: string) => `public-output-accepted:${partition}:${captureId}`;

/** The selected locator reads only the stored length of this immutable acceptance. */
export function admitAcceptedDefinitionSize(
  work: NativeCollectionWork,
  partition: number,
  captureId: string,
  bytes: number | null,
) {
  if (bytes === null || !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > maxDefinitionBytes) return false;
  work.admitResultBytes(acceptedKey(partition, captureId), bytes);
  return true;
}

type Plan = readonly [
  metadata: number,
  rows: number,
  points: number,
  bytes: number,
  candidates: number,
  witnesses: number,
  empty: number,
  statements?: number,
];
function plans() {
  return memoizedValue(
    plans,
    () =>
      new Map<string, Plan>([
        [supersededSQL.sql, [2, 16, 2, 128, 0, 0, 2]],
        [resumeSQL.sql, [1, 8, 1, 128, 0, 0, 1]],
        [releaseSizeSQL.sql, [1, 8, 1, 64, 0, 0, 1]],
        [selectedCaptureSQL.sql, [9, 72, 9, 576, 0, 0, 5]],
        [readableOriginalsSQL.sql, [101, 808, 1, 12288, 101, 0, 1]],
        [stageSQL.sql, [17, 168, 21, 32768, 0, 0, 3, 3]],
        [gateSQL.sql, [6, 48, 6, 1024, 0, 0, 1]],
        [gateCloseSQL.sql, [5, 56, 7, 1024, 0, 0, 2, 2]],
        [gateStartSQL.sql, [3, 48, 6, 32768, 0, 0, 2, 2]],
        [existingSQL.sql, [1, 8, 1, 64, 0, 0, 1]],
        [dispositionLocatorSQL.sql, [1, 8, 1, 256, 0, 0, 1]],
        [cutLiveSQL.sql, [2, 16, 2, 64, 0, 0, 1]],
        [inverseCommitSQL.sql, [1, 8, 1, 128, 0, 0, 1]],
        [inversePrearmSQL.sql, [1, 16, 2, 256, 0, 0, 1]],
        [inverseScopeSQL.sql, [1, 16, 2, 256, 0, 0, 1]],
        [prearmAttemptSQL.sql, [1, 8, 1, 1024, 0, 0, 1]],
        [prearmUnsafeSQL.sql, [2, 32, 4, 512, 0, 0, 3, 3]],
        [prearmAttemptInsertSQL.sql, [4, 48, 6, 4096, 0, 0, 5, 5]],
        [prearmReceiptInsertSQL.sql, [2, 32, 4, 512, 0, 0, 3, 3]],
        [prearmReceiptSQL.sql, [4, 32, 4, 256, 0, 0, 1]],
        [prearmCancelledSQL.sql, [4, 32, 4, 64, 0, 0, 1]],
        [ticketSQL.sql, [12, 96, 12, 6144, 0, 0, 1]],

        [s0.sql, [5, 40, 5, maxDefinitionBytes + acceptedOverhead, 0, 0, 1]],
        [s1.sql, [5, 64, 8, 32768, 0, 0, 3, 3]],
        [s2.sql, [1, 8, 1, 66304, 0, 0, 1]],
        [s3.sql, [0, 24, 3, 64, 0, 0, 1]],
        [s4.sql, [1, 8, 1, 128, 0, 0, 1]],
        [s5.sql, [1, 24, 3, 131072, 0, 0, 2, 2]],
        [s6.sql, [7, 88, 11, 131072, 0, 0, 6, 6]],
        [s7.sql, [0, 256, 32, 4096, 0, 0, 1]],
        [s8.sql, [1, 24, 3, 131072, 0, 0, 2, 2]],
        [s9.sql, [2, 32, 4, 32768, 0, 0, 3, 3]],
        [s10.sql, [1, 8, 1, 9216, 0, 0, 1]],
        [scopeReadSQL.sql, [1, 8, 1, 9216, 0, 0, 1]],
        [s11.sql, [2, 32, 4, 32768, 0, 0, 3, 3]],
        [s12.sql, [4, 32, 4, 512, 0, 0, 1]],
        [s13.sql, [7, 88, 11, 131072, 0, 0, 6, 6]],
        [s14.sql, [4, 32, 4, 256, 0, 0, 1]],
        [s15.sql, [3, 48, 6, 1024, 0, 0, 2, 2]],
        [s16.sql, [101, 808, 1, 6464, 101, 0, 1]],
        [s17.sql, [100, 800, 100, 6400, 100, 0, 1]],
        [s18.sql, [2, 16, 2, 128, 0, 0, 1]],
        [s19.sql, [1, 8, 1, 256, 0, 0, 1]],
        [s20.sql, [2, 16, 2, 512, 0, 0, 1]],
        [s21.sql, [2, 16, 2, 512, 0, 0, 1]],
        [s22.sql, [0, 16, 2, 0, 0, 0, 1]],
        [s23.sql, [1, 8, 1, 256, 0, 0, 1]],
        [s24.sql, [5, 80, 10, 1024, 0, 0, 6, 6]],
        [s25.sql, [2, 16, 2, 256, 0, 0, 1]],
        [s26.sql, [1, 8, 1, 64, 0, 0, 1]],
        [s27.sql, [12, 192, 24, 16384, 0, 1, 9, 9]],
        [s28.sql, [8, 64, 8, 768, 0, 1, 1]],
        [s29.sql, [3, 64, 8, 1024, 0, 0, 2, 2]],
        [s30.sql, [4, 32, 4, 64, 0, 0, 1]],
        [s31.sql, [0, 0, 0, 64, 0, 0, 0]],
        [s32.sql, [8, 64, 8, 32768, 0, 0, 1]],
        [s33.sql, [14, 136, 17, 32768, 0, 0, 3, 3]],
        [s34.sql, [14, 136, 17, 32768, 0, 0, 3, 3]],
        [s35.sql, [1, 8, 1, 64, 0, 0, 1]],
        [s36.sql, [9, 104, 13, 131072, 0, 0, 8, 8]],
        [s37.sql, [1, 8, 1, 66560, 0, 0, 1]],
        [s38.sql, [1, 24, 3, 131072, 0, 0, 2, 2]],
        [timeSQL.sql, [1, 8, 1, 128, 0, 0, 1]],
        [initializeTimeSQL.sql, [1, 8, 1, 128, 0, 0, 1]],
        [fenceSQL.sql, [0, 40, 5, 128, 0, 0, 1]],
        [noEffectFenceSQL.sql, [0, 8, 1, 128, 0, 0, 1]],
        [nativeSQL.sql, [1, 32, 4, 128, 0, 0, 1]],
        [regSQL.sql, [2, 32, 4, 256, 0, 0, 1]],
        [defineSQL.sql, [3, 40, 5, 128, 0, 0, 1]],
        // The keyed lookup can return the retained definition before registration.
        [lookupSQL.sql, [4, 32, 4, -1, 0, 0, 1]],
        [definitionSQL.sql, [3, 24, 3, -1, 0, 0, 1]],
        // Revalidating a cached release bounds the statement and restores the connection's prior timeout.
        [readStatementTimeout.sql, [1, 8, 1, 1024, 0, 0, 1]],
        [restoreStatementTimeout.sql, [1, 8, 1, 512, 0, 0, 1]],
        [existsSQL.sql, [1, 8, 1, 128, 0, 0, 1]],
        [releaseSQL.sql, [1, 8, 1, -2, 0, 0, 1]],
        [ownersSQL.sql, [1, 8, 1, 256, 0, 0, 1]],
        [sourcesSQL.sql, [400, 400, 400, 102400, 0, 0, 1]],
        [pendingSQL.sql, [100, 100, 100, 25600, 0, 0, 1]],
        [currentSQL.sql, [200, 200, 200, 25600, 0, 0, 1]],
      ]),
  );
}
const controls = new Set([
  'BEGIN ISOLATION LEVEL SERIALIZABLE',
  'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
  'BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY',
  'COMMIT',
  'ROLLBACK',
  "SET LOCAL lock_timeout = '200ms'",
]);
/** Literal owners only. Unknown SQL refuses before dispatch. Cleanup is reserved by the instrumenter at BEGIN.
 * Rows are logical operation bounds, including dispatched failures and constraint-trigger indexed probes.
 * Result bodies are constrained at the writer, or admitted by a preceding immutable size point.
 */
export function outputCaptureFootprint(
  work: NativeCollectionWork,
  sql: string,
  values: readonly unknown[],
  originalLimit = 101,
): WorkDimensions | undefined {
  // Reylo appends this source comment before the final semicolon of dispatched statements.
  // Recognize the original literal and continue charging the full dispatched text below.
  const statement = sql.replace(/[ \n]\/\*file='(?:[\w.%!()*~-]|\\')*'\*\/(?=;?$)/, '');
  const control = controls.has(statement) || /^SET LOCAL statement_timeout = '[1-9][0-9]*ms'$/.test(statement);
  let plan = plans().get(statement);
  if (!plan && !control) return nativePublicOutputFootprint(statement, values, work);
  if (!plan) plan = [0, 0, 0, 0, 0, 0, 0];
  let [identityMetadataRows, nativeRows, nativePoints, bytes, candidateKeys, witnessKeys, emptySeeks, statements = 1] =
    plan;
  if (statement === s0.sql && typeof values[0] === 'number' && typeof values[1] === 'string') {
    const size = work.resultByteBound(acceptedKey(values[0], values[1]));
    if (size !== undefined) bytes = size + acceptedOverhead;
  }
  if (bytes === -1) {
    const bound = work.resultByteBound('public-output-definition');
    if (bound === undefined) return undefined;
    bytes = bound;
  }
  if (bytes === -2) {
    const bound = work.resultByteBound('public-output-release');
    if (bound === undefined) return undefined;
    bytes = bound;
  }
  // Array arguments retain their caller's smaller page bounds, including zero-key calls.
  if (statement === ownersSQL.sql) {
    const n = (values[0] as unknown[]).length;
    if (n > 100) return undefined;
    identityMetadataRows = n;
    nativeRows = n * 8;
    nativePoints = n;
    bytes = n * 256;
    emptySeeks = n;
  }
  if (statement === sourcesSQL.sql) {
    const n = (values[0] as unknown[]).length;
    identityMetadataRows = n * 4;
    nativeRows = n * 32;
    nativePoints = n * 4;
    bytes = n * 1024;
    emptySeeks = n * 4;
  }
  if (statement === pendingSQL.sql) {
    const n = (values[0] as unknown[]).length;
    identityMetadataRows = n;
    nativeRows = n * 8;
    nativePoints = n;
    bytes = n * 256;
    emptySeeks = n;
  }
  if (statement === currentSQL.sql) {
    const [partitions, terminals, originals] = values;
    if (!Array.isArray(partitions) || !Array.isArray(terminals) || !Array.isArray(originals)) return undefined;
    const n = partitions.length;
    if (n > 100 || terminals.length !== n || originals.length !== n) return undefined;
    // Each selected key has four bounded native probes and one closure row.
    identityMetadataRows = n * 4;
    nativeRows = n * 16;
    nativePoints = n * 4;
    bytes = n * 2048;
    emptySeeks = n * 4;
  }
  if (statement === s16.sql) {
    const n = Number(values[3]);
    if (!Number.isInteger(n) || n < 1 || n > 101) return undefined;
    identityMetadataRows = n;
    nativeRows = n * 8;
    candidateKeys = n;
    bytes = n * 64;
  }
  if (statement === readableOriginalsSQL.sql) {
    const n = Number(values[4]);
    if (!Number.isInteger(originalLimit) || originalLimit > sealedVisitorLimit) return undefined;
    if (!Number.isInteger(n) || n < 1 || n > originalLimit) return undefined;
    identityMetadataRows = n;
    nativeRows = n * 8;
    candidateKeys = n;
    bytes = n * 120;
  }
  if (statement === s17.sql) {
    const n = (values[2] as unknown[]).length;
    if (n > 100) return undefined;
    identityMetadataRows = n;
    nativeRows = n * 8;
    nativePoints = n;
    candidateKeys = n;
    bytes = n * 64;
    emptySeeks = n;
  }
  if (statement === noEffectFenceSQL.sql && values[2] != null && values[2] !== 'null') return undefined;
  if (statement === fenceSQL.sql) {
    const events = typeof values[1] === 'string' ? JSON.parse(values[1]) : values[1];
    if (
      !Array.isArray(events) ||
      events.length !== 1 ||
      events[0]?.type !== 'com.rezics.semantic.public-output.capture.v1' ||
      (values[3] != null && values[3] !== 'null') ||
      (values[4] != null && values[4] !== 'null')
    )
      return undefined;
  }
  const input = JSON.stringify(values, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
  return {
    candidateKeys,
    identityMetadataRows,
    nativeRows,
    nativePoints,
    witnessKeys,
    statements,
    bytes: bytes + Buffer.byteLength(sql) + Buffer.byteLength(input),
    emptySeeks,
  };
}

/** The reader visits one Collection home, with a selected capture lookup, accepted/scope/lock/fence/seal points,
 * one bounded original range and all transaction controls. Each repeated currentness pass pays again. */
export function publicOutputReadWork(visits: number): WorkDimensions {
  const native = NATIVE_PUBLIC_OUTPUT_JOURNEYS();
  return nativePublicOutputWorkDimensions(
    repeatBound(
      sumBounds(native.revalidate, native.lock, native.frozenRead, native.frozenSuccessor, {
        candidateKeys: 101,
        nativeRows: 1024,
        identityMetadataRows: 132,
        emptySeeks: 16,
        nativePoints: 32,
        witnessKeys: 0,
        statements: 16,
        bytes: 2146304,
        engineRequests: 0,
      }),
      visits,
    ),
  );
}

/** A worker call takes at most one acceptance, eight-key page, or seal. The Source subcalls reserve
 * their Library declarations; the Semantic envelope includes two accepted/definition reads, repeated
 * mapping snapshots, up to sixteen original/terminal cuts, native event fences and cleanup controls. */
export function publicOutputAdvanceWork(): WorkDimensions {
  const native = NATIVE_PUBLIC_OUTPUT_JOURNEYS();
  return nativePublicOutputWorkDimensions(
    sumBounds(native.bindNew, native.read, repeatBound(sumBounds(native.revalidate, native.lock), 3), {
      candidateKeys: 100,
      nativeRows: 4096 + 16 * 512,
      identityMetadataRows: 512 + 16 * 64,
      emptySeeks: 512 + 16 * 64,
      nativePoints: 512 + 16 * 64,
      witnessKeys: 16 * 4,
      statements: 128 + 16 * 48,
      bytes: 8 * 2097152 + 16 * 131072,
      engineRequests: 0,
    }),
  );
}

/** Cancellation funds a retained page (at most sixteen cut releases) or one native transition.
 * The exact supersession check, repeated accepted/gate reads, and Core fences share this caller frame. */
export function publicOutputRetireWork(): WorkDimensions {
  return nativePublicOutputWorkDimensions(
    sumBounds({ ...publicOutputAdvanceWork(), engineRequests: 0 }, NATIVE_PUBLIC_OUTPUT_JOURNEYS().release),
  );
}

export function publicOutputFrozenCaptureWork(): WorkDimensions {
  const native = NATIVE_PUBLIC_OUTPUT_JOURNEYS();
  return nativePublicOutputWorkDimensions(
    sumBounds(
      { ...publicOutputAdvanceWork(), engineRequests: 0 },
      repeatBound(native.frozenRead, 3),
      repeatBound(native.frozenOrigin, 2),
    ),
  );
}

export function publicOutputFreezeWork(): WorkDimensions {
  const native = NATIVE_PUBLIC_OUTPUT_JOURNEYS();
  return nativePublicOutputWorkDimensions(
    sumBounds(
      { ...publicOutputAdvanceWork(), engineRequests: 0 },
      native.frozenRead,
      native.frozenSuccessor,
      native.transfer,
    ),
  );
}
