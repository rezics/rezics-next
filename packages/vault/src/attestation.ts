import type { Platform } from './ports';
import { domainOf, profileAddress, grantMessage, type Directory, type Member, type Profile } from './protocol';

export async function verifyPeer(
  owner: string,
  peer: Pick<Profile, 'id' | 'publicKey' | 'signingKey'>,
  expected = peer.id,
) {
  const domain = domainOf(owner);
  if (
    domainOf(peer.id) !== domain ||
    peer.id !== expected ||
    (await profileAddress(domain, peer.publicKey, peer.signingKey)) !== peer.id
  )
    throw Error('Verify the recipient’s profile ID and keys. Both profiles must use the same protection.');
}

export function ownerOf(d: Directory) {
  const owners = d.members.filter((m) => m.id === d.owner);
  const owner = owners[0];
  if (!owner || owners.length !== 1 || owner.item !== null || !owner.write || !owner.history)
    throw Error('Missing or ambiguous owner.');
  return owner;
}

async function authorize(host: Platform, vault: string, owner: Member, member: Member) {
  if (member.emergency && (member.id === owner.id || member.write || member.history || member.item !== null))
    throw Error('Incorrect emergency access scope.');
  if (member.id === owner.id) {
    if (member.publicKey !== owner.publicKey || member.signingKey !== owner.signingKey)
      throw Error('Owner key changed.');
  } else {
    if (!member.proof) throw Error('Unsigned sharing request.');
    await host.verify(owner.signingKey, grantMessage(vault, owner, member), member.proof);
  }
}

// Pin the owner for the lifetime of this replica. Every non-owner key and scope must be
// covered by a grant that owner signed, including recipients added on another device.
export async function verifyDirectory(host: Platform, profile: Profile, d: Directory, previous?: Directory) {
  const owner = ownerOf(d);
  if (
    (d.id === profile.id || d.id === d.owner) &&
    (d.owner !== profile.id || d.members.length !== 1 || d.standby?.length)
  )
    throw Error('Private organization cannot have additional readers.');
  const prior = previous && ownerOf(previous);
  if (prior && (prior.id !== owner.id || prior.publicKey !== owner.publicKey || prior.signingKey !== owner.signingKey))
    throw Error('The owner changed. Local history retained.');
  const mine = d.members.filter((m) => m.id === profile.id);
  if (!mine.length || mine.some((m) => m.publicKey !== profile.publicKey || m.signingKey !== profile.signingKey))
    throw Error('Unexpected profile key.');
  for (const member of d.members) {
    if (member.id !== profile.id) await verifyPeer(profile.id, member);
    await authorize(host, d.id, owner, member);
  }
  for (const member of d.standby ?? []) {
    if (!member.emergency) throw Error('Missing emergency invitation.');
    await verifyPeer(profile.id, member);
    await authorize(host, d.id, owner, member);
  }
}

function record(context: string, author: string, payload: string) {
  return JSON.stringify(['rezics-vault-commit-v1', context, author, payload]);
}

export async function signContent(
  host: Platform,
  d: Directory,
  author: string,
  item: string,
  context: string,
  payload: string,
) {
  const writer =
    d.members.find((m) => m.id === author && m.write && m.item === null) ??
    d.members.find((m) => m.id === author && m.write && m.item === item);
  if (!writer || writer.signingKey !== (await host.signingKey())) throw Error('This profile cannot write the item.');
  const signature = await host.attest(record(context, author, payload));
  return JSON.stringify({ writer, payload, signature });
}
export async function readContent(
  host: Platform,
  d: Directory,
  author: string,
  item: string,
  context: string,
  plain: string,
) {
  const { writer, payload, signature } = JSON.parse(plain);
  if (writer.id !== author || writer.write !== true || (writer.item !== null && writer.item !== item))
    throw Error('Incorrect author.');
  await authorize(host, d.id, ownerOf(d), writer);
  await host.verify(writer.signingKey, record(context, author, payload), signature);
  if (writer.item !== null && JSON.parse(payload).value?.kind === 'organization')
    throw Error('A vault-wide writer is required to organize shared items.');
  return payload as string;
}
