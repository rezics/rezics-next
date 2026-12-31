import { fields } from '../command/main-protocol.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/contract.ts';
import { ERASURE_PARTICIPANT_VERSION } from './contract/erasure.ts';
import { isMainErasureTime } from './main-erasure-contract.ts';

export const MAIN_LIFECYCLE_PAGE_SIZE = 32;
export type MainLifecycleRequest = Readonly<{ partition: number; after: string }>;
export type MainErasure = Readonly<{
  route: number;
  accountId: string;
  version: number;
  at: string;
  minimumAuthnEpoch: string;
  receiptId: string;
  priorOperatorAccountId: string | null;
  transactionId: string | null;
  /** Platform completed the deletion before Main could hold data. */
  retiredBeforeEnrollment: boolean;
}>;
type LifecycleRow = Readonly<{
  accountId: string;
  kind: 'actor' | 'organization';
  state: 'pending' | 'active' | 'suspended' | 'deleted';
  fenced: boolean;
  minimumAuthnEpoch: string;
  transactionId: string;
  revision: string;
  attribution: Readonly<{ handle: string | null; displayName: string | null; automated: boolean }> | null;
  erasure: MainErasure | 'registration-expired' | null;
}>;
export type MainLifecyclePage = MainLifecycleRequest &
  Readonly<{ epoch: number; rows: readonly LifecycleRow[]; more: boolean }>;
export type MainLifecycleReader = (request: MainLifecycleRequest, deadline: number) => Promise<MainLifecyclePage>;

function ordinal(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function uuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

function originalErasure(value: unknown, accountId: string, floor: string): value is MainErasure {
  if (
    !fields(value, [
      'route',
      'accountId',
      'version',
      'at',
      'minimumAuthnEpoch',
      'receiptId',
      'priorOperatorAccountId',
      'transactionId',
      'retiredBeforeEnrollment',
    ])
  )
    return false;
  const { route, version, at, minimumAuthnEpoch, receiptId, priorOperatorAccountId, transactionId } = value;
  return (
    value.accountId === accountId &&
    route === routeOf(accountId) &&
    version === ERASURE_PARTICIPANT_VERSION &&
    typeof value.retiredBeforeEnrollment === 'boolean' &&
    (!value.retiredBeforeEnrollment || transactionId === null) &&
    isMainErasureTime(at) &&
    ordinal(minimumAuthnEpoch) &&
    BigInt(minimumAuthnEpoch) <= BigInt(floor) &&
    typeof receiptId === 'string' &&
    routeOf(receiptId) === route &&
    (priorOperatorAccountId === null ||
      (typeof priorOperatorAccountId === 'string' && routeOf(priorOperatorAccountId) !== null)) &&
    (transactionId === null ? priorOperatorAccountId === null : uuid(transactionId))
  );
}

export function parseMainLifecycleRequest(value: unknown): MainLifecycleRequest | null {
  if (!fields(value, ['partition', 'after'])) return null;
  const { partition, after } = value;
  if (typeof partition !== 'number' || !Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    return null;
  if (after !== '0' && !ordinal(after)) return null;
  return { partition, after };
}

export function parseMainLifecyclePage(value: unknown): MainLifecyclePage | null {
  if (!fields(value, ['partition', 'after', 'epoch', 'more', 'rows'])) return null;
  const { partition, after, epoch, more, rows } = value;
  const request = parseMainLifecycleRequest({ partition, after });
  if (
    !request ||
    typeof epoch !== 'number' ||
    !Number.isInteger(epoch) ||
    epoch < 1 ||
    epoch > 2_147_483_647 ||
    typeof more !== 'boolean' ||
    !Array.isArray(rows) ||
    rows.length > MAIN_LIFECYCLE_PAGE_SIZE ||
    (more && rows.length === 0)
  )
    return null;
  let previous = BigInt(request.after);
  const seen = new Set<string>();
  const parsed: LifecycleRow[] = [];
  for (const row of rows) {
    if (
      !fields(row, [
        'accountId',
        'kind',
        'state',
        'fenced',
        'minimumAuthnEpoch',
        'transactionId',
        'revision',
        'attribution',
        'erasure',
      ])
    )
      return null;
    const { accountId, kind, state, fenced, minimumAuthnEpoch, transactionId, revision, erasure } = row;
    if (typeof accountId !== 'string') return null;
    const route = routeOf(accountId);
    if (
      route === null ||
      partitionOf(route) !== request.partition ||
      seen.has(accountId) ||
      (kind !== 'actor' && kind !== 'organization') ||
      (state !== 'pending' && state !== 'active' && state !== 'suspended' && state !== 'deleted') ||
      typeof fenced !== 'boolean' ||
      !ordinal(minimumAuthnEpoch) ||
      !uuid(transactionId) ||
      !ordinal(revision) ||
      BigInt(revision) <= previous
    )
      return null;
    let attribution: LifecycleRow['attribution'] = null;
    if (state === 'active' || state === 'suspended') {
      if (!fields(row.attribution, ['handle', 'displayName', 'automated'])) return null;
      const { handle, displayName, automated } = row.attribution;
      if (
        (handle !== null && (typeof handle !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(handle))) ||
        (displayName !== null &&
          (typeof displayName !== 'string' || displayName.length > 4096 || displayName.includes('\0'))) ||
        typeof automated !== 'boolean' ||
        (automated && kind !== 'actor')
      )
        return null;
      attribution = { handle, displayName, automated };
    } else if (row.attribution !== null) return null;
    let terminal: LifecycleRow['erasure'] = null;
    if (state === 'deleted') {
      if (!fenced || rows.length !== 1) return null;
      if (erasure === 'registration-expired') {
        if (kind !== 'actor') return null;
        terminal = erasure;
      } else {
        if (!originalErasure(erasure, accountId, minimumAuthnEpoch)) return null;
        terminal = { ...erasure };
      }
    } else if (erasure !== null) return null;
    previous = BigInt(revision);
    seen.add(accountId);
    parsed.push({
      accountId,
      kind,
      state,
      fenced,
      minimumAuthnEpoch,
      transactionId,
      revision,
      attribution,
      erasure: terminal,
    });
  }
  return { ...request, epoch, rows: parsed, more };
}
