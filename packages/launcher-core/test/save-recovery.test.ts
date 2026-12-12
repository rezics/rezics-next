import { afterEach, expect, spyOn, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Saves } from '../src/saves.ts';
import * as storage from '../src/storage.ts';
import { restoreDirectory, restoreStage, type SaveRestoreJournal } from '../src/save-restore-journal.ts';

const scratch = fileURLToPath(new URL('../../../.temp/', import.meta.url));
const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

async function fixture(missing = false) {
  await mkdir(scratch, { recursive: true });
  const folder = await mkdtemp(join(scratch, 'save-recovery-'));
  folders.push(folder);
  const instance = join(folder, 'instance');
  const roots = ['game', 'renpy'].map((id) => ({ id, path: join(folder, id) }));
  const saves = new Saves(instance, async () => roots, 'visual-novel');
  const log = join(instance, 'restore-journal.json');
  for (const { path } of roots) {
    await mkdir(path);
    await writeFile(join(path, 'slot'), 'from backup');
  }
  const snapshot = await saves.create(roots, undefined);
  for (const { path } of roots) await writeFile(join(path, 'slot'), 'live before');
  if (missing) await rm(roots[1]!.path, { recursive: true });
  const review = (await saves.preview(snapshot.id, roots)).review!;
  const [first, second] = roots.map((root) => root.path);
  const interrupt = async (change: (stages: string[]) => Promise<void>, installed = false) => {
    const write = storage.writeJson;
    let stages: string[] = [];
    const hook = spyOn(storage, 'writeJson').mockImplementation(async (file, value) => {
      if (file === log && (value as SaveRestoreJournal).phase === 'installed') {
        const moving = await storage.readJson<SaveRestoreJournal>(log);
        if (moving?.phase !== 'moving') throw new Error('Missing recovery journal');
        stages = roots.map(({ path }, i) => restoreStage(path, moving.operation, i));
        if (installed) await write(file, value);
        await change(stages);
        throw new Error('Publication interrupted');
      }
      return write(file, value);
    });
    let failure: unknown;
    try {
      await saves.restore(snapshot.id, undefined, undefined, { review });
    } catch (error) {
      failure = error;
    } finally {
      hook.mockRestore();
    }
    expect(stages).toHaveLength(2);
    return { failure, stages };
  };
  return { first: first!, second: second!, log, saves, interrupt };
}

for (const edit of ['addition', 'same-size edit']) {
  test('interrupted save restore preserves every root after a late ' + edit, async () => {
    const { first, second, log, saves, interrupt } = await fixture();
    const changed = join(second, edit === 'addition' ? 'new.slot' : 'slot');
    const { failure, stages } = await interrupt(async () => writeFile(changed, 'late update'));
    expect(await readFile(changed, 'utf8')).toBe('late update');
    expect(await readFile(join(first, 'slot'), 'utf8')).toBe('from backup');
    expect(await storage.fileInfo(log)).toBeDefined();
    expect(String(failure)).toContain('changed');
    for (const stage of stages) expect(await readFile(join(stage, 'previous', 'slot'), 'utf8')).toBe('live before');
    await expect(saves.recoverRestore()).rejects.toThrow('changed');
    if (edit === 'addition') await rm(changed);
    else await writeFile(changed, 'from backup');
    await saves.recoverRestore();
    await saves.recoverRestore();
    expect(await readFile(join(first, 'slot'), 'utf8')).toBe('live before');
    expect(await readFile(join(second, 'slot'), 'utf8')).toBe('live before');
    expect(await storage.fileInfo(log)).toBeUndefined();
    expect(await readdir(second)).toEqual(['slot']);
  });
}

test('a newly published target is kept when a late save arrives and rollback resumes after resolving it', async () => {
  const { first, second, log, saves, interrupt } = await fixture(true);
  const nested = join(second, 'autosave');
  await interrupt(async () => {
    await mkdir(nested);
    await writeFile(join(nested, 'extra'), 'survives');
  });
  expect(await readFile(join(nested, 'extra'), 'utf8')).toBe('survives');
  expect(await readFile(join(first, 'slot'), 'utf8')).toBe('from backup');
  await expect(saves.recoverRestore()).rejects.toThrow('changed');
  await rename(nested, join(second, '..', 'preserved'));
  await saves.recoverRestore();
  expect(await readFile(join(first, 'slot'), 'utf8')).toBe('live before');
  expect(await storage.fileInfo(second)).toBeUndefined();
  expect(await storage.fileInfo(log)).toBeUndefined();
});

test('an unknown stage file prevents any rewind or recursive cleanup', async () => {
  const { first, second, log, saves, interrupt } = await fixture();
  const { stages } = await interrupt(async (paths) => writeFile(join(paths[1]!, 'other'), 'preserve'));
  expect(await readFile(join(stages[1]!, 'other'), 'utf8')).toBe('preserve');
  for (const root of [first, second]) expect(await readFile(join(root, 'slot'), 'utf8')).toBe('from backup');
  await expect(saves.recoverRestore()).rejects.toThrow('changed');
  expect(await storage.fileInfo(log)).toBeDefined();
});

