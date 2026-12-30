import type { PostgresRecoveryImage } from '@rezics/auth';
import type { AuthErasureObligation, AuthReceivingBinding } from '@rezics/auth-contract';
import canonicalize from 'canonicalize';
import type { KeyObject } from 'node:crypto';
import { PARTITIONS, partitionOf, routeOf } from '../../src/route/route.ts';
import { digest, requireEvidence, signed, validDigest } from './evidence.ts';

type Installation = Pick<PostgresRecoveryImage, 'database' | 'systemIdentifier' | 'timeline' | 'incarnation'>;

export type LivePlan = {
  format: 'rezics.live-receiving/v1';
  auth: Installation & { admission: string | null };
  platform: Installation;
  main: Installation;
  firstPartition: number;
  lastPartition: number;
  issuedAt: number;
  expiresAt: number;
  ownerInstallation: string;
  writerFence: string;
};

export type LiveObservation = {
  obligation: AuthErasureObligation;
  mainOrdinal: string;
  continuationId: string;
  nativeObligationId: string;
  platformBinding: AuthReceivingBinding;
  mainBinding: AuthReceivingBinding;
};

export type LiveCustody = LiveObservation & {
  format: 'rezics.live-custody/v1';
  planDigest: string;
  physicalClosure: string;
  receivingClosure: string;
  externalClosure: string;
};

function current(plan: LivePlan) {
  const now = Date.now();
  requireEvidence(
    Number.isSafeInteger(plan.issuedAt) &&
      plan.issuedAt > 0 &&
      plan.issuedAt <= now &&
      Number.isSafeInteger(plan.expiresAt) &&
      now < plan.expiresAt,
  );
}

function validate(plan: LivePlan) {
  requireEvidence(plan?.format === 'rezics.live-receiving/v1');
  current(plan);
  const images = [plan.auth, plan.platform, plan.main];
  for (const image of images) {
    requireEvidence(
      image &&
        typeof image.database === 'string' &&
        /^[A-Za-z0-9_][A-Za-z0-9_:.\/-]{0,62}$/.test(image.database) &&
        typeof image.systemIdentifier === 'string' &&
        /^[1-9][0-9]{0,19}$/.test(image.systemIdentifier) &&
        Number.isSafeInteger(image.timeline) &&
        image.timeline >= 1 &&
        image.timeline <= 2147483647 &&
        typeof image.incarnation === 'string' &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(image.incarnation),
    );
  }
  requireEvidence(
    new Set(images.map((i) => i.incarnation)).size === 3 &&
      new Set(images.map((i) => i.systemIdentifier + '/' + i.database)).size === 3 &&
      (plan.auth.admission === null || validDigest(plan.auth.admission)) &&
      Number.isInteger(plan.firstPartition) &&
      plan.firstPartition >= 0 &&
      Number.isInteger(plan.lastPartition) &&
      plan.firstPartition <= plan.lastPartition &&
      plan.lastPartition < PARTITIONS &&
      validDigest(plan.ownerInstallation) &&
      validDigest(plan.writerFence),
  );
}

export function matchesInstallation(plan: LivePlan, binding: AuthReceivingBinding | null, partition: number) {
  return (
    binding?.partition === partition &&
    binding.restoreGeneration === plan.auth.incarnation &&
    binding.receivingIncarnation === plan.auth.incarnation &&
    binding.databaseIdentity === plan.auth.systemIdentifier + '/' + plan.auth.database &&
    binding.ownerInstallation === plan.ownerInstallation &&
    binding.writerFence === plan.writerFence
  );
}

// Canonical bytes prevent different JSON parsers at the signer and receiver
// from attributing a duplicate field to different stores or accounts.
async function document<T>(file: string, key: KeyObject) {
  const { record, hash } = await signed<T>(file, key);
  const encoded = canonicalize(record);
  requireEvidence(encoded && digest(encoded) === hash);
  return { record, hash };
}

export async function openLivePlan(file: string, pin: string, recovery: KeyObject, custody: KeyObject) {
  requireEvidence(
    validDigest(pin) &&
      recovery.type === 'public' &&
      custody.type === 'public' &&
      recovery.asymmetricKeyType === 'ed25519' &&
      custody.asymmetricKeyType === 'ed25519' &&
      !recovery.equals(custody),
  );
  const { record: plan, hash } = await document<LivePlan>(file, recovery);
  requireEvidence(hash === pin);
  validate(plan);
  const select = (partition: number) => {
    current(plan);
    requireEvidence(Number.isInteger(partition) && partition >= plan.firstPartition && partition <= plan.lastPartition);
    return Math.min(plan.expiresAt, Date.now() + 10000);
  };
  return {
    plan,
    hash,
    select,
    async readCustody(path: string) {
      const { record } = await document<LiveCustody>(path, custody);
      requireEvidence(
        record?.format === 'rezics.live-custody/v1' &&
          record.planDigest === hash &&
          [record.physicalClosure, record.receivingClosure, record.externalClosure].every(validDigest),
      );
      const route = routeOf(record.obligation?.accountId);
      requireEvidence(route !== null && route === record.obligation.route);
      const partition = partitionOf(route);
      select(partition);
      requireEvidence(
        matchesInstallation(plan, record.platformBinding, partition) &&
          matchesInstallation(plan, record.mainBinding, partition),
      );
      return record;
    },
  };
}

// All signed source and control fields, including the two independent
// ordinals and revisions, must equal the current native observations.
export function verifyObservation(record: LiveCustody, current: LiveObservation) {
  const { format, planDigest, physicalClosure, receivingClosure, externalClosure } = record;
  requireEvidence(
    canonicalize(record) ===
      canonicalize({ format, planDigest, physicalClosure, receivingClosure, externalClosure, ...current }),
  );
}
