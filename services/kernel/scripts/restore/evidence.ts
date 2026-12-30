import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { validateRecoveryImage, type PostgresRecoveryImage, type EmailChangeDeliveryKey } from '@rezics/auth';
import type { AuthErasureObligation } from '@rezics/auth-contract';
import type { VaultGrantCapture, VaultRevocationEvidence } from './revocation.ts';
import { routeOf, partitionOf } from '../../src/route/route.ts';
import { ERASURE_PARTICIPANTS } from '../../src/access/contract/erasure.ts';

export type RehearsalBaseline = {
  database: string;
  systemIdentifier: string;
  sourceTimeline: number;
  original: VaultGrantCapture;
  capturedAt: string;
  activeFrom: string;
  deletion: {
    accountId: string;
    partition: number;
    sourceGeneration: string;
    sourceEpoch: number;
    sourceOwner: string;
    highWater: string;
  };
};

export type RecoveryPlan = {
  format: 'rezics.restore/v1';
  auth: PostgresRecoveryImage;
  tail: PostgresRecoveryImage;
  platform: PostgresRecoveryImage;
  main: PostgresRecoveryImage;
  isolation: string;
  writerFence: string;
  ownerInstallation: string;
  proofInventory: string;
  backupCustody: string;
  revocations:
    | { kind: 'ledger'; inventory: string }
    | (RehearsalBaseline & { kind: 'exercise'; receipt: VaultRevocationEvidence; revokedBy: string });
};

export type CustodyRecord = {
  format: 'rezics.restore-custody/v1';
  planDigest: string;
  cutId: string;
  obligation: AuthErasureObligation;
  controlRevision: string;
  physicalClosure: string;
  receivingClosure: string;
  externalClosure: string;
};

export type ParticipantRecord = {
  format: 'rezics.restore-participants/v1';
  custodyDigest: string;
  mainRevision: string;
  participants: Record<string, { outcome: 'erased' | 'none'; receipt: string }>;
};

export type RecoverySeal = {
  format: 'rezics.restore-seal/v1';
  planDigest: string;
  cutId: string;
  freezeRequest: string;
  issuedAt: number;
  expiresAt: number;
  freeze: string;
  oldWritersExcluded: string;
  retiredProofsRejected: string;
  replacementProofsVerified: string;
  erasureProbes: string;
  livingAccountProbe: string;
  replicaInventory: string;
  subjectCensus: string;
  liveCopyLineage: string;
  deploymentGate: string;
  exercise?: { afterBackup: string; duringReplay: string };
};

export const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
export const validDigest = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) && !/^0+$/.test(value);
const position = (value: unknown): value is string =>
  typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;

export function requireEvidence(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid restore evidence');
}

/** Bound the actual read even through concurrent appends. */
export async function readRecord(path: string, limit = 65_536): Promise<Buffer> {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    requireEvidence(stat.isFile() && stat.size > 0 && stat.size <= limit);
    const body = Buffer.alloc(stat.size + 1);
    let count = 0;
    while (count < body.length) {
      const { bytesRead } = await file.read(body, count, body.length - count, count);
      if (!bytesRead) break;
      count += bytesRead;
    }
    requireEvidence(count === stat.size);
    return body.subarray(0, count);
  } finally {
    await file.close();
  }
}

export async function readPublicKey(path: string) {
  const bytes = await readRecord(path, 4096);
  requireEvidence(bytes.toString('ascii').startsWith('-----BEGIN PUBLIC KEY-----'));
  const key = createPublicKey(bytes);
  requireEvidence(key.asymmetricKeyType === 'ed25519');
  return key;
}

export function parseRecord(bytes: Buffer) {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
}

export async function signed<T>(path: string, key: KeyObject) {
  const bytes = await readRecord(path);
  const signature = await readRecord(path + '.sig', 64);
  requireEvidence(signature.length === 64 && verify(null, bytes, key, signature));
  return { record: parseRecord(bytes) as T, hash: digest(bytes) };
}

