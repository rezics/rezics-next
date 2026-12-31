import { nativeSourceQuery } from '../database/native-source-query.ts';
import {
  ACCOUNT_ROLE_BITS as bits,
  COMMAND_HISTORY_KINDS,
  type AccountReference,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryReadiness,
  type HistoryReceivingContext,
  type HistoryRegistry,
  type HistoryTransaction,
} from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';
import {
  fenceReceiptId,
  LIFECYCLE_SERVICE_ID,
  lifecycleKinds,
  type LifecycleCommandKind,
} from './lifecycle-history.ts';
import { lockMainLifecycleProjection, verifyMainLifecycleHistoryReadiness } from './main-lifecycle-history.ts';
import barrierRead from './lifecycle-history-barrier.sql';
import handoff from './lifecycle-history-handoff.sql';
import receiptRead from './lifecycle-history-receipt.sql';
import sourceRead from './lifecycle-history-source.sql';
import consumers from './lifecycle-history-consumers.sql';
import discoveryRead from './lifecycle-history-discovery.sql';
import store from './lifecycle-history-store.sql';

const UPDATED = 'com.rezics.access.account-updated.v1';
const DISCOVERY = 'com.rezics.access.account-discovery-changed.v1';
const TOMBSTONED = 'com.rezics.access.account-tombstoned.v1';
const DISPLAY_NAME = 'com.rezics.access.account-display-name-changed.v1';
const COUNTER = 'com.rezics.access.rating-counter.changed.v1';
const pending = (gap: string): HistoryReadiness => ({ ready: false, gap });

type SearchReader = (tx: HistoryTransaction, partition: number, position: bigint) => Promise<boolean>;
let searchReader: SearchReader | undefined;

export function registerAccessLifecycleSearchReader(reader: SearchReader): void {
  if (searchReader && searchReader !== reader) throw new Error('Conflicting lifecycle Search readers');
  searchReader = reader;
}

/** Shared account updates also come from preferences, recovery and the Main
 * projection. Only the physically separate Platform has no local Search log. */
export async function lockLifecycleEventReaders(tx: HistoryTransaction, artifact: HistoryArtifact): Promise<boolean> {
  const key = artifact.locator;
  if (key.artifactType !== 'outbox-event/v1' || key.partitionNo !== artifact.partition || key.position < 1n)
    return false;
  const installation = await nativeSourceQuery(tx, store, {});
  if (installation.platform) return !installation.search;
  return !!installation.search && !!searchReader && searchReader(tx, key.partitionNo, key.position);
}

async function lockedHandoff(tx: HistoryTransaction, barrier: HistoryBarrier) {
  if (routeOf(barrier.accountId) !== barrier.accountRoute) return null;
  return nativeSourceQuery(tx, handoff, {
    route: barrier.accountRoute,
    account_id: barrier.accountId,
    version: barrier.version,
    at: barrier.at,
    projected: await lockMainLifecycleProjection(tx, barrier),
  });
}

/** Before sealing any producer home, wait for the committed late writers.
 * Access retires the exact deletion root only after verifying the original
 * business receipts of its allowlist. The separate Access ACK can wait for
 * Community's History consumers, so it must never be a seal prerequisite. */
export async function lockAccessLifecycleHistoryHandoff(
  tx: HistoryTransaction,
  barrier: HistoryBarrier,
): Promise<boolean> {
  return !!(await lockedHandoff(tx, barrier))?.receiptId;
}

function sourceKind(name: string): name is LifecycleCommandKind {
  return (lifecycleKinds as readonly string[]).includes(name);
}

function eventAt(kind: LifecycleCommandKind, slot: number): string | null {
  if (slot === 0) return `com.rezics.${kind}.v1`;
  if (slot !== 1) return null;
  switch (kind) {
    case 'access.account-updated':
      return DISPLAY_NAME;
    case 'access.account-tombstoned':
      return UPDATED;
    case 'access.operator.relation-recorded':
      return COUNTER;
    case 'access.membership-inverse-released':
      return 'com.rezics.library.follow.updated.v1';
    default:
      return null;
  }
}

