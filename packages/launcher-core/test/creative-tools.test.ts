import { afterEach, expect, test } from 'bun:test';
import { copyFile, chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CreativeTools } from '../src/creative-tools.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('creative-tools-');
afterEach(directories.cleanup);

test.skipIf(process.platform !== 'linux')(
  'rechecks the reviewed file on save and after reopening a shortcut',
  async () => {
    const folder = await directories.create();
    const profile = join(folder, 'data');
    const file = join(folder, 'ComfyUI');
    const host = new CreativeTools(profile);
    await writeFile(file, '#!/bin/sh', { mode: 0o700 });
    await expect(host.review(file)).rejects.toThrow('desktop executable');
    await copyFile('/usr/bin/true', file);
    await chmod(file, 0o700);
    const first = await host.review(file);
    await copyFile('/usr/bin/false', file);
    await expect(host.save(first.ticket, first.name)).rejects.toThrow('selection changed');
    const second = await host.review(file);
    const item = await host.save(second.ticket, second.name);
    await expect(host.save(second.ticket, second.name)).rejects.toThrow('Choose');
    await copyFile('/usr/bin/true', file);
    const reopened = new CreativeTools(profile);
    expect((await reopened.start(item.revision)).last?.outcome).toBe('changed');
    const replacement = await reopened.review(file);
    const updated = await reopened.save(replacement.ticket, item.name, item.revision);
    expect(updated.id).toBe(item.id);
    await expect(reopened.start(item.revision)).rejects.toThrow('shortcut changed');
  },
);