export function validatePlan(plan: RecoveryPlan) {
  requireEvidence(plan?.format === 'rezics.restore/v1');
  const images = [plan.auth, plan.tail, plan.platform, plan.main];
  for (const image of images) validateRecoveryImage(image);
  requireEvidence(
    new Set(images.map((image) => image.incarnation)).size === images.length &&
      new Set([plan.auth, plan.platform, plan.main].map((image) => image.systemIdentifier + '/' + image.database))
        .size === 3 &&
      plan.auth.mode === 'replayed' &&
      [plan.isolation, plan.writerFence, plan.ownerInstallation, plan.proofInventory, plan.backupCustody].every(
        validDigest,
      ),
  );
  const revocations = plan.revocations;
  if (revocations?.kind === 'ledger') requireEvidence(validDigest(revocations.inventory));
  else {
    requireEvidence(
      revocations?.kind === 'exercise' &&
        revocations.receipt?.capture &&
        plan.platform.mode === 'replayed' &&
        revocations.database === plan.platform.database &&
        revocations.systemIdentifier === plan.platform.systemIdentifier &&
        revocations.sourceTimeline === plan.platform.sourceTimeline,
    );
    const before = revocations.original;
    const active = revocations.receipt.capture;
    const home = revocations.deletion;
    const route = routeOf(home.accountId);
    requireEvidence(
      route !== null &&
        partitionOf(route) === home.partition &&
        home.accountId !== active.readerId &&
        home.accountId !== active.governorId &&
        /^[0-9a-f-]{36}$/.test(home.sourceGeneration) &&
        Number.isSafeInteger(home.sourceEpoch) &&
        home.sourceEpoch > 0 &&
        typeof home.sourceOwner === 'string' &&
        home.sourceOwner.length > 0 &&
        (home.highWater === '0' || position(home.highWater)) &&
        before.governorId === active.governorId &&
        before.readerId === active.readerId &&
        before.minimumAuthnEpoch === active.minimumAuthnEpoch &&
        before.grantTransactionId === active.grantTransactionId &&
        before.generation === active.generation &&
        before.epoch === active.epoch &&
        before.epoch === revocations.receipt.epoch &&
        position(before.position) &&
        position(active.position) &&
        position(revocations.receipt.position) &&
        BigInt(before.position) <= BigInt(active.position) &&
        BigInt(active.position) < BigInt(revocations.receipt.position),
    );
    // Reuse the database owner's pg_lsn domain and ordering checks.
    validateRecoveryImage({
      ...plan.platform,
      capturePoint: revocations.capturedAt,
      committedTail: plan.platform.capturePoint,
    });
    validateRecoveryImage({ ...plan.platform, committedTail: revocations.activeFrom });
    validateRecoveryImage({
      ...plan.platform,
      capturePoint: revocations.activeFrom,
      committedTail: revocations.revokedBy,
    });
    validateRecoveryImage({ ...plan.platform, capturePoint: revocations.revokedBy });
    requireEvidence(revocations.revokedBy !== revocations.activeFrom);
  }
}

