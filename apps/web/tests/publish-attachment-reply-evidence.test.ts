import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { NativeLifecycleTimeoutError, NativeTestLifecycle } from './native/lifecycle.ts';
import { withBoardWalkEvidence } from './native/publish-attachment-reply-evidence.ts';

const temp = resolve(import.meta.dir, '../../../.temp');

async function withEvidenceDirectory(check: (directory: string) => Promise<void>) {
  await mkdir(temp, { recursive: true });
  const directory = await mkdtemp(join(temp, 'board-evidence-'));
  try {
    await check(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('Board failure evidence records progress and keeps the original error even when writing fails', async () => {
  await withEvidenceDirectory(async (directory) => {
    const original = new TypeError('details deliberately excluded from evidence');
    const fail = async () => {
      throw original;
    };
    const signal = new AbortController().signal;
    const path = join(directory, 'walk.json');
    await expect(withBoardWalkEvidence(path, 'setup', [], signal, fail)).rejects.toBe(original);
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
      outcome: 'failed',
      phase: 'setup',
      sequence: [],
      error: 'TypeError',
    });
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readdir(directory)).toEqual(['walk.json']);
    const blocked = join(directory, 'blocked');
    await writeFile(blocked, '');
    await expect(withBoardWalkEvidence(join(blocked, 'walk.json'), 'setup', [], signal, fail)).rejects.toBe(original);
  });
});

test('Board deadline evidence records the authoritative timeout before a later operation failure', async () => {
  await withEvidenceDirectory(async (directory) => {
    const lifecycle = new NativeTestLifecycle('Board evidence', undefined, { cleanupGraceMs: 0, forceGraceMs: 0 });
    const path = join(directory, 'walk.json');
    const sequence = ['reply-native-status:201', 'reply-readback:503'];
    const run = lifecycle.run('journey', 100, (signal) =>
      withBoardWalkEvidence(
        path,
        'journey',
        sequence,
        signal,
        () =>
          new Promise<void>((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('later transport error')), { once: true });
          }),
      ),
    );
    await expect(run).rejects.toBeInstanceOf(NativeLifecycleTimeoutError);
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
      outcome: 'failed',
      phase: 'journey',
      sequence,
      error: 'NativeLifecycleTimeoutError',
    });
  });
});
