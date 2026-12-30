import type { AuthErasureBarrier, AuthErasureSource, AuthErasureProofPorts } from '@rezics/auth-contract';
import type { Pool, PoolClient } from 'pg';
import { hasLiveCommandTransaction, type CommandTransaction } from '../command/command.ts';
import type {
  AuthReceivingBinding,
  AuthReceivingClosurePorts,
  AuthReceivingClosureProducer,
  AuthReceivingClosurePublication,
  CurrentAuthReceivingClosure,
} from '@rezics/auth-contract';
import { discardConnection, withConnection } from '../database/pool.ts';
import { jsonParameter } from '../database/json.ts';
import { cappedDeadlineFor } from '../request/deadline.ts';
import { deadlineClient, within } from './deadline.ts';
export type { CurrentAuthReceivingClosure } from '@rezics/auth-contract';
import { partitionOf, routeOf } from '../route/route.ts';
import proofRead from './shared-history-auth.sql';
import recordProof from './shared-history-auth-record.sql';
import readCustody from './shared-history-auth-custody.sql';
import readRoot from './shared-history-auth-root.sql';
import sealClosure from './shared-history-auth-seal.sql';
import restoreCustody from './restore-custody.sql';
import type { MainAuthClosure, MainAuthClosureRequest } from './main-auth-closure-contract.ts';
import readConsumed from './main-auth-closure-consumed.sql';

export const AUTH_RECEIVING_CLOSURE_READ_BUDGET_MS = 5_000;

export class AuthHistoryProofDenied extends Error {
  readonly status = 403;
  constructor() {
    super('Auth history proof denied');
  }
}
const deny = () => new AuthHistoryProofDenied();
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
function shape(value: AuthErasureBarrier | AuthErasureSource, source: boolean) {
  const keys = source ? 'accountId,at,continuationId,receiptId,version' : 'accountId,at,version';
  if (
    !value ||
    Object.keys(value).sort().join(',') !== keys ||
    !uuid(value.accountId) ||
    routeOf(value.accountId) === null ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1 ||
    typeof value.at !== 'string' ||
    value.at.length > 64 ||
    !Number.isFinite(Date.parse(value.at))
  )
    throw deny();
  if (source && (!uuid((value as AuthErasureSource).continuationId) || !uuid((value as AuthErasureSource).receiptId)))
    throw deny();
}
/** Anchored account-home read. No Auth database handle or maintenance capability crosses this seam. */
async function barrier(client: Pool | PoolClient, accountId: string): Promise<AuthErasureBarrier | null> {
  if (!uuid(accountId)) return null;
  const route = routeOf(accountId);
  if (route === null) return null;
  const result = await client.query<AuthErasureBarrier>(
    `SELECT e.account_id::text AS "accountId",e.version,e.at::text AS at
     FROM access.erasure e WHERE e.route=$1 AND e.account_id=$2
     AND EXISTS (SELECT 1 FROM access.account a WHERE a.route=$1 AND a.account_id=$2
                 AND a.state='deleted' AND a.authn_fenced)`,
    [route, accountId],
  );
  return result.rows[0] ?? null;
}
async function source(
  client: Pool | PoolClient,
  input: { accountId: string; receiptId: string },
): Promise<AuthErasureSource | null> {
  if (!uuid(input.receiptId)) return null;
  const root = await barrier(client, input.accountId);
  if (!root) return null;
  const result = await client.query<{ continuationId: string; receiptId: string }>(
    `SELECT continuation_id::text AS "continuationId",barrier_receipt_id::text AS "receiptId"
     FROM access.committed_continuation c WHERE route=$1 AND account_id=$2 AND barrier_receipt_id=$3
     AND allowlist @> '[{"step":"erase-auth-owner"}]'::jsonb
     AND allowlist @> jsonb_build_array(jsonb_build_object('step','erase-auth-owner','target',$2::text))
     AND EXISTS (SELECT 1 FROM access.committed_continuation_completion d
       WHERE d.route=c.route AND d.continuation_id=c.continuation_id
       AND d.step='erase-auth-owner' AND d.target=$2::text)`,
    [routeOf(input.accountId), input.accountId, input.receiptId],
  );
  const row = result.rows[0];
  return row ? { ...root, ...row } : null;
}
function writeHistoryProof(tx: PoolClient, root: AuthErasureBarrier, proof: AuthErasureSource | null) {
  return recordProof.run(tx, {
    route: routeOf(root.accountId)!,
    account_id: root.accountId,
    phase: proof ? 'native-consumed' : 'copies-erased',
    version: root.version,
    at: root.at,
    continuation_id: proof?.continuationId ?? null,
    receipt_id: proof?.receiptId ?? null,
  });
}

