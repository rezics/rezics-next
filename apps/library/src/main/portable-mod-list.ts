import { applicationDataLimits, isApplicationDataValue } from '@rezics/client';
import { ManualModError, readBounded, type Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import type { PortableModApi, PortableModReview } from '../shared/manual-mods';
import { profileModFiles, reviewMods } from './profile-mods';
import type { DesktopRpcHandlers, PickOpenPath, PickSavePath } from './rpc-types';
import { text } from './rpc-values';

const filters = [{ name: 'Portable mod list', extensions: ['json'] }];
const changed = 'The installation or file changed. Compare the mod list again.';

async function manifest(file: string) {
  try {
    // Allow whitespace from the host inventory example. The parsed record has its own tighter limit.
    const bytes = await readBounded(file, applicationDataLimits.recordBytes * 4);
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (isApplicationDataValue('mods', value)) return value;
  } catch {
    // Do not copy file contents or the local path into a renderer error.
  }
  throw new ManualModError('Choose a valid JSON mod list exported by Launcher.');
}

export function portableModDesktop(
  core: Launcher,
  pick: PickOpenPath,
  save: PickSavePath,
  run: <T>(work: (signal: AbortSignal) => Promise<T>) => Promise<T>,
) {
  let pending: { instanceId: string; review: PortableModReview; file: string | null } | undefined;

  async function instance(id: string) {
    const game = (await core.listInstances()).find((entry) => entry.id === id);
    if (!game || game.kind === 'visual-novel') throw new ManualModError('Choose an installed game with mod support.');
    return game;
  }

  const handlers: Pick<DesktopRpcHandlers, keyof PortableModApi> = {
    reviewPortableModList: (id, loader) =>
      run(async (signal) => {
        pending = undefined;
        const game = await instance(text(id));
        signal.throwIfAborted();
        const file =
          loader === undefined
            ? await pick({ title: 'Choose a portable mod list', properties: ['openFile', 'noResolveAliases'], filters })
            : null;
        if (loader === undefined && !file) return null;
        signal.throwIfAborted();
        const incoming = file ? await manifest(file) : null;
        const { local, warnings } = await reviewMods(
          core,
          game,
          incoming?.loader ?? text(loader, 150),
          incoming,
          signal,
        );
        const files = incoming && profileModFiles(local, incoming);
        if (files?.blocked) warnings.push(files.blocked);
        const review = { key: randomUUID(), local, incoming, warnings, requested: files?.requirements?.length ?? 0 };
        signal.throwIfAborted();
        pending = { instanceId: game.id, review, file };
        return review;
      }),
    applyPortableModList: (key) =>
      run(async (signal) => {
        if (!pending || pending.review.key !== key || !pending.review.local) throw new ManualModError(changed);
        const { instanceId, review, file } = pending;
        const local = pending.review.local;
        pending = undefined;
        const game = await instance(instanceId);
        const destination =
          !file && (await save({ title: 'Save a new portable mod list', defaultPath: 'mods.json', filters }));
        if (!file && !destination) return null;
        signal.throwIfAborted();
        const incoming = file ? await manifest(file) : null;
        const current = await reviewMods(core, game, local.loader, incoming, signal);
        if (!isDeepStrictEqual(incoming, review.incoming) || !isDeepStrictEqual(current.local, local))
          throw new ManualModError(changed);
        if (incoming) {
          const files = profileModFiles(local, incoming);
          if (!files.requirements?.length) throw new ManualModError(changed);
          const { job } = await core.manualMods.begin(files.requirements, signal);
          return { job };
        }
        if (!destination || !destination.toLowerCase().endsWith('.json'))
          throw new ManualModError('Choose a new JSON file.');
        await writeFile(destination, JSON.stringify(local), { mode: 0o600, flag: 'wx', flush: true }).catch(() => {
          throw new ManualModError('Choose a new, writable JSON file. Existing files are never overwritten.');
        });
        return { file: destination };
      }),
  };
  return {
    handlers,
    abandon() {
      pending = undefined;
    },
  };
}
