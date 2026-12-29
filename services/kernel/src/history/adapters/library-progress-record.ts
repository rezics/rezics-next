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

export const PROGRESS_RECORD = 'progress_session.record';
export const PROGRESS_ORIGINAL_UNAVAILABLE = 'library-progress-original-unavailable';
type LockedCopy = Readonly<{
  epoch: number;
  roleDigest: Buffer;
  association: Readonly<{ state: string; proof_barrier: string | null }>;
}>;

type Original = Readonly<{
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

export function isProgressRecord(locator: HistoryLocator): boolean {
  return (
    locator.artifactType === 'command-receipt/v1' && locator.commandKindId === COMMAND_HISTORY_KINDS[PROGRESS_RECORD]
  );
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
    locator.artifactType === 'command-receipt/v1' &&
    isProgressRecord(locator) &&
    locator.partitionNo === partition &&
    locator.principalKind === 'account' &&
    locator.principalId === barrier.accountId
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
  history.registerOwner({
    name: PROGRESS_RECORD,
    artifactType: 'command-receipt/v1',
    version: 1,
    selectedReceiver: 'library-progress-record/v1',
    async readiness(tx: CommandTransaction, artifact, barrier) {
      return exactOwner(artifact, barrier) &&
        selectedProgressRecord(tx, barrier, Buffer.from(encodeLocator(artifact.locator)))
        ? { ready: true }
        : { ready: false, gap: PROGRESS_ORIGINAL_UNAVAILABLE };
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
  const pending = state === 'pending' && proofBarrier === null;
  if (
    !owner ||
    locator.artifactType !== 'command-receipt/v1' ||
    !exactOwner(artifact, barrier) ||
    (!pending && (state !== 'minimized' || proofBarrier !== barrier.accountId))
  )
    return false;
  const row = await nativeSourceQuery(tx, source, {
    partition_no: partition,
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
