import type { ExtensionGame } from '@rezics/launcher-contract';
import { lstat, realpath } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { pathOverlaps, type LocalInstance } from '../instances.ts';
import { storagePath } from '../storage.ts';
import { revisionOf } from './registry.ts';

export function executableKey(path: string) {
  const name = basename(path);
  return process.platform === 'win32' ? name.toLowerCase() : name;
}

// Never enumerate folders or read marker contents. An inaccessible marker cannot identify an edition.
export async function matchGame(instance: LocalInstance, game: ExtensionGame, profile: string) {
  if (executableKey(instance.executable) !== executableKey(game.executable)) return;
  if (!game.evidence) return game.executable;
  try {
    const markers = [];
    for (const path of game.evidence) {
      const { identity } = await inspectGamePath(instance, profile, path, 'marker');
      markers.push(identity);
    }
    return revisionOf(instance.executable, markers);
  } catch {
    return;
  }
}

export async function inspectGamePath(
  instance: LocalInstance,
  profile: string,
  path: string,
  kind: 'marker' | 'save',
  portableDevice?: bigint,
) {
  const base = dirname(instance.executable);
  const target = join(base, path);
  const issue = new Error(
    kind === 'save'
      ? 'Choose an existing save folder in the original installation, without links or Library storage.'
      : 'Missing game evidence.',
  );
  try {
    const executable = await lstat(instance.executable, { bigint: true });
    if (
      !executable.isFile() ||
      (portableDevice !== undefined && (executable.dev !== portableDevice || executable.nlink !== 1n)) ||
      relative(base, await realpath(base)) ||
      pathOverlaps(target, await storagePath(profile)) ||
      (kind === 'marker' && pathOverlaps(target, instance.saveDirectory ?? join(instance.workingDirectory, 'saves')))
    )
      throw issue;
    let current = base;
    for (const part of path.split('/')) {
      current = join(current, part);
      const info = await lstat(current, { bigint: true });
      const marker = current === target && kind === 'marker';
      if (
        (marker ? !info.isFile() || info.nlink !== 1n : !info.isDirectory()) ||
        (portableDevice !== undefined && (info.dev !== portableDevice || (marker && info.size === 0n))) ||
        relative(current, await realpath(current))
      )
        throw issue;
      if (current === target) {
        const identity = revisionOf(
          path,
          String(executable.dev),
          String(executable.ino),
          String(executable.mtimeNs),
          String(info.dev),
          String(info.ino),
          String(info.birthtimeNs),
          marker && String(info.ctimeNs),
          marker && String(info.size),
          ...(portableDevice === undefined
            ? []
            : [String(executable.size), String(executable.ctimeNs), String(info.mtimeNs), String(info.ctimeNs)]),
        );
        return { target, identity };
      }
    }
  } catch {
    throw issue;
  }
  throw issue;
}
