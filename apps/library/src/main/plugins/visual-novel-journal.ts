import type { VisualNovelJournalDesktopApi } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import type { PickOpenPath, PickSavePath } from '../rpc-types';

type Handlers = {
  [Key in keyof VisualNovelJournalDesktopApi]: (...args: unknown[]) => ReturnType<VisualNovelJournalDesktopApi[Key]>;
};
const filters = [{ name: 'REZICS reading journal', extensions: ['json'] }];

function invalid(): never {
  throw new Error('Invalid reading journal request.');
}

function instance(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/u.test(value)) invalid();
  return value;
}

function revision(value: unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value)) invalid();
  return value;
}

export function visualNovelJournalDesktop(
  { visualNovelJournal: store }: Pick<Launcher, 'visualNovelJournal'>,
  pick: PickOpenPath,
  savePath: PickSavePath,
): Handlers {
  return {
    async listVisualNovelJournals(...args) {
      if (args.length) invalid();
      return store.list();
    },
    async readVisualNovelJournal(...args) {
      const [id, checkTime] = args;
      if (args.length > 2 || (checkTime !== undefined && typeof checkTime !== 'boolean')) invalid();
      return store.read(instance(id), checkTime);
    },
    async updateVisualNovelJournal(...args) {
      const [id, draft, expected] = args;
      if (args.length !== 3) invalid();
      return store.update(instance(id), draft, expected === null ? null : revision(expected));
    },
    async importVisualNovelJournal(...args) {
      if (args.length) invalid();
      const file = await pick({ title: 'Review a reading journal', filters, properties: ['openFile'] });
      return file ? store.preview(file) : null;
    },
    async exportVisualNovelJournal(...args) {
      const id = instance(args[0]);
      const expected = revision(args[1]);
      const includeNotes = args[2];
      if (args.length !== 3 || typeof includeNotes !== 'boolean') invalid();
      const file = await savePath({
        title: includeNotes ? 'Export journal with private notes' : 'Export journal without notes',
        defaultPath: 'reading-journal.json',
        filters,
      });
      if (!file) return false;
      await store.export(id, expected, includeNotes, file);
      return true;
    },
  };
}