async function lockedSource(tx: HistoryTransaction, artifact: HistoryArtifact, name: string) {
  const key = artifact.locator;
  if (key.artifactType === 'durable-work/v1' || key.partitionNo !== artifact.partition) return null;
  const receipt = key.artifactType === 'command-receipt/v1';
  let position: bigint;
  let storageKey: string | undefined;
  if (receipt) {
    if (!sourceKind(name) || key.commandKindId !== COMMAND_HISTORY_KINDS[name] || key.principalKind !== 'account')
      return null;
    storageKey = `rk1.${key.keyVersion}.${Buffer.from(key.keyToken, 'hex').toString('base64url')}`;
    const source = await nativeSourceQuery(tx, receiptRead, {
      partition_no: key.partitionNo,
      principal_id: key.principalId,
      command_kind: name,
      storage_key: storageKey,
      kind_id: BigInt(key.commandKindId),
    });
    if (!source?.position) return null;
    position = BigInt(source.position);
  } else position = key.position;
  const slot = receipt ? 0 : key.eventSeq;
  const rows = await nativeSourceQuery(tx, sourceRead, { partition_no: key.partitionNo, position, event_seq: slot });
  const row = rows[0];
  if (!row || rows.length !== 1 || !sourceKind(row.command_kind)) return null;
  const kind = row.command_kind;
  if (
    row.kind_id !== String(COMMAND_HISTORY_KINDS[kind]) ||
    row.receipt_roles !== artifact.accounts.length ||
    row.event_roles !== artifact.accounts.length ||
    row.first_type !== eventAt(kind, 0) ||
    row.event_type !== eventAt(kind, slot) ||
    (row.event_count !== 1 && (row.event_count !== 2 || !eventAt(kind, 1))) ||
    (receipt
      ? kind !== name || row.principal_id !== key.principalId || row.idempotency_key !== storageKey
      : row.event_type !== name)
  )
    return null;
  return { kind, row };
}

const publicCommands: ReadonlySet<LifecycleCommandKind> = new Set([
  'access.account-handle-published',
  'access.account-updated',
  'access.account-tombstoned',
  'access.membership-changed',
  'access.cleanup-continuation.renewed',
  'access.operator.opening-authorized',
  'access.operator.opening-consumed',
]);

/** Revalidate the native actor against the retained command principal. A service
 * action can carry a verified principal when consuming a management opening. */
function validActor(kind: LifecycleCommandKind, principal: string, accounts: readonly AccountReference[]) {
  const actors = accounts.filter((a) => a.roles & bits.actor);
  const principals = accounts.filter((a) => a.roles & bits.principal);
  const delegates = accounts.filter((a) => a.roles & bits.delegate);
  const service = principal === LIFECYCLE_SERVICE_ID;
  if (service && publicCommands.has(kind)) return false;
  if (!service && !publicCommands.has(kind) && kind !== 'access.handle-reserved') return false;
  if (service && kind !== 'access.authentication-floor-advanced')
    return actors.length === 0 && principals.length === 0 && delegates.length === 0;
  if (service && actors.length === 0) return principals.length === 0 && delegates.length === 0;
  if (actors.length !== 1 || principals.length !== 1 || (!service && actors[0]!.accountId !== principal)) return false;
  const delegated = actors[0]!.accountId !== principals[0]!.accountId;
  return delegates.length === Number(delegated) && (!delegated || delegates[0]!.accountId === actors[0]!.accountId);
}