/** Possession of this fixed private binding is the Auth service capability. No principal/participant/scope is accepted. */
export function createAuthHistoryProofBindings(
  pool: Pool,
  producer: () => AuthReceivingClosureProducer | undefined = () => undefined,
): Required<AuthErasureProofPorts> & AuthReceivingClosurePorts {
  async function record(value: AuthErasureBarrier | AuthErasureSource, native: boolean): Promise<void> {
    shape(value, native);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Permanent erasure is immutable; account lock orders the proof with home cleanup.
      await client.query('SELECT account_id FROM access.account WHERE route=$1 AND account_id=$2 FOR UPDATE', [
        routeOf(value.accountId),
        value.accountId,
      ]);
      // Even a lost-reply redrive is anchored to the permanent committed
      // erasure and terminal account, never solely to a previously stored proof.
      const root = await barrier(client, value.accountId);
      if (!root || root.version !== value.version || root.at !== value.at) throw deny();
      const previous = (
        await client.query<{ version: number; at: string; continuation_id: string | null; receipt_id: string | null }>(
          'SELECT version,at::text,continuation_id,receipt_id FROM access.auth_history_proof WHERE route=$1 AND account_id=$2 AND phase=$3',
          [routeOf(value.accountId), value.accountId, native ? 'native-consumed' : 'copies-erased'],
        )
      ).rows[0];
      if (previous) {
        const proof = native ? (value as AuthErasureSource) : null;
        if (
          previous.version !== value.version ||
          previous.at !== value.at ||
          previous.continuation_id !== (proof?.continuationId ?? null) ||
          previous.receipt_id !== (proof?.receiptId ?? null)
        )
          throw deny();
        await client.query('COMMIT');
        return;
      }
      const expected = native
        ? await source(client, value as AuthErasureSource)
        : await barrier(client, value.accountId);
      if (
        !expected ||
        expected.version !== value.version ||
        expected.at !== value.at ||
        (native && (expected as AuthErasureSource).continuationId !== (value as AuthErasureSource).continuationId)
      )
        throw deny();
      if (!native) {
        const consumed = await client.query(
          `SELECT 1 FROM access.auth_history_proof WHERE route=$1 AND account_id=$2
           AND phase='native-consumed' AND version=$3 AND at=$4::timestamptz`,
          [routeOf(value.accountId), value.accountId, value.version, value.at],
        );
        if (!consumed.rowCount) throw deny();
      }
      const phase = native ? 'native-consumed' : 'copies-erased';
      const proof = native ? (value as AuthErasureSource) : null;
      await writeHistoryProof(client, value, proof);
      const stored = (
        await client.query<{ version: number; at: string; continuation_id: string | null; receipt_id: string | null }>(
          `SELECT version,at::text,continuation_id,receipt_id FROM access.auth_history_proof
         WHERE route=$1 AND account_id=$2 AND phase=$3`,
          [routeOf(value.accountId), value.accountId, phase],
        )
      ).rows[0];
      if (
        !stored ||
        stored.version !== value.version ||
        stored.at !== value.at ||
        stored.continuation_id !== (proof?.continuationId ?? null) ||
        stored.receipt_id !== (proof?.receiptId ?? null)
      )
        throw deny();
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  return {
    ...createReceivingBindings(pool, producer),
    readAuthErasureBarrier: (id) => barrier(pool, id),
    readAuthErasureSource: (input) => source(pool, input),
    recordAuthNativeConsumption: (input) => record(input, true),
    recordAuthHistoryCompletion: (input) => record(input, false),
  };
}
/** Phase-specific Access reader. Early native consumption never implies copy completion. */
export async function readAuthNativeConsumption(
  pool: Pool | PoolClient,
  expected: AuthErasureSource,
): Promise<boolean> {
  shape(expected, true);
  return (
    (await proofRead.run(pool, {
      route: routeOf(expected.accountId)!,
      account_id: expected.accountId,
      phase: 'native-consumed',
      version: expected.version,
      at: expected.at,
      continuation_id: expected.continuationId,
      receipt_id: expected.receiptId,
    })) !== null
  );
}

/** Historical local-copy publication only. The stored tuple has no Auth database
 * identity, receiving incarnation or restore generation. Even in a cohome this
 * read cannot issue CurrentAuthReceivingClosure or authorize witness retirement.
 * Current receiving validation needs an independently owned binding whose
 * writer/restore fence remains held through the caller's destructive commit.
 * Kernel producer/minimizer closure is also a separate prerequisite.
 */
export async function readHistoricalAuthHistoryCompletion(
  pool: CommandTransaction,
  expected: AuthErasureBarrier,
): Promise<boolean> {
  shape(expected, false);
  return (
    (await proofRead.run(pool, {
      route: routeOf(expected.accountId)!,
      account_id: expected.accountId,
      phase: 'copies-erased',
      version: expected.version,
      at: expected.at,
      continuation_id: null,
      receipt_id: null,
    })) !== null
  );
}

/** Native guard identity names the protocol, not an installed physical owner. */
export const AUTH_RECEIVING_CLOSURE_NATIVE_GUARD = 'auth.receiving-closure/v1' as const;
const locator = Symbol('Auth current receiving closure locator');
type Receipt = {
  barrier: AuthErasureBarrier;
  binding: AuthReceivingBinding;
  nativeObligationId: string;
  closureReceiptId: string;
  continuationId: string;
  sourceReceiptId: string;
};
type Issued = CurrentAuthReceivingClosure & { [locator]: Receipt };
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const receivingBarrier = ({ accountId, version, at }: AuthErasureBarrier): AuthErasureBarrier => ({
  accountId,
  version,
  at,
});

async function receivingTransaction<T>(pool: Pool, deadline: number, work: (tx: PoolClient) => Promise<T>) {
  if (!Number.isSafeInteger(deadline)) throw deny();
  return within(deadline, () =>
    withConnection(pool, async (connection) => {
      const tx = deadlineClient(connection, deadline) as PoolClient;
      try {
        await tx.query('BEGIN');
        await tx.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true)", [
          String(Math.max(1, deadline - Date.now())),
        ]);
        const result = await work(tx);
        if (Buffer.byteLength(JSON.stringify(result)) > 65536) throw deny();
        await tx.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await connection.query('ROLLBACK');
        } catch (rollback) {
          discardConnection(connection, rollback as Error);
        }
        throw error;
      }
    }),
  );
}

