import { randomUUID } from 'node:crypto';

const originals = new WeakSet<object>();

/** Only a newly allocated original may combine Source birth with its first external-open grant. */
export function newPitOpening() {
  const claim = Object.freeze({ id: randomUUID() });
  originals.add(claim);
  return claim;
}

export function consumePitOpening(claim: Readonly<{ id: string }>): string | undefined {
  return originals.delete(claim) ? claim.id : undefined;
}
