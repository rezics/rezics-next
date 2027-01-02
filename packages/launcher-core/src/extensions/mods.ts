import { loaderDestination, loaderRoots } from '@rezics/launcher-contract';
import type {
  ExtensionLoader,
  LoaderSelection,
  LoaderState,
  ModFile,
  ModRequest,
  ModReview,
  WorkbenchExtension,
} from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { link, open, rename, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { LocalInstance } from '../instances.ts';
import { steamBuild } from '../steam-installation.ts';
import { checkLocalDirectory, fileInfo, writeJson } from '../storage.ts';
import { checkLoaderScopes, destination, modDirectory, scan, sortMods, stale } from './mod-files.ts';
import { publishToggle, recoverToggle } from './mod-toggle.ts';
import { digest, inspectImport, publishImport, recoverImport, sameFile } from './mod-import.ts';
import { readBounded, revisionOf } from './registry.ts';
import { evaluateProvider } from './runtime.ts';

export type LoaderRequest = ModRequest | (LoaderSelection & { action: 'import'; file: string });
export type LoaderAccess = {
  instance: LocalInstance;
  profile: string;
  playSignal?: AbortSignal;
  loader: ExtensionLoader;
  owner: WorkbenchExtension;
  targetRevision: string;
  evidence?: string[];
  verifyTarget?: () => Promise<void>;
  peers?: { id: string; loader: ExtensionLoader }[];
};

const stateLimit = 128 * 1024;
const bom = '\uFEFF';

async function readState(path: string): Promise<string | null> {
  const info = await fileInfo(path);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1) throw new Error('Use a regular loader configuration without links.');
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readBounded(path, stateLimit));
  if (text.includes('\0')) throw new Error('Expected a UTF-8 loader configuration.');
  return text;
}

// Keep the raw text for revisions, previews and backups. Only parsers receive the body.
function body(state: string) {
  return state.startsWith(bom) ? state.slice(1) : state;
}

async function decode(access: LoaderAccess, files: ModFile[], state: string): Promise<ModFile[]> {
  const { loader, owner } = access;
  if (loader.strategy === 'rename') return files;
  const names = new Set(files.map(({ name }) => name));
  if (loader.strategy === 'list') {
    const result: ModFile[] = [];
    for (const name of body(state).split(/\r?\n/u)) {
      if (!name) continue;
      if (!names.delete(name)) throw new Error('Expected one installed mod name per line in the load order.');
      result.push({ name, enabled: true });
    }
    return [...result, ...Array.from(names, (name) => ({ name, enabled: false }))];
  }
  const output = await evaluateProvider(
    loader.script,
    {
      state: body(state),
      files: [...names],
      settings: owner.settings,
    },
    false,
    access.playSignal,
  );
  if (!Array.isArray(output) || output.length !== files.length)
    throw new Error('The loader must report each file once.');
  return output.map((item) => {
    if (typeof item?.enabled !== 'boolean' || !names.delete(item.name)) {
      throw new Error('The loader returned an invalid or duplicate mod.');
    }
    return { name: item.name as string, enabled: item.enabled as boolean };
  });
}

async function encode(access: LoaderAccess, files: ModFile[], state: string, mods: ModFile[]) {
  const { loader, owner } = access;
  const active = mods.filter(({ enabled }) => enabled).map(({ name }) => name);
  const ending = state.includes('\r\n') ? '\r\n' : '\n';
  const output =
    loader.strategy === 'script'
      ? await evaluateProvider(
          loader.script,
          {
            state: body(state),
            files: files.map(({ name }) => name),
            settings: owner.settings,
            mods,
          },
          false,
          access.playSignal,
        )
      : active.join(ending) + (active.length ? ending : '');
  const result = typeof output === 'string' && state.startsWith(bom) && !output.startsWith(bom) ? bom + output : output;
  if (
    typeof result !== 'string' ||
    Buffer.byteLength(result) > stateLimit ||
    result.includes('\0') ||
    Buffer.from(result).toString() !== result
  )
    throw new Error('The loader must return a bounded UTF-8 configuration.');
  const check = await decode(access, files, result);
  if (JSON.stringify(active) !== JSON.stringify(check.filter((item) => item.enabled).map((item) => item.name))) {
    throw new Error('The generated configuration did not preserve the requested load order.');
  }
  return { result, check };
}