/** Same-home continuity only. Locks are acquired Source, control, account/root,
 * obligation. Replacement takes the same Source/control locks; no Auth I/O here. */
async function receivingSource(tx: PoolClient, partition: number) {
  return (
    (
      await tx.query<{ generation: string; source_epoch: number; source_owner: string }>(
        `SELECT s.generation::text,s.source_epoch,s.source_owner FROM core.partition p
     JOIN access.auth_erasure_source s USING(partition_no)
     WHERE p.partition_no=$1 AND p.write_state='active' AND s.initialized
     AND octet_length(s.source_owner)<=256 AND p.epoch=s.source_epoch AND p.node=s.source_owner FOR SHARE OF p,s`,
        [partition],
      )
    ).rows[0] ?? null
  );
}
function receivingRoot(tx: PoolClient, expected: AuthErasureBarrier) {
  return readRoot.run(tx, {
    route: routeOf(expected.accountId)!,
    account_id: expected.accountId,
    version: expected.version,
    at: expected.at,
  });
}
async function receivingBinding(tx: PoolClient, partition: number): Promise<AuthReceivingBinding | null> {
  const row = (
    await tx.query<AuthReceivingBinding>(
      `SELECT partition_no AS partition,source_generation::text AS "sourceGeneration",
     source_epoch AS "sourceEpoch",source_owner AS "sourceOwner",revision::text AS "controlRevision",
     database_identity AS "databaseIdentity",receiving_incarnation AS "receivingIncarnation",
     restore_generation AS "restoreGeneration",owner_installation AS "ownerInstallation",writer_fence AS "writerFence"
     FROM access.auth_receiving_control WHERE partition_no=$1 AND state='active'
     AND (requested_restore IS NULL OR requested_restore=restore_generation) FOR SHARE`,
      [partition],
    )
  ).rows[0];
  return row && Buffer.byteLength(JSON.stringify(row)) <= 1024 ? row : null;
}
async function currentReceipt(tx: CommandTransaction, expected: AuthErasureBarrier): Promise<Receipt | null> {
  const row = (
    await tx.query<{ receipt: Omit<Receipt, 'barrier'> | null }>(
      'SELECT access.lock_current_auth_receiving_closure($1,$2,$3,$4) AS receipt',
      [routeOf(expected.accountId), expected.accountId, expected.version, expected.at],
    )
  ).rows[0]?.receipt;
  const receipt = row ? { ...row, barrier: receivingBarrier(expected) } : null;
  return receipt && Buffer.byteLength(JSON.stringify(receipt)) <= 1024 ? receipt : null;
}

