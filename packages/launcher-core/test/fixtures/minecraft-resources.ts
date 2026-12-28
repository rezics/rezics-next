import { preparedFixture } from './minecraft-installation.ts';
import { spyOn } from 'bun:test';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import type { Launcher } from '../../src/index.ts';
import { Minecraft } from '../../src/minecraft.ts';

export async function writeResourceZip(file: string, entries: Record<string, string>, linked?: string) {
  const zip = new ZipFile();
  for (const [path, content] of Object.entries(entries)) {
    zip.addBuffer(Buffer.from(content), path, { mode: path === linked ? 0o120777 : 0o100644 });
  }
  zip.end();
  await pipeline(zip.outputStream, createWriteStream(file));
  return file;
}

export async function duringPreparation(launcher: Launcher, id: string, check: () => Promise<void>) {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const prepare = spyOn(Minecraft.prototype, 'prepare').mockImplementation(async (selection, job) => {
    entered.resolve();
    await release.promise;
    job.signal.throwIfAborted();
    return preparedFixture(selection.version);
  });
  try {
    const job = await launcher.startMinecraftPreparation(id, 'install');
    await entered.promise;
    await check();
    await launcher.cancelMinecraftPreparation(id, job.id);
  } finally {
    release.resolve();
    try {
      await launcher.waitForPreparationWork();
    } finally {
      prepare.mockRestore();
    }
  }
}
