import { fields } from '../command/main-protocol.ts';
import { routeOf } from '../route/contract.ts';
import { ERASURE_PARTICIPANTS } from './contract/erasure.ts';

export const MAIN_ERASURE_OWNERS = Object.freeze(
  ERASURE_PARTICIPANTS[1].filter((name) => name !== 'access' && name !== 'auth'),
);
type Owner = (typeof MAIN_ERASURE_OWNERS)[number];
type Retained = Readonly<{ store: string; fields: readonly string[]; purpose: string; expiresAt: string }>;
type Outcome = Readonly<{
  outcome: 'none' | 'erased';
  retained: readonly Retained[];
  resolutions: Readonly<Record<string, string>>;
}>;

export type MainErasureBarrier = Readonly<{ route: number; accountId: string; version: number; at: string }>;
export type MainErasureEvidence = MainErasureBarrier &
  Readonly<{
    receiptId: string;
    minimumAuthnEpoch: string;
    workflowUntil: string;
    revision: string;
    lateItems: boolean;
    outcomes: Readonly<Record<Owner, Outcome>>;
  }>;
export type MainErasureSender = (evidence: MainErasureEvidence, deadline: number) => Promise<true>;

const store = /^[A-Za-z_][A-Za-z0-9_]{0,63}(?:\.[A-Za-z_][A-Za-z0-9_]{0,63})?$/;
const field = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const postgresTime = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?[+-]\d\d(?::\d\d)?$/;
const jsonTime = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;

function positive(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

// Keep PostgreSQL's original text, including microseconds, for equality at both
// databases. Milliseconds here suffice only for comparison with a JS expiry.
function millis(value: string): number {
  // Date.parse normalizes invalid dates such as February 30 and hour 24.
  const date = value.slice(0, 10);
  const calendar = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(calendar.getTime()) || !calendar.toISOString().startsWith(date) || value.slice(11, 13) > '23')
    return NaN;
  return Date.parse(value.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
}

export function isMainErasureTime(value: unknown): value is string {
  return typeof value === 'string' && postgresTime.test(value) && Number.isFinite(millis(value));
}

function validOutcome(value: unknown, owner: Owner, barrier: number): value is Outcome {
  if (!fields(value, ['outcome', 'retained', 'resolutions'])) return false;
  const { outcome, retained, resolutions } = value;
  if (
    (outcome !== 'erased' && outcome !== 'none') ||
    !Array.isArray(retained) ||
    retained.length > 16 ||
    ((outcome === 'none' || owner === 'shared-history') && retained.length !== 0) ||
    !resolutions ||
    typeof resolutions !== 'object' ||
    Array.isArray(resolutions)
  )
    return false;
  // The owner stores canonical order. Reject changed identity, duplicate stores,
  // unrelated resolutions and resolutions predating their own exception.
  const expiry = new Map<string, number>();
  let previous = '';
  for (const entry of retained) {
    if (!fields(entry, ['store', 'fields', 'purpose', 'expiresAt'])) return false;
    const { store: name, fields: columns, purpose, expiresAt } = entry;
    if (
      typeof name !== 'string' ||
      !store.test(name) ||
      name <= previous ||
      !Array.isArray(columns) ||
      columns.length === 0 ||
      columns.length > 32 ||
      typeof purpose !== 'string' ||
      purpose.length < 1 ||
      purpose.length > 200 ||
      typeof expiresAt !== 'string' ||
      !(Date.parse(expiresAt) > barrier) ||
      new Date(expiresAt).toISOString() !== expiresAt
    )
      return false;
    let last = '';
    for (const column of columns) {
      if (typeof column !== 'string' || !field.test(column) || column < last) return false;
      last = column;
    }
    previous = name;
    expiry.set(name, Date.parse(expiresAt));
  }
  for (const [name, resolution] of Object.entries(resolutions)) {
    const due = expiry.get(name);
    if (
      due === undefined ||
      typeof resolution !== 'string' ||
      !jsonTime.test(resolution) ||
      !(millis(resolution) >= due)
    )
      return false;
  }
  return true;
}

export function parseMainErasureEvidence(value: unknown): MainErasureEvidence | null {
  if (
    !fields(value, [
      'route',
      'accountId',
      'version',
      'at',
      'receiptId',
      'minimumAuthnEpoch',
      'workflowUntil',
      'revision',
      'lateItems',
      'outcomes',
    ])
  )
    return null;
  const { route, accountId, version, at, receiptId, minimumAuthnEpoch, workflowUntil, revision, lateItems, outcomes } =
    value;
  if (
    typeof route !== 'number' ||
    typeof accountId !== 'string' ||
    routeOf(accountId) !== route ||
    typeof receiptId !== 'string' ||
    routeOf(receiptId) !== route ||
    version !== 1 ||
    !isMainErasureTime(at) ||
    !positive(minimumAuthnEpoch) ||
    !positive(workflowUntil) ||
    !positive(revision) ||
    typeof lateItems !== 'boolean' ||
    !fields(outcomes, [...MAIN_ERASURE_OWNERS])
  )
    return null;
  const barrier = millis(at);
  const accepted = {} as Record<Owner, Outcome>;
  for (const owner of MAIN_ERASURE_OWNERS) {
    const row = outcomes[owner];
    if (!validOutcome(row, owner, barrier)) return null;
    accepted[owner] = row;
  }
  const evidence = {
    route,
    accountId,
    version,
    at,
    receiptId,
    minimumAuthnEpoch,
    workflowUntil,
    revision,
    lateItems,
    outcomes: accepted,
  };
  // Eight retaining owners × 16 exceptions × 32 identifiers, with space left
  // in the private listener's 512 KiB envelope for the nonce and method.
  return Buffer.byteLength(JSON.stringify(evidence)) <= 510 * 1024 ? evidence : null;
}
