import { expect, test } from 'bun:test';
import { newLibraryId, type LibraryResource } from '@rezics/library-contract';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createLibraryDesktopApi } from '../shared/resource-api';
import type { InstalledResources } from './resource-choices';
import { createResourceLibrary, type OpenDestination, type ResourcePorts } from './resource-library';
import { resourceRpc } from './resource-rpc';

const installed: InstalledResources = {
  async listInstances() {
    return [];
  },
  async listMinecraftWorlds() {
    return [];
  },
  async installationIdentity() {
    return false;
  },
  creativeTools: {
    async list() {
      return [];
    },
  },
  catalogueSubjectUrl: (id) => 'https://example.test/subjects/' + id,
};

test('a path from the renderer needs a current picker grant and a plan from that window', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  await mkdir(temp, { recursive: true });
  const root = await mkdtemp(join(temp, 'library-pick-'));
  const folder = join(root, 'project');
  const resources = createResourceLibrary(join(root, 'profile'), installed);
  const window = () =>
    createLibraryDesktopApi(
      resourceRpc(resources, async () => folder),
      null,
    );
  try {
    await mkdir(folder);
    const api = window();
    const id = newLibraryId();
    const targetId = newLibraryId();
    const ref = { scope: 'local', resourceId: id, targetId, revision: 1 } as const;
    await api.save({
      scope: 'local',
      id,
      expectedRevision: 0,
      commandId: newLibraryId(),
      draft: { kind: 'project', name: 'Editor', targets: [{ id: targetId, kind: 'folder', name: 'UI' }] },
    });
    const edit = { action: 'bind', ref, location: { kind: 'folder', path: folder } } as const;
    await expect(api.match(ref, edit.location)).rejects.toThrow('Choose that file or folder');
    await expect(api.plan([edit])).rejects.toThrow('Choose that file or folder');
    expect(await api.pick('folder')).toEqual(edit.location);
    expect(await api.match(ref, edit.location)).toEqual({ state: 'new' });
    await rename(folder, folder + '-previous');
    await mkdir(folder);
    await expect(api.match(ref, edit.location)).rejects.toThrow('Choose that file or folder');
    await expect(api.plan([edit])).rejects.toThrow('Choose that file or folder');
    await api.pick('folder');
    const { planId } = await api.plan([edit]);
    await expect(window().apply(planId)).rejects.toThrow('Review the proposed');
    resources.reset();
    await expect(api.apply(planId)).rejects.toThrow('Review the proposed');
    expect(await api.resolve({ ref })).toEqual({ status: 'unbound' });
  } finally {
    resources.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('source review works without a local checkout and stops on a changed revision or lost authority', async () => {
  const controller = new AbortController();
  const accountId = newLibraryId();
  const id = newLibraryId();
  const targetId = newLibraryId();
  const url = 'https://example.test/studio/source';
  const subjectId = newLibraryId();
  const ref = { scope: 'organization:' + newLibraryId(), resourceId: id, targetId } as const;
  const item: LibraryResource = {
    id,
    subjectId,
    name: 'Studio',
    revision: 1,
    kind: 'repository',
    targets: [{ id: targetId, kind: 'repository', name: 'Source', url }],
  };
  let permitted = true;
  let review = () => {};
  const opened: OpenDestination[] = [];
  const ports: ResourcePorts = {
    currentAccount: () => (controller.signal.aborted ? undefined : { accountId, signal: controller.signal }),
    cloud: () => ({
      async find() {
        return { items: [], next: null };
      },
      async teams() {
        return { items: [], next: null };
      },
      async get() {
        if (!permitted) throw new Error('Access ended');
        return { ...item };
      },
      async save() {
        throw new Error('No write expected');
      },
    }),
    async review() {
      review();
      return true;
    },
    async dispatch(value) {
      opened.push(value);
    },
  };
  const temp = resolve(import.meta.dir, '../../.temp');
  await mkdir(temp, { recursive: true });
  const profile = await mkdtemp(join(temp, 'library-source-'));
  const resources = createResourceLibrary(profile, installed, ports);
  const api = createLibraryDesktopApi(
    resourceRpc(resources, async () => null),
    accountId,
  );
  try {
    expect((await api.page(ref, 'repository')).status).toBe('opened');
    expect((await api.page(ref, 'catalogue')).status).toBe('opened');
    review = () => {
      item.revision++;
    };
    expect((await api.page(ref, 'repository')).status).toBe('changed');
    review = () => {
      permitted = false;
    };
    expect((await api.page(ref, 'catalogue')).status).toBe('unavailable');
    permitted = true;
    review = () => {
      controller.abort();
    };
    await expect(api.page(ref, 'repository')).rejects.toThrow('session changed');
    expect(opened).toEqual([
      { kind: 'url', url },
      { kind: 'url', url: installed.catalogueSubjectUrl(subjectId) },
    ]);
  } finally {
    resources.close();
    await rm(profile, { recursive: true, force: true });
  }
});
