import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type { Actor } from '../../request/access.ts';
import { MAX_TOKEN_LENGTH, type KeyRing } from '../../tokens/seal.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { missing, type VideoDependencies } from './model.ts';

function binding(actor: Actor, scope: string) {
  return Buffer.from(
    JSON.stringify([
      scope,
      actor.kind === 'account'
        ? [actor.accountId, actor.clientId, actor.authnEpoch, actor.requestedBy, [...actor.scopes].sort()]
        : null,
    ]),
  );
}

/** Skipped queue keys and scoped playback selections are private, including in browser history. */
function key(ring: KeyRing, kid: number) {
  const root = ring.keys.get(kid);
  if (!root || root.byteLength < 32) throw new Error('Video locator key unavailable');
  return createHmac('sha256', root).update('content.video.locator.v1').digest();
}
export function locate(deps: VideoDependencies, actor: Actor, scope: string, payload: object, until: number) {
  const kid = deps.tokens.current;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(deps.tokens, kid), iv);
  cipher.setAAD(binding(actor, scope));
  const text = JSON.stringify({ until, payload });
  const bytes = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const token = Buffer.concat([Buffer.of(kid), iv, cipher.getAuthTag(), bytes]).toString('base64url');
  if (token.length > MAX_TOKEN_LENGTH) throw new RangeError('Video locator too large');
  return token;
}

export function destination<T>(deps: VideoDependencies, actor: Actor, scope: string, token: string): T {
  try {
    if (!token || token.length > MAX_TOKEN_LENGTH) throw new Error();
    const bytes = Buffer.from(token, 'base64url');
    if (bytes.length <= 29 || bytes.toString('base64url') !== token) throw new Error();
    const decipher = createDecipheriv('aes-256-gcm', key(deps.tokens, bytes[0]!), bytes.subarray(1, 13));
    decipher.setAAD(binding(actor, scope));
    decipher.setAuthTag(bytes.subarray(13, 29));
    const data = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(29)), decipher.final()]).toString('utf8'));
    if (!Number.isSafeInteger(data.until) || data.until <= deps.clock().getTime()) throw new Error();
    return data.payload as T;
  } catch {
    if (scope === 'playback') missing();
    throw new ProblemError('invalid_cursor');
  }
}

export function continuation(deps: VideoDependencies, actor: Actor, scope: string, boundary: object) {
  return locate(deps, actor, scope, boundary, deps.clock().getTime() + 15 * 60_000);
}