function parties(kind: LifecycleCommandKind, artifact: HistoryArtifact, principal: string, original: unknown) {
  const { accounts } = artifact;
  const roles = (mask: number) => accounts.filter((a) => a.roles & mask);
  const has = (id: unknown, role: number) => accounts.some((a) => a.accountId === id && a.roles & role);
  const allowed =
    bits.principal |
    bits.actor |
    bits['acting-human'] |
    bits.delegate |
    bits.operator |
    bits.subject |
    bits.member |
    bits.owner;
  if (
    accounts.length < 1 ||
    accounts.length > 64 ||
    accounts.some(
      (a) =>
        a.accountId === LIFECYCLE_SERVICE_ID ||
        routeOf(a.accountId) !== a.accountRoute ||
        !a.roles ||
        (a.roles & ~allowed) !== 0,
    ) ||
    !validActor(kind, principal, accounts)
  )
    return null;
  const subjects = roles(bits.subject);
  const operators = roles(bits.operator);
  const page = kind === 'access.operator.fence-page' || kind === 'access.operator.unfence-page';
  if (page) {
    if (operators.length !== 1 || !has(operators[0]!.accountId, bits.subject)) return null;
  } else if (subjects.length !== 1) return null;
  if (
    kind.startsWith('access.operator.') &&
    (operators.length < 1 || operators.length > (kind === 'access.operator.relation-recorded' ? 2 : 1))
  )
    return null;
  if (
    (kind.startsWith('access.membership-') ||
      kind === 'access.organization-close.release' ||
      kind === 'access.realm-membership-transition-consumed') &&
    roles(bits.member).length !== 1
  )
    return null;
  if (
    (kind === 'access.organization-created' || kind === 'access.organization-handle-published') &&
    roles(bits.owner).length !== 1
  )
    return null;
  if (kind.startsWith('access.operator.opening-') && !has(principal, bits['acting-human'])) return null;
  // The fields below are the typed original serializer contracts. They only
  // check the installed inverse. Never discover parties by searching a payload.
  if (typeof original === 'object' && original !== null) {
    const data = original as Record<string, unknown>;
    if (
      (data.accountId != null && !has(data.accountId, bits.subject | bits.member | bits.operator)) ||
      (data.organizationId != null && !has(data.organizationId, bits.subject)) ||
      (data.memberAccountId != null && !has(data.memberAccountId, bits.member)) ||
      (data.subjectAccountId != null && !has(data.subjectAccountId, bits.subject)) ||
      (data.ownerAccountId != null && !has(data.ownerAccountId, bits.owner)) ||
      (data.operatorAccountId != null && !has(data.operatorAccountId, bits.operator)) ||
      (data.priorOperatorAccountId != null && !has(data.priorOperatorAccountId, bits.operator)) ||
      (data.actingHumanId != null && !has(data.actingHumanId, bits['acting-human'])) ||
      (data.relatedAccountId != null && !has(data.relatedAccountId, bits.subject))
    )
      return null;
    if (
      kind === 'access.organization-close.page' &&
      data.members !== undefined &&
      (!Array.isArray(data.members) ||
        data.members.length !== roles(bits.member).length ||
        data.members.some((id) => !has(id, bits.member)))
    )
      return null;
  }
  return page ? operators[0]! : subjects[0]!;
}

async function lockedSubject(tx: HistoryTransaction, subject: AccountReference) {
  const root = await nativeSourceQuery(tx, barrierRead, { route: subject.accountRoute, account_id: subject.accountId });
  return (
    root &&
    lockedHandoff(tx, {
      accountRoute: subject.accountRoute,
      accountId: subject.accountId,
      version: root.version,
      at: root.at,
    })
  );
}

/** Account updates share an event name with preferences and identity recovery.
 * The composition root sends only the remaining branch to this verifier.
 * No event is released by a bare effect registration or workflow status. */
