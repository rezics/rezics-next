import type { Platform } from './ports';
import type { Disk } from './storage';

function context(disk: Disk) {
  return JSON.stringify(['rezics-vault-site-exceptions-v1', disk.profile!.id, disk.device]);
}

function valid(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false;
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

// A damaged preference must neither enable a fill nor prevent manual access to the vault.
export async function siteExceptions(host: Platform, disk: Disk): Promise<string[] | null> {
  if (disk.siteExceptions === undefined) return [];
  try {
    const [plain] = await host.localIndex([[context(disk), disk.siteExceptions]], true);
    const sites: unknown = JSON.parse(plain!);
    return Array.isArray(sites) && sites.every(valid) ? sites : null;
  } catch {
    return null;
  }
}

export async function changeException(host: Platform, disk: Disk, origin: string, blocked: boolean) {
  if (!valid(origin)) throw Error('Choose an HTTPS site.');
  const sites = await siteExceptions(host, disk);
  if (!sites) throw Error('Cannot read site exceptions. Unlock Vault again.');
  const next = new Set(sites);
  if (blocked) next.add(origin);
  else next.delete(origin);
  if (!next.size) return undefined;
  const [sealed] = await host.localIndex([[context(disk), JSON.stringify([...next].sort())]], false);
  if (!sealed) throw Error('Could not save site exceptions.');
  return sealed;
}
