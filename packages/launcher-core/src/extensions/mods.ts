import {
  isPortableFilename,
  type ExtensionLoader,
  type LoaderSelection,
  type LoaderState,
  type ModFile,
  type ModRequest,
  type ModReview,
  type WorkbenchExtension,
} from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { copyFile, link, mkdir, opendir, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import { pathOverlaps, type LocalInstance } from '../instances.ts';
import { checkLocalDirectory, fileInfo, writeJson } from '../storage.ts';
import { readBounded, revisionOf } from './registry.ts';
import { evaluateProvider } from './runtime.ts';

export type LoaderRequest = ModRequest | (LoaderSelection & { action: 'import'; file: string });
export type LoaderAccess = {
  instance: LocalInstance;
  profile: string;
  loader: ExtensionLoader;
  owner: WorkbenchExtension;
  targetRevision: string;
};

const stateLimit = 128 * 1024;
const bom = '\uFEFF';
const stale = 'The loader or its files changed. Review the change again.';

async function modDirectory({ instance, loader, profile }: LoaderAccess) {
  const game = dirname(instance.executable);
  if (relative(game, await realpath(game)) !== '' || !(await fileInfo(instance.executable))?.isFile()) {
    throw new Error('Locate the original game executable before managing its mods.');
  }
  let directory = game;
  for (const segment of loader.directory.split('/')) {
    directory = join(directory, segment);
    await checkLocalDirectory(directory, 'mod');
  }
  if (
    pathOverlaps(directory, await realpath(profile)) ||
    (instance.saveDirectory && pathOverlaps(directory, instance.saveDirectory))
  ) {
    throw new Error('Keep mods separate from the Launcher profile and the save folder.');
  }
  return directory;
}

function supported(name: string, loader: ExtensionLoader) {
  return isPortableFilename(name) && loader.extensions.some((ext) => name.toLowerCase().endsWith(ext));
}

async function scan(directory: string, loader: ExtensionLoader) {
  const files: ModFile[] = [];
  const names = new Set<string>();
  if (!(await fileInfo(directory))) return files;
  const entries = await opendir(directory);
  for await (const entry of entries) {
    const enabled = loader.strategy !== 'rename' || !entry.name.endsWith('.disabled');
    const name = enabled ? entry.name : entry.name.slice(0, -'.disabled'.length);
    if (!supported(name, loader)) continue;
    if (names.has(name.toLowerCase())) throw new Error('Resolve the duplicate mod name ' + name + ' before editing.');
    if (!entry.isFile() || !(await fileInfo(join(directory, entry.name)))?.isFile()) {
      throw new Error('Only regular mod files can be managed.');
    }
    names.add(name.toLowerCase());
    files.push({ name, enabled });
    if (files.length > 1024) throw new Error('This mod folder exceeds 1024 files.');
  }
  return files.sort((a, b) => (a.name < b.name ? -1 : 1));
}

async function readState(path: string): Promise<string | null> {
  if (!(await fileInfo(path))) return null;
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
  const output = await evaluateProvider(loader.script, {
    state: body(state),
    files: [...names],
    settings: owner.settings,
  });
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
      ? await evaluateProvider(loader.script, {
          state: body(state),
          files: files.map(({ name }) => name),
          settings: owner.settings,
          mods,
        })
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

function editList(mods: ModFile[], change: Extract<ModRequest, { action: 'toggle' | 'move' }>, orderable: boolean) {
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

async function digest(file: string) {
  const info = await fileInfo(file);
  if (!info?.isFile() || info.size > 1024 ** 3) throw new Error('Choose a regular mod file up to 1 GiB.');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function writeState(file: string, text: string | null) {
  if (text === null) return unlink(file);
  const temporary = join(dirname(file), '.rezics-' + randomUUID() + '.tmp');
  try {
    await writeFile(temporary, text, { flag: 'wx', flush: true, mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export async function readLoader(access: LoaderAccess, selection: LoaderSelection) {
  const directory = await modDirectory(access);
  const { loader, owner, targetRevision } = access;
  const files = await scan(directory, loader);
  const config = loader.strategy === 'rename' ? undefined : join(directory, loader.stateFile);
  const state = config ? await readState(config) : null;
  const mods = await decode(access, files, state ?? '');
  const key = revisionOf(selection.instanceId, selection.loader, directory, config);
  const view: LoaderState = {
    instanceId: selection.instanceId,
    loader: selection.loader,
    mods,
    orderable: Boolean(config),
    revision: revisionOf(key, owner.revision, targetRevision, files, state, mods),
  };
  return { view, config, state, files, directory, key };
}

export async function planModChange(access: LoaderAccess, request: LoaderRequest) {
  const { view, config, state, files, directory, key } = await readLoader(access, request);
  const { loader } = access;
  function plan(
    change: string,
    mods: ModFile[],
    publish: () => Promise<void>,
    diff?: { before: string; after: string },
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
    if (typeof request.file !== 'string' || !isAbsolute(request.file)) throw new Error('Select an absolute mod file.');
    const name = basename(request.file);
    if (!supported(name, loader) || files.some((mod) => mod.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Choose a supported mod with a new file name.');
    }
    const sha = await digest(request.file);
    const target = join(directory, name);
    const next = [...files, { name, enabled: true }].sort((a, b) => (a.name < b.name ? -1 : 1));
    if (next.length > 1024) throw new Error('This mod folder exceeds 1024 files.');
    const mods = await decode(access, next, state ?? '');
    return plan('Copy ' + name + ' to ' + loader.directory + ' (SHA-256 ' + sha + ')', mods, async () => {
      await mkdir(directory, { recursive: true });
      await modDirectory(access);
      const stage = join(directory, '.rezics-' + randomUUID() + '.tmp');
      try {
        await copyFile(request.file, stage, constants.COPYFILE_EXCL);
        if ((await digest(stage)) !== sha) throw new Error(stale);
        await link(stage, target);
      } finally {
        await unlink(stage).catch(() => {});
      }
    });
  }

  const checkpoint = join(access.profile, 'workbench', 'restore-' + key + '.json');
  const pending = checkpoint + '.pending';
  async function readBackup(file: string): Promise<{ key: string; before: string | null; after: string }> {
    // Each of the two strings can expand to six times its byte length when JSON escaped.
    return JSON.parse((await readBounded(file, stateLimit * 12 + 256)).toString());
  }
  async function committedPending() {
    if (state === null || !(await fileInfo(pending))) return;
    const entry = await readBackup(pending);
    if (entry.key === key && entry.after === state) return entry;
  }
  if (request.action === 'restore') {
    const prior = (await committedPending()) ?? ((await fileInfo(checkpoint)) && (await readBackup(checkpoint)));
    if (!config || !prior) throw new Error('No loader configuration backup is available.');
    if (
      state !== prior.after ||
      prior.key !== key ||
      (prior.before !== null && (typeof prior.before !== 'string' || Buffer.byteLength(prior.before) > stateLimit))
    ) {
      throw new Error('The loader configuration changed outside Launcher. Restore was stopped.');
    }
    const mods = await decode(access, files, prior.before ?? '');
    // Missing and empty files share a text diff. The reviewed action also binds the revision.
    const change =
      prior.before === null ? 'Remove ' + basename(config) + ' (originally absent)' : 'Restore ' + basename(config);
    return plan(
      change,
      mods,
      async () => {
        if ((await readState(config)) !== state) throw new Error(stale);
        await writeState(config, prior.before);
      },
      { before: state ?? '', after: prior.before ?? '' },
    );
  }

  if (request.action !== 'toggle' && request.action !== 'move') throw new Error('Choose a mod action.');
  const mods = editList(view.mods, request, view.orderable);
  if (!config) {
    if (request.action !== 'toggle') throw new Error('This loader does not support ordering.');
    const from = request.name + (request.enabled ? '.disabled' : '');
    const to = request.name + (request.enabled ? '' : '.disabled');
    const source = join(directory, from);
    const content = await digest(source);
    return plan('Rename ' + from + ' to ' + to + ' (SHA-256 ' + content + ')', mods, async () => {
      // Hard-link first so an existing destination can never be overwritten by a rename.
      const target = join(directory, to);
      await link(source, target);
      try {
        if ((await digest(target)) !== content) throw new Error(stale);
        await unlink(source);
      } catch (error) {
        await unlink(target).catch(() => {});
        throw error;
      }
    });
  }
  const { result, check } = await encode(access, files, state ?? '', mods);
  return plan(
    'Update ' + basename(config),
    check,
    async () => {
      await mkdir(directory, { recursive: true });
      await modDirectory(access);
      // Keep one staged backup beside the last successful one until the game file is replaced.
      if (await committedPending()) await rename(pending, checkpoint);
      await writeJson(pending, { key, before: state, after: result });
      try {
        if ((await readState(config)) !== state) throw new Error(stale);
        await writeState(config, result);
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
