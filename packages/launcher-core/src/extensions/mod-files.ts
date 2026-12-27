import {
  extensionIdPattern,
  isPortableFilename,
  loaderDestination,
  loaderRoots,
  type ExtensionLoader,
  type LoaderRoot,
  type ModFile,
} from '@rezics/launcher-contract';
import { link, lstat, mkdir, opendir, realpath, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import * as v from 'valibot';
import { pathOverlaps } from '../instances.ts';
import { steamBuild } from '../steam-installation.ts';
import { checkLocalDirectory, fileInfo, isMissing, pathnameId, storagePath } from '../storage.ts';
import type { LoaderAccess } from './mods.ts';
import { readBounded, revisionOf } from './registry.ts';

export const stale = 'The loader or its files changed. Review the change again.';
export const maxMods = 1024;

export function filenameKey(name: string) {
  return name.normalize('NFC').toLowerCase();
}

type Scope = LoaderRoot & { strategy: ExtensionLoader['strategy']; stateFile?: string };

function scopes(loader: ExtensionLoader): Scope[] {
  return [loader, ...(loader.additionalRoots ?? []).map((root) => ({ ...root, strategy: loader.strategy }))];
}

function supported(name: string, loader: LoaderRoot) {
  return isPortableFilename(name) && loader.extensions.some((ext) => name.toLowerCase().endsWith(ext));
}

function claims(loader: Scope, name: string) {
  if (loader.stateFile && filenameKey(loader.stateFile) === name) return true;
  return supported(loader.strategy === 'rename' ? name.replace(/\.disabled$/u, '') : name, loader);
}

function conflict(left: Scope, right: Scope) {
  const a = filenameKey(left.directory);
  const b = filenameKey(right.directory);
  if (a === b) {
    return (
      left.extensions.some((ext) => right.extensions.includes(ext)) ||
      (left.stateFile && claims(right, filenameKey(left.stateFile))) ||
      (right.stateFile && claims(left, filenameKey(right.stateFile)))
    );
  }
  // A child directory may occupy a path another loader would create as a file.
  return (
    (b.startsWith(a + '/') && claims(left, b.slice(a.length + 1).split('/')[0]!)) ||
    (a.startsWith(b + '/') && claims(right, a.slice(b.length + 1).split('/')[0]!))
  );
}

export function checkLoaderScopes({ loader, peers, evidence }: LoaderAccess, selected: string) {
  const roots = scopes(loader);
  for (const root of roots) {
    const prefix = filenameKey(root.directory) + '/';
    for (const file of evidence ?? []) {
      const marker = filenameKey(file);
      if (marker.startsWith(prefix) && claims(root, marker.slice(prefix.length).split('/')[0]!)) {
        throw new Error('Keep game recognition files separate from managed mod and configuration files.');
      }
    }
  }
  const other = peers?.find(
    (peer) => peer.id !== selected && scopes(peer.loader).some((other) => roots.some((root) => conflict(root, other))),
  );
  if (other) {
    throw new Error(
      selected +
        ' and ' +
        other.id +
        ' claim the same mod or configuration path. Disable one provider in Extensions and rescan.',
    );
  }
}

export async function modDirectory(
  { instance, loader, profile }: LoaderAccess,
  create = false,
  root: LoaderRoot = loader,
) {
  const game = dirname(instance.executable);
  if (relative(game, await realpath(game)) !== '' || !(await fileInfo(instance.executable))?.isFile()) {
    throw new Error('Locate the original game executable before managing its mods.');
  }
  const target = join(game, root.directory);
  const save = instance.saveDirectory ?? join(instance.workingDirectory, 'saves');
  if (
    pathOverlaps(target, await realpath(profile)) ||
    pathOverlaps(target, save) ||
    pathOverlaps(target, await storagePath(save))
  ) {
    throw new Error('Keep mods separate from the Launcher profile and the save folder.');
  }
  let directory = game;
  for (const segment of root.directory.split('/')) {
    directory = join(directory, segment);
    await checkLocalDirectory(directory, 'mod');
    if (create && !(await fileInfo(directory))) await mkdir(directory);
    const entry = await fileInfo(directory);
    if (entry && relative(directory, await realpath(directory)) !== '') {
      throw new Error('Choose an original mod folder without links or path aliases.');
    }
  }
  return directory;
}

// Destinations always come from the validated manifest. Receipts and ZIPs contain bare names only.
export function destination(access: LoaderAccess, name: string, create = false) {
  const root = loaderDestination(access.loader, name);
  if (!root || !isPortableFilename(name)) throw new Error(stale);
  return modDirectory(access, create, root);
}

export function sortMods(files: ModFile[]) {
  return files.sort((a, b) => (a.name < b.name ? -1 : 1));
}

export async function scan(access: LoaderAccess) {
  const files: ModFile[] = [];
  const fingerprints: string[] = [];
  const identities: (string | undefined)[] = [];
  for (const scope of scopes(access.loader)) {
    const directory = await modDirectory(access, false, scope);
    const result = await scanRoot(directory, scope);
    files.push(...result.files);
    if (files.length > maxMods) throw new Error('This loader exceeds 1024 files.');
    fingerprints.push(result.fingerprint);
    identities.push(result.identity);
  }
  return { files: sortMods(files), fingerprint: revisionOf(fingerprints), identities };
}

async function scanRoot(directory: string, loader: Scope) {
  const files: ModFile[] = [];
  const seen = new Map<string, string>();
  const folder = await fileInfo(directory);
  const stateName = loader.strategy === 'rename' ? undefined : loader.stateFile;
  let configSeen = false;
  if (folder) {
    const entries = await opendir(directory);
    for await (const entry of entries) {
      if (stateName && filenameKey(stateName) === filenameKey(entry.name)) {
        if (configSeen || (process.platform !== 'win32' && stateName !== entry.name)) {
          throw new Error('Resolve the conflicting spelling of ' + stateName + ' before managing mods.');
        }
        configSeen = true;
        continue;
      }
      const enabled = loader.strategy !== 'rename' || !/\.disabled$/iu.test(entry.name);
      const name = enabled ? entry.name : entry.name.slice(0, -'.disabled'.length);
      if (!supported(name, loader)) continue;
      if (!enabled && entry.name !== name + '.disabled') {
        throw new Error('Use the exact .disabled suffix for ' + name + ' before editing.');
      }
      const key = filenameKey(name);
      if (seen.has(key)) throw new Error('Resolve the duplicate mod name ' + name + ' before editing.');
      const info = await fileInfo(join(directory, entry.name));
      if (!entry.isFile() || !info?.isFile() || info.nlink !== 1) {
        throw new Error('Only regular mod files without links can be managed. Check ' + entry.name + '.');
      }
      // Bind configuration-only changes to replacements and in-place edits as well as names.
      seen.set(key, revisionOf(info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs));
      files.push({ name, enabled });
      if (files.length > maxMods) throw new Error('This mod folder exceeds 1024 files.');
    }
  }
  sortMods(files);
  const fingerprint = revisionOf(
    files,
    files.map(({ name }) => seen.get(filenameKey(name))),
  );
  return { files, fingerprint, identity: folder && identityOf(await lstat(directory, { bigint: true })) };
}

export const importLimit = 1024 ** 3;
export const maxEntries = 256;
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/u));
const stageSchema = v.strictObject({
  token: v.pipe(v.string(), v.uuid()),
  identity: hash,
  name: v.string(),
  bytes: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(importLimit)),
  sha256: hash,
});
const receiptSchema = v.strictObject({
  version: v.literal(1),
  scope: hash,
  entries: v.pipe(v.array(stageSchema), v.minLength(1), v.maxLength(maxEntries)),
  checksum: hash,
});
export type ImportStage = v.InferOutput<typeof stageSchema>;