function editList(
  mods: ModFile[],
  change: Extract<ModRequest, { action: 'toggle' | 'move' | 'order' }>,
  orderable: boolean,
) {
  if (change.action === 'order') {
    if (!orderable || !Array.isArray(change.files) || change.files.length !== mods.length || change.files.length > 512)
      throw new Error('Review the complete set of installed files in a loader with a load order.');
    const available = new Set(mods.map((file) => file.name));
    const ordered = change.files.map((file) => {
      if (typeof file?.enabled !== 'boolean' || !available.delete(file.name)) throw new Error(stale);
      return { name: file.name, enabled: file.enabled };
    });
    if (available.size) throw new Error(stale);
    return ordered;
  }
  const index = mods.findIndex(({ name }) => name === change.name);
  const current = mods[index];
  if (!current) throw new Error(stale);
  const next = [...mods];
  if (change.action === 'toggle') {
    if (typeof change.enabled !== 'boolean' || current.enabled === change.enabled) throw new Error(stale);
    next[index] = { ...current, enabled: change.enabled };
  } else {
    if (!orderable || !current.enabled || !['up', 'down'].includes(change.direction)) {
      throw new Error('Select an enabled mod in a load order.');
    }
    const step = change.direction === 'up' ? -1 : 1;
    let other = index + step;
    while (next[other]?.enabled === false) other += step;
    const neighbor = next[other];
    if (!neighbor) throw new Error('This mod cannot move further.');
    next[index] = neighbor;
    next[other] = current;
  }
  return next;
}

