import type { Session } from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import * as v from 'valibot';
import { pendingModChanges } from './extensions/mod-files.ts';
import type { StoredInstance } from './instances.ts';
import { LaunchFailure, launchIssues } from './launch-issues.ts';
import { parseSteamManifest } from './library-import-steam.ts';
import { checkLocalDirectory, fileInfo, isMissing, storagePath, writeJson } from './storage.ts';

const busy =
  'Close the other Launcher session using this installation, save folder or compatibility prefix. After an interruption, recover it in the original Launcher profile.';
const changed = 'The installation changed. Check the game and its Steam installation before trying again.';
const invalid = 'Check access to the Launcher installation reservations in your home directory.';
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const pathKey = (value: string) => hash('path:' + (process.platform === 'linux' ? value : value.toLowerCase()));
const key = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u));
const keys = v.pipe(v.array(key), v.minLength(1), v.maxLength(2048));
const schema = v.strictObject({
  owner: key,
  id: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/u)),
  pid: v.pipe(v.number(), v.integer(), v.minValue(1)),
  kind: v.picklist(['run', 'files', 'recovery']),
  roots: keys,
  ancestors: keys,
});
type Claim = v.InferOutput<typeof schema>;

function read(file: string) {
  try {
    const info = lstatSync(file);
    if (!info.isFile() || info.nlink !== 1 || info.size > 320 * 1024) throw new Error(invalid);
    return v.parse(schema, JSON.parse(readFileSync(file, 'utf8')));
  } catch (error) {
    if (!isMissing(error)) throw new Error(invalid);
    return undefined;
  }
}

function discard(file: string) {
  try {
    unlinkSync(file);
  } catch (error) {
    if (!isMissing(error)) throw new Error(invalid);
  }
}

function exited(pid: number) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

function steamLocation(game: StoredInstance) {
  if (game.kind === 'minecraft') return;
  for (let dir = dirname(game.executable); dirname(dir) !== dir; dir = dirname(dir)) {
    const common = dirname(dir);
    const library = dirname(common);
    if (basename(common).toLowerCase() !== 'common' || basename(library).toLowerCase() !== 'steamapps') continue;
    const source = game.installSource;
    const id = source?.platform === 'steam' ? source.steamAppId : undefined;
    return { dir, library, id: id && /^[1-9]\d{0,9}$/u.test(id) ? id : undefined };
  }
}

async function steamRevision(steam: ReturnType<typeof steamLocation>) {
  if (!steam?.id) return;
  try {
    const path = join(steam.library, 'appmanifest_' + steam.id + '.acf');
    const info = await fileInfo(path);
    if (!info?.isFile() || info.nlink !== 1 || info.size > 65536 || relative(path, await storagePath(path)))
      throw new Error();
    const bytes = await readFile(path);
    const app = parseSteamManifest(new TextDecoder('utf-8', { fatal: true }).decode(bytes), steam.id);
    if (
      !app.installed ||
      relative(steam.dir, join(steam.library, 'common', app.directory)) ||
      basename(app.directory) !== app.directory
    )
      throw new Error();
    return hash(bytes);
  } catch {
    throw new Error(changed);
  }
}

export async function steamBuild(game: StoredInstance) {
  return steamRevision(steamLocation(game));
}

// Check both names and filesystem identities. Ancestor-to-ancestor matches alone would
// serialize unrelated games in the same library. Absent save folders still reserve their names.
async function identities(paths: string[]) {
  const roots = new Set<string>();
  const ancestors = new Set<string>();
  const visited = new Map<string, string[]>();
  for (const path of new Set(paths)) {
    const canonical = await storagePath(path);
    for (let part = canonical; ; part = dirname(part)) {
      let values = visited.get(part);
      if (!values) {
        values = [pathKey(part)];
        const info = await stat(part, { bigint: true }).catch((error) => {
          if (!isMissing(error)) throw error;
          return undefined;
        });
        if (info?.ino) values.push(hash('file:' + info.dev + ':' + info.ino));
        visited.set(part, values);
      }
      for (const value of values) {
        if (part === canonical) roots.add(value);
        ancestors.add(value);
      }
      if (part === dirname(part)) break;
    }
  }
  return { roots: [...roots], ancestors: [...ancestors] };
}

export type InstallationLease = {
  verify(): Promise<void>;
  checkSaves(paths: string[]): Promise<void>;
  release(): Promise<void>;
};

export class InstallationLocks {
  private readonly owner: string;
  private readonly interruptedFiles: string[] = [];

  constructor(
    private readonly profile: string,
    private readonly directory = join(homedir(), '.rezics-launcher-reservations'),
  ) {
    this.owner = pathKey(resolve(profile));
  }

  private entries() {
    try {
      const dir = lstatSync(this.directory);
      if (!dir.isDirectory() || (process.getuid && (dir.uid !== process.getuid() || dir.mode & 0o077)))
        throw new Error(invalid);
      return readdirSync(this.directory).filter((name) => name.endsWith('.json'));
    } catch (error) {
      if (!isMissing(error)) throw new Error(invalid);
      return [];
    }
  }

