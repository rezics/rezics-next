import { link, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { destination, importInfo, importLimit, modScope, receiptPaths, stale } from './mod-files.ts';
import { digest, removeVerified } from './mod-import.ts';
import type { LoaderAccess } from './mods.ts';
import { readBounded, revisionOf } from './registry.ts';

const receiptSchema = v.strictObject({
  version: v.literal(1),
  name: v.string(),
  enable: v.boolean(),
  identity: v.string(),
  bytes: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(importLimit)),
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/u)),
  checksum: v.string(),
});
type Toggle = v.InferOutput<typeof receiptSchema>;
const stopped =
  'Mod toggle recovery stopped. Keep both file names and the mod-toggle receipt in the profile workbench folder.';

async function signature(access: LoaderAccess, directory: string, key: string, entry: Omit<Toggle, 'checksum'>) {
  if (access.loader.strategy !== 'rename') throw new Error(stale);
  const scope = await modScope(access, key, directory, [entry]);
  return revisionOf(scope, entry.name, entry.enable, entry.identity, entry.bytes, entry.sha256);
}

async function pending(access: LoaderAccess, directory: string) {
  const { toggle, key } = await receiptPaths(access);
  const receipt = await importInfo(toggle);
  if (!receipt) return;
  if (receipt.links !== 1) throw new Error(stale);
  const entry = v.parse(receiptSchema, JSON.parse((await readBounded(toggle, 8192)).toString()));
  if (entry.checksum !== (await signature(access, directory, key, entry))) throw new Error(stale);
  const folder = await destination(access, entry.name);
  const file = join(folder, entry.name);
  const disabled = file + '.disabled';
  return { receipt, entry, toggle, source: entry.enable ? disabled : file, target: entry.enable ? file : disabled };
}

// Source removal commits a toggle. While both links exist, a restart always preserves the original name.
async function settle(access: LoaderAccess, directory: string, commit?: string) {
  const record = await pending(access, directory);
  if (!record) {
    if (commit) throw new Error(stale);
    return;
  }
  const { receipt, entry, toggle, source, target } = record;
  const original = await importInfo(source);
  const next = await importInfo(target);
  if (!original && !next) throw new Error(stale);
  if (commit && (!original || !next || commit !== entry.checksum)) throw new Error(stale);
  const links = original && next ? 2 : 1;
  for (const item of [original, next]) {
    if (item && (item.identity !== entry.identity || item.links !== links || item.bytes !== entry.bytes))
      throw new Error(stale);
  }
  if ((await digest(original ? source : target)) !== entry.sha256) throw new Error(stale);
  await access.verifyTarget?.();
  const checked = await pending(access, directory);
  if (!checked || checked.receipt.identity !== receipt.identity || checked.entry.checksum !== entry.checksum)
    throw new Error(stale);
  // Recheck the surviving link after hashing before unlinking its sibling.
  const keep = commit || !original ? target : source;
  const survivor = await importInfo(keep);
  if (
    !survivor ||
    survivor.identity !== entry.identity ||
    survivor.links !== links ||
    survivor.modified !== (original ?? next)!.modified
  )
    throw new Error(stale);
  if (original && next) await removeVerified(commit ? source : target, commit ? original : next, 2);
  await removeVerified(toggle, receipt, 1);
  return {
    kind: 'toggle' as const,
    name: entry.name,
    enabled: original && !commit ? !entry.enable : entry.enable,
    completed: !original || !!commit,
  };
}

export async function recoverToggle(access: LoaderAccess, directory: string) {
  try {
    return await settle(access, directory);
  } catch {
    const file = await pending(access, directory).catch(() => undefined);
    const hint = file
      ? ' Check ' + file.entry.name + ' and its .disabled name for external edits or links.'
      : ' Check the loader and its original folder.';
    throw new Error(stopped + hint + ' Then reopen this loader.');
  }
}

export async function prepareToggle(
  access: LoaderAccess,
  directory: string,
  name: string,
  enable: boolean,
  sha256: string,
) {
  const { toggle, key, folder } = await receiptPaths(access);
  const file = join(await destination(access, name), name);
  const original = await importInfo(enable ? file + '.disabled' : file);
  if (!original || original.links !== 1) throw new Error(stale);
  const entry = { version: 1 as const, name, enable, identity: original.identity, bytes: original.bytes, sha256 };
  const checksum = await signature(access, directory, key, entry);
  await mkdir(folder, { recursive: true });
  await writeFile(toggle, JSON.stringify({ ...entry, checksum }), { flag: 'wx', flush: true, mode: 0o600 });
  const current = await pending(access, directory);
  if (current?.entry.checksum !== checksum) throw new Error(stale);
  return current;
}

export async function publishToggle(
  access: LoaderAccess,
  directory: string,
  name: string,
  enable: boolean,
  sha256: string,
) {
  const { source, target, entry } = await prepareToggle(access, directory, name, enable, sha256);
  try {
    await link(source, target);
    await settle(access, directory, entry.checksum);
  } catch (error) {
    await recoverToggle(access, directory);
    throw error;
  }
}
