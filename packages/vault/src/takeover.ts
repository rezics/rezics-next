import { verifyPeer } from './attestation';
import type { Platform } from './ports';
import type { Recipient } from './client';
import { type Delegation, type Profile, takeoverContext, delegationProof, replacementProof } from './protocol';
import type { Remote } from './sync';

export async function prepareTakeover(host: Platform, id: string, owner: Profile, contact: Recipient) {
  await verifyPeer(owner.id, contact);
  return host.delegate(takeoverContext(id, owner, contact), contact);
}

// The contact stays in their own profile. Only a separately paired installation can
// open the owner's vaults using the new password and this granted delegation.
export async function takeOver(
  host: Platform,
  api: Remote,
  contact: Profile,
  id: string,
  expectedOwner: string,
  next: string,
) {
  const path = '/takeovers/' + encodeURIComponent(id);
  const delivery = await api.request<Delegation | { completed: true }>(path, 'POST', {});
  if ('completed' in delivery) return 'already-reset' as const;
  const { owner, transfer } = delivery;
  if (owner.id !== expectedOwner || owner.id === contact.id) throw Error('Check the owner of this request.');
  await verifyPeer(contact.id, owner, expectedOwner);
  const context = takeoverContext(id, owner, contact);
  await host.verify(owner.signingKey, delegationProof(context, transfer.box), transfer.proof);
  const protectionId = crypto.randomUUID();
  const { wrappedKey, proof } = await host.takeOver(context, transfer.box, owner, protectionId, next);
  await host.verify(owner.signingKey, replacementProof(context, owner.protectionId, protectionId, wrappedKey), proof);
  await api.request(path + '/key', 'PUT', { previous: owner.protectionId, protectionId, wrappedKey, proof });
  return 'reset' as const;
}