test('committed cleanup detects same-size edits to a displaced original before deleting any previous saves', async () => {
  const { first, second, log, saves, interrupt } = await fixture();
  const { stages } = await interrupt(
    async (paths) => writeFile(join(paths[1]!, 'previous', 'slot'), 'late update'),
    true,
  );
  const displaced = join(stages[1]!, 'previous', 'slot');
  expect(await readFile(displaced, 'utf8')).toBe('late update');
  expect(await readFile(join(stages[0]!, 'previous', 'slot'), 'utf8')).toBe('live before');
  await expect(saves.recoverRestore()).rejects.toThrow('changed');
  await writeFile(displaced, 'live before');
  await saves.recoverRestore();
  for (const root of [first, second]) expect(await readFile(join(root, 'slot'), 'utf8')).toBe('from backup');
  expect(await storage.fileInfo(log)).toBeUndefined();
});

test('a complete receipt is required before rolling back and every staged incoming tree is rechecked', async () => {
  const { first, second, log, saves, interrupt } = await fixture();
  const { stages } = await interrupt(async (paths) => {
    const inside = join(paths[1]!, 'next');
    await rename(second, inside);
    await writeFile(join(inside, 'new-save'), 'extra');
  });
  expect(await readFile(join(first, 'slot'), 'utf8')).toBe('from backup');
  expect(await readFile(join(stages[1]!, 'next', 'new-save'), 'utf8')).toBe('extra');
  const journal = await storage.readJson<SaveRestoreJournal>(log);
  if (!journal) throw new Error('Missing receipt');
  expect(journal.version).toBe(3);
  for (const item of journal.items) {
    expect(item.incomingSha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(item.beforeSha256).toMatch(/^[0-9a-f]{64}$/u);
  }
  delete journal.items[1]!.incomingSha256;
  await storage.writeJson(log, journal);
  await expect(saves.recoverRestore()).rejects.toThrow('could not be verified');
  expect(await readFile(join(first, 'slot'), 'utf8')).toBe('from backup');
  expect(await readFile(join(stages[1]!, 'next', 'new-save'), 'utf8')).toBe('extra');
});

test('unchanged interrupted publications restore every original and remove only verified staging trees', async () => {
  const { first, second, log, interrupt } = await fixture();
  const { failure, stages } = await interrupt(async () => {});
  expect(String(failure)).toContain('Publication interrupted');
  for (const root of [first, second]) expect(await readFile(join(root, 'slot'), 'utf8')).toBe('live before');
  for (const stage of stages) expect(await storage.fileInfo(stage)).toBeUndefined();
  expect(await storage.fileInfo(log)).toBeUndefined();
});

test('older identity-only journals preserve unverified incoming saves outside the restored target', async () => {
  const { first, log, saves } = await fixture();
  const operation = randomUUID();
  const stage = restoreStage(first, operation, 0);
  await mkdir(stage);
  const previous = join(stage, 'previous');
  await rename(first, previous);
  await mkdir(first);
  await writeFile(join(first, 'extra'), 'later save');
  const before = await restoreDirectory(previous);
  const incoming = await restoreDirectory(first);
  const parent = await restoreDirectory(join(first, '..'));
  if (!before || !incoming || !parent) throw new Error('Missing fixture directories');
  await storage.writeJson(log, {
    version: 2,
    phase: 'moving',
    operation,
    items: [{ target: first, rootId: 'game', before, parent, incoming }],
  } satisfies SaveRestoreJournal);
  await saves.recoverRestore();
  expect(await readFile(join(first, 'slot'), 'utf8')).toBe('live before');
  expect(await readFile(join(stage + '.preserved', 'next', 'extra'), 'utf8')).toBe('later save');
  expect(await storage.fileInfo(log)).toBeUndefined();
});

test('a partially applied restore checks even roots whose originals have not yet moved', async () => {
  const { first, second, saves, interrupt } = await fixture();
  const { stages } = await interrupt(async (paths) => {
    // Reconstruct a crash just after publishing the first root, then edit the second original.
    await rename(second, join(paths[1]!, 'next'));
    await rename(join(paths[1]!, 'previous'), second);
    await writeFile(join(second, 'slot'), 'late update');
  });
  await expect(saves.recoverRestore()).rejects.toThrow('changed');
  expect(await readFile(join(first, 'slot'), 'utf8')).toBe('from backup');
  expect(await readFile(join(second, 'slot'), 'utf8')).toBe('late update');
  expect(await readFile(join(stages[0]!, 'previous', 'slot'), 'utf8')).toBe('live before');
  await writeFile(join(second, 'slot'), 'live before');
  await saves.recoverRestore();
  for (const root of [first, second]) expect(await readFile(join(root, 'slot'), 'utf8')).toBe('live before');
});