  interrupted(): Session | null {
    let result: Session | null = null;
    for (const name of this.entries()) {
      if (!name.startsWith(this.owner + '-')) continue;
      const file = join(this.directory, name);
      const claim = read(file);
      if (!claim || claim.owner !== this.owner || claim.kind !== 'run' || !exited(claim.pid)) continue;
      this.interruptedFiles.push(file);
      result = {
        instanceId: claim.id,
        lifetime: 'interrupted',
        pid: 0,
        title: 'Interrupted game',
        sessionId: randomUUID(),
        destinations: [],
        startedAt: Date.now(),
      };
    }
    return result;
  }

  private async retain(file: string, claim: Claim) {
    const restore = join(this.profile, 'instances', claim.id, 'restore-journal.json');
    const pending =
      (await fileInfo(restore).then(Boolean, () => true)) ||
      (await pendingModChanges(this.profile).then(
        (changes) => changes.has(claim.id),
        () => true,
      ));
    if (pending) await writeJson(file, { ...claim, kind: 'recovery' });
    else discard(file);
    return pending;
  }

  async confirmClosed() {
    for (const file of this.interruptedFiles) {
      const claim = read(file);
      if (claim && claim.owner === this.owner) await this.retain(file, claim);
    }
    this.interruptedFiles.length = 0;
  }

  async acquire(game: StoredInstance, saves: string[], kind: 'run' | 'files' | 'saves'): Promise<InstallationLease> {
    const paths = [...saves];
    const steam = steamLocation(game);
    if (kind !== 'saves' && game.kind !== 'minecraft') {
      paths.push(dirname(game.executable), game.workingDirectory, game.executable);
      if (steam) paths.push(steam.dir);
      if (steam?.id) paths.push(join(steam.library, 'compatdata', steam.id, 'pfx'));
      for (const prefix of [process.env.WINEPREFIX, process.env.STEAM_COMPAT_DATA_PATH]) {
        if (prefix && isAbsolute(prefix)) paths.push(prefix);
      }
    }
    if (!paths.length) paths.push(join(this.profile, 'instances', game.id));
    const saveKeys = new Set(await Promise.all(saves.map(async (path) => pathKey(await storagePath(path)))));
    const snapshot = await identities(paths);
    const claim = v.parse(schema, {
      ...snapshot,
      owner: this.owner,
      id: game.id,
      pid: process.pid,
      kind: kind === 'run' ? 'run' : 'files',
    });
    await checkLocalDirectory(this.directory, 'installation reservations');
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const file = join(this.directory, this.owner + '-' + randomUUID() + '.json');
    const prior: string[] = [];
    // Publish the complete set atomically before looking for conflicts. Simultaneous
    // callers may both refuse. Neither may start work without seeing the earlier claim.
    this.entries();
    await writeJson(file, claim);
    try {
      const roots = new Set(claim.roots);
      const ancestors = new Set(claim.ancestors);
      for (const name of this.entries()) {
        const path = join(this.directory, name);
        if (path === file) continue;
        const other = read(path);
        if (!other) continue;
        if (
          other.owner === this.owner &&
          other.id === game.id &&
          (other.kind === 'recovery' || (other.kind === 'files' && exited(other.pid)))
        ) {
          prior.push(path);
          continue;
        }
        if (other.roots.some((root) => ancestors.has(root)) || other.ancestors.some((part) => roots.has(part)))
          throw new Error(busy);
      }
      const revision = kind === 'run' ? await steamRevision(steam) : undefined;
      const verify = async () => {
        try {
          if (kind === 'run' && revision !== (await steamRevision(steam))) throw new Error(changed);
          const current = await identities(paths);
          // A game can create a missing save folder during preparation.
          if (!snapshot.roots.every((value) => current.roots.includes(value)) || !read(file)) throw new Error(changed);
        } catch {
          throw new LaunchFailure({ ...launchIssues.unknown, summary: changed });
        }
      };
      await verify();
      return {
        verify,
        checkSaves: async (current) => {
          for (const path of current) if (!saveKeys.has(pathKey(await storagePath(path)))) throw new Error(changed);
        },
        release: async () => {
          if (await this.retain(file, claim)) {
            // Keep the original footprints if an installation moved before recovery.
            for (const path of prior) {
              const old = read(path);
              if (old && old.roots.every((value) => roots.has(value))) discard(path);
            }
          } else {
            for (const path of prior) discard(path);
          }
        },
      };
    } catch (error) {
      discard(file);
      throw error;
    }
  }

  async use<T>(game: StoredInstance, saves: string[], work: () => Promise<T>, kind: 'files' | 'saves' = 'files') {
    const lease = await this.acquire(game, saves, kind);
    try {
      return await work();
    } finally {
      await lease.release();
    }
  }
}