export function stagePath(directory: string, token: string) {
  return join(directory, '.rezics-' + token + '.tmp');
}

export function identityOf(info: { dev: bigint; ino: bigint }) {
  if (info.ino === 0n) throw new Error('The mod filesystem does not provide stable file identities.');
  return revisionOf(String(info.dev), String(info.ino));
}

export async function importInfo(path: string) {
  try {
    const info = await lstat(path, { bigint: true });
    if (!info.isFile()) throw new Error('Expected a regular import file.');
    return { identity: identityOf(info), links: Number(info.nlink), bytes: Number(info.size), modified: info.mtimeNs };
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

// Discover the owning installation even when the extension has been disabled or removed.
// IDs select a validated provider. Only its current manifest can supply game-relative paths.
export async function pendingModChanges(profile: string) {
  const pending = new Map<string, Set<string>>();
  const folder = join(profile, 'workbench');
  await checkLocalDirectory(profile, 'Launcher profile');
  await checkLocalDirectory(folder, 'workbench');
  if (!(await fileInfo(folder))) return pending;
  for await (const { name } of await opendir(folder)) {
    if (!/^mod-(import|toggle)-/iu.test(name) || !/\.json$/iu.test(name)) continue;
    const parts = /^mod-(import|toggle)-([^.]+)\.([^.]+\.[^.]+)\.([^.]+)(?:\.(before|after))?\.json$/u.exec(name);
    if (!parts || (parts[1] === 'import') !== !!parts[5] || !extensionIdPattern.test(parts[3]!))
      throw new Error('Preserve the unrecognized mod receipt in the profile workbench folder.');
    const id = pathnameId(parts[2]!);
    const loaders = pending.get(id) ?? new Set<string>();
    loaders.add(parts[3] + '/' + pathnameId(parts[4]!));
    pending.set(id, loaders);
  }
  return pending;
}

export async function receiptPaths(access: LoaderAccess) {
  const { instance, owner, loader, profile } = access;
  const folder = join(profile, 'workbench');
  await checkLocalDirectory(profile, 'Launcher profile');
  await checkLocalDirectory(folder, 'workbench');
  const key = revisionOf(instance.id, owner.manifest.id, loader.id);
  if (!extensionIdPattern.test(owner.manifest.id)) throw new Error(stale);
  const name = [pathnameId(instance.id), owner.manifest.id, pathnameId(loader.id)].join('.');
  const path = join(folder, 'mod-import-' + name);
  return {
    folder,
    toggle: join(folder, 'mod-toggle-' + name + '.json'),
    before: path + '.before.json',
    after: path + '.after.json',
    key,
  };
}

export async function modScope(access: LoaderAccess, key: string, directory: string, entries: { name: string }[]) {
  const { loader } = access;
  if (directory !== (await modDirectory(access))) throw new Error(stale);
  const roots = loaderRoots(loader);
  const identities = [];
  for (const root of roots) {
    if (!entries.some(({ name }) => supported(name, root))) continue;
    const parent = await lstat(await modDirectory(access, false, root), { bigint: true });
    if (!parent.isDirectory()) throw new Error(stale);
    identities.push([root.directory, identityOf(parent)]);
  }
  // An installation moved intact on this volume retains its directory identities. A copy does not.
  return revisionOf(
    key,
    identities,
    await steamBuild(access.instance),
    loader.game,
    roots.map(({ directory, extensions }) => [directory, extensions]),
    loader.strategy,
    loader.strategy === 'rename' ? null : loader.stateFile,
  );
}

export const recoveryError =
  'Mod import recovery stopped. Preserve the mod folder and the mod-import receipt in the profile workbench folder.';

function receiptChecksum(scope: string, entries: ImportStage[]) {
  return revisionOf(
    scope,
    entries.map(({ token, identity, name, bytes, sha256 }) => [token, identity, name, bytes, sha256]),
  );
}

export async function beginImport(access: LoaderAccess, directory: string, entries: ImportStage[]) {
  const { key, folder, before, after } = await receiptPaths(access);
  const scope = await modScope(access, key, directory, entries);
  const checksum = receiptChecksum(scope, entries);
  await mkdir(folder, { recursive: true });
  if (await fileInfo(after)) throw new Error(recoveryError);
  // Publish no destination until this exclusive, flushed record describes every staged file.
  await writeFile(before, JSON.stringify({ version: 1, scope, entries, checksum }), {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  });
  const receipt = await readImport(access, directory);
  if (!receipt || receipt.committed || receipt.checksum !== checksum) throw new Error(recoveryError);
  return receipt;
}

export async function readImport(access: LoaderAccess, directory: string) {
  const { key, before, after } = await receiptPaths(access);
  try {
    const pending = await importInfo(before);
    const done = await importInfo(after);
    if (!pending && !done) return;
    const record = done ?? pending!;
    if ((pending && done && pending.identity !== done.identity) || record.links !== (pending && done ? 2 : 1)) {
      throw new Error(stale);
    }
    const bytes = await readBounded(done ? after : before, 512 * 1024);
    const receipt = v.parse(receiptSchema, JSON.parse(bytes.toString()));
    const { scope, entries, checksum } = receipt;
    if (scope !== (await modScope(access, key, directory, entries)) || checksum !== receiptChecksum(scope, entries))
      throw new Error(stale);
    const names = new Set<string>();
    const tokens = new Set<string>();
    const identities = new Set<string>();
    let total = 0;
    for (const entry of entries) {
      total += entry.bytes;
      names.add(filenameKey(entry.name));
      tokens.add(entry.token);
      identities.add(entry.identity);
      if (!isPortableFilename(entry.name) || !loaderDestination(access.loader, entry.name) || total > importLimit)
        throw new Error(stale);
    }
    if ([names, tokens, identities].some((set) => set.size !== entries.length)) throw new Error(stale);
    return { entries, checksum, identity: record.identity, committed: !!done, pending: !!pending };
  } catch {
    throw new Error(recoveryError + ' The receipt is invalid or the loader scope changed.');
  }
}

type ImportReceipt = NonNullable<Awaited<ReturnType<typeof readImport>>>;

export async function commitImport(access: LoaderAccess, directory: string, receipt: ImportReceipt) {
  const { before, after } = await receiptPaths(access);
  const current = await verifyImportReceipt(access, directory, receipt);
  if (current.committed) throw new Error(recoveryError);
  // The second name is the atomic commit point. Its creation never replaces a foreign receipt.
  await link(before, after);
}

export async function verifyImportReceipt(access: LoaderAccess, directory: string, receipt: ImportReceipt) {
  const current = await readImport(access, directory);
  if (
    current?.identity !== receipt.identity ||
    current.checksum !== receipt.checksum ||
    current.committed !== receipt.committed
  ) {
    throw new Error(recoveryError);
  }
  return current;
}

export async function finishImport(access: LoaderAccess, directory: string, receipt: ImportReceipt) {
  const current = await verifyImportReceipt(access, directory, receipt);
  const { before, after } = await receiptPaths(access);
  // Delete the commit marker last so another interruption cannot turn a commit into a rollback.
  for (const path of [...(current.pending ? [before] : []), ...(current.committed ? [after] : [])]) {
    if ((await importInfo(path))?.identity !== receipt.identity) throw new Error(recoveryError);
    await unlink(path);
  }
}
