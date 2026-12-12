import {
  minecraftFolderDestination,
  type MinecraftFolderItem,
  type MinecraftFolderPreview,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { inspectMinecraftLevel, minecraftLevelFileLimit } from '../minecraft-level.ts';
import { isPrivateYsmPath } from './minecraft-models-privacy.ts';
import { isPortableSaveName } from '../saved-worlds.ts';
import { prismSelection, profileSelection } from './minecraft-folder-layout.ts';
import { staleFolder, type MinecraftFolderSource } from './minecraft-folder-source.ts';

const metadataLimit = 4 * 1024 ** 2;
const fileLimit = 512 * 1024 ** 2;
const worldLimit = 2 * 1024 ** 3;
const excludedName =
  /(?:account|oauth|authlib|credential|password|passwd|secret|session|token|cookie|private[_-]?key|api[_-]?key|javaagent|launcher|prelaunch|postexit|log4j)|^(?:logs?|login|auth|libraries|runtime|natives|crash-reports|backups|datapacks|scripts|hooks|java|jvm)(?:$|[._-])|^\.|\.lock$/iu;
const configExtension = /\.(?:json5?|cfg|toml|ini|properties|ya?ml)$/iu;
const worldExtension = /\.(?:dat(?:_old)?|mca|mcc|mcr|nbt|json|png)$/iu;
const secret =
  /(?:token|password|passwd|secret|credential|authorization|bearer\s|api[-_ ]?key|private[-_ ]?key|session[-_ ]?id|(?:^|["'\s])cookies?["']?\s*[:=]|javaagent|jvm[-_ ]?args|pre[-_ ]?launch|post[-_ ]?exit|launch[-_ ]?command|command[-_ ]?line)/iu;

function allowedConfig(bytes: Buffer) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return !text.includes('\0') && !secret.test(text);
  } catch {
    return false;
  }
}

async function layout(reader: MinecraftFolderSource, root: string) {
  const prism = join(root, 'mmc-pack.json');
  const pack = await reader.inspect(prism);
  if (pack) {
    const { data, sha256 } = await reader.read(prism, pack, metadataLimit, true);
    const game = join(root, '.minecraft');
    if (!(await reader.inspect(game))?.isDirectory()) {
      throw new Error('Choose a Prism instance containing mmc-pack.json and its .minecraft folder.');
    }
    return { layout: 'prism' as const, game, sha256, selection: prismSelection(data!) };
  }

  const profiles = [];
  for (const file of new Set([basename(root) + '.json', 'version.json'])) {
    if (excludedName.test(file)) continue;
    const path = join(root, file);
    const info = await reader.inspect(path);
    if (info) profiles.push({ path, info });
  }
  if (profiles.length > 1) throw new Error('Multiple version profiles found. Choose one isolated instance.');
  const profile = profiles[0];
  if (profile) {
    const { data, sha256 } = await reader.read(profile.path, profile.info, metadataLimit, true);
    return {
      layout: 'version' as const,
      game: root,
      metadata: profile.path,
      sha256,
      selection: profileSelection(data!),
    };
  }
  return { layout: 'manual' as const, game: root };
}

type CopyPlan = { game: string; files: Map<string, string> };

export async function reviewFolder(
  reader: MinecraftFolderSource,
  root: string,
  copy?: CopyPlan,
): Promise<MinecraftFolderPreview> {
  const source = await layout(reader, root);
  const items: MinecraftFolderItem[] = [];
  const targets = new Set<string>();
  let skipped = 0;
  let copied = 0;

  async function scan(path: string, world?: MinecraftFolderItem) {
    const parts = path.split('/');
    if (parts.length > 16 || Buffer.byteLength(path) > 400) throw new Error('An instance path is too long or deep.');
    const name = parts.at(-1)!;
    const full = join(source.game, path);
    const info = await reader.inspect(full);
    if (!info) {
      if (parts.length === 1) return;
      throw new Error(staleFolder);
    }
    const section = parts[0]!;
    if (parts.length === 1 && !info.isDirectory()) throw new Error('Expected an instance data folder.');
    const worldRoot = section === 'saves' && parts.length === 2 && info.isDirectory();
    if (name.startsWith('.') || (excludedName.test(name) && !worldRoot) || isPrivateYsmPath(path, info.isDirectory())) {
      skipped++;
      return;
    }
    if (info.isDirectory()) {
      if (worldRoot) {
        if (!(await reader.inspect(join(full, 'level.dat')))?.isFile()) {
          skipped++;
          return;
        }
        world = { kind: 'world', name, files: [] };
        items.push(world);
      } else if (parts.length > 1 && (section === 'mods' || section === 'resourcepacks')) {
        skipped++;
        return;
      }
      for (const entry of await reader.names(full)) await scan(path + '/' + entry, world);
      if (world && parts.length === 2 && !world.files.some((file) => file.path === path + '/level.dat')) {
        throw new Error(staleFolder);
      }
      return;
    }

    const mod = section === 'mods' && /\.jar(?:\.disabled)?$/u.test(name);
    const pack = section === 'resourcepacks' && /\.zip$/iu.test(name);
    const config = section === 'config' && configExtension.test(name);
    const level = !!world && name === 'level.dat' && parts.length === 3;
    if (!mod && !pack && !config && !(world && worldExtension.test(name))) {
      skipped++;
      return;
    }
    const destination = minecraftFolderDestination(path);
    const key = destination.normalize('NFC').toUpperCase();
    if (!isPortableSaveName(destination.split('/').at(-1)!) || targets.has(key)) {
      throw new Error('Two mod names would collide or cannot be disabled safely.');
    }
    targets.add(key);
    const expected = copy?.files.get(path);
    const target = copy && expected ? join(copy.game, destination) : undefined;
    const text = config || (!!world && /\.json$/iu.test(name));
    const limit = level ? minecraftLevelFileLimit : text ? metadataLimit : fileLimit;
    const { data, bytes, sha256 } = await reader.read(full, info, limit, level || text, target);
    if (expected) {
      if (expected !== sha256) throw new Error(staleFolder);
      copied++;
    }
    if (text && !allowedConfig(data!)) {
      skipped++;
      return;
    }
    const file = { path, bytes, sha256 };
    if (world) {
      if (level) {
        const metadata = inspectMinecraftLevel(data!);
        if (!metadata) throw new Error('An unreadable level.dat was found. Choose a complete Java instance.');
        if (metadata.release) world.worldVersion = metadata.release;
      }
      world.files.push(file);
    } else {
      items.push({
        kind: mod ? 'mod' : pack ? 'resourcepack' : 'config',
        name: path.slice(section.length + 1),
        files: [file],
      });
    }
  }

  for (const section of ['saves', 'mods', 'config', 'resourcepacks']) await scan(section);
  await reader.verify();
  if (copy && copied !== copy.files.size) throw new Error(staleFolder);
  if (!items.length) {
    throw new Error(
      'No supported files found. Choose a Prism instance or an isolated game folder with saves, mods, config or resource pack ZIPs.',
    );
  }
  if (
    items.some((item) => item.kind === 'world' && item.files.reduce((sum, file) => sum + file.bytes, 0) > worldLimit)
  ) {
    throw new Error('A world exceeds the 2 GiB import limit.');
  }
  const revision = createHash('sha256')
    .update(JSON.stringify([source, items]))
    .digest('hex');
  const selection = 'selection' in source ? source.selection : undefined;
  return {
    layout: source.layout,
    name: basename(root).slice(0, 120),
    ...(selection && { selection }),
    items,
    skipped,
    revision,
  };
}
