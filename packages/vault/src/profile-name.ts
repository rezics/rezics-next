import type { Platform } from './ports';
import type { Disk } from './storage';

// A local nickname is never an account identifier, signed device name or sharing identity.
function context(disk: Disk) {
  return JSON.stringify(['rezics-vault-local-profile-name-v1', disk.profile!.id, disk.device]);
}

function valid(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    !!name.trim() &&
    name.length <= 40 &&
    !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(name)
  );
}

export async function readProfileName(host: Platform, disk: Disk) {
  if (disk.profileName === undefined) return;
  try {
    const [name] = await host.localIndex([[context(disk), disk.profileName]], true);
    return valid(name) ? name : null;
  } catch {
    // A damaged preference should never prevent unlocking or force a new identity.
    return null;
  }
}

export async function sealProfileName(host: Platform, disk: Disk, input: string) {
  const name = input.trim();
  if (!name) return;
  if (!valid(name)) throw Error('Enter a nickname of up to 40 characters.');
  const [sealed] = await host.localIndex([[context(disk), name]], false);
  if (!sealed) throw Error('Could not save the profile nickname.');
  return sealed;
}
