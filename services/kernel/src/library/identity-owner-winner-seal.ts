import { createHash } from 'node:crypto';

export type OwnerWinnerSeal = Readonly<{
  state: 'matched';
  version: 1;
  rawDigest: string;
  digest: string;
}>;

const hexDigest = /^[0-9a-f]{64}$/;

/** The eighth native frontier slot commits both the original RAW proof and the owner winner. */
export function bindOwnerWinnerSeal(proof: OwnerWinnerSeal): string {
  return createHash('sha256')
    .update(JSON.stringify([proof.version, proof.rawDigest, proof.digest]))
    .digest('hex');
}

export function readOwnerWinnerSeal(value: unknown, frontier: readonly unknown[]): OwnerWinnerSeal | null {
  if (!value || typeof value !== 'object') return null;
  const proof = value as Partial<OwnerWinnerSeal>;
  if (
    proof.state !== 'matched' ||
    proof.version !== 1 ||
    typeof proof.rawDigest !== 'string' ||
    !hexDigest.test(proof.rawDigest) ||
    typeof proof.digest !== 'string' ||
    !hexDigest.test(proof.digest) ||
    frontier.length !== 8
  )
    return null;
  const matched: OwnerWinnerSeal = {
    state: proof.state,
    version: proof.version,
    rawDigest: proof.rawDigest,
    digest: proof.digest,
  };
  return bindOwnerWinnerSeal(matched) === frontier[7] ? matched : null;
}
