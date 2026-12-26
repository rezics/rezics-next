import { withDeviceKey } from './device-lock';
import {
  approvalProof,
  deviceContext,
  trustProof,
  recoveryApproval,
  type DeviceRequest,
  type Profile,
  type DeviceDelivery,
  type RecoveryInbox,
} from './protocol';
import type { Disk } from './storage';
import type { Platform } from './ports';
import { Remote } from './sync';

export async function comparisonCode(
  profile: Pick<Profile, 'id' | 'signingKey' | 'publicKey'>,
  request: DeviceRequest,
) {
  // Bind the code typed on the approving device to the actual in-memory key,
  // both device and profile identities, and the server's immutable deadline.
  const value = new TextEncoder().encode(deviceContext(profile, request));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', value));
  return Array.from(digest.slice(0, 6), (n) => n.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export async function trustDevice(
  host: Platform,
  api: Remote,
  disk: Disk,
  master: string,
  passphrase: string,
  rescue?: string,
) {
  if (!disk.deviceLock && master === passphrase) throw Error('Choose a different passphrase for approvals.');
  const profile = disk.profile!;
  if (!profile.recoveryVerifier) throw Error('Only independent profiles can enroll recovery devices.');
  if (!disk.deviceLock) await host.confirm(profile, master, false);
  const id = crypto.randomUUID();
  const enroll = (key: string) => host.enroll(disk.device, id, key);
  const {
    verifier,
    unlock,
    protected: protectedKey,
  } = disk.deviceLock ? await withDeviceKey(disk, enroll) : await enroll(passphrase);
  const authority = { id, device: disk.device, verifier };
  const proof = await host.attest(trustProof(profile, authority));
  const recoveryProof = rescue
    ? await host.sign(rescue, recoveryApproval(profile, authority), profile.recoveryVerifier)
    : undefined;
  await api.request('/recovery/trust', 'PUT', { ...authority, proof, unlock, recoveryProof });
  return { id, protected: protectedKey, server: api.server, deviceUnlock: !!disk.deviceLock };
}

export async function approveDevice(
  host: Platform,
  api: Remote,
  disk: Disk,
  inbox: RecoveryInbox,
  id: string,
  code: string,
  passphrase: string,
  promote: boolean,
) {
  const trust = disk.trust;
  const profile = disk.profile!;
  const request = inbox.requests.find((r) => r.id === id);
  const authority = inbox.trusted.find((t) => t.id === trust?.id && t.device === disk.device);
  if (!request || !authority || !trust || trust.server !== api.server || request.device === disk.device)
    throw Error('Sync and check this device’s recovery access.');
  const context = deviceContext(profile, request, promote);
  if ((await comparisonCode(profile, request)) !== code.replace(/[\s-]/g, '').toUpperCase())
    throw Error('The codes do not match. Check the requesting device.');
  await host.verify(profile.signingKey, trustProof(profile, authority), authority.proof);
  const approve = (key: string) => host.approve(disk.device, authority.id, key, trust.protected, context, request);
  const transfer = trust.deviceUnlock ? await withDeviceKey(disk, approve) : await approve(passphrase);
  await host.verify(authority.verifier, approvalProof(context, transfer.box), transfer.proof);
  await api.request('/recovery/request/' + id, 'PUT', { authority: authority.id, promote, ...transfer });
}

export type Assistance = {
  server: Remote;
  account: string;
  profile: Profile;
  request: DeviceRequest;
  code: string;
};
function locked(server: Remote) {
  return new Remote(server.server, server.device, server.token, undefined, server.account);
}
export async function askDevice(
  host: Platform,
  server: Remote,
  account: string,
  profile: Profile,
): Promise<Assistance> {
  const key = await host.beginTransfer(crypto.randomUUID());
  try {
    const request = await locked(server).request<DeviceRequest>('/recovery/request', 'POST', key);
    if (
      request.id !== key.id ||
      request.publicKey !== key.publicKey ||
      request.device !== server.device ||
      request.purpose !== (profile.wrappedKey === null ? 'unlock' : 'reset') ||
      !/^[0-9a-f]{64}$/.test(request.binding) ||
      !Number.isFinite(Date.parse(request.expires))
    )
      throw Error('The request does not match this installation.');
    return { server, account, profile, request, code: await comparisonCode(profile, request) };
  } catch (e) {
    await host.endTransfer();
    throw e;
  }
}
export async function cancelRequest({ server, request }: Assistance) {
  await locked(server).request('/recovery/cancel', 'POST', { id: request.id });
}
export async function getApproval({ server, request, profile }: Assistance) {
  const delivery = await locked(server).request<DeviceDelivery>(
    '/recovery/request/' + request.id + '/claim',
    'POST',
    {},
  );
  const { authority, recipient } = delivery;
  if (authority.device === request.device || deviceContext(profile, request) !== deviceContext(profile, recipient))
    throw Error('The approval does not match this request.');
  return delivery;
}

export async function receiveDevice(
  host: Platform,
  help: Assistance,
  approval: DeviceDelivery,
  password: string | null,
  valid: () => boolean,
  temporary: boolean,
) {
  const { profile, server, request } = help;
  const { authority, transfer } = approval;
  if ((password === null) !== (request.purpose === 'unlock')) throw Error('The approved action changed.');
  const context = deviceContext(profile, request, approval.promote);
  await host.verify(profile.signingKey, trustProof(profile, authority), authority.proof);
  await host.verify(authority.verifier, approvalProof(context, transfer.box), transfer.proof);
  if (!valid()) throw Error('Start recovery again.');
  await host.acceptTransfer(context, transfer.box, profile);
  if ((await host.signingKey()) !== profile.signingKey) throw Error('Unexpected profile key.');
  const update =
    password === null
      ? undefined
      : {
          protectionId: crypto.randomUUID(),
          wrappedKey: await host.rewrap(password),
        };
  if (!valid()) throw Error('Start recovery again.');
  await server.request('/recovery/request/' + request.id + '/complete', 'POST', {
    previous: profile.protectionId,
    ...(password === null ? { temporary } : update),
  });
  return { ...profile, ...update };
}