export async function verifyAccessLifecycleHistoryReadiness(
  tx: HistoryTransaction,
  artifact: HistoryArtifact,
  barrier: HistoryBarrier,
  receiving?: HistoryReceivingContext,
  name = UPDATED,
): Promise<HistoryReadiness> {
  if ((name === TOMBSTONED || name === DISCOVERY) && !(await lockLifecycleEventReaders(tx, artifact)))
    return pending('lifecycle-search-reader-pending');
  if (name === UPDATED || name === TOMBSTONED) {
    const main = await verifyMainLifecycleHistoryReadiness(tx, artifact, barrier, receiving);
    if (main) return main;
  }
  if (!artifact.accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute))
    return pending('lifecycle-history-foreign-barrier');
  const key = artifact.locator;
  if (
    (name === DISCOVERY || name === UPDATED) &&
    key.artifactType === 'outbox-event/v1' &&
    key.eventSeq === 0 &&
    artifact.accounts.length === 1 &&
    artifact.accounts[0]!.roles === bits.subject &&
    (await nativeSourceQuery(tx, discoveryRead, {
      partition_no: key.partitionNo,
      position: key.position,
      service_id: LIFECYCLE_SERVICE_ID,
      account_id: barrier.accountId,
      account_route: barrier.accountRoute,
      event_type: name,
    }))
  )
    return (await lockAccessLifecycleHistoryHandoff(tx, barrier))
      ? { ready: true }
      : pending('lifecycle-discovery-consumer-pending');
  const source = await lockedSource(tx, artifact, name);
  if (!source) return pending('lifecycle-original-or-dispatch-unavailable');
  const { kind, row } = source;
  const subject = parties(kind, artifact, row.principal_id, row.original);
  if (!subject) return pending('lifecycle-original-parties-unavailable');
  const held = await lockedHandoff(tx, barrier);
  if (!held?.receiptId) return pending('lifecycle-issuer-consumer-pending');
  // The deleting actor may be a manager. Re-lock the actual *subject's*
  // retirement before discarding a tombstone or a page's replay list.
  if (
    kind === 'access.account-tombstoned' ||
    kind.startsWith('access.organization-close.') ||
    kind.startsWith('access.cleanup-continuation.')
  ) {
    const terminal = subject.accountId === barrier.accountId ? held : await lockedSubject(tx, subject);
    if (!terminal?.receiptId) return pending('lifecycle-subject-consumer-pending');
    if (
      kind === 'access.account-tombstoned' &&
      terminal.receiptId !== fenceReceiptId(row.transaction_id, subject.accountRoute)
    )
      return pending('lifecycle-tombstone-source-mismatch');
  }
  const native = await nativeSourceQuery(tx, consumers, { account_id: barrier.accountId });
  if (
    (kind.startsWith('access.cleanup-continuation.') ||
      kind.startsWith('access.operator.subject-') ||
      kind === 'access.operator.fence-page' ||
      kind === 'access.operator.unfence-page') &&
    !native.continuationsDone
  )
    return pending('lifecycle-continuation-reader-pending');
  if (
    (kind.startsWith('access.operator.opening-') || kind.startsWith('access.authentication-')) &&
    !native.openingsDone
  )
    return pending('lifecycle-opening-reader-pending');
  if (
    (kind.startsWith('access.membership-') ||
      kind.startsWith('access.operator.') ||
      kind === 'access.coordination-reserved' ||
      kind === 'access.organization-created') &&
    !native.reservationsDone
  )
    return pending('lifecycle-reservation-reader-pending');
  return { ready: true };
}

export function registerAccessLifecycleHistoryConsumers(history: HistoryRegistry): void {
  const register = (name: string, artifactType: 'command-receipt/v1' | 'outbox-event/v1') =>
    history.registerOwner({
      name,
      artifactType,
      version: 1,
      selectedReceiver: 'account-copy/v1',
      readiness: (tx, artifact, barrier, receiving) =>
        verifyAccessLifecycleHistoryReadiness(tx, artifact, barrier, receiving, name),
    });
  for (const kind of lifecycleKinds) {
    register(kind, 'command-receipt/v1');
    const event = eventAt(kind, 0)!;
    if (event !== UPDATED) register(event, 'outbox-event/v1');
  }
  register(DISPLAY_NAME, 'outbox-event/v1');
  register(DISCOVERY, 'outbox-event/v1');
  register(COUNTER, 'outbox-event/v1');
}
