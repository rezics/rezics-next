import { currentCommand, hasLiveCommandTransaction, type CommandTransaction } from '../../command/command.ts';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import { partitionOf, routeOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS as roles,
  COMMAND_HISTORY_KINDS,
  encodeLocator,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryLocator,
  type HistoryRegistry,
} from '../contract/index.ts';
import source from './library-progress-record.sql';
import eventSource from './library-progress-event.sql';

const commands = ['progress_session.record', 'progress_session.start'] as const;
export const PROGRESS_ORIGINAL_UNAVAILABLE = 'library-progress-original-unavailable';
type LockedCopy = Readonly<{
  epoch: number;
  roleDigest: Buffer;
  association: Readonly<{ state: string; proof_barrier: string | null }>;
}>;

type Original = Readonly<{
  kind: (typeof commands)[number];
  accountId: string;
  transactionId: string;
  clientId: string | null;
  requestedBy: string | null;
  requestDigest: string;
  response: unknown;
}>;

let library: Readonly<{ website: string; accepts: (original: Original) => boolean }> | undefined;

/** Installed with native History even when a worker registers only shared_history. */
export function bindProgressRecordOwner(website: string, accepts: (original: Original) => boolean) {
  if (library && (library.website !== website || library.accepts !== accepts))
    throw new TypeError('Library progress receipt owner changed');
  library = Object.freeze({ website, accepts });
}

export function progressRecordKind(locator: HistoryLocator) {
  if (locator.artifactType !== 'command-receipt/v1') return;
  return commands.find((kind) => COMMAND_HISTORY_KINDS[kind] === locator.commandKindId);
}

export function isProgressRecord(locator: HistoryLocator): boolean {
  return progressRecordKind(locator) !== undefined;
}

function exactOwner({ locator, partition, accounts }: HistoryArtifact, barrier: HistoryBarrier) {
  const [account] = accounts;
  const humanOwner = roles.owner | roles.actor | roles.principal | roles['acting-human'];
  return (
    accounts.length === 1 &&
    account?.roles === humanOwner &&
    account.accountId === barrier.accountId &&
    account.accountRoute === barrier.accountRoute &&
    routeOf(barrier.accountId) === barrier.accountRoute &&
    partitionOf(barrier.accountRoute) === partition &&
    locator.artifactType !== 'durable-work/v1' &&
    locator.partitionNo === partition &&
    (locator.artifactType === 'outbox-event/v1'
      ? locator.eventSeq === 0
      : isProgressRecord(locator) && locator.principalKind === 'account' && locator.principalId === barrier.accountId)
  );
}

const fresh = new WeakMap<CommandTransaction, { barrier: HistoryBarrier; locator: Buffer }>();

/** Only the locked, still-present response can open this scope, for the life of its one command. */
export function selectedProgressRecord(tx: CommandTransaction, barrier: HistoryBarrier, encoded: Buffer) {
  const active = fresh.get(tx);
  return (
    active !== undefined &&
    active.barrier === barrier &&
    active.locator.equals(encoded) &&
    hasLiveCommandTransaction(tx)
  );
}

export function registerProgressRecordOwner(history: HistoryRegistry) {
  if (!library) return;
  for (const name of commands)
    history.registerOwner({
      name,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'library-progress-record/v1',
      async readiness(tx: CommandTransaction, artifact, barrier) {
        return progressRecordKind(artifact.locator) === name &&
          exactOwner(artifact, barrier) &&
          selectedProgressRecord(tx, barrier, Buffer.from(encodeLocator(artifact.locator)))
          ? { ready: true }
          : { ready: false, gap: PROGRESS_ORIGINAL_UNAVAILABLE };
      },
    });
  history.registerOwner({
    name: 'com.rezics.library.progress_session.updated.v1',
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(tx, artifact, barrier) {
      return (await progressEventReady(tx, artifact, barrier))
        ? { ready: true }
        : { ready: false, gap: PROGRESS_ORIGINAL_UNAVAILABLE };
    },
  });
}

