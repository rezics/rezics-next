import {
  extensionIdPattern,
  isPortableFilename,
  isProviderPath,
  loaderDestination,
  normalizeServerAddress,
  isMinecraftModelScope,
  type ExtensionDependencyPlan,
  type ExtensionManifest,
} from '@rezics/launcher-contract';
import { createLauncher, validateExtensionFile } from '@rezics/launcher-core';
import { lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Check, Fixture } from '../../../examples/launcher/agent-sdk/sdk';
import { record, text } from '../src/main/rpc-values';

export function fields(value: unknown, keys: string[]) {
  const obj = record(value);
  if (Object.keys(obj).some((key) => !keys.includes(key))) throw new Error('Expected only ' + keys.join(', ') + '.');
  return obj;
}

function filename(value: unknown) {
  const name = text(value, 200);
  if (!isPortableFilename(name)) throw new Error('Use a portable fixture filename without a path.');
  return name;
}

function parseCheck(value: unknown): Check {
  const { kind, id } = record(value);
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/u.test(id))
    throw new Error('Use the local contribution id without the extension prefix.');
  switch (kind) {
    case 'games':
    case 'views':
    case 'surfaces':
    case 'libraries':
      fields(value, ['kind', 'id']);
      break;
    case 'servers': {
      const { expect } = fields(value, ['kind', 'id', 'expect']);
      if (typeof expect !== 'string' || normalizeServerAddress(expect) !== expect)
        throw new Error('Set expect to the normalized server address.');
      break;
    }
    case 'resources': {
      const { expect } = fields(value, ['kind', 'id', 'expect']);
      const { modId, folder, format } = fields(expect, ['modId', 'folder', 'format']);
      if (
        typeof modId !== 'string' ||
        typeof folder !== 'string' ||
        format !== 'zip' ||
        !isMinecraftModelScope(modId, folder)
      )
        throw new Error('Set expect to the modId, a dedicated folder below config/<modId>/ and format "zip".');
      break;
    }
    case 'commands': {
      const { argument, expect } = fields(value, ['kind', 'id', 'argument', 'expect']);
      if (argument !== undefined) text(argument, 4096, true);
      if (typeof expect !== 'string' || expect.length > 16384)
        throw new Error('Set expect to the exact command result string (up to 16384 characters).');
      break;
    }
    case 'loaders': {
      const { files, state, expect } = fields(value, ['kind', 'id', 'files', 'state', 'expect']);
      if (!Array.isArray(files) || files.length > 100 || !Array.isArray(expect) || expect.length > 100)
        throw new Error('Use up to 100 loader files and expected mods.');
      files.forEach(filename);
      if (state !== undefined) text(state, 131072, true);
      for (const mod of expect) {
        const { name, enabled } = fields(mod, ['name', 'enabled']);
        filename(name);
        if (typeof enabled !== 'boolean') throw new Error('Expected a boolean mod state.');
      }
      break;
    }
    default:
      throw new Error(
        'Choose games, servers, views, surfaces, libraries, resources, commands or loaders for each fixture check.',
      );
  }
  return value as Check;
}

export const companionLimit = 4;

function companionList(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > companionLimit)
    throw new Error('Supply up to four companions as an array of {id, manifest}.');
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const { id, manifest } = fields(entry, ['id', 'manifest']);
    if (typeof id !== 'string' || !extensionIdPattern.test(id) || ids.has(id))
      throw new Error('companions[' + index + '] needs a unique publisher.name ID.');
    ids.add(id);
    return { id, manifest };
  });
}