async function receivingCustody(tx: PoolClient, expected: AuthErasureBarrier, binding: AuthReceivingBinding) {
  const row = await readCustody.run(tx, {
    route: routeOf(expected.accountId)!,
    account_id: expected.accountId,
    version: expected.version,
    at: expected.at,
    control_revision: binding.controlRevision,
  });
  return row?.physicalClosure && row.receivingClosure
    ? { physicalClosure: row.physicalClosure, receivingClosure: row.receivingClosure }
    : null;
}

async function lockReceivingBinding(tx: PoolClient, binding: AuthReceivingBinding) {
  const source = await receivingSource(tx, binding.partition);
  return (
    !!source &&
    source.generation === binding.sourceGeneration &&
    source.source_epoch === binding.sourceEpoch &&
    source.source_owner === binding.sourceOwner &&
    same(await receivingBinding(tx, binding.partition), binding)
  );
}

async function sealReceivingClosure(
  tx: PoolClient,
  receipt: Receipt,
  custody: { physicalClosure: string; receivingClosure: string },
) {
  const { barrier, binding } = receipt;
  await sealClosure.run(tx, {
    route: routeOf(barrier.accountId)!,
    account_id: barrier.accountId,
    control_revision: binding.controlRevision,
    version: barrier.version,
    at: barrier.at,
    native_obligation_id: receipt.nativeObligationId,
    closure_receipt_id: receipt.closureReceiptId,
    physical_closure: custody.physicalClosure,
    receiving_closure: custody.receivingClosure,
    continuation_id: receipt.continuationId,
    source_receipt_id: receipt.sourceReceiptId,
  });
  return same(await currentReceipt(tx, barrier), receipt);
}

