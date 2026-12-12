import { createHash } from 'node:crypto';

/** Handle claims and account identities can belong to different homes. */
export function handleRoute(normalized: string): number {
  return createHash('sha256').update(normalized).digest().readUInt16BE(0);
}
