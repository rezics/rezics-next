import { afterEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ManualModAcquisition, type ManualModRequirement } from '../src/manual-mod-acquisition.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('manual-mods-');
afterEach(directories.cleanup);

test('Hash-only acquisition checks the retained copy after restart and requires fresh bytes to repair damage', async () => {
  const root = await directories.create();
  const file = join(root, 'download.jar');
  const item: ManualModRequirement = {
    id: 'example:version-1',
    algorithm: 'sha512',
    digest: createHash('sha512').update('exact').digest('hex'),
  };
  const queue = new ManualModAcquisition(root);
  const { job } = await queue.begin([item]);
  await writeFile(file, 'other');
  await expect(queue.provide(job, item.id, file)).rejects.toThrow('digest');
  expect((await queue.status(job)).items[0].status).toBe('missing');
  await expect(queue.reviewExport(job, item.id, file)).rejects.toThrow('Complete');
  await writeFile(file, 'exact');
  await writeFile(file + '.part', 'exact');
  await expect(queue.provide(job, item.id, file + '.part')).rejects.toThrow('completed');
  await queue.provide(job, item.id, file);
  const stored = (await queue.files(job)).get(item.id)!;
  await writeFile(stored, 'other');
  const resumed = new ManualModAcquisition(root);
  expect((await resumed.begin([item])).items[0].status).toBe('changed');
  await expect(resumed.files(job)).rejects.toThrow('missing or changed');
  await resumed.provide(job, item.id, file);
  expect(await readFile(stored, 'utf8')).toBe('exact');
  const output = join(await directories.create(), 'verified.jar');
  const preview = await resumed.reviewExport(job, item.id, output);
  await expect(resumed.export(job, item.id, output + '.other', preview.revision)).rejects.toThrow('again');
  await resumed.export(job, item.id, output, preview.revision);
  await expect(resumed.export(job, item.id, output, preview.revision)).rejects.toThrow('already exists');
  await resumed.cancel(job);
  expect(await readFile(output, 'utf8')).toBe('exact');
  expect(await readFile(file, 'utf8')).toBe('exact');
  expect(await resumed.list()).toEqual([]);
});

test('An altered acquisition request cannot redirect a later file submission', async () => {
  const root = await directories.create();
  const queue = new ManualModAcquisition(root);
  const item: ManualModRequirement = { id: 'mod', algorithm: 'sha256', digest: '1'.repeat(64) };
  await expect(queue.begin([{ ...item, page: 'https://example.org/files?token=private' }])).rejects.toThrow();
  const { job } = await queue.begin([item]);
  await writeFile(
    join(root, 'manual-mods', job, 'requirements.json'),
    JSON.stringify([{ ...item, digest: '0'.repeat(64) }]),
  );
  await expect(new ManualModAcquisition(root).status(job)).rejects.toThrow('request changed');
});
