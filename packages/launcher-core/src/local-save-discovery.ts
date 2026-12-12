import type { LocalSaveSuggestion } from '@rezics/launcher-contract';
import { lstat, opendir, realpath } from 'node:fs/promises';
import { dirname, join, parse, relative } from 'node:path';
import { inspectGamePath } from './extensions/game-evidence.ts';
import { revisionOf } from './extensions/registry.ts';
import { pathOverlaps, type LocalInstance } from './instances.ts';
import { storagePath } from './storage.ts';

type Layout = {
  engine: LocalSaveSuggestion['engine'];
  evidence: string[];
  directory: string;
  slot: RegExp;
  companion: RegExp;
};

const mv = {
  engine: 'RPG Maker MV',
  slot: /^file[0-9]{1,6}\.rpgsave$/u,
  companion: /^(?:config|global|file[0-9]{1,6})\.rpgsave(?:\.bak)?$/u,
} as const;

const layouts: Layout[] = [
  { ...mv, evidence: ['www/js/rpg_core.js', 'www/data/System.json'], directory: 'www/save' },
  { ...mv, evidence: ['js/rpg_core.js', 'data/System.json'], directory: 'save' },
  {
    engine: 'RPG Maker MZ',
    evidence: ['js/rmmz_core.js', 'data/System.json'],
    directory: 'save',
    slot: /^file[0-9]{1,6}\.rmmzsave$/u,
    companion: /^(?:config|global|file[0-9]{1,6})\.rmmzsave(?:\.bak)?$/u,
  },
  {
    engine: "Ren'Py",
    evidence: ['renpy/__init__.py', 'renpy/bootstrap.py'],
    directory: 'game/saves',
    slot: /^(?:[0-9]{1,6}|auto|quick)-[0-9]{1,6}(?:-LT[0-9]{1,4})?\.save$/u,
    companion: /^persistent(?:\.bak)?$/u,
  },
];

async function inspectSlots(directory: string, layout: Layout, device: bigint) {
  const files: string[] = [];
  let foundSlot = false;
  // A whole root will be backed up. Do not suggest a subset of a mixed or oversized tree.
  for await (const entry of await opendir(directory)) {
    if (files.length >= 256 || !entry.isFile()) return;
    const slot = layout.slot.test(entry.name);
    if (!slot && !layout.companion.test(entry.name)) return;
    const info = await lstat(join(directory, entry.name), { bigint: true });
    if (!info.isFile() || info.nlink !== 1n || info.dev !== device || !info.size) return;
    foundSlot ||= slot;
    files.push(revisionOf(entry.name, String(info.ino), String(info.size), String(info.ctimeNs), String(info.mtimeNs)));
  }
  if (foundSlot) return files.sort();
}

// Only fixed paths under the imported executable are eligible. Never evaluate game scripts or open save contents.
export async function discoverLocalSave(
  instance: LocalInstance,
  profile: string,
): Promise<LocalSaveSuggestion | undefined> {
  const base = dirname(instance.executable);
  if (
    instance.kind !== 'local' ||
    instance.openSource ||
    instance.saveDirectory ||
    base === parse(base).root ||
    relative(base, instance.workingDirectory)
  )
    return;

  try {
    const root = await lstat(base, { bigint: true });
    if (!root.isDirectory() || relative(base, await realpath(base))) return;
    if (pathOverlaps(instance.executable, await storagePath(profile))) return;
    let match: { layout: Layout; markers: string[] } | undefined;
    for (const layout of layouts) {
      const markers: string[] = [];
      for (const path of layout.evidence) {
        const marker = await inspectGamePath(instance, profile, path, 'marker', root.dev).catch(() => undefined);
        if (!marker) break;
        markers.push(marker.identity);
      }
      if (markers.length !== layout.evidence.length) continue;
      if (match) return;
      match = { layout, markers };
    }
    if (!match) return;
    const { layout, markers } = match;
    const { directory, engine, evidence } = layout;
    const { target, identity } = await inspectGamePath(instance, profile, directory, 'save', root.dev);
    const files = await inspectSlots(target, layout, root.dev);
    if (!files) return;
    const evidenceRevision = revisionOf(instance, engine, markers, identity, files);
    return {
      engine,
      evidence: [...evidence],
      fileCount: files.length,
      selection: { instanceId: instance.id, game: 'rezics.local', directory, evidenceRevision },
    };
  } catch {
    // An inaccessible installation or a save in progress must leave the ordinary editor available.
    return;
  }
}
