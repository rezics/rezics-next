import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import type { StoredInstance } from './instances.ts';
import { parseSteamManifest } from './library-import-steam.ts';
import { fileInfo, storagePath } from './storage.ts';

export function steamLocation(game: StoredInstance) {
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

async function steamRevision(steam: ReturnType<typeof steamLocation>, pinBuild = false) {
  if (!steam?.id) return;
  try {
    const path = join(steam.library, 'appmanifest_' + steam.id + '.acf');
    const info = await fileInfo(path);
    if (!info?.isFile() || info.nlink !== 1 || info.size > 65536 || relative(path, await storagePath(path)))
      throw new Error();
    const handle = await open(path, 'r');
    let bytes: Buffer;
    try {
      const current = await handle.stat();
      if (info.dev !== current.dev || info.ino !== current.ino || info.size !== current.size) throw new Error();
      const buffer = Buffer.alloc(info.size + 1);
      if ((await handle.read(buffer, 0, buffer.length, 0)).bytesRead !== info.size) throw new Error();
      bytes = buffer.subarray(0, info.size);
    } finally {
      await handle.close();
    }
    const app = parseSteamManifest(new TextDecoder('utf-8', { fatal: true }).decode(bytes), steam.id);
    if (
      !app.installed ||
      relative(steam.dir, join(steam.library, 'common', app.directory)) ||
      basename(app.directory) !== app.directory
    )
      throw new Error();
    // Play time can change between two sessions of exactly the same Steam build.
    if (pinBuild && app.buildId && /^\d{1,20}$/u.test(app.buildId)) return steam.id + '/' + app.buildId;
    return createHash('sha256').update(bytes).digest('hex');
  } catch {
    throw new Error('The Steam installation changed. Check the installation and review it again.');
  }
}

export async function installedSteamBuild(game: StoredInstance) {
  return steamRevision(steamLocation(game), true);
}

export async function steamBuild(game: StoredInstance) {
  return steamRevision(steamLocation(game));
}