/** Pin the inventory separately from the bytes and detached signatures. */
export async function openEvidence(directory: string, recovery: KeyObject, custody: KeyObject, pin: string) {
  requireEvidence(
    recovery.type === 'public' &&
      custody.type === 'public' &&
      recovery.asymmetricKeyType === 'ed25519' &&
      custody.asymmetricKeyType === 'ed25519' &&
      !recovery.equals(custody) &&
      validDigest(pin),
  );
  const { record: plan, hash } = await signed<RecoveryPlan>(join(directory, 'plan.json'), recovery);
  requireEvidence(hash === pin);
  validatePlan(plan);
  return {
    plan,
    hash,
    async closure(cutId: string, obligation: AuthErasureObligation, controlRevision: string) {
      requireEvidence(/^[a-f0-9-]{36}$/.test(obligation.accountId));
      const result = await signed<CustodyRecord>(join(directory, 'custody', obligation.accountId + '.json'), custody);
      const item = result.record;
      requireEvidence(
        item?.format === 'rezics.restore-custody/v1' &&
          item.planDigest === hash &&
          item.cutId === cutId &&
          item.controlRevision === controlRevision &&
          item.obligation?.accountId === obligation.accountId &&
          item.obligation.route === obligation.route &&
          item.obligation.version === obligation.version &&
          item.obligation.at === obligation.at &&
          item.obligation.ordinal === obligation.ordinal &&
          item.obligation.receiptId === obligation.receiptId &&
          item.obligation.minimumAuthnEpoch === obligation.minimumAuthnEpoch &&
          [item.physicalClosure, item.receivingClosure, item.externalClosure].every(validDigest),
      );
      return result;
    },
    async participants(accountId: string, custodyDigest: string) {
      requireEvidence(/^[a-f0-9-]{36}$/.test(accountId));
      const result = await signed<ParticipantRecord>(join(directory, 'participants', accountId + '.json'), custody);
      const item = result.record;
      const names = [...ERASURE_PARTICIPANTS[1], 'main-shared-history'];
      requireEvidence(
        item?.format === 'rezics.restore-participants/v1' &&
          item.custodyDigest === custodyDigest &&
          validDigest(custodyDigest) &&
          position(item.mainRevision) &&
          item.participants &&
          Object.keys(item.participants).length === names.length &&
          names.every((name) => {
            const entry = item.participants[name];
            return (entry?.outcome === 'erased' || entry?.outcome === 'none') && validDigest(entry.receipt);
          }),
      );
      return result;
    },
    async email(key: EmailChangeDeliveryKey) {
      const name = digest(JSON.stringify([key.accountId, key.deliveryId, key.kind]));
      const { record } = await signed<
        EmailChangeDeliveryKey & {
          format: string;
          planDigest: string;
          state: 'erased';
          receipt: string;
        }
      >(join(directory, 'mail', name + '.json'), custody);
      requireEvidence(
        record?.format === 'rezics.restore-mail/v1' &&
          record.planDigest === hash &&
          record.state === 'erased' &&
          validDigest(record.receipt) &&
          record.accountId === key.accountId &&
          record.kind === key.kind &&
          record.deliveryId === key.deliveryId,
      );
      return { ...key, state: record.state };
    },
    async seal(cutId: string, freezeRequest: string) {
      const result = await signed<RecoverySeal>(join(directory, 'seal.json'), recovery);
      const seal = result.record;
      requireEvidence(
        seal?.format === 'rezics.restore-seal/v1' &&
          seal.planDigest === hash &&
          seal.cutId === cutId &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(freezeRequest) &&
          seal.freezeRequest === freezeRequest &&
          Number.isSafeInteger(seal.issuedAt) &&
          Number.isSafeInteger(seal.expiresAt) &&
          seal.issuedAt <= Date.now() &&
          Date.now() < seal.expiresAt &&
          [
            seal.freeze,
            seal.oldWritersExcluded,
            seal.retiredProofsRejected,
            seal.replacementProofsVerified,
            seal.erasureProbes,
            seal.livingAccountProbe,
            seal.replicaInventory,
            seal.subjectCensus,
            seal.liveCopyLineage,
            seal.deploymentGate,
          ].every(validDigest),
      );
      if (plan.revocations.kind === 'exercise')
        requireEvidence(
          seal.exercise &&
            /^[a-f0-9-]{36}$/.test(seal.exercise.afterBackup) &&
            /^[a-f0-9-]{36}$/.test(seal.exercise.duringReplay) &&
            seal.exercise.afterBackup !== seal.exercise.duringReplay,
        );
      return result;
    },
  };
}
export type RecoveryEvidence = Awaited<ReturnType<typeof openEvidence>>;
