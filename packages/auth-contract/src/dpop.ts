import { createHash, randomBytes } from 'node:crypto';
import {
  calculateJwkThumbprint,
  decodeProtectedHeader,
  exportJWK,
  generateKeyPair,
  importJWK,
  jwtVerify,
  SignJWT,
  type JWK,
} from 'jose';

const alg = 'ES256';
const typ = 'dpop+jwt';
const hash = (value: string) => createHash('sha256').update(value).digest('base64url');
const target = (url: URL) => url.origin + url.pathname;
export const proofLimit = 2048;
export const proofClockSkewSeconds = 60;

/** Per authorization, kept in the initiating process or its protected credential store. */
export async function createProofKey(): Promise<JWK> {
  const { privateKey } = await generateKeyPair(alg, { extractable: true });
  return exportJWK(privateKey);
}

export async function signDPoP(key: JWK, method: string, url: URL, token?: string) {
  const { kty, crv, x, y } = key;
  if (kty !== 'EC' || crv !== 'P-256' || !x || !y || !key.d) throw new Error('Invalid device signing key.');
  const jwk = { kty, crv, x, y };
  return new SignJWT({ htm: method, htu: target(url), ...(token !== undefined && { ath: hash(token) }) })
    .setProtectedHeader({ alg, typ, jwk })
    .setIssuedAt()
    .setJti(randomBytes(24).toString('base64url'))
    .sign(await importJWK(key, alg));
}

/** RFC 9449 §4.3. Callers must also atomically consume replay before admitting this request. */
export async function verifyDPoP(proof: string | null, method: string, url: URL, token?: string) {
  if (!proof || proof.length > proofLimit || !/^[\w-]+\.[\w-]+\.[\w-]+$/u.test(proof)) return null;
  try {
    const header = decodeProtectedHeader(proof);
    const { jwk } = header;
    if (
      header.alg !== alg ||
      header.typ !== typ ||
      !jwk ||
      jwk.kty !== 'EC' ||
      jwk.crv !== 'P-256' ||
      typeof jwk.x !== 'string' ||
      typeof jwk.y !== 'string' ||
      Object.keys(jwk).some((name) => !['kty', 'crv', 'x', 'y'].includes(name))
    )
      return null;
    const { payload } = await jwtVerify(proof, await importJWK(jwk, alg), { algorithms: [alg], typ });
    const { htm, htu, iat, jti, ath } = payload;
    if (
      htm !== method ||
      htu !== target(url) ||
      typeof iat !== 'number' ||
      !Number.isSafeInteger(iat) ||
      Math.abs(Math.floor(Date.now() / 1000) - iat) > proofClockSkewSeconds ||
      typeof jti !== 'string' ||
      !/^[\w-]{16,128}$/u.test(jti) ||
      ath !== (token === undefined ? undefined : hash(token))
    )
      return null;
    const jkt = await calculateJwkThumbprint(jwk);
    return { jkt, replay: hash(JSON.stringify([jkt, jti])) };
  } catch {
    return null;
  }
}
