import { expect, test } from 'bun:test';
import { chmodSync, linkSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openAgentActivityStore, openContinuityStore, openPersonalSessionStore, openReaderStore } from './reader-store.ts';

function fixture(run: (path: string) => void) {
  const scratch = join(import.meta.dir, '../../.temp');
  mkdirSync(scratch, { recursive: true });
  const folder = mkdtempSync(join(scratch, 'reader-store-'));
  try {
    run(join(folder, 'checkpoint'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('a second host cannot replace a newer retry and a different checkpoint remains independent', () => {
  fixture((path) => {
    const a = openReaderStore(path);
    const b = openReaderStore(path);
    const other = openReaderStore(path + '.other');
    try {
      expect(statSync(path).mode & 0o777).toBe(0o600);
      const seen = b.load();
      expect(seen).toEqual({ version: 0, value: null });
      expect(a.save(0, { pending: 'book A' })).toBe(true);
      expect(b.save(seen.version, { pending: 'book B' })).toBe(false);
      expect(b.load()).toEqual({ version: 1, value: { pending: 'book A' } });
      expect(other.save(0, { pending: 'book C' })).toBe(true);
      expect(b.save(1, null)).toBe(true);
      expect(a.save(1, { pending: 'book A' })).toBe(false);
    } finally {
      a.close();
      b.close();
      other.close();
    }
    const reopened = openReaderStore(path);
    try {
      expect(reopened.load()).toEqual({ version: 2, value: null });
      const limit = 'é'.repeat(8191); // 16 KiB including the two JSON quotes.
      expect(reopened.save(2, limit)).toBe(true);
      expect(() => reopened.save(3, limit + 'a')).toThrow('Reader checkpoint unavailable.');
      expect(reopened.load()).toEqual({ version: 3, value: limit });
    } finally {
      reopened.close();
    }
  });
});

test('an unsafe directory, link or journal cannot redirect a private checkpoint', () => {
  fixture((path) => {
    const reject = (file: string) => expect(() => openReaderStore(file)).toThrow(/^Reader checkpoint unavailable\.$/u);
    const target = path + '.target';
    writeFileSync(target, '', { mode: 0o600 });
    symlinkSync(target, path);
    reject(path);
    linkSync(target, path + '.alias');
    reject(path + '.alias');
    symlinkSync(target, path + '.new-journal');
    reject(path + '.new');
    mkdirSync(path + '.shared');
    chmodSync(path + '.shared', 0o755);
    reject(join(path + '.shared', 'state'));
    expect(statSync(target).size).toBe(0);
  });
});

test('a review cannot adopt a paired session and a failed receipt append cannot move its position', () => {
  fixture((path) => {
    const session = openPersonalSessionStore(path);
    const task = openContinuityStore(path + '.review');
    try {
      expect(session.save(0, { generation: 1 })).toBe(true);
      expect(() => openReaderStore(path)).toThrow();
      expect(() => openContinuityStore(path)).toThrow();
      expect(() => openAgentActivityStore(path)).toThrow();
      expect(() => openPersonalSessionStore(path + '.review')).toThrow();
      expect(task.commit(0, 'first', () => true, { page: 1, outcomes: [1] })).toBe(true);
      expect(() => task.commit(1, 'second', () => true, { page: 1, outcomes: [2] })).toThrow();
      expect(task.commit(0, 'stale', () => true)).toBe(false);
      expect(() => task.commit(1, 'nested', () => task.load().version === 2)).toThrow();
      expect(task.load()).toEqual({ version: 1, value: 'first' });
      expect(task.page(1)).toEqual([1]);
      expect(session.load()).toEqual({ version: 1, value: { generation: 1 } });
    } finally {
      session.close();
      task.close();
    }
  });
});