// An ID-only update has no additional native response readers. Its receipt must
// already have passed the locked original classifier. The outbox minimizer
// independently waits for dispatch and every delivered effect.
async function progressEventReady(tx: CommandTransaction, artifact: HistoryArtifact, barrier: HistoryBarrier) {
  const { locator, partition, accounts } = artifact;
  if (!library || locator.artifactType !== 'outbox-event/v1' || !exactOwner(artifact, barrier)) return false;
  const rows = await nativeSourceQuery(tx, eventSource, {
    partition_no: partition,
    position: locator.position.toString(),
    account_id: barrier.accountId,
    website: library.website,
  });
  const row = rows[0];
  if (rows.length !== 1 || !row) return false;
  const kind = commands.find((name) => name === row.command_kind);
  const key = /^rk1[.](0|[1-9][0-9]{0,2})[.]([0-9a-zA-Z_-]{43})$/.exec(row.idempotency_key);
  if (!kind || !key || Number(key[1]) > 255) return false;
  const token = Buffer.from(key[2]!, 'base64url');
  if (token.toString('base64url') !== key[2]) return false;
  const { verifyCurrentHistoryReceiving } = await import('./receiving.ts');
  return verifyCurrentHistoryReceiving(tx, barrier, {
    partition,
    accounts,
    locator: {
      artifactType: 'command-receipt/v1',
      partitionNo: partition,
      principalKind: 'account',
      principalId: barrier.accountId,
      commandKindId: COMMAND_HISTORY_KINDS[kind],
      keyVersion: Number(key[1]),
      keyToken: token.toString('hex'),
    },
  });
}

/** Selection only filters candidates. The leased command reads the original again under its own locks.
 * A minimized source requires its existing proof. It can never reconstruct a consumer declaration. */
export async function checkProgressRecord(
  tx: CommandTransaction,
  artifact: HistoryArtifact,
  barrier: HistoryBarrier,
  copy: LockedCopy,
) {
  const owner = library;
  const {
    epoch,
    roleDigest,
    association: { state, proof_barrier: proofBarrier },
  } = copy;
  const { locator, partition } = artifact;
  const kind = progressRecordKind(locator);
  const pending = state === 'pending' && proofBarrier === null;
  if (
    !owner ||
    !kind ||
    locator.artifactType !== 'command-receipt/v1' ||
    !exactOwner(artifact, barrier) ||
    (!pending && (state !== 'minimized' || proofBarrier !== barrier.accountId))
  )
    return false;
  const row = await nativeSourceQuery(tx, source, {
    partition_no: partition,
    command_kind: kind,
    command_id: locator.commandKindId,
    account_route: barrier.accountRoute,
    account_id: barrier.accountId,
    epoch,
    locator: Buffer.from(encodeLocator(locator)),
    storage_key: `rk1.${locator.keyVersion}.${Buffer.from(locator.keyToken, 'hex').toString('base64url')}`,
    website: owner.website,
    barrier_version: barrier.version,
    barrier_at: barrier.at,
    role_digest: roleDigest,
    fresh: pending,
  });
  if (
    !row ||
    !row.transaction_id ||
    routeOf(row.transaction_id) === null ||
    typeof row.request_digest !== 'string' ||
    !/^[0-9a-f]{64}$/.test(row.request_digest) ||
    row.client_id !== owner.website ||
    row.requested_by !== null
  )
    return false;
  if (!pending) return row.payload_state === 'minimized' && row.cleared === true && row.proof === true;
  if (row.payload_state !== 'present' || row.proof !== false || typeof row.body !== 'string') return false;
  return owner.accepts({
    kind,
    accountId: barrier.accountId,
    transactionId: row.transaction_id,
    clientId: row.client_id,
    requestedBy: row.requested_by,
    requestDigest: row.request_digest,
    response: JSON.parse(row.body),
  });
}

export async function receiveProgressRecord(
  tx: CommandTransaction,
  artifact: HistoryArtifact,
  barrier: HistoryBarrier,
  copy: LockedCopy,
  minimize: () => Promise<void>,
) {
  if (fresh.has(tx) || currentCommand(tx).partition !== artifact.partition) return false;
  if (!(await checkProgressRecord(tx, artifact, barrier, copy))) return false;
  if (copy.association.state === 'minimized') return true;
  fresh.set(tx, { barrier, locator: Buffer.from(encodeLocator(artifact.locator)) });
  try {
    await minimize();
    return true;
  } finally {
    fresh.delete(tx);
  }
}
