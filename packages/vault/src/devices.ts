import type { Device, DeviceLabel, Profile } from './protocol';
import type { KnownDevice } from './client';
import type { Platform } from './ports';

const context = (profile: string, id: string) => JSON.stringify(['rezics-vault-device-v1', profile, id]);
const message = (aad: string, name: string) => JSON.stringify(['rezics-vault-commit-v1', 'device', aad, name]);
const valid = (name: unknown): name is string =>
  typeof name === 'string' &&
  name.trim().length > 0 &&
  name.length <= 100 &&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name);

export async function labelDevice(host: Platform, profile: Profile, id: string, value: string): Promise<DeviceLabel> {
  const name = value.trim();
  if (!valid(name)) throw Error('Enter a device name of up to 100 characters.');
  const aad = context(profile.id, id);
  const signature = await host.attest(message(aad, name));
  const { ciphertext, keys } = await host.seal(aad, JSON.stringify({ name, signature }), [profile]);
  return { ciphertext, box: keys[0]!.box };
}

// A missing or unreadable label must not hide the actual device or block synchronization.
export async function readDevices(host: Platform, profile: Profile, devices: Device[]): Promise<KnownDevice[]> {
  const result: KnownDevice[] = [];
  for (const { label, ...device } of devices) {
    const row: KnownDevice = { id: device.id, revoked: device.revoked, lastSeen: device.lastSeen };
    if (label) {
      const aad = context(profile.id, device.id);
      try {
        const { name, signature } = JSON.parse(await host.open(aad, label.ciphertext, label.box));
        if (valid(name)) {
          await host.verify(profile.signingKey, message(aad, name), signature);
          row.name = name;
        }
      } catch {
        // Keep the immutable ID visible for revocation.
      }
    }
    result.push(row);
  }
  return result;
}
