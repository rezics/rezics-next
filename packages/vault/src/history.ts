import { checkAttachment, content, identifier, storedContent } from './content';
import { readContent } from './attestation';
import { reviewFields } from './protocol';
import type { Batch, Commit, Directory, Revision } from './protocol';
import type { Platform } from './ports';

import { restoreFields, type Content, type Entry, type Moment, type View } from './client';

export const context = (
  vault: string,
  batch: Batch,
  r: Pick<Revision, 'id' | 'item' | 'parents' | 'restoredFrom' | 'chunks' | 'fileVersion'>,
) =>
  JSON.stringify([
    'rezics-vault-item-v2',
    vault,
    batch.id,
    batch.created,
    reviewFields(batch.review),
    r.item,
    r.id,
    r.parents,
    r.restoredFrom ?? null,
    r.fileVersion ?? null,
    r.chunks ?? null,
  ]);

export function ownBox(r: Revision, id: string) {
  const box = r.keys.find((k) => k.recipient === id)?.box;
  if (!box) throw Error('Missing the key for this version.');
  return box;
}

export function heads<T extends { id: string; parents: string[] }>(rows: T[]) {
  const replaced = new Set(rows.flatMap((r) => r.parents));
  return rows.filter((r) => !replaced.has(r.id));
}

export type PreviewView = View & { history: Moment[] };
export function at(view: PreviewView, moment: string) {
  const i = view.history.findIndex((h) => h.id === moment);
  if (i < 0) throw Error('This point in history is no longer available.');
  // Keep an unavailable marker in time views. An erased value is different from a
  // not-yet-created item when restoring the whole vault.
  return heads(view.history.slice(0, i + 1).flatMap((h) => h.entries));
}

export async function decrypt(
  host: Platform,
  profile: string,
  directory: Directory,
  batch: Commit | Batch,
  r: Revision,
  strict = false,
): Promise<Entry> {
  const { id, item, parents, restoredFrom } = r;
  const actor = 'actor' in batch ? batch.actor : profile;
  const moment = { id: batch.id, actor, recorded: 'recorded' in batch ? batch.recorded : batch.created };
  if (!r.ciphertext) {
    // Keep the edge so destroying this value can never revive its predecessor.
    return {
      id,
      item,
      parents,
      deleted: true,
      value: { kind: 'note', title: 'Destroyed version' },
      destroyed: true,
      redacted: true,
      moment,
    };
  }
  try {
    const aad = context(directory.id, batch, r);
    const { value, deleted, credentialVersion, restoredFields } = JSON.parse(
      await readContent(host, directory, actor, item, aad, await host.open(aad, r.ciphertext, ownBox(r, profile))),
    );
    storedContent(value);
    const org = value.organization;
    if (
      directory.id === directory.owner
        ? !org
        : org && (org.vault !== directory.id || org.type === 'filter' || org.type === 'favorite')
    )
      throw Error('Incorrect organization scope.');
    checkAttachment(value, directory.id, r);
    if (typeof deleted !== 'boolean') throw Error('Invalid deletion.');
    if (credentialVersion !== undefined && !identifier(credentialVersion)) throw Error('Invalid credential version.');
    if (
      restoredFields !== undefined &&
      (!restoredFrom ||
        deleted ||
        !Array.isArray(restoredFields) ||
        !restoredFields.length ||
        restoredFields.some((f) => !restoreFields.includes(f) && f !== 'secret'))
    )
      throw Error('Invalid restore scope.');
    if (item === value.account) throw Error('Invalid credential account.');
    return { id, item, parents, restoredFrom, restoredFields, value, deleted, moment, credentialVersion };
  } catch (error) {
    if (strict) throw error;
    // Never allow an unverified parent edge to hide a readable credential.
    return {
      id,
      item,
      parents: [],
      invalid: true,
      redacted: true,
      deleted: false,
      value: { kind: 'note', title: 'Unable to verify this revision' },
      moment,
    };
  }
}

export function summary(entry: Entry): Entry {
  const { kind, title, username, url, links, account, organization, otp, localOtp } = entry.value;
  return {
    ...entry,
    credential: entry.value.passkey
      ? { rpId: entry.value.passkey.rpId, credentialId: entry.value.passkey.credentialId }
      : entry.credential,
    hasSecret: !!entry.value.secret,
    hasFile: !!entry.value.file,
    value: {
      kind,
      title,
      account,
      username,
      url,
      links,
      organization,
      localOtp: localOtp && { id: localOtp.id },
      otp: otp && { algorithm: otp.algorithm, digits: otp.digits, period: otp.period },
    },
  };
}

export function safeContent(value: Content, prior: Entry[]): Content {
  content(value);
  if (!value.title.trim()) throw Error('Enter a title.');
  const spent = new Set(value.spent ?? []);
  for (const entry of prior) for (const code of entry.value.spent ?? []) spent.add(code);
  // Prior spent strings must never leak into a newly shared version after code rotation.
  const current = new Set(value.secret?.split(/\r?\n/).map((c) => c.trim()));
  return spent.size ? { ...value, spent: [...spent].filter((code) => current.has(code)) } : value;
}
