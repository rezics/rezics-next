import { parseOverlayOutput } from '@rezics/launcher-contract';
import { afterEach, expect, mock, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLauncher } from '../src/index.ts';

const subjectId = '018943aa-abcd-4abc-9abc-0123456789ab';
const reader = 'https://rezics.com/ja/atlases/02345678-abcd-4abc-9abc-0123456789ab';
const pinned = reader + '?revision=7&sheet=castle&at=-1&branch=Night+%26+day&marker=Gate%2F1&layers=%5B%22roads%22%5D';
const roots: string[] = [];

async function fixture(handoff = false) {
  const temp = fileURLToPath(new URL('../../../.temp/', import.meta.url));
  await mkdir(temp, { recursive: true });
  const folder = await mkdtemp(join(temp, 'launcher-atlas-'));
  roots.push(folder);
  const dataDir = join(folder, 'profile');
  const observer = join(folder, 'observer');
  if (handoff)
    await writeFile(
      observer,
      '#!/bin/sh\ncat >/dev/null\necho started\nwhile [ ! -f "$0.release" ]; do sleep 0.02; done\necho drained 0\n',
      { mode: 0o700 },
    );
  const opened: string[] = [];
  const network = mock(async () => {
    throw new Error('Unexpected online read');
  });
  const create = () =>
    createLauncher({
      dataDir,
      ...(handoff && { gameObserver: observer }),
      webUrl: 'https://rezics.com',
      catalogUrl: 'https://api.rezics.com',
      locale: 'zh-TW',
      launcherVersion: '0.1.0',
      fetch: network as unknown as typeof fetch,
      async openExternal(url) {
        opened.push(url);
      },
    });
  const launcher = create();
  async function install(name: string) {
    const executable = join(folder, name);
    await writeFile(executable, '#!/bin/sh\nexec sleep 20\n', { mode: 0o700 });
    return launcher.importInstance({ name, executable, kind: 'visual-novel', subjectId });
  }
  return { launcher, create, install, opened, network, dataDir, observer };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

test.skipIf(process.platform === 'win32')(
  'a tracked session gets the same Atlas while the game job is active',
  async () => {
    const { launcher, install, observer, opened } = await fixture(true);
    const { id } = await install('tracked');
    const saved = await launcher.setGameAtlas(id, null, pinned);
    const session = await launcher.launch(id, 'handoff');
    try {
      expect(session.lifetime).toBe('job');
      const selection = session.destinations.find((item) => item.id === 'atlas')!.selection;
      await launcher.openDestination(session.sessionId, 'atlas', selection);
      await launcher.setGameAtlas(id, saved.version, null);
      await expect(launcher.openDestination(session.sessionId, 'atlas', selection)).rejects.toThrow(
        'no longer available',
      );
    } finally {
      await writeFile(observer + '.release', '');
      await launcher.waitForGameWork();
    }
    expect(opened).toEqual([pinned]);
    expect(await launcher.currentSession()).toBeNull();
  },
);

test('one installation keeps its exact view across restart, Subject unlink and archiving', async () => {
  const { launcher, create, install, opened, network } = await fixture();
  const { id } = await install('first');
  const second = await install('second');
  const saved = await launcher.setGameAtlas(id, null, pinned);
  expect(saved.link).toEqual({
    href: pinned,
    revision: 7,
    sheet: 'castle',
    at: -1,
    branch: 'Night & day',
    marker: 'Gate/1',
    layers: ['roads'],
  });
  expect(await launcher.readGameAtlas(second.id)).toEqual({ link: null, version: null });
  expect(opened).toEqual([]);
  await launcher.discoverGameAtlases(id, subjectId);
  await launcher.setVisualNovelAssociation(id, { expectedSubjectId: subjectId, subjectId: null });
  await expect(launcher.discoverGameAtlases(id, subjectId)).rejects.toThrow('Subject changed');
  await launcher.setLocalGameArchived(id, true);
  await expect(launcher.openGameAtlas(id, saved.version!)).rejects.toThrow();
  await launcher.setLocalGameArchived(id, false);
  const restarted = create();
  expect(await restarted.readGameAtlas(id)).toEqual(saved);
  await restarted.openGameAtlas(id, saved.version!);
  await restarted.discoverGameAtlases(id, null);
  expect(opened).toEqual([
    'https://rezics.com/zh-Hant/atlases?subjectId=' + subjectId,
    pinned,
    'https://rezics.com/zh-Hant/atlases',
  ]);
  expect(network).not.toHaveBeenCalled();
});

test('strict reader links reject redirects, account data, ambiguous parameters and unpinned views', async () => {
  const { launcher, install, opened } = await fixture();
  const { id } = await install('copy');
  for (const invalid of [
    reader,
    reader + '?revision=0',
    reader + '?revision=2147483648',
    reader + '/edit?revision=7',
    reader + '?revision=1&marker=x',
    reader + '?revision=1&sheet=bad%2Fkey',
    reader + '?revision=1&sheet=x&layers=["a","a"]',
    pinned + '&revision=2',
    pinned + '&token=x',
    pinned + '#secret',
    pinned.replace('rezics.com', 'x@rezics.com'),
    pinned.replace('rezics.com', 'rezics.com.invalid'),
    pinned.replace('https:', 'file:'),
    pinned.replace('https:', 'http:'),
    pinned.replace('at=-1', 'at=1000000001'),
  ])
    await expect(launcher.setGameAtlas(id, null, invalid)).rejects.toThrow('exact revision');
  expect(await launcher.readGameAtlas(id)).toEqual({ link: null, version: null });
  expect(opened).toEqual([]);
});

test.skipIf(process.platform === 'win32')(
  'a queued Atlas command cannot follow a replacement marker at the same revision',
  async () => {
    const { launcher, install, opened, dataDir } = await fixture();
    const { id } = await install('live');
    const saved = await launcher.setGameAtlas(id, null, pinned);
    const session = await launcher.launch(id);
    const selection = session.destinations.find((d) => d.id === 'atlas')!.selection;
    const command = {
      v: 1,
      type: 'open-destination',
      sessionId: session.sessionId,
      destination: 'atlas',
      selection,
    } as const;
    const current = async () => (await launcher.currentSession())!.destinations.find((d) => d.id === 'atlas')!;
    const otherGate = pinned.replace('Gate%2F1', 'Gate%2F2');
    try {
      expect(JSON.stringify(session)).not.toContain('castle');
      expect(JSON.stringify(session)).not.toContain(saved.version!);
      expect(parseOverlayOutput(JSON.stringify({ ...command, href: 'https://example.invalid/' }))).toEqual(command);
      await launcher.openDestination(session.sessionId, 'atlas', selection);
      const moved = await launcher.setGameAtlas(id, saved.version, otherGate);
      const changed = await current();
      expect(changed.label).toBe('Open Atlas · r7');
      await expect(launcher.openDestination(session.sessionId, 'atlas', selection)).rejects.toThrow(
        'no longer available',
      );
      await expect(launcher.openDestination(session.sessionId, 'atlas')).rejects.toThrow('no longer available');
      await launcher.setGameAtlas(id, moved.version, otherGate);
      await launcher.openDestination(session.sessionId, 'atlas', changed.selection);
      const next = await launcher.setGameAtlas(id, moved.version, reader + '?revision=9');
      await expect(launcher.openGameAtlas(id, saved.version!)).rejects.toThrow('changed');
      await expect(launcher.setGameAtlas(id, saved.version, null)).rejects.toThrow('changed');
      const latest = await current();
      await launcher.openDestination(session.sessionId, 'atlas', latest.selection);
      await launcher.setGameAtlas(id, next.version, null);
      await expect(launcher.openDestination(session.sessionId, 'atlas', latest.selection)).rejects.toThrow(
        'no longer available',
      );
      await launcher.setGameAtlas(id, null, pinned);
      const restored = await current();
      await expect(launcher.openDestination(session.sessionId, 'atlas', selection)).rejects.toThrow(
        'no longer available',
      );
      await writeFile(
        join(dataDir, 'instances', id, 'atlas.json'),
        JSON.stringify({ instanceId: 'another', href: pinned }),
      );
      await expect(launcher.openDestination(session.sessionId, 'atlas', restored.selection)).rejects.toThrow('changed');
      const broken = await launcher.readGameAtlas(id);
      expect(broken.link).toBeNull();
      await launcher.setGameAtlas(id, broken.version, pinned);
    } finally {
      await launcher.stopGame(session.sessionId);
      await launcher.waitForGameWork();
    }
    await expect(launcher.openDestination(session.sessionId, 'atlas', selection)).rejects.toThrow(
      'no longer available',
    );
    expect(opened).toEqual([pinned, otherGate, reader + '?revision=9']);
  },
);
