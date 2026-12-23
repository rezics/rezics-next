import type { Content } from './client';
import type { Platform } from './ports';
import type { Reader, Rows } from './storage';

// Local ciphertext follows the original signed reference through upload, log
// replacement and edits from another installation that cannot read the seed.
export const localCodeKey = (vault: string, item: string, revision: string) =>
  'c/t/' + vault + '/' + item + '/' + revision;
const context = (profile: string, key: string) => JSON.stringify(['rezics-vault-local-totp-v1', profile, key]);

export async function separateCode(
  host: Platform,
  profile: string,
  vault: string,
  revision: { id: string; item: string },
  value: Content,
  writes?: Rows,
): Promise<Content> {
  const code = value.localOtp;
  if (!code || code.seed === undefined) return value;
  if (!writes || !code.seed) throw Error('The local setup key could not be saved.');
  const key = localCodeKey(vault, revision.item, revision.id);
  const [sealed] = await host.localIndex([[context(profile, key), code.seed]], false);
  if (!sealed) throw Error('The local setup key could not be saved.');
  writes.push([key, sealed]);
  // Construct the portable reference explicitly. No device ciphertext or
  // plaintext enters the signed payload even when editing an existing login.
  return { ...value, localOtp: { id: revision.id } };
}

export async function openCode(
  host: Platform,
  reader: Reader,
  vault: string,
  item: string,
  value: Content,
): Promise<Content> {
  const code = value.localOtp;
  if (!code) return value;
  const key = localCodeKey(vault, item, code.id);
  const sealed = await reader.get(key);
  if (!sealed) return value;
  const [seed] = await host.localIndex([[context(reader.disk.profile!.id, key), sealed]], true);
  return { ...value, localOtp: { id: code.id, seed } };
}
