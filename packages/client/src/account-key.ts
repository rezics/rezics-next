import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const KEY_LIMIT = 16 * 1024;
const ASSERTION_LIFETIME_SECONDS = 60;

export type CredentialsObserver = {
  onAccountKey?(
    path: string,
    observation: { bytes: number; regularFile: boolean; mode: number; importedKey: CryptoKey },
  ): void;
};

export class CredentialInputError extends Error {
  constructor() {
    super('Invalid account-key credentials');
    this.name = 'CredentialInputError';
  }
}

type AccountKey = { key: CryptoKey; kid: string };

function inputFailure(): never {
  throw new CredentialInputError();
}

function base64url(value: Uint8Array | string): string {
  return Buffer.from(value).toString('base64url');
}

export async function readAccountKey(path: string, observer?: CredentialsObserver): Promise<AccountKey> {
  let handle;
  try {
    // Do not wait for a FIFO writer before checking the opened descriptor's file type.
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    inputFailure();
  }
  try {
    const stat = await handle.stat();
    if (
      !stat.isFile() ||
      (stat.mode & 0o400) === 0 ||
      (stat.mode & 0o077) !== 0 ||
      stat.size <= 0 ||
      stat.size > KEY_LIMIT
    )
      inputFailure();
    const bytes = new Uint8Array(KEY_LIMIT + 1);
    const result = await handle.read(bytes, 0, bytes.byteLength, 0);
    if (result.bytesRead > KEY_LIMIT || (await handle.stat()).size !== stat.size) inputFailure();
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, result.bytesRead)));
    } catch {
      inputFailure();
    }
    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value) ||
      Reflect.get(value, 'kty') !== 'EC' ||
      Reflect.get(value, 'crv') !== 'P-256' ||
      Reflect.get(value, 'alg') !== 'ES256' ||
      typeof Reflect.get(value, 'kid') !== 'string' ||
      !Reflect.get(value, 'kid') ||
      typeof Reflect.get(value, 'd') !== 'string'
    )
      inputFailure();
    let key: CryptoKey;
    try {
      key = await crypto.subtle.importKey('jwk', value as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
        'sign',
      ]);
    } catch {
      inputFailure();
    }
    observer?.onAccountKey?.(path, {
      bytes: result.bytesRead,
      regularFile: stat.isFile(),
      mode: stat.mode & 0o777,
      importedKey: key,
    });
    return { key, kid: Reflect.get(value, 'kid') as string };
  } catch (error) {
    if (error instanceof CredentialInputError) throw error;
    inputFailure();
  } finally {
    await handle.close().catch(() => {});
  }
}

/** Native Auth is transport only; CSRF Origin and assertion audience stay on the issuer. */
export function accountKeyIssuerOrigin(
  authOrigin: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string {
  if (explicit) return explicit;
  const native = env.REZICS_LOCAL_STACK_NATIVE_ORIGIN;
  const issuer = env.REZICS_LOCAL_STACK_ISSUER_ORIGIN;
  if (!native || !issuer) return authOrigin;
  try {
    if (new URL(authOrigin).origin !== new URL(native).origin) return authOrigin;
    return new URL(issuer).origin;
  } catch {
    return authOrigin;
  }
}

export function assertion(account: string, issuerOrigin: string, accountKey: AccountKey, now: number): Promise<string> {
  const issuedAt = Math.floor(now / 1000);
  const protectedValue = base64url(JSON.stringify({ alg: 'ES256', kid: accountKey.kid }));
  const payload = base64url(
    JSON.stringify({
      iss: account,
      sub: account,
      aud: `${issuerOrigin}/token`,
      iat: issuedAt,
      exp: issuedAt + ASSERTION_LIFETIME_SECONDS,
      jti: randomUUID(),
    }),
  );
  const signingInput = `${protectedValue}.${payload}`;
  return crypto.subtle
    .sign({ name: 'ECDSA', hash: 'SHA-256' }, accountKey.key, Buffer.from(signingInput))
    .then((signature) => `${signingInput}.${base64url(new Uint8Array(signature))}`);
}
