import { installedFrom } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { link, lstat, mkdir, open, realpath, rename, rm, rmdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { readBounded, revisionOf } from './extensions/registry.ts';
import type { StoredInstance } from './instances.ts';
import { fingerprint } from './library-import-scan.ts';
import { listSteamAccounts, steamDirectory } from './steam-accounts.ts';
import { appendSteamShortcut, maxShortcutBytes } from './steam-shortcuts-vdf.ts';
import { fileInfo, humanText, pathnameId } from './storage.ts';

export type SteamShortcutRequest = {
  instanceId: string;
  configDirectory: string;
  hostExecutable: string;
  title?: string;
};

export type SteamShortcutPreview = {
  instanceId: string;
  instanceName: string;
  title: string;
  executable: string;
  workingDirectory: string;
  launchOptions: string;
  appId: number;
  gameId: string;
  destination: string;
  backup: string | null;
  revision: string;
};

type WithInstance = <T>(id: string, work: (instance: StoredInstance) => Promise<T>) => Promise<T>;
type Approval = { revision: string; confirmWrite: boolean; steamStopped: boolean };

const changed = 'The installation or Steam shortcuts changed. Review the shortcut again.';
const unsafeText = /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u;

async function hostPath(path: string) {
  if (typeof path !== 'string' || !isAbsolute(path) || basename(path).toLowerCase() !== 'rezics-launcher-host.exe')
    throw new Error('Select the installed REZICS Launcher host executable.');
  const executable = commandPath(resolve(path));
  const info = await lstat(executable, { bigint: true }).catch(() => {
    throw new Error('The Launcher host is missing. Reinstall REZICS Launcher for Windows and try again.');
  });
  if (!info.isFile() || !info.size || relative(executable, await realpath(executable)))
    throw new Error('The Launcher host executable is unavailable or linked.');
  return { executable, identity: fingerprint(info) };
}

// Steam has a single launch-options string. Only a quoted local profile path and a pathname ID vary.
function commandPath(path: string) {
  if (
    !isAbsolute(path) ||
    path.length > 4096 ||
    unsafeText.test(path) ||
    /["$%`|&;<>^!]/u.test(path) ||
    (process.platform === 'win32' ? !/^[a-z]:[\\/]/iu.test(path) || path.endsWith('\\') : path.includes('\\'))
  )
    throw new Error('The Launcher path cannot be represented safely in a Steam shortcut.');
  return path;
}

async function existing(path: string) {
  const info = await fileInfo(path);
  if (!info) return;
  if (!info.isFile() || info.nlink !== 1) throw new Error('The Steam file must be a regular file without links.');
  return readBounded(path, maxShortcutBytes);
}

function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function stage(directory: string, bytes: Buffer, publish: (path: string) => Promise<void>) {
  const temporary = join(directory, 'staged.vdf');
  const handle = await open(temporary, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await publish(temporary);
  } finally {
    await rm(temporary, { force: true });
  }
}

export class SteamShortcuts {
  constructor(
    private readonly root: string,
    private readonly withInstance: WithInstance,
  ) {}

  accounts(folder: string) {
    return listSteamAccounts(folder, this.root);
  }

  private async plan(instance: StoredInstance, request: SteamShortcutRequest) {
    if (!installedFrom(instance)) throw new Error('Install this Minecraft instance before adding it to Steam.');
    const config = await steamDirectory(request.configDirectory, this.root);
    const host = await hostPath(request.hostExecutable);
    const instanceId = pathnameId(instance.id);
    const title = humanText(request.title ?? instance.name, 160, 'shortcut title');
    if (unsafeText.test(title)) throw new Error('Choose a shortcut title without control characters.');
    const shortcut = {
      instanceId,
      title,
      executable: host.executable,
      workingDirectory: commandPath(dirname(host.executable)),
      launchOptions: `--data-dir "${commandPath(this.root)}" steam-play ${instanceId}`,
    };
    const destination = join(config.directory, 'shortcuts.vdf');
    const previous = await existing(destination);
    const { contents, appId, gameId } = appendSteamShortcut(previous, shortcut);
    const backup = previous ? `${destination}.rezics-backup-${digest(previous)}` : null;
    const review = { ...shortcut, instanceName: instance.name, appId, gameId, destination, backup };
    const revision = revisionOf(review, config.identity, host.identity, instance, digest(contents));
    return { preview: { ...review, revision }, contents, previous, config, host };
  }

  preview(request: SteamShortcutRequest): Promise<SteamShortcutPreview> {
    return this.withInstance(request.instanceId, async (instance) => (await this.plan(instance, request)).preview);
  }

  apply(request: SteamShortcutRequest, approval: Approval): Promise<SteamShortcutPreview> {
    return this.withInstance(request.instanceId, async (instance) => {
      if (approval?.confirmWrite !== true || approval.steamStopped !== true)
        throw new Error('Close Steam and confirm the shortcut write.');
      const { preview, contents, previous, config, host } = await this.plan(instance, request);
      if (approval.revision !== preview.revision) throw new Error(changed);

      // Steam ignores our writer lock. It must stay closed until publication finishes.
      const lock = join(config.directory, '.rezics-shortcuts.lock');
      await mkdir(lock, { mode: 0o700 }).catch((error) => {
        if (error.code !== 'EEXIST') throw error;
        throw new Error(
          'Another shortcut edit is in progress or was interrupted. Wait for it to finish and review again.',
        );
      });
      try {
        const { destination, backup } = preview;
        const recheck = async () => {
          if (
            (await steamDirectory(config.directory, this.root)).identity !== config.identity ||
            (await hostPath(host.executable)).identity !== host.identity
          )
            throw new Error(changed);
          const current = await existing(destination);
          if (current ? !previous?.equals(current) : previous !== undefined) throw new Error(changed);
        };
        await recheck();
        if (previous && backup) {
          const saved = await existing(backup);
          if (saved && !saved.equals(previous)) throw new Error('The Steam shortcut backup does not match.');
          if (!saved) await stage(lock, previous, (path) => link(path, backup));
        }
        await stage(lock, contents, async (path) => {
          await recheck();
          if (previous) await rename(path, destination);
          else await link(path, destination);
        });
        return preview;
      } finally {
        await rmdir(lock);
      }
    });
  }
}