export function parseFixture(input: unknown): Fixture {
  const { manifest, game, settings, checks, companions } = fields(input, [
    'manifest',
    'companions',
    'game',
    'settings',
    'checks',
  ]);
  for (const companion of companionList(companions)) {
    if (
      typeof companion.manifest !== 'string' ||
      !isPortableFilename(companion.manifest) ||
      !/\.(?:json|rezext)$/iu.test(companion.manifest)
    )
      throw new Error('Use a bare .json or .rezext filename beside the fixture for companion ' + companion.id + '.');
  }
  if (game !== undefined) {
    text(record(game).name, 120);
    if (record(game).kind === 'minecraft') fields(game, ['kind', 'name']);
    else {
      const { executable, evidence } = fields(game, ['name', 'executable', 'evidence']);
      filename(executable);
      if (
        evidence !== undefined &&
        (!Array.isArray(evidence) ||
          evidence.length > 8 ||
          evidence.some((path) => typeof path !== 'string' || !isProviderPath(path)))
      ) {
        throw new Error('Use up to eight relative marker filenames in game.evidence.');
      }
    }
  }
  if (settings !== undefined && Object.values(record(settings)).some((value) => typeof value !== 'boolean'))
    throw new Error('Use boolean fixture settings.');
  if (!Array.isArray(checks) || checks.length === 0 || checks.length > 32)
    throw new Error('Supply 1 to 32 fixture checks.');
  checks.forEach((check, index) => {
    try {
      parseCheck(check);
    } catch (error) {
      throw new Error('checks[' + index + '] ' + (error instanceof Error ? error.message : 'Invalid check.'));
    }
  });
  if (typeof manifest !== 'string' || !manifest.trim() || manifest.length > 32767)
    throw new Error('Set manifest to the local primary manifest or package path.');
  return input as Fixture;
}

export async function withScratch<T>(dataDir: string, run: (root: string) => Promise<T>) {
  const base = join(dataDir, '.temp');
  await mkdir(base, { recursive: true });
  const root = await mkdtemp(join(base, 'fixture-'));
  try {
    return await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function seedLoader(game: string, manifest: ExtensionManifest, check: Extract<Check, { kind: 'loaders' }>) {
  const loader = manifest.contributes.loaders?.find((item) => item.id === check.id);
  if (!loader) throw new Error('Choose a loader declared in the manifest.');
  const directory = join(game, loader.directory);
  await mkdir(directory, { recursive: true });
  for (const name of check.files) {
    const route = loaderDestination(loader, loader.strategy === 'rename' ? name.replace(/\.disabled$/u, '') : name);
    const folder = route ? join(game, route.directory) : directory;
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, name), '', { flag: 'wx' });
  }
  if (check.state !== undefined) {
    if (loader.strategy === 'rename') throw new Error('Rename loaders have no state file.');
    await writeFile(join(directory, loader.stateFile), check.state, { flag: 'wx' });
  }
}

function dependencyFailure(plan: ExtensionDependencyPlan) {
  const reason = plan.dependencies.find((entry) => !entry.optional && entry.status !== 'ready');
  if (!reason) return 'A required dependency blocked activation. Inspect dependencyPlan.';
  const required = reason.id + ' ' + reason.version;
  switch (reason.status) {
    case 'missing':
      return 'Missing ' + required + '. Supply a matching manifest in companions.';
    case 'incompatible':
      return (
        'Expected ' +
        required +
        ' but found ' +
        reason.installedVersion +
        '. Replace the companion with a compatible version.'
      );
    case 'disabled':
      return 'The required provider ' + required + ' is disabled.';
    case 'cycle':
      return 'Break the required dependency cycle in ' + (reason.chain ?? [reason.id]).join(' → ') + '.';
    default:
      return (
        'Resolve the blocked dependency chain ' +
        (reason.chain ?? [reason.id]).join(' → ') +
        '. Check the companion plans.'
      );
  }
}

