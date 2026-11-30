import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import canonicalize from 'canonicalize';
import type { Release } from './portable.ts';

const immutableDigests = new WeakMap<Release, string>();

/** Detach the released JSON before retaining its identity. A caller's draft can still change. */
export function immutableReleaseSnapshot(release: Release): Release {
  const snapshot = JSON.parse(JSON.stringify(release)) as Release;
  function freeze(value: unknown): void {
    if (value === null || typeof value !== 'object') return;
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  freeze(snapshot);
  immutableDigests.set(snapshot, releaseDigest(snapshot));
  return snapshot;
}

/** Only detached, recursively frozen snapshots can retain derived indexes. */
export function immutableReleaseDigest(release: Release): string | undefined {
  return immutableDigests.get(release);
}

/** The synchronous RFC 8785 / UTF-8 SHA-256 identity used by every Definitions root. */
export function releaseDigest(release: Release): string {
  return immutableDigests.get(release) ?? `sha256:${bytesToHex(sha256(utf8ToBytes(canonicalize(release)!)))}`;
}
