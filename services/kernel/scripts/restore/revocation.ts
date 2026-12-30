import { VAULT_GATE_ACTION } from '@rezics/access';
import type { Pool } from 'pg';
import { readVaultAdmissionSnapshot, vaultGenerationFor } from '../../src/access/gates/vault-admission.ts';
import revokeReceipt from '../../src/access/gates/restore-vault-receipt.sql';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { grantCommandDigest } from '../../src/access/grant-command.ts';
import type { GrantInput } from '../../src/access/grant-commands.ts';
import { withManagementReadSnapshot } from '../../src/access/management-read-connection.ts';
import directGrant from '../../src/access/platform-admin-grant.sql';
import { systemClock } from '../../src/clock.ts';
import { nativeReceiptKeyCandidates } from '../../src/command/receipt-key.ts';
import { nativeSourceQuery } from '../../src/database/native-source-query.ts';
import { readPartition } from '../../src/partition/partition.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { vaultGrantorRegistration } from '../vault-grantor.ts';

const partition = partitionOf(PLATFORM_RESOURCE.route);
const operation = 'access.grant.revoke';

export type VaultGrantCapture = Readonly<{
  governorId: string;
  readerId: string;
  minimumAuthnEpoch: string;
  grantTransactionId: string;
  generation: string;
  epoch: number;
  position: string;
}>;

export type VaultRevocationEvidence = Readonly<{
  capture: VaultGrantCapture;
  storedKey: string;
  requestDigest: string;
  transactionId: string;
  epoch: number;
  position: string;
}>;

function checkParticipants(governorId: string, readerId: string) {
  if (routeOf(governorId) === null || routeOf(readerId) === null || governorId === readerId)
    throw new Error('Expected distinct governor and Vault reader accounts');
}

/** Capture the source before backup. Use this grant transaction ID as the one synthetic revoke key. */
export async function captureVaultGrant(
  pool: Pool,
  governorId: string,
  readerId: string,
  deadline = Date.now() + 10_000,
): Promise<VaultGrantCapture> {
  checkParticipants(governorId, readerId);
  return withManagementReadSnapshot(pool, deadline, async (client) => {
    const reader = await readVaultAdmissionSnapshot(client, readerId);
    const grant = await nativeSourceQuery(client, directGrant, {
      resource_id: PLATFORM_RESOURCE.id,
      account_id: readerId,
      action: VAULT_GATE_ACTION,
      at: systemClock().toISOString(),
    });
    const head = await readPartition(client, partition);
    if (
      !reader?.generation ||
      grant?.interval !== '(,)' ||
      routeOf(grant.transactionId) === null ||
      reader.generation !== vaultGenerationFor(readerId, grant.transactionId, reader.minimumAuthnEpoch) ||
      head?.writeState !== 'active' ||
      head.position < 1n
    )
      throw new Error('Missing active unbounded Vault grant at capture');
    return {
      governorId,
      readerId,
      minimumAuthnEpoch: reader.minimumAuthnEpoch,
      grantTransactionId: grant.transactionId,
      generation: reader.generation,
      epoch: head.epoch,
      position: String(head.position),
    };
  });
}

/** Match the exact unbounded grant command issued through the dedicated, nondelegated grantor. */
function revokeDigest({ governorId, readerId, grantTransactionId }: VaultGrantCapture) {
  const basis = { actorAccountId: governorId, clientId: vaultGrantorRegistration.clientId, requestedBy: null };
  const input: GrantInput = {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id: readerId },
    actions: [VAULT_GATE_ACTION],
    valid: '(,)',
    key: grantTransactionId,
  };
  return grantCommandDigest(PLATFORM_RESOURCE, operation, basis, input);
}

/** Observe the committed source after revocation. Never execute a command on a recovery target. */
export async function captureVaultRevocation(
  pool: Pool,
  capture: VaultGrantCapture,
  deadline = Date.now() + 10_000,
): Promise<VaultRevocationEvidence> {
  const { governorId, readerId, grantTransactionId, minimumAuthnEpoch, generation, epoch, position } = capture;
  checkParticipants(governorId, readerId);
  if (
    routeOf(grantTransactionId) === null ||
    typeof position !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(position) ||
    typeof minimumAuthnEpoch !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(minimumAuthnEpoch) ||
    generation !== vaultGenerationFor(readerId, grantTransactionId, minimumAuthnEpoch)
  )
    throw new Error('Invalid original Vault grant capture');
  const raw = `${PLATFORM_RESOURCE.route}:${grantTransactionId}`;
  const keys = nativeReceiptKeyCandidates(pool, operation, governorId, raw);
  const digest = revokeDigest(capture);
  return withManagementReadSnapshot(pool, deadline, async (client) => {
    const rows = await nativeSourceQuery(client, revokeReceipt, {
      partition_no: partition,
      governor_id: governorId,
      command_kind: operation,
      idempotency_keys: keys,
    });
    const receipt = rows[0];
    const head = await readPartition(client, partition);
    if (
      rows.length !== 1 ||
      !receipt?.storedKey.startsWith('rk1.') ||
      routeOf(receipt.transactionId) === null ||
      !Buffer.from(receipt.requestDigest).equals(digest) ||
      receipt.epoch !== epoch ||
      head?.writeState !== 'active' ||
      head.epoch !== epoch ||
      BigInt(receipt.position) <= BigInt(position) ||
      BigInt(receipt.position) > head.position
    )
      throw new Error('Unverified post-capture Vault revoke receipt');
    const reader = await readVaultAdmissionSnapshot(client, readerId);
    if (reader?.minimumAuthnEpoch !== minimumAuthnEpoch || reader.generation !== null)
      throw new Error('Vault reader changed or grant still active');
    return {
      capture,
      storedKey: receipt.storedKey,
      requestDigest: digest.toString('base64url'),
      transactionId: receipt.transactionId,
      epoch: receipt.epoch,
      position: String(receipt.position),
    };
  });
}

/** Compare the isolated target against the preserved source metadata independently of WAL verification. */
export async function verifyVaultRevocation(
  pool: Pool,
  evidence: VaultRevocationEvidence,
  deadline = Date.now() + 10_000,
): Promise<void> {
  const { capture, storedKey, requestDigest, transactionId, epoch, position } = evidence;
  const observed = await captureVaultRevocation(pool, capture, deadline);
  if (
    observed.storedKey !== storedKey ||
    observed.requestDigest !== requestDigest ||
    observed.transactionId !== transactionId ||
    observed.epoch !== epoch ||
    observed.position !== position
  )
    throw new Error('Restored Vault revoke receipt differs from the source');
}