function inactiveReason(manifest: ExtensionManifest, check: Check, hasGame: boolean) {
  const entry = manifest.contributes[check.kind]?.find((item) => item.id === check.id);
  if (!entry) return 'No matching local ID in the primary manifest’s contributes.' + check.kind + '.';
  if ('game' in entry && entry.game) {
    if (entry.game === 'rezics.minecraft')
      return 'Choose a game fixture with kind "minecraft" and a name. Check the panel slot for this instance.';
    if (!hasGame) return 'Add a game fixture to activate ' + entry.game + '.';
    if (entry.game.includes('/'))
      return (
        'Inactive target ' +
        entry.game +
        '. Check game.executable and game.evidence, then supply its provider in companions if maintained separately.'
      );
    return 'Target ' + entry.game + ' does not match this local game fixture.';
  }
  if (check.kind === 'games')
    return 'Supply game.name and a game.executable matching the registered filename with any required game.evidence.';
  if (hasGame) return 'Check the contribution location. Omit game for a library check.';
  return 'Check the contribution location and supply a matching game fixture.';
}

// Each run uses the same review, activation and isolated provider runtime as the player.
export async function runFixture(root: string, file: string, fixture: Fixture, debug: boolean, base = dirname(file)) {
  const core = createLauncher({
    dataDir: join(root, 'profile'),
    webUrl: 'https://offline.invalid',
    catalogUrl: 'https://offline.invalid',
    launcherVersion: '0.0.0',
    openExternal: async () => {
      throw new Error('Offline fixture.');
    },
    fetch: Object.assign(
      async () => {
        throw new Error('Offline fixture.');
      },
      { preconnect() {} },
    ),
  });
  const { workbench } = core;
  const source = { kind: 'file', file } as const;
  const review = await workbench.preview(source);
  const { manifest } = await workbench.install(source, review.revision);
  const { id, version } = manifest;
  const companions: { id: string; version: string; sha256: string }[] = [];
  for (const companion of fixture.companions ?? []) {
    if (companion.id === id) throw new Error('A companion cannot reuse the primary extension ID.');
    const local = { kind: 'file', file: join(base, companion.manifest) } as const;
    const info = await lstat(local.file).catch(() => undefined);
    if (!info?.isFile() || info.nlink !== 1)
      throw new Error('Place a regular, unlinked manifest for ' + companion.id + ' beside the fixture.');
    const candidate = await workbench.preview(local).catch(() => {
      throw new Error('Run validate-extension on companion ' + companion.id + ' and check its 256 KiB limit.');
    });
    if (candidate.manifest.id !== companion.id)
      throw new Error('Companion ID mismatch. Expected ' + companion.id + ' but found ' + candidate.manifest.id + '.');
    await workbench.install(local, candidate.revision);
    companions.push({ id: companion.id, version: candidate.manifest.version, sha256: candidate.source.sha256 });
  }
  let state = await workbench.list();
  if (state.safeMode) throw new Error('Safe mode prevents fixture activation.');
  for (const [key, value] of Object.entries(fixture.settings ?? {})) {
    const current = state.extensions.find((entry) => entry.manifest.id === id);
    if (!current || !Object.hasOwn(current.settings, key))
      throw new Error('Use a setting ID declared in the primary manifest’s contributes.settings.');
    state = await workbench.edit({ action: 'configure', id, revision: current.revision, key, value });
  }
  // A primary installed first may become active only after the final companion arrives.
  const primary = state.extensions.find((entry) => entry.manifest.id === id);
  if (!primary) throw new Error('The primary extension did not install in the fixture profile.');
  const { dependencyPlan } = primary;
  const blocked = dependencyPlan?.blocked ? dependencyFailure(dependencyPlan) : undefined;
  async function importGame(game: string) {
    if (!fixture.game) throw new Error('Supply a local game fixture.');
    // The bundled default Fabric selection needs no catalogue, game files or sign-in.
    if ('kind' in fixture.game) return (await core.createMinecraft({ name: fixture.game.name, loader: 'fabric' })).id;
    await mkdir(game);
    const executable = join(game, fixture.game.executable);
    await writeFile(executable, '', { flag: 'wx' });
    for (const path of fixture.game.evidence ?? []) {
      const marker = join(game, path);
      await mkdir(dirname(marker), { recursive: true });
      await writeFile(marker, '', { flag: 'wx' });
    }
    return (await core.importInstance({ kind: 'local', name: fixture.game.name, executable })).id;
  }
  const instanceId = fixture.game ? await importGame(join(root, 'game')) : undefined;
  const context = await workbench.context(instanceId);
  const results = [];
  for (const check of fixture.checks) {
    const contribution = id + '/' + check.id;
    const active = context[check.kind]?.some((item) => item.id === contribution) ?? false;
    let actual: unknown = active;
    const expected = 'expect' in check ? check.expect : true;
    let error: string | undefined;
    if (blocked) error = blocked;
    else if (!active) error = inactiveReason(manifest, check, !!instanceId);
    else if (check.kind === 'servers') {
      actual = context.servers?.find((server) => server.id === contribution)?.address;
    } else if (check.kind === 'resources' && instanceId) {
      try {
        // A matching context entry alone cannot prove the grant is usable. The service also rejects overlapping folders.
        const { provider } = await core.minecraftModels.read(instanceId, contribution);
        actual = { modId: provider.modId, folder: provider.folder, format: provider.format };
      } catch (cause) {
        error =
          cause instanceof Error && !('code' in cause)
            ? cause.message
            : 'Check the resource provider scope and any overlapping companion folders.';
      }
    } else if (check.kind === 'commands') {
      try {
        actual = await workbench.invoke({
          command: contribution,
          argument: check.argument ?? '',
          ...(instanceId && { instanceId }),
        });
      } catch (cause) {
        error =
          cause instanceof Error && !('code' in cause)
            ? cause.message
            : 'Check the command script and its fixture inputs.';
      }
    } else if (check.kind === 'loaders' && instanceId) {
      // A second read can exercise a different state of the same loader without inheriting files.
      const folder = join(root, 'loader-' + results.length);
      const target = await importGame(folder);
      try {
        await seedLoader(folder, manifest, check);
        actual = (await workbench.readMods({ loader: contribution, instanceId: target })).mods;
      } catch (cause) {
        error =
          cause instanceof Error && !('code' in cause)
            ? cause.message
            : 'Check for duplicate filenames or a conflict with the loader state file.';
      }
    }
    const passed = !error && isDeepStrictEqual(actual, expected);
    results.push({
      kind: check.kind,
      id: contribution,
      passed,
      ...(error && { error }),
      ...(!passed &&
        !error &&
        !debug && {
          error: 'Unexpected output. Run extension-debug on this fixture to compare expected and actual results.',
        }),
      ...(debug && { expected, ...(!error && { actual }) }),
    });
  }
  return {
    id,
    version,
    sha256: review.source.sha256,
    ...(dependencyPlan && { dependencyPlan }),
    ...(companions.length && { companions }),
    ...(debug &&
      companions.length && {
        companionPlans: state.extensions
          .filter((entry) => entry.manifest.id !== id)
          .map((entry) => ({ id: entry.manifest.id, dependencyPlan: entry.dependencyPlan })),
      }),
    passed: results.every((result) => result.passed),
    results,
    ...(debug && { context }),
  };
}

export async function checkInline(dataDir: string, manifest: unknown, fixture?: unknown) {
  return withScratch(dataDir, async (root) => {
    const file = join(root, 'manifest.json');
    await writeFile(file, JSON.stringify(manifest), { flag: 'wx' });
    if (fixture !== undefined) {
      const input = fields(fixture, ['game', 'settings', 'checks', 'companions']);
      // MCP accepts documents only. Never resolve a caller-supplied path.
      const companions: NonNullable<Fixture['companions']> = [];
      for (const entry of companionList(input.companions)) {
        const manifest = 'companion-' + companions.length + '.json';
        await writeFile(join(root, manifest), JSON.stringify(record(entry.manifest)), { flag: 'wx' });
        companions.push({ id: entry.id, manifest });
      }
      return runFixture(root, file, parseFixture({ ...input, companions, manifest: 'manifest.json' }), false);
    }
    const checked = await validateExtensionFile(file);
    return { id: checked.manifest.id, version: checked.manifest.version, sha256: checked.source.sha256, passed: true };
  });
}
