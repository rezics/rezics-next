import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { PrincipalCommandIdentity } from '../command/command.ts';

export function digest(identity: unknown, kind: string, input: unknown): Buffer {
  const canonical = canonicalize([identity, kind, input]);
  if (typeof canonical !== 'string') throw new TypeError('Command input must be canonical JSON');
  return createHash('sha256').update(canonical).digest();
}

export function libraryCommandReceiptDigest(identity: PrincipalCommandIdentity, kind: string, input: unknown): string {
  return digest(identity, kind, input).toString('hex');
}
