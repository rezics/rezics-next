import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { IdentityReceivingDisposition } from '../semantic/identity-receiving-effects-types.ts';

const drivers = ['member', 'entry', 'label', 'session', 'copy', 'output'] as const;
type Driver = (typeof drivers)[number];
type DriverProgress = Readonly<{
  driver: Driver;
  applicable: boolean;
  effects: string;
  digest: string;
  firstApplyEffects: string;
  firstApplyDigest: string;
}>;
export type ForeignLibraryDriverManifest = Readonly<{ seal: string; drivers: readonly DriverProgress[] }>;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hex = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const decimal = (value: unknown) => typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value);
const limit = 9223372036854775807n;

const applicable = (driver: Driver) => driver !== 'member' && driver !== 'output';

/** Only the private logical Everything Source uses this role manifest.
 * Zero effects are provisional until the separately verified native EOF commits.
 */
export function foreignLibraryDriverManifest(seal: string): ForeignLibraryDriverManifest {
  if (!hex(seal)) throw new TypeError('Foreign Library manifest requires an exact Source seal');
  return {
    seal,
    drivers: drivers.map((driver) => ({
      driver,
      applicable: applicable(driver),
      effects: '0',
      digest: hash(['foreign-library-driver', seal, driver, applicable(driver)]),
      firstApplyEffects: '0',
      firstApplyDigest: hash(['foreign-library-driver-first-apply', seal, driver, applicable(driver)]),
    })),
  };
}

/** A sealed cursor can never be resumed with a new or shortened driver manifest. */
export function readForeignLibraryDriverManifest(value: unknown, seal: string): ForeignLibraryDriverManifest | null {
  if (!hex(seal) || !value || typeof value !== 'object') return null;
  const current = value as ForeignLibraryDriverManifest;
  const initial = foreignLibraryDriverManifest(seal);
  if (
    current.seal !== seal ||
    !Array.isArray(current.drivers) ||
    current.drivers.length !== drivers.length ||
    !drivers.every((driver, index) => {
      const row = current.drivers[index];
      if (
        !row ||
        row.driver !== driver ||
        row.applicable !== applicable(driver) ||
        !decimal(row.effects) ||
        BigInt(row.effects) > limit ||
        !hex(row.digest) ||
        !decimal(row.firstApplyEffects) ||
        BigInt(row.firstApplyEffects) > BigInt(row.effects) ||
        !hex(row.firstApplyDigest) ||
        (row.firstApplyEffects === '0' && row.firstApplyDigest !== initial.drivers[index]?.firstApplyDigest)
      )
        return false;
      return row.effects === '0' ? isDeepStrictEqual(row, initial.drivers[index]) : row.applicable;
    })
  )
    return null;
  return current;
}

const native = ({ partition, epoch, position, transactionId }: IdentityNativeReceipt) =>
  [partition, epoch, position.toString(), transactionId] as const;

/** Add one effect only after its sealed Source application and job-home custody both committed. */
export function recordForeignLibraryDriverEffect(
  manifest: ForeignLibraryDriverManifest,
  input: Readonly<{
    role: Driver;
    disposition: IdentityReceivingDisposition;
    effectKey: string;
    accepted: IdentityNativeReceipt;
    applied: IdentityNativeReceipt;
    control: IdentityNativeReceipt;
  }>,
): ForeignLibraryDriverManifest | null {
  const saved = manifest.drivers.find((row) => row.driver === input.role);
  if (!saved?.applicable || BigInt(saved.effects) === limit) return null;
  const effects = (BigInt(saved.effects) + 1n).toString();
  const evidence = [input.effectKey, native(input.accepted), native(input.applied), native(input.control)];
  const digest = hash([saved.digest, effects, ...evidence]);
  const firstApply = input.disposition === 'first-apply';
  const firstApplyEffects = firstApply ? (BigInt(saved.firstApplyEffects) + 1n).toString() : saved.firstApplyEffects;
  const firstApplyDigest = firstApply
    ? hash([saved.firstApplyDigest, firstApplyEffects, ...evidence])
    : saved.firstApplyDigest;
  return {
    ...manifest,
    drivers: manifest.drivers.map((row) =>
      row === saved ? { ...row, effects, digest, firstApplyEffects, firstApplyDigest } : row,
    ),
  };
}
