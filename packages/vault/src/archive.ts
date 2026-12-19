import type { Disk } from './storage';
import type { Platform } from './ports';
import { verifyDirectory } from './attestation';
import { project } from './history';

async function checksum(payload: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
export async function backup(host: Platform, disk: Disk) {
  const { profile, replicas, unsent, previousKey } = disk;
  const payload = JSON.stringify({ version: 1, profile, replicas, unsent, previousKey });
  return JSON.stringify({
    format: 'rezics-vault-v1',
    payload,
    mac: await host.authenticateArchive(await checksum(payload)),
  });
}
export async function recoverCopy(host: Platform, json: string, password: string, recovery: boolean): Promise<Disk> {
  const { format, payload, mac } = JSON.parse(json);
  if (format !== 'rezics-vault-v1' || typeof payload !== 'string' || typeof mac !== 'string')
    throw Error('Choose a Vault encrypted backup.');
  const { version, profile, replicas, unsent, previousKey } = JSON.parse(payload);
  if (version !== 1 || !profile || !Array.isArray(replicas)) throw Error('Unsupported backup.');
  await host.unlock(profile, password, recovery);
  await host.verifyArchive(await checksum(payload), mac);
  // Authenticate every retained ciphertext before replacing local state.
  if ((await host.signingKey()) !== profile.signingKey) throw Error('Incorrect signing key.');
  for (const r of replicas) {
    await verifyDirectory(host, profile, r.directory);
    await project(host, profile.id, r, new WeakMap(), true);
  }
  for (const group of unsent ?? [])
    await project(
      host,
      profile.id,
      { directory: group.directory, commits: [], cursor: 0, published: false, pending: group.batches },
      new WeakMap(),
      true,
    );

  return { version, profile, replicas, unsent, previousKey, device: crypto.randomUUID() };
}
