import { nativeBuildIdentity, type OpenSourceInstallation } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import { managedHome, pathOverlaps, type LocalInstance, type StoredInstance } from './instances.ts';
import { managedSaveDirectory } from './open-source-release/receipt.ts';
import { localSaveNames } from './local-save-names.ts';
import { checkSaveLocation } from './plugins/local-game-plugin.ts';
import { pathnameId, storagePath } from './storage.ts';

export class LocalSaveProblem extends Error {}

export type LocalSaveContext = {
  game: LocalInstance;
  dataDir: string;
  activeGames: () => Promise<StoredInstance[]>;
};
export type LocalSaveFolder = { path: string; source: string; revision: string };

const broad =
  /^(?:desktop|downloads?|documents|appdata|local|roaming|library|saved games|users?|home|tmp|temp|windows|system32|program files(?: \(x86\))?)$/iu;
const sensitive =
  /(?:password|passwd|credential|secret|token|cookie|private[-_ ]?key|api[-_ ]?key|auth|login|session|wallet|vault|id_rsa|id_ed25519|(?:^|[._ -])(?:pass|key|account)(?:[._ -]|$))/iu;

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// A portable release can use different directories on different platforms.
// Local-only builds can still export a backup for recovery on that exact build.
export function nativeSaveScope(release?: OpenSourceInstallation, saves = release?.saves) {
  if (!release || !saves?.portable) return null;
  return digest([release.packageId, release.releaseId, release.version, saves.format]);
}

export function managedBackupScope(game?: LocalInstance) {
  const release = game?.openSource;
  if (!release) return;
  const { saves } = release.artifact;
  return (
    nativeSaveScope(release, saves) ??
    digest([
      release.packageId,
      release.releaseId,
      release.version,
      nativeBuildIdentity(release.artifact),
      saves?.format,
      saves?.directory,
    ])
  );
}

// Only an explicit, existing save directory can opt in. The persistent fingerprint stays on this PC.
// The review additionally binds the live directory identities so replacing a folder expires consent.
export async function localSaveFolder(
  context?: LocalSaveContext,
  phase: 'capture' | 'transfer' = 'transfer',
): Promise<LocalSaveFolder | undefined> {
  if (!context) return;
  const { game, dataDir } = context;
  const { id, executable, workingDirectory, openSource } = game;
  const declared = managedSaveDirectory(openSource?.artifact);
  if (
    openSource &&
    (!declared ||
      openSource.artifact.saves?.portable !== true ||
      workingDirectory !== join(managedHome(game, join(dataDir, 'instances', pathnameId(id))), 'game'))
  )
    return;
  const path = declared ? join(workingDirectory, declared) : game.saveDirectory;
  if (game.kind !== 'local' || !path || !isAbsolute(path)) return;
  const name = basename(path);
  if (name.startsWith('.') || broad.test(name) || sensitive.test(name) || dirname(path) === dirname(dirname(path)))
    return;
  try {
    const profile = await storagePath(dataDir);
    if (!declared) checkSaveLocation(path, profile, game);
    // An ordinary offline backup never enumerates the Library. At transfer and restore time, also
    // exclude other installations' configured roots without scanning their files.
    if (phase === 'transfer') {
      for (const other of await context.activeGames()) {
        if (other.id === id || other.kind === 'minecraft') continue;
        if (!declared) checkSaveLocation(path, profile, other);
        else if (pathOverlaps(path, other.executable) || pathOverlaps(path, other.workingDirectory)) return;
        const root =
          other.saveDirectory ??
          (other.kind === 'local'
            ? join(other.workingDirectory, 'saves')
            : join(other.workingDirectory, 'game', 'saves'));
        if (pathOverlaps(path, root)) return;
      }
    }
    if (!relative(await storagePath(homedir()), path)) return;
    const identities = await Promise.all(
      [path, dirname(path), workingDirectory, executable].map(async (location) => {
        const info = await lstat(location, { bigint: true });
        const correctType = location === executable ? info.isFile() : info.isDirectory();
        if (!correctType || relative(await realpath(location), location)) throw new Error();
        return [info.dev.toString(), info.ino.toString()];
      }),
    );
    // A verified move may change the managed home. Keep the original release's
    // backups eligible, but bind every pending review to the live location below.
    const source = openSource
      ? digest([id, managedBackupScope(game), declared])
      : digest([id, executable, workingDirectory, path]);
    return { path, source, revision: digest([game, identities]) };
  } catch {
    return;
  }
}

export const localSaveChanged =
  'The save folder changed or this backup is ineligible. Choose a dedicated folder in Settings and review again.';

function ordinarySaveFile(info: Stats) {
  return info.isFile() && info.nlink === 1 && (process.platform === 'win32' || !(info.mode & 0o111));
}

const nativeLayouts = Object.values(localSaveNames);
const saveFile =
  /(?:\.(?:sav|save|dat|slot|srm|sl2|rvdata2?|rxdata|es3|gci|dsv)|^(?:auto|quick)?(?:save|slot|progress|checkpoint)[\w -]*(?:\.json)?)$/iu;
