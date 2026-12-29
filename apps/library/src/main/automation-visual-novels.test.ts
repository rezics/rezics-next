import type { Instance, VisualNovelSettings, VisualNovelSettingsPatch } from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { hostCli, hostScript, startCommand } from '../../scripts/host-fixture';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createLauncherHost } from './host';

test('an agent can revise 100 imported visual novels and repair a moved game with its backups', async () => {
  const temporary = resolve(import.meta.dir, '../../.temp');
  await mkdir(temporary, { recursive: true });
  const root = await mkdtemp(join(temporary, 'automation-vn-settings-'));
  const dataDir = join(root, 'profile');
  const request = join(root, 'Visual novel request.json');
  const changes: string[] = [];
  let host: Awaited<ReturnType<typeof createLauncherHost>> | undefined;

  const { cli } = hostCli(dataDir, { request, cwd: root });

  async function pipeJson(command: string, input: object) {
    const { code, stdout, stderr } = await startCommand(
      [process.execPath, hostScript, '--data-dir', dataDir, command, '-'],
      {
        cwd: root,
        stdin: Buffer.from('\ufeff' + JSON.stringify(input)),
      },
    ).done;
    expect(code, stderr).toBe(0);
    return JSON.parse(stdout);
  }

  try {
    host = await createLauncherHost({
      dataDir,
      catalogUrl: 'https://catalog.example.test',
      webUrl: 'https://rezics.example.test',
      launcherVersion: '0.1.0',
      openExternal: async () => {},
      automation: { onInstalledChanged: () => changes.push('installed') },
    });
    const imports = [];
    for (let index = 0; index < 100; index++) {
      const folder = `Games/Game ${index}`;
      await mkdir(join(root, folder, 'game'), { recursive: true });
      await writeFile(join(root, folder, 'game/options.rpy'), `define config.name = "Original ${index}"\n`);
      await writeFile(join(root, folder, 'story.exe'), 'fixture');
      imports.push({ executable: join(folder, 'story.exe') });
    }
    const old = join(root, 'Games/Game 0');
    await mkdir(join(old, 'saves'));
    await writeFile(join(old, 'saves', 'slot.save'), 'original progress');
    const first = { ...imports[0]!, saveDirectory: 'Games/Game 0/saves', installSource: { platform: 'steam' } };
    const inspected = await pipeJson('inspect-vn', imports);
    expect(inspected).toHaveLength(100);
    expect(inspected[0]).toMatchObject({ metadata: { engine: 'renpy', title: 'Original 0' } });
    expect(inspected.at(-1)).toMatchObject({ metadata: { engine: 'renpy', title: 'Original 99' } });
    const imported: { status: string; instance: Instance }[] = await cli('import-vn', [first, ...imports.slice(1)]);
    expect(imported.filter(({ status }) => status === 'imported')).toHaveLength(100);
    expect(imported[0]?.instance.installSource).toEqual(first.installSource);
    const instances = imported.map(({ instance }) => ({ instanceId: instance.id }));
    const backups = await cli('read-automatic-backups', [...instances, { instanceId: 'missing' }], 2);
    expect(backups.slice(0, 100)).toEqual(
      instances.map((instance, index) => ({ index, ...instance, status: 'ready', backup: { state: 'idle' } })),
    );
    expect(backups.at(-1)).toMatchObject({ index: 100, instanceId: 'missing', status: 'error' });
    const original = instances[0]!;
    const subjectId = '018943aa-abcd-4abc-9abc-0123456789ab';
    expect(await pipeJson('link-vn', [{ ...original, expectedSubjectId: null, subjectId }])).toMatchObject([
      { status: 'changed' },
    ]);
    const snapshot = await cli('create-backup', { ...original, label: 'Before the move' });
    const read: { status: string; settings: VisualNovelSettings }[] = await cli(
      'read-vn-settings',
      [...instances, { instanceId: 'missing' }],
      2,
    );
    expect(read.filter(({ status }) => status === 'ready')).toHaveLength(100);
    expect(read.at(-1)).toMatchObject({ status: 'error', instanceId: 'missing' });
    expect(read[0]?.settings).toMatchObject({ metadata: { engine: 'renpy', title: 'Original 0' }, subjectId });
    const moved = join(root, 'Moved release');
    await rename(old, moved);
    await host.core.updateVisualNovelSettings(instances[1]!.instanceId, { name: 'Changed on desktop' });
    const edits: { instanceId: string; revision: string; patch: VisualNovelSettingsPatch }[] = instances.map(
      ({ instanceId }, index) => ({
        instanceId,
        revision: read[index]!.settings.revision,
        patch: { name: `Organized ${index}` },
      }),
    );
    edits[0] = {
      ...edits[0]!,
      patch: {
        ...edits[0]!.patch,
        executable: 'Moved release/story.exe',
        workingDirectory: null,
        saveDirectory: 'Moved release/saves',
      },
    };
    const invalid = { ...edits[2]!, patch: { subjectId: null } };
    const changed = await cli('edit-vn', [edits[0], edits[1], invalid, ...edits.slice(3)], 2);
    expect(changed.filter(({ status }: { status: string }) => status === 'changed')).toHaveLength(98);
    expect(changed[1]).toMatchObject({ status: 'conflict', instance: { name: 'Changed on desktop' } });
    expect(changed[2]).toMatchObject({ status: 'error', message: 'Use link-vn to change REZICS associations.' });
    expect(changed[0]).toMatchObject({ status: 'changed', instance: { id: original.instanceId, subjectId } });

    const retries = [{ ...edits[1]!, revision: changed[1].revision }, edits[2]!];
    expect(await cli('edit-vn', retries)).toMatchObject([{ status: 'changed' }, { status: 'changed' }]);
    expect(await cli('edit-vn', [edits[0], ...retries])).toMatchObject([
      { status: 'unchanged' },
      { status: 'unchanged' },
      { status: 'unchanged' },
    ]);
    expect(changes).toEqual(['installed', 'installed', 'installed', 'installed']);
    const updated = await cli('read-vn-settings', [original]);
    expect(updated).toMatchObject([
      {
        status: 'ready',
        settings: {
          name: 'Organized 0',
          executable: join(moved, 'story.exe'),
          saveDirectory: join(moved, 'saves'),
          subjectId,
        },
      },
    ]);
    expect(await cli('list-backups', original.instanceId)).toEqual([snapshot]);
    const sources = await host.automate({ command: 'check-installations', argument: { subjectId, platform: 'epic' } });
    expect(sources.value).toMatchObject({ installations: [{ ...original, source: 'steam', matches: false }] });
    const setups = await host.automate({ command: 'backup-setups', argument: original.instanceId });
    expect(setups.value).toMatchObject({ snapshots: [{ id: snapshot.id, saved: null, comparison: 'unknown' }] });
    const route = { ...original, snapshotId: snapshot.id, guide: 'B7', slot: '03' };
    await expect(host.automate({ command: 'draft-route-note', argument: route })).rejects.toThrow('private notes');
    const journal = await host.automate({
      command: 'draft-route-note',
      argument: { ...route, includePrivateNotes: true },
    });
    expect(journal.value).toMatchObject({
      draft: { notes: JSON.stringify({ guide: 'B7', slot: '03', snapshotId: snapshot.id, setup: null }) },
    });
    expect((await host.core.visualNovelJournal.read(original.instanceId)).notes).toBe('');
    const slot = join(moved, 'saves', 'slot.save');
    await writeFile(slot, 'new local progress');
    const restore = { ...original, snapshotId: snapshot.id };
    const preview = await cli('preview-restore', restore);
    expect(preview.targets).toMatchObject([{ path: join(moved, 'saves') }]);
    await cli('restore-backup', { ...restore, review: preview.review });
    expect(await readFile(slot, 'utf8')).toBe('original progress');
    const backupHistory = await cli('list-backups', original.instanceId);

    const requestRows = [...instances, { instanceId: 'missing' }];
    const archived = await cli('archive-local-games', requestRows, 2);
    expect(archived.filter(({ status }: { status: string }) => status === 'archived')).toHaveLength(100);
    expect(archived.at(-1)).toMatchObject({ status: 'error', instanceId: 'missing' });
    expect(await cli('archive-local-games', [original])).toMatchObject([{ status: 'unchanged' }]);
    expect(await cli('list-installed')).toEqual([]);
    expect(await cli('list-archived-local-games')).toHaveLength(100);
    expect(await cli('list-archived-minecraft')).toEqual([]);

    const archivedInput = { executable: 'Moved release/story.exe' };
    const scan = await cli('discover-vn', moved);
    expect(scan.installations[0]?.candidates[0]).toMatchObject({
      archived: true,
      instance: { id: original.instanceId, subjectId },
    });
    expect(await cli('import-vn', [archivedInput])).toMatchObject([
      { status: 'archived', instance: { id: original.instanceId, subjectId } },
    ]);
    await expect(
      host.core.importInstance({
        kind: 'visual-novel',
        name: 'Manual import',
        executable: join(moved, 'story.exe'),
      }),
    ).rejects.toThrow('This installation is archived.');
    expect(await readFile(slot, 'utf8')).toBe('original progress');
    expect(await readFile(join(moved, 'story.exe'), 'utf8')).toBe('fixture');
    const restored = await cli('restore-archived-local-games', requestRows, 2);
    expect(restored.filter(({ status }: { status: string }) => status === 'restored')).toHaveLength(100);
    expect(await cli('restore-archived-local-games', [original])).toMatchObject([{ status: 'unchanged' }]);
    expect(await cli('list-archived-local-games')).toEqual([]);
    expect(await cli('list-installed')).toHaveLength(100);
    expect(await cli('list-backups', original.instanceId)).toEqual(backupHistory);
    expect(await cli('import-vn', [archivedInput])).toMatchObject([
      { status: 'existing', instance: { id: original.instanceId, subjectId } },
    ]);
  } finally {
    await host?.close();
    await rm(root, { recursive: true, force: true });
  }
}, 25_000);
