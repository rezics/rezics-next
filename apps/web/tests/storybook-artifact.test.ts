import { expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  truncateSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { checkStorybookSite, stageStorybookSite } from '../scripts/storybook-publication.ts';
import {
  createStorybookArtifactStore,
  readStorybookArtifactIdentity,
  storybookArtifactIdentity,
  type StorybookBuildMode,
} from '../scripts/storybook-artifact.ts';

const root = resolve(import.meta.dir, '../..');

function temporaryStore(): { directory: string; store: ReturnType<typeof createStorybookArtifactStore> } {
  mkdirSync(join(root, '.temp'), { recursive: true });
  const directory = mkdtempSync(join(root, '.temp/storybook-artifact-test-'));
  return { directory, store: createStorybookArtifactStore(join(directory, 'artifacts')) };
}

function identity(source: string, mode: StorybookBuildMode = 'screenshot-test'): string {
  return storybookArtifactIdentity({
    mode,
    files: [
      { path: 'apps/web/src/stories/example.stories.tsx', contents: source },
      { path: 'apps/web/src/kernel/recorded/example.json', contents: '{"answer":1}' },
    ],
    configuration: { theme: 'static' },
  });
}

async function writeSite(site: string, mode: StorybookBuildMode = 'screenshot-test'): Promise<void> {
  await mkdir(site, { recursive: true });
  await writeFile(join(site, 'index.json'), '{"entries":{}}');
  await writeFile(join(site, 'iframe.html'), 'storybook');
  if (mode === 'full') {
    for (const id of ['ui', 'launcher']) {
      await mkdir(join(site, id), { recursive: true });
      await writeFile(join(site, id, 'index.json'), '{"entries":{}}');
    }
  }
}

test.each([
  'scripts/paraglide-filesystem.ts',
  'fixtures/literature/classics.json',
  'apps/launcher/src/renderer/installed-games.stories.tsx',
  'apps/web/scripts/storybook-publication.ts',
])('%s invalidates only the Storybook artifacts that use it', async (input) => {
  const { directory } = temporaryStore();
  try {
    for (const path of [
      'apps/web/scripts/screenshots.ts',
      'apps/web/scripts/storybook-artifact.ts',
      'apps/web/scripts/generate.ts',
      'apps/web/scripts/storybook-build.ts',
      'apps/web/scripts/storybook-build-cleanup.ts',
      'apps/web/scripts/storybook-build-output.ts',
      'apps/web/scripts/storybook-publication.ts',
      'scripts/paraglide-filesystem.ts',
      input,
    ]) {
      const file = join(directory, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, 'original');
    }
    const modes = ['full', 'screenshot-test'] as const;
    const initial = await Promise.all(modes.map((mode) => readStorybookArtifactIdentity(directory, mode, {})));
    await writeFile(join(directory, input), 'changed');
    const changed = await Promise.all(modes.map((mode) => readStorybookArtifactIdentity(directory, mode, {})));
    expect(changed[0]).not.toBe(initial[0]);
    if (input.startsWith('apps/launcher/') || input.endsWith('storybook-publication.ts'))
      expect(changed[1]).toBe(initial[1]);
    else expect(changed[1]).not.toBe(initial[1]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('same-key captures coalesce one build, reuse its bytes and retain the immutable result', async () => {
  const temporary = temporaryStore();
  let builds = 0;
  let start!: () => void;
  let finish!: () => void;
  const started = new Promise<void>((resolveStarted) => (start = resolveStarted));
  const gate = new Promise<void>((resolveBuild) => (finish = resolveBuild));
  try {
    const key = identity('export const Example = () => null;');
    const build = async (site: string) => {
      builds += 1;
      start();
      await gate;
      await writeSite(site);
      return { nestedBuilds: 1 };
    };
    const firstRequest = temporary.store.acquire(key, build, { mode: 'screenshot-test' });
    await started;
    const secondRequest = temporary.store.acquire(key, build, { mode: 'screenshot-test' });
    finish();
    const [first, second] = await Promise.all([firstRequest, secondRequest]);

    expect(builds).toBe(1);
    expect(first.identity).toBe(key);
    expect(second.identity).toBe(key);
    expect(first.site).toBe(second.site);
    expect([first.disposition, second.disposition].sort()).toEqual(['built', 'reused']);
    expect(first.bytes).toBeGreaterThan(0);
    await first.release();
    await second.release();

    const again = await temporary.store.acquire(key, build, { mode: 'screenshot-test' });
    expect(again.disposition).toBe('reused');
    expect(builds).toBe(1);
    await again.release();
    expect(await Bun.file(join(temporary.directory, 'artifacts', key, 'site', 'index.json')).exists()).toBe(true);
  } finally {
    rmSync(temporary.directory, { recursive: true, force: true });
  }
});

test('effective source, recorded response and build mode changes select a new artifact identity', async () => {
  const temporary = temporaryStore();
  let builds = 0;
  try {
    const firstKey = identity('export const Example = () => null;');
    const changedSource = identity('export const Example = () => <main />;');
    const changedMode = identity('export const Example = () => null;', 'full');
    expect(changedSource).not.toBe(firstKey);
    expect(changedMode).not.toBe(firstKey);

    for (const [key, mode] of [
      [firstKey, 'screenshot-test'],
      [changedSource, 'screenshot-test'],
      [changedMode, 'full'],
    ] as const) {
      const artifact = await temporary.store.acquire(
        key,
        async (site) => {
          builds += 1;
          await writeSite(site, mode);
          return { nestedBuilds: mode === 'full' ? 3 : 1 };
        },
        { mode },
      );
      await artifact.release();
    }
    expect(builds).toBe(3);
    expect(
      readdirSync(join(temporary.directory, 'artifacts')).filter((entry) => /^[a-f0-9]{64}$/.test(entry)),
    ).toHaveLength(2);
    const recordedChange = storybookArtifactIdentity({
      mode: 'screenshot-test',
      files: [
        { path: 'apps/web/src/stories/example.stories.tsx', contents: 'export const Example = () => null;' },
        { path: 'apps/web/src/kernel/recorded/example.json', contents: '{"answer":2}' },
      ],
      configuration: { theme: 'static' },
    });
    expect(recordedChange).not.toBe(firstKey);
  } finally {
    rmSync(temporary.directory, { recursive: true, force: true });
  }
});

test('a failed construction removes its reservation so the next request can recover', async () => {
  const temporary = temporaryStore();
  const key = identity('export const Example = () => null;');
  let builds = 0;
  try {
    await expect(
      temporary.store.acquire(
        key,
        async () => {
          builds += 1;
          throw new Error('interrupted build');
        },
        { mode: 'screenshot-test' },
      ),
    ).rejects.toThrow('interrupted build');

    const recovered = await temporary.store.acquire(
      key,
      async (site) => {
        builds += 1;
        await writeSite(site);
      },
      { mode: 'screenshot-test' },
    );
    expect(recovered.disposition).toBe('built');
    expect(builds).toBe(2);
    await recovered.release();
    expect((await Bun.file(join(temporary.directory, 'artifacts', key, 'artifact.json')).json()).identity).toBe(key);
  } finally {
    rmSync(temporary.directory, { recursive: true, force: true });
  }
});

test('publication keeps local debuggers private and rechecks oversized assets and broken shards on reuse', () => {
  const { directory } = temporaryStore();
  const source = join(directory, 'raw');
  const output = join(directory, 'public');
  try {
    for (const id of ['', 'ui', 'launcher']) {
      const root = join(source, id);
      mkdirSync(join(root, 'manifests'), { recursive: true });
      mkdirSync(join(root, 'services'), { recursive: true });
      writeFileSync(join(root, 'manifests/components.html'), 'diagnostics');
      const story = { id: 'sample--one', type: 'story', tags: ['manifest'] };
      writeFileSync(join(root, 'index.json'), JSON.stringify({ entries: { [story.id]: story } }));
      writeFileSync(join(root, 'manifests/docs.json'), JSON.stringify({ v: 1, docs: {} }));
      const ref = { $ref: '../services/sample.json#/components/sample' };
      writeFileSync(
        join(root, 'manifests/components.json'),
        JSON.stringify({ v: 1, components: { sample: { docgen: ref } } }),
      );
      const sample = { reactComponentMeta: { props: { label: {} } }, stories: { [story.id]: story } };
      writeFileSync(join(root, 'services/sample.json'), JSON.stringify({ components: { sample } }));
    }
    stageStorybookSite(source, output);
    for (const id of ['', 'ui', 'launcher']) {
      expect(existsSync(join(source, id, 'manifests/components.html'))).toBe(true);
      expect(existsSync(join(output, id, 'manifests/components.html'))).toBe(false);
    }
    const asset = join(output, 'ui/large.js');
    writeFileSync(asset, '');
    truncateSync(asset, 25 * 1024 * 1024);
    const warnings: string[] = [];
    checkStorybookSite(output, (message) => warnings.push(message));
    expect(warnings[0]).toContain('large.js');
    truncateSync(asset, 25 * 1024 * 1024 + 1);
    expect(() => checkStorybookSite(output)).toThrow('large.js');
    rmSync(asset);
    const shard = join(output, 'launcher/services/sample.json');
    const data = JSON.parse(readFileSync(shard, 'utf8'));
    data.components.sample.stories = { 'sample--other': {} };
    writeFileSync(shard, JSON.stringify(data));
    expect(() => checkStorybookSite(output)).toThrow('sample--one');
    writeFileSync(shard, JSON.stringify({ components: {} }));
    expect(() => checkStorybookSite(output)).toThrow('Unresolved Storybook reference');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
