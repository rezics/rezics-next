import { ManualModError, type Launcher } from '@rezics/launcher-core';
import { manualJobPageSize, modSourceSite, type ManualModApi, type ModExportReview } from '../shared/manual-mods';
import type { DesktopRpcHandlers, PickOpenPath, PickSavePath } from './rpc-types';
import { gamePackDesktop, type ApprovePack } from './game-pack';
import type { GameText } from '../shared/game-text';
import { portableModDesktop } from './portable-mod-list';
import { reviewRevision, text } from './rpc-values';

export function manualModDesktop(
  core: Launcher,
  pick: PickOpenPath,
  save: PickSavePath,
  openExternal: (url: string) => Promise<void>,
  approve: ApprovePack,
  t: GameText,
) {
  const queue = core.manualMods;
  let lifetime = new AbortController();
  let pending: ModExportReview | undefined;
  const operations = new Set<Promise<unknown>>();

  function run<T>(work: (signal: AbortSignal) => Promise<T>) {
    const signal = lifetime.signal;
    const operation = work(signal).catch((error: unknown) => {
      if (error instanceof ManualModError) throw error;
      // Native and filesystem errors can contain the private source or cache path.
      throw new Error('Could not access this collection or file. Check folder access and free space, then try again.');
    });
    operations.add(operation);
    return operation.finally(() => operations.delete(operation));
  }

  async function requested(job: string, id: unknown) {
    const items = await queue.requirements(job);
    const key = text(id, 512);
    const item = items.find((entry) => entry.id === key);
    if (!item) throw new ManualModError('Choose a file from this collection.');
    return item;
  }

  const handlers: Pick<DesktopRpcHandlers, keyof ManualModApi> = {
    listManualModJobs: (offset) =>
      run(async (signal) => {
        if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0)
          throw new ManualModError('Choose a collection page.');
        const jobs = await queue.list();
        const entries = [];
        for (const job of jobs.slice(offset, offset + manualJobPageSize)) {
          signal.throwIfAborted();
          entries.push(await queue.summary(job).catch(() => ({ job, first: '', count: 0, saved: 0 })));
        }
        return { entries, total: jobs.length };
      }),
    readManualModJob: (job) => run((signal) => queue.status(reviewRevision(job, 'file collection'), signal)),
    openManualModSource: (job, id) =>
      run(async (signal) => {
        const { page } = await requested(reviewRevision(job, 'file collection'), id);
        if (!page || !modSourceSite(page)) throw new ManualModError('Check the original source yourself.');
        signal.throwIfAborted();
        await openExternal(page).catch(() => {
          throw new ManualModError('Could not open your browser. Check the source address and open it yourself.');
        });
      }),
    chooseManualModFile: (input, id) =>
      run(async (signal) => {
        const job = reviewRevision(input, 'file collection');
        const item = await requested(job, id);
        signal.throwIfAborted();
        const file = await pick({
          title: t('Choose the original mod file', '选择原始模组文件', '選取原始模組檔案'),
          properties: ['openFile', 'noResolveAliases'],
        });
        if (!file || signal.aborted) return null;
        return queue.provide(job, item.id, file, signal);
      }),
    chooseManualModExport: (input, id) =>
      run(async (signal) => {
        pending = undefined;
        const job = reviewRevision(input, 'file collection');
        const item = await requested(job, id);
        signal.throwIfAborted();
        const file = await save({
          title: t(
            'Choose a new file outside the game folder',
            '选择游戏目录以外的新文件',
            '選取遊戲資料夾以外的新檔案',
          ),
          ...(item.filename && { defaultPath: item.filename }),
        });
        if (!file || signal.aborted) return null;
        const review = await queue.reviewExport(job, item.id, file, signal);
        signal.throwIfAborted();
        pending = review;
        return review;
      }),
    finishManualModExport: (revision, confirm) =>
      run(async (signal) => {
        if (!pending || pending.revision !== revision || typeof confirm !== 'boolean')
          throw new ManualModError('Choose the export destination again.');
        const { job, id, file, revision: reviewed } = pending;
        pending = undefined;
        if (confirm) await queue.export(job, id, file, reviewed, signal);
      }),
    removeManualModJob: (job) =>
      run(async () => {
        if (pending?.job === job) pending = undefined;
        await queue.cancel(reviewRevision(job, 'file collection'));
      }),
  };

  const packs = gamePackDesktop(core, pick, approve, run, t);
  const lists = portableModDesktop(core, pick, save, run);
  return {
    handlers: { ...handlers, ...lists.handlers, ...packs.handlers },
    abandon() {
      packs.abandon();
      lists.abandon();
      lifetime.abort();
      lifetime = new AbortController();
      pending = undefined;
      return Promise.allSettled(operations);
    },
  };
}
