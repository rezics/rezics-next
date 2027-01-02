import { isApplicationDataValue } from '@rezics/client';
import { minecraftLoaderVersion, type Instance, type ModRequest } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Manifest } from '../shared/profiles-cloud';
import type { CloudContext } from './cloud-context';

type Core = CloudContext['core'];
type Artifact = Manifest['artifacts'][number];
type Inventory = { orderable?: boolean; value: Manifest; targets: Map<string, string>; revision?: string };
type Adjustment = { text: string; revision: string; apply(): Promise<unknown> };

const portableId = (id: string) => id.replace(/^(modrinth|local):/u, '$1.');
const byId = (a: Artifact, b: Artifact) => (a.id < b.id ? -1 : a.id === b.id ? 0 : 1);

async function minecraft(core: Core, game: Instance, signal: AbortSignal): Promise<Inventory> {
  const selected = game.minecraft!;
  const { managed, other } = await core.portableMinecraftMods(game.id, signal);
  const targets = new Map<string, string>();
  const artifacts: Artifact[] = managed.map((item) => {
    const integrity = item.modDetails?.integrity;
    if (!integrity || item.fileIssue) throw new Error('Repair the installed mods first.');
    const id = portableId(item.id);
    targets.set(id, item.id);
    return {
      id,
      source: item.source,
      releaseId: item.releaseId ?? '',
      version: item.version,
      enabled: item.enabled,
      digest: integrity.digest,
      requires: item.modDetails!.requires.map((dependency) => portableId(dependency.id)).sort(),
    };
  });
  for (const file of other) artifacts.push({ ...file, source: 'local', releaseId: '', requires: [] });
  return {
    targets,
    value: {
      game: 'rezics.minecraft',
      version: selected.version,
      loader: selected.loader,
      loaderVersion: minecraftLoaderVersion(selected) ?? '',
      artifacts: artifacts.sort(byId),
    },
  };
}

async function contributed(core: Core, instanceId: string, loader: string, signal: AbortSignal): Promise<Inventory> {
  const snapshot = await core.workbench.fingerprintMods({ instanceId, loader }, signal);
  const state = await core.workbench.list();
  const targets = new Map<string, string>();
  const providers = new Map(state.extensions.map((entry) => [entry.manifest.id, entry]));
  const game = snapshot.game.split('/')[0]!;
  const required = new Set([snapshot.owner, ...(snapshot.game.includes('/') ? [game] : [])]);
  const artifacts: Artifact[] = [];
  for (const id of required) {
    const provider = providers.get(id);
    if (!provider || !provider.enabled || provider.dependencyPlan?.blocked) throw new Error('Check installed loaders.');
    const dependencies = (provider.manifest.dependencies ?? []).filter((row) => !row.optional);
    for (const dependency of dependencies) required.add(dependency.id);
    artifacts.push({
      id: 'provider.' + id,
      source: 'local',
      version: provider.manifest.version,
      releaseId: provider.source.kind === 'github' ? String(provider.source.releaseId) : '',
      digest: provider.source.sha256,
      requires: dependencies.map((row) => 'provider.' + row.id).sort(),
      // A provider fingerprint is only a prerequisite. Never transfer extension switches.
      enabled: false,
    });
  }
  artifacts.sort(byId);
  for (const file of snapshot.files) {
    const id = 'mod.' + createHash('sha256').update(file.name).digest('hex');
    targets.set(id, file.name);
    artifacts.push({
      source: 'local',
      id,
      releaseId: '',
      version: '',
      enabled: file.enabled,
      digest: file.digest,
      requires: ['provider.' + snapshot.owner],
    });
  }
  return {
    targets,
    orderable: snapshot.orderable,
    revision: snapshot.revision,
    value: {
      game: snapshot.game,
      version: providers.get(game)?.manifest.version ?? '',
      loader,
      loaderVersion: providers.get(snapshot.owner)!.manifest.version,
      artifacts,
    },
  };
}

export function compareManifests(local: Manifest | null, remote: Manifest) {
  const warnings: string[] = [];
  if (!local || local.game !== remote.game || local.version !== remote.version)
    warnings.push('Check the game and version on this computer.');
  if (!local || local.loader !== remote.loader || local.loaderVersion !== remote.loaderVersion)
    warnings.push(
      'The required loader is unavailable or differs. Review its source, licence and permissions in Extensions or game settings.',
    );
  const installed = new Map(local?.artifacts.map((row) => [row.id, row]));
  const expected = new Map(remote.artifacts.map((row) => [row.id, row]));
  for (const item of remote.artifacts) {
    const current = installed.get(item.id);
    if (item.id.startsWith('provider.') && (!current || !isDeepStrictEqual(current, item)))
      warnings.push('Review ' + item.id + ' in Extensions. A collection cannot install or enable a provider.');
    else if (!current) warnings.push('Missing ' + item.id + '.');
    else if (!isDeepStrictEqual({ ...current, enabled: item.enabled }, item))
      warnings.push('Different version, source, dependencies or digest for ' + item.id + '.');
    for (const dependency of item.requires) {
      const target = expected.get(dependency);
      if (!target || (item.enabled && !target.enabled && !dependency.startsWith('provider.')))
        warnings.push(item.id + ' requires ' + dependency + '. Review this dependency first.');
    }
  }
  for (const id of installed.keys()) if (!expected.has(id)) warnings.push('Extra local artifact ' + id + '.');
  return warnings;
}

