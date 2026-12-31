import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { decodeCheckpoint, encodeCursor, type CursorBinding, type CursorKey } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { PREPARATION_LIFETIME_MS } from './hosted-publication-staging-model.ts';
import { InvalidHostedCursorError } from './hosted-chapters-model.ts';

export const RELEASE_COMPARISON = 'content.hosted-catalogue.release-comparison';

function cipherKey(ring: KeyRing, kid: number, binding: CursorBinding) {
  const key = ring.keys.get(kid);
  if (!key || key.byteLength < 32) throw new InvalidHostedCursorError();
  return createHmac('sha256', key).update(`${binding.operation}.encryption.v1`).digest();
}

/** A raw seek can end on a withheld row. Keep the whole tuple confidential
 * inside the ordinary viewer and selection seal, including on empty pages. */
export function writeHostedReleaseCursor(
  ring: KeyRing,
  binding: CursorBinding,
  { epoch, after, issuedAt }: { epoch: number; after: readonly CursorKey[]; issuedAt: number },
): string {
  const kid = ring.current;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cipherKey(ring, kid, binding), iv);
  // A UUID, bigint and maximum-length language key fit in 128 ASCII bytes
  // including JSON syntax. Hide the key length as well as the label.
  const plaintext = JSON.stringify(after).padEnd(128);
  const bytes = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const payload = Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
  return encodeCursor(ring, binding, { epoch, after: [kid, payload, issuedAt] }, issuedAt);
}

export function readHostedReleaseCursor(
  ring: KeyRing,
  binding: CursorBinding,
  token: string,
  now: number,
): { epoch: number; issuedAt: number; after: readonly unknown[] } {
  // Only the immutable comparison can survive a pause until its stage expires.
  const lifetime = binding.operation === RELEASE_COMPARISON ? PREPARATION_LIFETIME_MS : 15 * 60_000;
  const cursor = decodeCheckpoint(ring, binding, token, now, lifetime);
  if (!cursor.ok || cursor.after.length !== 3) throw new InvalidHostedCursorError();
  const [kid, payload, issuedAt] = cursor.after;
  if (
    typeof kid !== 'number' ||
    typeof payload !== 'string' ||
    typeof issuedAt !== 'number' ||
    issuedAt < 0 ||
    issuedAt > now + 60_000 ||
    now - issuedAt > lifetime
  )
    throw new InvalidHostedCursorError();
  try {
    const bytes = Buffer.from(payload, 'base64url');
    if (bytes.length < 29 || bytes.toString('base64url') !== payload) throw new InvalidHostedCursorError();
    const cipher = createDecipheriv('aes-256-gcm', cipherKey(ring, kid, binding), bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    const after: unknown = JSON.parse(
      Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'),
    );
    if (!Array.isArray(after)) throw new InvalidHostedCursorError();
    return { epoch: cursor.epoch, issuedAt, after };
  } catch {
    throw new InvalidHostedCursorError();
  }
}