const program = /\.(?:exe|dll|com|bat|cmd|msi|lnk|ps1|vbs|jar|sh|app|so|dylib|js|py|lua|wasm)(?:\.|$)/iu;
const unsafe =
  'Use a folder containing only game saves. Linked files, programs, credentials and unsupported files cannot transfer.';

// Reject the whole copy instead of silently omitting a file the game may need.
function checkLocalSaveEntry(name: string, directory: boolean, depth: number, entries: number) {
  if (
    entries > 2048 ||
    depth + Number(directory) > 12 ||
    (directory && broad.test(name)) ||
    name.startsWith('.') ||
    /[\u202a-\u202e\u2066-\u2069]/u.test(name) ||
    sensitive.test(name) ||
    program.test(name)
  )
    throw new LocalSaveProblem(unsafe);
}

const secretField =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:password|passwd|secret|token|credential|authorization|api[-_ ]?key)["']?\s{0,16}[:=]|bearer [a-z0-9_.-]{8}/iu;
const binary = /^(?:MZ|#!|\x7fELF|\x00asm|\xfe\xed\xfa[\xce\xcf]|[\xce\xcf]\xfa\xed\xfe|\xca\xfe\xba\xbe)/u;

// Save formats are opaque. Catch common misnamed programs and credential fields, including split chunks.
export function inspectLocalSaveBytes() {
  let prefix = '';
  let tail = '';
  return (chunk: Buffer) => {
    const text = chunk.toString('latin1');
    if (prefix.length < 4) prefix += text.slice(0, 4 - prefix.length);
    const sample = tail + text;
    if (prefix.startsWith('PK\x03\x04'))
      throw new LocalSaveProblem(
        'ZIP-based saves stay in local Save history. Launcher cannot inspect the files inside.',
      );
    if (binary.test(prefix) || secretField.test(sample)) throw new LocalSaveProblem(unsafe);
    tail = sample.slice(-96);
  };
}

// Pin the inspected file before reading. An ancestor link or a file replaced after enumeration
// must never supply bytes to a cloud-eligible snapshot.
export async function* readLocalSaveFile(path: string, expected: Stats, signal?: AbortSignal, inspect = true) {
  if (!ordinarySaveFile(expected) || relative(await realpath(path), path)) throw new LocalSaveProblem(unsafe);
  const input = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  const changed = 'A save file changed. Check the folder and review another backup.';
  const checkBytes = inspect ? inspectLocalSaveBytes() : undefined;
  try {
    const check = async () => {
      const actual = await input.stat();
      if (
        !ordinarySaveFile(actual) ||
        actual.dev !== expected.dev ||
        actual.ino !== expected.ino ||
        actual.size !== expected.size ||
        actual.ctimeMs !== expected.ctimeMs
      )
        throw new LocalSaveProblem(changed);
    };
    await check();
    let remaining = expected.size;
    while (remaining) {
      signal?.throwIfAborted();
      const block = Buffer.allocUnsafe(Math.min(remaining, 64 * 1024));
      const { bytesRead } = await input.read(block);
      if (!bytesRead) throw new LocalSaveProblem(changed);
      const chunk = block.subarray(0, bytesRead);
      checkBytes?.(chunk);
      yield chunk;
      remaining -= bytesRead;
    }
    await check();
  } finally {
    await input.close();
  }
}

// Observe ordinary backups without changing offline behavior. Transfers and live restore checks fail closed.
export class LocalSaveGuard {
  eligible = true;
  private entries = 0;
  private bytes = 0;
  private device?: number;
  private native = false;
  private readonly rootFiles: string[] = [];

  constructor(private readonly strict = true) {}

  entry(name: string, directory: boolean, depth: number, size: number) {
    checkLocalSaveEntry(name, directory, depth, ++this.entries);
    if (directory) return;
    if (!saveFile.test(name)) {
      if (!nativeLayouts.some(({ slot, companion }) => slot.test(name) || companion.test(name)))
        throw new LocalSaveProblem(unsafe);
      this.native = true;
    }
    if (!depth && size > 0) this.rootFiles.push(name);
    this.bytes += size;
    if (this.bytes > 2 * 1024 ** 3) throw new LocalSaveProblem('Choose a backup smaller than 2 GiB.');
  }

  // A companion can sort before the slot. Admit it only in a flat, nonempty set of one native format.
  finish() {
    if (!this.native || !this.eligible) return;
    if (
      this.rootFiles.length === this.entries &&
      nativeLayouts.some(
        ({ slot, companion }) =>
          this.rootFiles.some((name) => slot.test(name)) &&
          this.rootFiles.every((name) => slot.test(name) || companion.test(name)),
      )
    )
      return;
    if (this.strict) throw new LocalSaveProblem(unsafe);
    this.eligible = false;
  }

  check(info: Stats, depth: number, name?: string) {
    if (!this.eligible) return;
    this.device ??= info.dev;
    try {
      if (info.dev !== this.device || (!info.isDirectory() && !ordinarySaveFile(info)))
        throw new LocalSaveProblem(unsafe);
      if (name) this.entry(name, info.isDirectory(), depth, info.size);
    } catch (error) {
      if (this.strict) throw error;
      this.eligible = false;
    }
  }
}