async function writeState(
  file: string,
  text: string | null,
  original: string | null,
  checkSnapshot: () => Promise<void>,
) {
  await checkSnapshot();
  if (text === null) return unlink(file);
  const temporary = join(dirname(file), '.rezics-' + randomUUID() + '.tmp');
  const handle = await open(temporary, 'wx', 0o600);
  let owned;
  try {
    try {
      owned = await handle.stat();
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (!(await sameFile(temporary, owned)) || (await readState(temporary)) !== text) throw new Error(stale);
    await checkSnapshot();
    if (original === null) await link(temporary, file);
    else await rename(temporary, file);
  } finally {
    if (owned && (await sameFile(temporary, owned))) await unlink(temporary);
  }
}

type Backup = { key: string; before: string | null; after: string };

async function backupFor(profile: string, key: string, state: string | null) {
  const directory = join(profile, 'workbench');
  await checkLocalDirectory(directory, 'workbench');
  const checkpoint = join(directory, 'restore-' + key + '.json');
  const pending = checkpoint + '.pending';
  async function readBackup(path: string): Promise<Backup | undefined> {
    if (!(await fileInfo(path))) return;
    // Each of the two strings can expand to six times its byte length when JSON escaped.
    try {
      return JSON.parse((await readBounded(path, stateLimit * 12 + 256)).toString());
    } catch {
      throw new Error(
        'The configuration backup is unreadable. Check ' + basename(path) + ' in the profile workbench folder.',
      );
    }
  }
  const staged = await readBackup(pending);
  const committed = staged?.key === key && state !== null && staged.after === state;
  const prior = committed ? staged : await readBackup(checkpoint);
  function status(): NonNullable<LoaderState['restore']> {
    if (!prior || prior.before === state) return 'missing';
    if (
      state === null ||
      prior.key !== key ||
      prior.after !== state ||
      (prior.before !== null &&
        (typeof prior.before !== 'string' ||
          Buffer.byteLength(prior.before) > stateLimit ||
          prior.before.includes('\0') ||
          Buffer.from(prior.before).toString() !== prior.before))
    )
      return 'changed';
    return 'available';
  }
  return { checkpoint, pending, committed, prior, status: status() };
}

// Launch recovery must never evaluate the loader script or parse its configuration.
export async function recoverLoader(access: LoaderAccess, loader: string) {
  checkLoaderScopes(access, loader);
  const directory = await modDirectory(access);
  const recovered = await recoverToggle(access, directory);
  const recovery = (await recoverImport(access, directory)) ?? recovered;
  return { directory, recovery };
}

export async function readLoader(access: LoaderAccess, selection: LoaderSelection) {
  const { directory, recovery } = await recoverLoader(access, selection.loader);
  const { loader, owner, targetRevision } = access;
  const { files, fingerprint, identities } = await scan(access);
  const roots = loaderRoots(loader);
  const config = loader.strategy === 'rename' ? undefined : join(directory, loader.stateFile);
  const state = config ? await readState(config) : null;
  const build = await steamBuild(access.instance);
  const mods = await decode(access, files, state ?? '');
  const key = revisionOf(selection.instanceId, selection.loader, directory, config, roots);
  const backup = config ? await backupFor(access.profile, key, state) : undefined;
  const view: LoaderState = {
    ...(recovery && { recovery }),
    instanceId: selection.instanceId,
    loader: selection.loader,
    mods,
    extensions: roots.flatMap((root) => root.extensions),
    ...(loader.additionalRoots && { roots }),
    ...(backup && { restore: backup.status }),
    orderable: Boolean(config),
    revision: revisionOf(
      key,
      owner.activationRevision ?? owner.revision,
      targetRevision,
      build,
      identities,
      fingerprint,
      state,
      mods,
    ),
  };
  async function checkSnapshot() {
    await access.verifyTarget?.();
    if (build !== (await steamBuild(access.instance))) throw new Error(stale);
    const current = await scan(access);
    if (
      current.fingerprint !== fingerprint ||
      identities.some((id, i) => id && id !== current.identities[i]) ||
      (config && (await readState(config)) !== state)
    ) {
      throw new Error(stale);
    }
  }
  return { view, config, state, files, directory, key, backup, checkSnapshot };
}

export async function planModChange(access: LoaderAccess, request: LoaderRequest) {
  const { view, directory, config, state, files, key, backup, checkSnapshot } = await readLoader(access, request);
  const { loader } = access;
  function plan(
    change: string,
    mods: ModFile[],
    publish: () => Promise<void>,
    diff?: Pick<ModReview, 'before' | 'after' | 'imports' | 'rename'>,
  ) {
    const review: ModReview = {
      ...view,
      mods,
      change,
      ...diff,
      revision: revisionOf(view.revision, change, mods, diff),
    };
    return { review, publish };
  }

  if (request.action === 'import') {
    const { change, imports } = await inspectImport(request.file, loader, files);
    const next = sortMods([...files, ...imports.map(({ name }) => ({ name, enabled: true }))]);
    const mods = await decode(access, next, state ?? '');
    const destinations = loader.additionalRoots
      ? imports.map((file) => ({ ...file, directory: loaderDestination(loader, file.name)!.directory }))
      : imports;
    return plan(change, mods, () => publishImport(access, request.file, files, imports, checkSnapshot), {
      imports: destinations,
    });
  }

  if (request.action === 'restore') {
    if (!config || !backup?.prior) throw new Error('No loader configuration backup is available.');
    if (backup.status !== 'available') {
      throw new Error('The loader configuration changed outside Launcher. Restore was stopped.');
    }
    const { prior } = backup;
    const mods = await decode(access, files, prior.before ?? '');
    // Missing and empty files share a text diff. The reviewed action also binds the revision.
    const change =
      prior.before === null ? 'Remove ' + basename(config) + ' (originally absent)' : 'Restore ' + basename(config);
    return plan(change, mods, () => writeState(config, prior.before, state, checkSnapshot), {
      before: state ?? '',
      after: prior.before ?? '',
    });
  }

  if (request.action !== 'toggle' && request.action !== 'move' && request.action !== 'order')
    throw new Error('Choose a mod action.');
  const mods = editList(view.mods, request, view.orderable);
  if (!config || !backup) {
    if (request.action !== 'toggle') throw new Error('This loader does not support ordering.');
    const from = request.name + (request.enabled ? '.disabled' : '');
    const to = request.name + (request.enabled ? '' : '.disabled');
    const folder = await destination(access, request.name);
    const source = join(folder, from);
    const content = await digest(source);
    const root = loaderDestination(loader, request.name)!.directory;
    return plan(
      `Rename ${root}/${from} to ${to} (SHA-256 ${content})`,
      mods,
      async () => {
        await checkSnapshot();
        await publishToggle(access, directory, request.name, request.enabled, content);
      },
      { rename: { directory: root, from, to, sha256: content } },
    );
  }
  const { result, check } = await encode(access, files, state ?? '', mods);
  return plan(
    (request.action === 'order' ? 'Apply complete load order to ' : 'Update ') + basename(config),
    check,
    async () => {
      const { pending, checkpoint, committed } = backup;
      await modDirectory(access, true);
      await checkLocalDirectory(dirname(pending), 'workbench');
      // Keep one staged backup beside the last successful one until the game file is replaced.
      if (committed) await rename(pending, checkpoint);
      await writeJson(pending, { key, before: state, after: result });
      try {
        await writeState(config, result, state, checkSnapshot);
      } catch (error) {
        await unlink(pending).catch(() => {});
        throw error;
      }
      // A locked checkpoint or interrupted promotion leaves a recoverable staged backup.
      await rename(pending, checkpoint).catch(() => {});
    },
    { before: state ?? '', after: result },
  );
}