function createReceivingBindings(
  pool: Pool,
  producer: () => AuthReceivingClosureProducer | undefined,
): AuthReceivingClosurePorts {
  const ports: AuthReceivingClosurePorts = {
    async readAuthReceivingControl({ partition, restoreGeneration, deadline }) {
      if (
        !Number.isInteger(partition) ||
        partition < 0 ||
        partition >= 4096 ||
        typeof restoreGeneration !== 'string' ||
        Buffer.byteLength(restoreGeneration) > 1024
      )
        throw deny();
      return receivingTransaction(pool, deadline, async (tx) => {
        const source = await receivingSource(tx, partition);
        if (!source) return null;
        const binding = await receivingBinding(tx, partition);
        return binding &&
          binding.sourceGeneration === source.generation &&
          binding.sourceEpoch === source.source_epoch &&
          binding.sourceOwner === source.source_owner &&
          binding.restoreGeneration === restoreGeneration
          ? binding
          : null;
      });
    },
    async registerAuthReceivingClosure({ barrier: expected, deadline }) {
      shape(expected, false);
      return receivingTransaction(pool, deadline, async (tx) => {
        const route = routeOf(expected.accountId)!;
        const partition = Math.floor(route / 16);
        const source = await receivingSource(tx, partition);
        if (!source) return { state: 'pending', reason: 'source-unavailable' } as const;
        // This record is an obligation, not installation. The native trigger
        // forbids fabricating any physical identity from Source's generation.
        await tx.query(
          `INSERT INTO access.auth_receiving_control
          (partition_no,source_generation,source_epoch,source_owner) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
          [partition, source.generation, source.source_epoch, source.source_owner],
        );
        await tx.query('SELECT partition_no FROM access.auth_receiving_control WHERE partition_no=$1 FOR SHARE', [
          partition,
        ]);
        if (!(await receivingRoot(tx, expected))) throw deny();
        await tx.query(
          `INSERT INTO access.auth_receiving_obligation(route,account_id,version,at,partition_no)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
          [route, expected.accountId, expected.version, expected.at, partition],
        );
        const binding = await receivingBinding(tx, partition);
        if (
          !binding ||
          binding.sourceGeneration !== source.generation ||
          binding.sourceEpoch !== source.source_epoch ||
          binding.sourceOwner !== source.source_owner
        )
          return { state: 'pending', reason: 'physical-owner-unavailable' } as const;
        return { state: 'bound', binding } as const;
      });
    },
    async invalidateAuthReceivingClosure({ partition, restoreGeneration, deadline }) {
      if (
        !Number.isInteger(partition) ||
        partition < 0 ||
        partition >= 4096 ||
        typeof restoreGeneration !== 'string' ||
        Buffer.byteLength(restoreGeneration) < 1 ||
        Buffer.byteLength(restoreGeneration) > 1024
      )
        throw deny();
      return receivingTransaction(pool, deadline, async (tx) => {
        const source = await receivingSource(tx, partition);
        if (!source) return false;
        await tx.query(
          `INSERT INTO access.auth_receiving_control
          (partition_no,source_generation,source_epoch,source_owner) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
          [partition, source.generation, source.source_epoch, source.source_owner],
        );
        const control = (
          await tx.query<{ requested_restore: string | null }>(
            'SELECT requested_restore FROM access.auth_receiving_control WHERE partition_no=$1 FOR UPDATE',
            [partition],
          )
        ).rows[0];
        if (!control) return false;
        if (control.requested_restore !== restoreGeneration)
          await tx.query(
            `UPDATE access.auth_receiving_control SET revision=revision+1,state='quarantined',requested_restore=$2
            WHERE partition_no=$1`,
            [partition, restoreGeneration],
          );
        return true;
      });
    },
    async publishAuthReceivingClosure({ barrier: expected, nativeObligationId, deadline }) {
      if (!/^[1-9][0-9]{0,18}$/.test(nativeObligationId) || BigInt(nativeObligationId) > 9223372036854775807n)
        throw deny();
      const registration = await ports.registerAuthReceivingClosure({ barrier: expected, deadline });
      if (registration.state !== 'bound') return false;
      // Released native home, then released Auth read. Only the private factory
      // reads its durable receipt; a caller cannot supply a publication blob.
      const receipt = await within(deadline, async () =>
        producer()?.readClosure({
          barrier: expected,
          nativeObligationId,
          binding: registration.binding,
          deadline,
        }),
      );
      if (
        !receipt ||
        receipt.format !== AUTH_RECEIVING_CLOSURE_NATIVE_GUARD ||
        receipt.nativeObligationId !== nativeObligationId ||
        !uuid(receipt.closureReceiptId) ||
        !same(receipt.binding, registration.binding)
      )
        return false;
      shape(receipt.source, true);
      if (
        receipt.source.accountId !== expected.accountId ||
        receipt.source.version !== expected.version ||
        receipt.source.at !== expected.at
      )
        return false;
      return receivingTransaction(pool, deadline, async (tx) => {
        const binding = registration.binding;
        if (!(await lockReceivingBinding(tx, binding)) || !(await receivingRoot(tx, expected))) return false;
        const custody = await receivingCustody(tx, expected, binding);
        if (!custody || !(await readAuthNativeConsumption(tx, receipt.source))) return false;
        return sealReceivingClosure(
          tx,
          {
            barrier: receivingBarrier(expected),
            binding,
            nativeObligationId,
            closureReceiptId: receipt.closureReceiptId,
            continuationId: receipt.source.continuationId,
            sourceReceiptId: receipt.source.receiptId,
          },
          custody,
        );
      });
    },
  };
  return ports;
}

function authInstallation(binding: AuthReceivingBinding): MainAuthClosure['receiver'] {
  const { databaseIdentity, receivingIncarnation, restoreGeneration, ownerInstallation, writerFence } = binding;
  return { databaseIdentity, receivingIncarnation, restoreGeneration, ownerInstallation, writerFence };
}

async function sealedAuthTransfer(tx: PoolClient, expected: AuthErasureBarrier) {
  const receipt = await currentReceipt(tx, expected);
  if (
    !receipt ||
    !uuid(receipt.closureReceiptId) ||
    !uuid(receipt.continuationId) ||
    !uuid(receipt.sourceReceiptId) ||
    !(await readHistoricalAuthHistoryCompletion(tx, expected))
  )
    return null;
  const root = await receivingRoot(tx, expected);
  const custody = await receivingCustody(tx, expected, receipt.binding);
  if (!root || root.receiptId !== receipt.sourceReceiptId || !custody) return null;
  return { receipt, custody, root };
}

async function sealTransferredAuthClosure(
  tx: PoolClient,
  receipt: Receipt,
  custody: { physicalClosure: string; receivingClosure: string },
) {
  await writeHistoryProof(tx, receipt.barrier, null);
  if (
    !(await readHistoricalAuthHistoryCompletion(tx, receipt.barrier)) ||
    !(await sealReceivingClosure(tx, receipt, custody))
  )
    throw deny();
}

/** A signed custody installation needs the original consumption on each store
 * first. Only the separately locked, current seal can release copy completion. */
export function readLiveAuthTransfer(
  platform: Pool,
  root: MainAuthClosureRequest,
  deadline: number,
): Promise<MainAuthClosure | null> {
  const expected = receivingBarrier(root);
  const partition = partitionOf(root.route);
  return receivingTransaction(platform, deadline, async (tx) => {
    const source = await receivingSource(tx, partition);
    if (!source) return null;
    const binding = await receivingBinding(tx, partition);
    if (
      !binding ||
      binding.sourceGeneration !== source.generation ||
      binding.sourceEpoch !== source.source_epoch ||
      binding.sourceOwner !== source.source_owner
    )
      return null;
    const original = await receivingRoot(tx, expected);
    if (!original || original.receiptId !== root.receiptId || original.minimumAuthnEpoch !== root.minimumAuthnEpoch)
      return null;
    const native = await readConsumed.run(tx, {
      route: root.route,
      account_id: root.accountId,
      version: root.version,
      at: root.at,
      receipt_id: root.receiptId,
    });
    if (!native?.continuationId) return null;
    const transfer = await sealedAuthTransfer(tx, expected);
    if (
      transfer &&
      (!same(transfer.receipt.binding, binding) || transfer.receipt.continuationId !== native.continuationId)
    )
      throw deny();
    return {
      root,
      receiver: authInstallation(binding),
      continuationId: native.continuationId,
      closure: transfer
        ? {
            nativeObligationId: transfer.receipt.nativeObligationId,
            closureReceiptId: transfer.receipt.closureReceiptId,
            ...transfer.custody,
          }
        : null,
    };
  });
}

/** Called inside the Main retry transaction, after releasing the Platform read.
 * Never installs a physical owner or custody. A pending result may commit only
 * the exact early consumption needed for independent Main custody admission. */
export async function receiveLiveAuthTransfer(
  tx: PoolClient,
  binding: AuthReceivingBinding,
  transfer: MainAuthClosure,
) {
  const { root, continuationId, closure } = transfer;
  const expected = receivingBarrier(root);
  if (
    binding.partition !== partitionOf(root.route) ||
    !same(authInstallation(binding), transfer.receiver) ||
    !(await lockReceivingBinding(tx, binding))
  )
    return false;
  const original = await receivingRoot(tx, expected);
  if (!original || original.receiptId !== root.receiptId || original.minimumAuthnEpoch !== root.minimumAuthnEpoch)
    return false;
  const consumed = { ...expected, continuationId, receiptId: root.receiptId };
  await writeHistoryProof(tx, expected, consumed);
  if (!(await readAuthNativeConsumption(tx, consumed))) throw deny();
  if (!closure) return false;
  const custody = await receivingCustody(tx, expected, binding);
  if (!custody) return false;
  if (custody.physicalClosure !== closure.physicalClosure || custody.receivingClosure !== closure.receivingClosure)
    throw deny();
  await sealTransferredAuthClosure(
    tx,
    {
      barrier: expected,
      binding,
      nativeObligationId: closure.nativeObligationId,
      closureReceiptId: closure.closureReceiptId,
      continuationId,
      sourceReceiptId: root.receiptId,
    },
    custody,
  );
  return true;
}

/** Recovery only. The operator holds one independently verified writer fence across both
 * installations. Release Platform before taking any Main locks. Each Source owns its
 * own generation, epoch, node and control revision. Only the Auth installation is shared.
 */
export async function mirrorRestoredAuthClosure(
  platform: Pool,
  main: Pool,
  input: {
    barrier: AuthErasureBarrier;
    platformBinding: AuthReceivingBinding;
    mainBinding: AuthReceivingBinding;
    mainIncarnation: string;
    nativeObligationId: string;
    deadline: number;
  },
): Promise<boolean> {
  try {
    shape(input.barrier, false);
    const expected = receivingBarrier(input.barrier);
    const { nativeObligationId, mainIncarnation, deadline } = input;
    const origin = { ...input.platformBinding };
    const target = { ...input.mainBinding };
    const route = routeOf(expected.accountId)!;
    if (
      platform === main ||
      expected.version > 2147483647 ||
      !uuid(mainIncarnation) ||
      mainIncarnation === target.receivingIncarnation ||
      typeof nativeObligationId !== 'string' ||
      !/^[1-9][0-9]{0,18}$/.test(nativeObligationId) ||
      BigInt(nativeObligationId) > 9223372036854775807n ||
      origin.partition !== partitionOf(route) ||
      target.partition !== origin.partition ||
      !same(authInstallation(target), authInstallation(origin))
    )
      return false;

    const transfer = await receivingTransaction(platform, deadline, (tx) => sealedAuthTransfer(tx, expected));
    if (
      !transfer ||
      !same(transfer.receipt.binding, origin) ||
      transfer.receipt.nativeObligationId !== nativeObligationId
    )
      return false;

    const { custody, root, receipt } = transfer;
    const local: Receipt = { ...receipt, binding: target };
    const consumed = { ...expected, continuationId: receipt.continuationId, receiptId: receipt.sourceReceiptId };
    const written = await receivingTransaction(main, deadline, async (tx) => {
      if (!(await lockReceivingBinding(tx, target)) || !same(await receivingRoot(tx, expected), root)) return false;
      // The custody guard requires this original consumption. A conflicting immutable
      // phase, missing custody or failed seal must roll back every new fact together.
      await writeHistoryProof(tx, expected, consumed);
      if (!(await readAuthNativeConsumption(tx, consumed))) throw deny();
      const installed = await restoreCustody.run(tx, {
        route,
        account_id: expected.accountId,
        version: expected.version,
        at: expected.at,
        binding: jsonParameter(target),
        access_incarnation: mainIncarnation,
        physical_closure: custody.physicalClosure,
        receiving_closure: custody.receivingClosure,
      });
      if (!installed?.installed) throw deny();
      await sealTransferredAuthClosure(tx, local, custody);
      return true;
    });
    if (!written) return false;
    return await receivingTransaction(
      main,
      deadline,
      async (tx) =>
        same(await currentReceipt(tx, expected), local) && (await readHistoricalAuthHistoryCompletion(tx, expected)),
    );
  } catch (error) {
    if (error instanceof AuthHistoryProofDenied) return false;
    throw error;
  }
}

export async function prepareCurrentAuthReceivingClosure(
  deps: { pool: Pool; clock?: () => Date },
  expected: AuthErasureBarrier,
  context: { deadline: number },
): Promise<CurrentAuthReceivingClosure | null> {
  shape(expected, false);
  if ((deps.clock?.() ?? new Date()).getTime() >= context.deadline) return null;
  const receipt = await receivingTransaction(deps.pool, context.deadline, (tx) => currentReceipt(tx, expected));
  return receipt
    ? (Object.freeze({
        [locator]: Object.freeze({
          ...receipt,
          barrier: Object.freeze(receipt.barrier),
          binding: Object.freeze(receipt.binding),
        }),
      }) as Issued)
    : null;
}
export async function verifyCurrentAuthReceivingClosure(
  tx: CommandTransaction,
  expected: AuthErasureBarrier,
  proof: CurrentAuthReceivingClosure,
): Promise<boolean> {
  shape(expected, false);
  if (!proof || typeof proof !== 'object' || !(locator in proof)) return false;
  const issued = (proof as Issued)[locator];
  // Autocommit releases locks before the next statement; it cannot certify a
  // destructive transaction. Assign an xid and demand it remains live afterward.
  const xid = (await tx.query<{ xid: string }>('SELECT pg_current_xact_id()::text AS xid')).rows[0]?.xid;
  if (!xid) return false;
  const current = await currentReceipt(tx, expected);
  const live = (await tx.query<{ xid: string | null }>('SELECT pg_current_xact_id_if_assigned()::text AS xid')).rows[0]
    ?.xid;
  return xid === live && current !== null && same(current, issued);
}
/** A normal Auth ACK must refer to the exact receipt observed by Auth. The
 * current control and custody stay locked until this ACK command commits. */
export async function verifyPublishedAuthReceivingClosure(
  tx: CommandTransaction,
  publication: AuthReceivingClosurePublication,
): Promise<boolean> {
  if (!hasLiveCommandTransaction(tx) || publication.format !== AUTH_RECEIVING_CLOSURE_NATIVE_GUARD) return false;
  const { source, binding, nativeObligationId, closureReceiptId } = publication;
  shape(source, true);
  const barrier = receivingBarrier(source);
  const current = await currentReceipt(tx, barrier);
  return (
    current !== null &&
    same(current, {
      barrier,
      binding,
      nativeObligationId,
      closureReceiptId,
      continuationId: source.continuationId,
      sourceReceiptId: source.receiptId,
    }) &&
    (await readHistoricalAuthHistoryCompletion(tx, barrier))
  );
}

/** Current semantics intentionally exclude legacy unbound copies-erased rows. */
export async function readAuthHistoryCompletion(pool: Pool, expected: AuthErasureBarrier): Promise<boolean> {
  const deadline = cappedDeadlineFor(AUTH_RECEIVING_CLOSURE_READ_BUDGET_MS);
  return (await prepareCurrentAuthReceivingClosure({ pool }, expected, { deadline })) !== null;
}
