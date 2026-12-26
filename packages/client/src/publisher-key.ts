import { open, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { calculateJwkThumbprint, exportJWK, generateKeyPair } from 'jose';
import { PUBLISHER_KEY_PREFIX, isOperatorPageVersion } from '@rezics/auth-contract';

/** Creation is exclusive. The only printable output is the verification key. */
export async function createPublisherKey(path: string, version: string) {
  if (!isOperatorPageVersion(version)) throw new Error('Invalid operator version');
  const pair = await generateKeyPair('ES256', { extractable: true });
  const verification = await exportJWK(pair.publicKey);
  const kid = PUBLISHER_KEY_PREFIX + version + '-' + (await calculateJwkThumbprint(verification));
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const file = await open(path, 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify({ ...(await exportJWK(pair.privateKey)), kid, alg: 'ES256' }) + '\n');
    await file.sync();
  } finally {
    await file.close();
  }
  return { kty: verification.kty, crv: verification.crv, x: verification.x, y: verification.y, kid, alg: 'ES256' };
}

if (import.meta.main) {
  if (process.argv.length !== 4 || !process.argv[2] || !process.argv[3]) {
    console.error('Usage: bun packages/client/src/publisher-key.ts PRIVATE_KEY_FILE OPERATOR_VERSION');
    process.exitCode = 1;
  } else {
    try {
      console.log(JSON.stringify(await createPublisherKey(process.argv[2], process.argv[3])));
    } catch {
      console.error('Could not create the private key. Choose an unused path in a private directory.');
      process.exitCode = 1;
    }
  }
}