async function adjustment(
  core: Core,
  game: Instance,
  inventory: Inventory,
  remote: Manifest,
): Promise<Adjustment | null> {
  const { targets, value } = inventory;
  const local = new Map(value.artifacts.map((row) => [row.id, row]));
  const toggle = remote.artifacts.find((row) => row.enabled !== local.get(row.id)!.enabled);
  if (game.minecraft) {
    if (!toggle) return null;
    const id = targets.get(toggle.id);
    if (!id) throw new Error('Review the unmanaged JAR first.');
    const plan = await core.previewModState(game.id, id, toggle.enabled);
    const desired = new Map(remote.artifacts.map((item) => [item.id, item.enabled]));
    if (!plan.changes.length || plan.changes.some((item) => desired.get(portableId(item.id)) !== plan.enabled))
      throw new Error('A required mod conflicts with this plan.');
    return {
      text: (plan.enabled ? 'Enable ' : 'Disable ') + plan.changes.map((row) => row.id).join(', '),
      revision: plan.revision,
      apply: () => core.applyModState(game.id, id, plan.enabled, plan.revision),
    };
  }

  const selection = { instanceId: game.id, loader: value.loader };
  let request: ModRequest;
  const active = value.artifacts.filter((item) => item.enabled);
  const next = remote.artifacts.filter((item) => item.enabled).find((item, i) => item.id !== active[i]?.id);
  if (!toggle && !next) return null;
  if (inventory.orderable) {
    const files = remote.artifacts
      .filter((item) => !item.id.startsWith('provider.'))
      .map((item) => {
        const name = targets.get(item.id);
        if (!name) throw new Error('Review the installed files.');
        return { name, enabled: item.enabled };
      });
    request = { ...selection, action: 'order', files };
  } else {
    if (!toggle) throw new Error('This loader does not support ordering.');
    const name = targets.get(toggle.id);
    if (!name) throw new Error('Review the installed provider.');
    request = { ...selection, action: 'toggle', name, enabled: toggle.enabled };
  }
  const plan = await core.workbench.previewMods(request);
  return {
    text:
      request.action === 'order'
        ? [
            plan.change,
            'Enabled in order',
            ...plan.mods.filter((file) => file.enabled).map((file, i) => i + 1 + '. ' + file.name),
            'Disabled',
            ...plan.mods.filter((file) => !file.enabled).map((file) => file.name),
            'Before',
            plan.before,
            'After',
            plan.after,
          ].join('\n')
        : [plan.change, plan.before, plan.after].filter(Boolean).join('\n'),
    revision: plan.revision,
    apply: () => core.workbench.applyMods(request, plan.revision),
  };
}

export async function reviewMods(
  core: Core,
  game: Instance,
  loader: string,
  remote: Manifest | null,
  signal: AbortSignal,
) {
  const inventory = await (
    game.minecraft ? minecraft(core, game, signal) : contributed(core, game.id, loader, signal)
  ).catch(() => null);
  signal.throwIfAborted();
  const local = inventory && isApplicationDataValue('mods', inventory.value) ? inventory.value : null;
  const warnings = remote ? compareManifests(local, remote) : [];
  if (!local)
    warnings.push(
      'Cannot export this set. Close the game, check its loader, repair damaged files and verify the manifest limits.',
    );
  let step: Adjustment | null = null;
  if (inventory && local && remote && !warnings.length) {
    try {
      step = await adjustment(core, game, inventory, remote);
    } catch {
      warnings.push('Review conflicting or unmanaged files in Mods before applying another change.');
    }
  }
  return { local, warnings, step, revision: inventory?.revision };
}

// A portable manifest identifies bytes, never a permission to install them or run a provider.
export function profileModFiles(local: Manifest | null, manifest: Manifest) {
  const ids = new Set(manifest.artifacts.map(({ id }) => id));
  if (manifest.artifacts.some((item) => item.requires.some((id) => !ids.has(id))))
    return { blocked: 'The shared manifest omits a required artifact. Review it on the original device.' } as const;
  if (
    !local ||
    local.game !== manifest.game ||
    local.version !== manifest.version ||
    local.loader !== manifest.loader ||
    local.loaderVersion !== manifest.loaderVersion
  )
    return { blocked: 'Check the game, loader and installed versions before collecting files.' } as const;
  const available = new Map(local.artifacts.map((item) => [item.id, item.digest]));
  const missing = manifest.artifacts.filter((item) => available.get(item.id) !== item.digest);
  const providers = missing.filter((item) => item.id.startsWith('provider.')).map((item) => item.id);
  const requirements = missing
    .filter((item) => !item.id.startsWith('provider.'))
    .map((item) => ({
      id: item.id,
      algorithm: item.digest.length === 128 ? ('sha512' as const) : ('sha256' as const),
      digest: item.digest,
      ...(item.version && { version: item.version }),
      ...(item.releaseId && { releaseId: item.releaseId }),
      ...(item.source === 'modrinth' && /^modrinth\.[a-zA-Z0-9]+$/u.test(item.id)
        ? { page: 'https://modrinth.com/mod/' + item.id.slice('modrinth.'.length) }
        : {}),
    }));
  return { requirements, providers };
}

export async function collectProfileMods(core: Core, game: Instance, manifest: unknown, signal: AbortSignal) {
  if (!isApplicationDataValue('mods', manifest)) throw new Error('Choose a valid portable mod manifest.');
  const { local, warnings } = await reviewMods(core, game, manifest.loader, manifest, signal);
  const files = profileModFiles(local, manifest);
  if (!files.requirements) throw new Error(files.blocked);
  const { requirements, providers } = files;
  const queue = requirements.length ? await core.manualMods.begin(requirements, signal) : null;
  return { warnings, providers, queue };
}
