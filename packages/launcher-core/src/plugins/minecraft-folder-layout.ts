import { minecraftReleaseIdPattern, type MinecraftSelection } from '@rezics/launcher-contract';
import * as v from 'valibot';
import { parseMinecraftUpgradeSelection } from '../minecraft-upgrade.ts';

const string = v.pipe(v.string(), v.maxLength(256));
const prism = v.object({
  formatVersion: v.optional(v.literal(1)),
  components: v.pipe(v.array(v.object({ uid: string, version: v.optional(string) })), v.maxLength(32)),
});
const profile = v.object({
  id: v.optional(string),
  type: v.optional(string),
  inheritsFrom: v.optional(string),
  clientVersion: v.optional(string),
  jar: v.optional(string),
  patches: v.optional(v.pipe(v.array(v.object({ id: string, version: v.optional(string) })), v.maxLength(32)), []),
  libraries: v.optional(v.pipe(v.array(v.object({ name: string })), v.maxLength(2048)), []),
});

function parse<T extends v.GenericSchema>(schema: T, bytes: Buffer): v.InferOutput<T> {
  try {
    return v.parse(schema, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch {
    throw new Error('Unreadable or unsupported Minecraft version metadata. Choose one complete instance folder.');
  }
}

const unsupported =
  'Unsupported or conflicting components. Choose a stable Vanilla, Fabric, Forge or NeoForge instance.';

function selection(game: string | undefined, loaders: Map<string, string>): MinecraftSelection {
  if (!game || loaders.size > 1) throw new Error(unsupported);
  const fabricVersion = loaders.get('fabric');
  const forgeVersion = loaders.get('forge');
  const neoForgeVersion = loaders.get('neoforge');
  return parseMinecraftUpgradeSelection({
    version: game,
    loader: loaders.keys().next().value ?? 'vanilla',
    fabricVersion,
    forgeVersion,
    neoForgeVersion,
  });
}

function addLoader(loaders: Map<string, string>, loader: string, version?: string) {
  if (!version || (loaders.has(loader) && loaders.get(loader) !== version)) throw new Error(unsupported);
  loaders.set(loader, version);
}

export function prismSelection(bytes: Buffer) {
  const { components } = parse(prism, bytes);
  const loaders = new Map<string, string>();
  let game: string | undefined;
  for (const { uid, version } of components) {
    if (uid === 'net.minecraft' && !game && version) game = version;
    else if (uid === 'net.fabricmc.fabric-loader') addLoader(loaders, 'fabric', version);
    else if (uid === 'net.minecraftforge') addLoader(loaders, 'forge', version);
    else if (uid === 'net.neoforged' || uid === 'net.neoforged.neoforge') addLoader(loaders, 'neoforge', version);
    else if (!['org.lwjgl', 'org.lwjgl3', 'net.fabricmc.intermediary'].includes(uid)) throw new Error(unsupported);
  }
  return selection(game, loaders);
}

// Only use release labels and recognized loader coordinates. Never resolve another profile,
// read a named JAR, evaluate arguments or fetch a URL from the external launcher.
export function profileSelection(bytes: Buffer) {
  const { id, type, inheritsFrom, clientVersion, jar, libraries, patches } = parse(profile, bytes);
  if (
    type === 'snapshot' ||
    type === 'old_alpha' ||
    type === 'old_beta' ||
    [id, inheritsFrom, clientVersion].some((value) => value && /^\d{2}w\d{2}[a-z]$/iu.test(value))
  ) {
    throw new Error(unsupported);
  }
  const versions = [inheritsFrom, clientVersion, jar, id].filter(
    (value): value is string => !!value && minecraftReleaseIdPattern.test(value),
  );
  const loaders = new Map<string, string>();
  for (const patch of patches) {
    if (patch.id === 'game' && patch.version) versions.push(patch.version);
    else if (['fabric', 'forge', 'neoforge'].includes(patch.id)) addLoader(loaders, patch.id, patch.version);
    else if (patch.id !== 'fabric-api') throw new Error(unsupported);
  }
  for (const { name } of libraries) {
    const [group, artifact, build] = name.split(':');
    if (group === 'net.fabricmc' && artifact === 'fabric-loader') addLoader(loaders, 'fabric', build);
    if (group === 'net.neoforged' && artifact === 'neoforge') addLoader(loaders, 'neoforge', build);
    if (group === 'net.minecraftforge' && artifact === 'forge') {
      const [game, forge, extra] = (build ?? '').split('-');
      if (!game || extra !== undefined) throw new Error(unsupported);
      versions.push(game);
      addLoader(loaders, 'forge', forge);
    }
    if (/^(?:org\.quiltmc|optifine|net\.optifine)$/iu.test(group!)) throw new Error(unsupported);
  }
  if (new Set(versions).size > 1 || (id && /quilt|optifine/iu.test(id))) throw new Error(unsupported);
  if (!versions.length || (!loaders.size && (inheritsFrom || /forge|fabric/iu.test(id ?? '')))) return undefined;
  return selection(versions[0], loaders);
}
