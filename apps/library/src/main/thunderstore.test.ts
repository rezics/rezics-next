import { createLauncher } from '@rezics/launcher-core';
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixtureDirectories } from '../../../../packages/launcher-core/test/fixtures/directories';
import { writeThunderstoreArchive } from '../../../../packages/launcher-core/test/fixtures/thunderstore';
import { thunderstoreDesktop } from './plugins/thunderstore';
import { TaskHub } from './task-hub';

const directories = fixtureDirectories('desktop-profiles-');
afterEach(directories.cleanup);

test('profile files and OS prompts stay bound to one renderer, game and review', async () => {
  const dataDir = await directories.create();
  const folder = await directories.create();
  const downloads = await directories.create();
  const executable = join(folder, 'Example.exe');
  await mkdir(join(folder, 'Example_Data'));
  await writeFile(executable, 'fixture', { mode: 0o700 });
  const loader = await writeThunderstoreArchive(downloads, 'Team-Loader-5.4.0', {
    'BepInEx/core/BepInEx.dll': 'core',
    'winhttp.dll': 'loader',
    'doorstop_config.ini': 'settings',
    'BepInEx/config/example.cfg': 'local option',
  });
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected network request.');
  };
  const core = createLauncher({
    dataDir,
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    openExternal: offline,
    launcherVersion: '0.1.0',
  });
  const { id } = await core.importInstance({ kind: 'local', name: 'Example', executable });
  const tasks = new TaskHub(dataDir);
  const picker = Promise.withResolvers<void>();
  const output = Promise.withResolvers<string>();
  const consent = Promise.withResolvers<boolean>();
  const desktop = thunderstoreDesktop(
    { core, tasks },
    async () => [loader.file],
    async () => {
      picker.resolve();
      return output.promise;
    },
    async () => consent.promise,
    offline,
    () => {},
  );
  const api = desktop.handlers;
  const key = { community: 'example', profile: 'weekend' };
  try {
    const [zip] = await api.chooseThunderstorePackages(id);
    expect(zip?.loaderRoots).toEqual(['.']);
    const draft = {
      ...key,
      roots: [loader.pin],
      exportConfig: [],
      packages: [{ ticket: zip!.ticket, namespace: 'Team', loaderRoot: '.' }],
    };
    await expect(api.previewThunderstoreProfile('other', draft)).rejects.toThrow('selection changed');
    const preview = await api.previewThunderstoreProfile(id, draft);
    expect(preview.packages[0]).not.toHaveProperty('file');
    const source = { kind: 'review', revision: preview.revision };
    const path = 'BepInEx/config/example.cfg';
    expect(await api.readThunderstoreConfig(id, source, path)).toBe('local option');
    await expect(api.readThunderstoreConfig(id, source, 'winhttp.dll')).rejects.toThrow('settings file');
    await api.discardThunderstoreDraft(id, preview.revision);
    await expect(api.readThunderstoreConfig(id, source, path)).rejects.toThrow('selection changed');
    await expect(api.saveThunderstoreProfile(id, preview.revision)).rejects.toThrow('selection changed');
    const resumed = await api.previewThunderstoreProfile(id, draft);
    await api.saveThunderstoreProfile(id, resumed.revision);
    await expect(api.readThunderstoreConfig(id, source, path)).rejects.toThrow('selection changed');
    await expect(api.previewThunderstoreProfile(id, draft)).rejects.toThrow('selection changed');

    const profile = await api.readThunderstoreProfile(id, key);
    const shared = { kind: 'saved', key, digest: profile.portable.sha256 };
    await expect(api.readThunderstoreConfig(id, shared, path)).rejects.toThrow('Missing shared config');
    const exporting = api.exportThunderstoreProfile(id, key, profile.portable.sha256);
    await picker.promise;
    desktop.abandonRendererRequests();
    output.resolve(join(downloads, 'share.r2z'));
    expect(await exporting).toBeFalse();
    expect(await readdir(downloads)).not.toContain('share.r2z');
    expect(await api.exportThunderstoreProfile(id, key, profile.portable.sha256)).toBeTrue();
    await expect(api.exportThunderstoreProfile(id, key, profile.portable.sha256)).rejects.toThrow('already exists');

    const review = () => api.previewThunderstorePlay(id, { ...key, roots: [] });
    const first = await review();
    const applying = api.selectThunderstoreProfile(id, first.revision);
    desktop.abandonRendererRequests();
    consent.resolve(true);
    await expect(applying).rejects.toThrow('selection changed');
    expect((await core.listInstances())[0]?.modProfile).toBeUndefined();
    const fresh = await review();
    expect((await api.selectThunderstoreProfile(id, fresh.revision))?.modProfile?.profile).toBe('weekend');
    await expect(api.selectThunderstoreProfile(id, fresh.revision)).rejects.toThrow('selection changed');
  } finally {
    desktop.abandonRendererRequests();
    await tasks.close();
  }
});
