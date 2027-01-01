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
import { childCatalogues } from '../.storybook/catalogues.ts';
import { publishStorybookMetadata } from '../scripts/storybook-metadata.ts';
import { checkStorybookSite, stageStorybookSite } from '../scripts/storybook-publication.ts';
import {
  createStorybookArtifactStore,
  readStorybookArtifactIdentity,
  storybookArtifactIdentity,
  type StorybookBuildMode,
} from '../scripts/storybook-artifact.ts';

const root = resolve(import.meta.dir, '../..');
const catalogues = ['', ...childCatalogues.map(({ id }) => id)];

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
    for (const { id } of childCatalogues) {
      await mkdir(join(site, id), { recursive: true });
      await writeFile(join(site, id, 'index.json'), '{"entries":{}}');
    }
  }
}

test.each([
  'patches/storybook.patch',
  'scripts/paraglide-filesystem.ts',
  'fixtures/literature/classics.json',
  'fixtures/storybook/images.ts',
  'apps/library/src/renderer/library/shelf/installed-games.stories.tsx',
  'apps/vault/src/stories/sync.stories.tsx',
  'apps/vault/.storybook/main.ts',
  'apps/auth/.storybook/main.ts',
  'apps/auth/src/stories/account/account-site/account-home.stories.tsx',
  'apps/auth/messages/en.json',
  'apps/browser-extension/.storybook/main.ts',
  'apps/browser/src/workspace/Workspace.tsx',
  'apps/browser-scripts/src/scripts-manager.tsx',
  'apps/browser-scripts/examples/quotation.user.js',
  'scripts/development-sites.ts',
  'scripts/storybook/toolbar.ts',
  'docs/journeys/reading.md',
  'apps/web/scripts/browser-chunks.ts',
  'apps/web/scripts/storybook-publication.ts',
  'apps/web/scripts/storybook-metadata.ts',
])('%s invalidates only the Storybook artifacts that use it', async (input) => {
  const { directory } = temporaryStore();
  try {
    for (const path of [
      'apps/web/scripts/screenshots.ts',
      'apps/web/scripts/browser-chunks.ts',
      'apps/web/scripts/message-imports.ts',
      'apps/web/scripts/paraglide-vite.ts',
      'apps/web/scripts/storybook-artifact.ts',
      'apps/web/scripts/generate.ts',
      'apps/web/scripts/storybook-build.ts',
      'apps/web/scripts/storybook-build-cleanup.ts',
      'apps/web/scripts/storybook-build-output.ts',
      'apps/web/scripts/storybook-publication.ts',
      'apps/web/scripts/storybook-metadata.ts',
      'scripts/paraglide-filesystem.ts',
      input,
    ]) {
      const file = join(directory, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, 'original');
    }
    if (input === 'patches/storybook.patch') {
      await writeFile(join(directory, 'package.json'), JSON.stringify({ patchedDependencies: { 'storybook@1': input } }));
    }
    const owner = join(directory, 'docs/owner.md');
    const topic = join(directory, 'docs/journeys/reading.md');
    await mkdir(dirname(topic), { recursive: true });
    await writeFile(
      join(directory, 'docs/journeys/README.md'),
      '## Choose a topic\n\n- [Reading](reading.md) Find books.',
    );
    await writeFile(owner, '# Find a book');
    const task = `# Reading

<a id="try-read"></a>

## Read

<!-- terms: books -->

**Guest** · Choose a book.

1. [Read](https://storybook.rezics.dev/?path=/story/sample--one)

Check the title.

[Guide](../owner.md) · [Evidence](../owner.md)`;
    await writeFile(topic, task);
    const modes = ['full', 'screenshot-test'] as const;
    const initial = await Promise.all(modes.map((mode) => readStorybookArtifactIdentity(directory, mode, {})));
    if (input === 'docs/journeys/reading.md') {
      await writeFile(owner, '# Look up a book');
      await writeFile(topic, task.replace('terms: books', 'terms: books | reading'));
      expect(await readStorybookArtifactIdentity(directory, 'full', {})).toBe(initial[0]);
      await writeFile(topic, task.replace('## Read', '## Read a book'));
    } else await writeFile(join(directory, input), 'changed');
    const changed = await Promise.all(modes.map((mode) => readStorybookArtifactIdentity(directory, mode, {})));
    expect(changed[0]).not.toBe(initial[0]);
    if (
      input.startsWith('docs/') ||
      input.startsWith('apps/library/') ||
      input.startsWith('apps/vault/') ||
      input.startsWith('apps/auth/') ||
      input.startsWith('apps/browser-') ||
      input.startsWith('apps/browser/') ||
      input.endsWith('storybook-publication.ts') ||
      input.endsWith('storybook-metadata.ts')
    )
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

function writeCatalogue(root: string, owners = ['sample']) {
  const write = (path: string, data: unknown) => writeFileSync(join(root, path), JSON.stringify(data));
  for (const path of ['manifests', 'services/core/docgen', 'services/core/story-docs'])
    mkdirSync(join(root, path), { recursive: true });
  writeFileSync(join(root, 'manifests/components.html'), 'diagnostics');
  write('manifests/docs.json', { v: 1, docs: {} });
  const entries: Record<string, unknown> = {};
  const components: Record<string, unknown> = {};
  for (const id of ['sample', 'visit', 'flow', 'host']) {
    const story = {
      id: id + '--one',
      type: 'story',
      tags: owners.includes(id) ? ['manifest', 'api-owner'] : ['manifest'],
    };
    entries[story.id] = story;
    const ref = (source: string) => ({ $ref: `../services/core/${source}/${id}.json#/components/${id}` });
    components[id] = { id, name: id, docgen: ref('docgen'), stories: ref('story-docs') };
    const error = { name: 'No component found', message: 'implementation source' };
    const reactComponentMeta = {
      filePath: id === 'host' ? 'src/stories/host.tsx' : 'src/sample.tsx',
      exportName: 'Sample',
      props: { label: {}, error: { name: 'error' } },
    };
    const api = id === 'flow' ? { error } : { reactComponentMeta, argTypes: { label: { type: 'string' } } };
    write('services/core/docgen/' + id + '.json', { components: { [id]: { id, ...api } } });
    const example = id === 'flow' ? { error } : { snippet: '<Sample />', warning: 'implementation source' };
    write('services/core/story-docs/' + id + '.json', {
      components: { [id]: { id, stories: { [story.id]: { ...story, ...example } } } },
      nonManifestStories: { [id]: { hidden: { id: 'hidden', error } } },
    });
  }
  write('manifests/components.json', { v: 1, components });
  write('index.json', { entries });
}

test('shared APIs keep per-story Controls and examples, while extraction failures stay in the raw catalogue', () => {
  const { directory } = temporaryStore();
  const source = join(directory, 'raw'),
    output = join(directory, 'public');
  try {
    for (const id of catalogues) writeCatalogue(join(source, id));
    stageStorybookSite(source, output);
    mkdirSync(join(directory, 'docs'));
    checkStorybookSite(output, directory);
    const read = (path: string) => JSON.parse(readFileSync(join(output, path), 'utf8'));
    const { components } = read('manifests/components.json');
    expect(components.visit.docgen).toEqual(components.sample.docgen);
    expect(components.visit.stories).not.toEqual(components.sample.stories);
    expect(components.flow.docgen).toBeUndefined();
    expect(components.host.docgen).toBeUndefined();
    const folder = 'services/core/';
    const controlPath = folder + 'docgen/visit.json';
    const visit = read(controlPath).components.visit;
    expect(visit.reactComponentMeta).toBeUndefined();
    expect(visit.argTypes.label.type).toBe('string');
    expect(read(folder + 'docgen/sample.json').components.sample.reactComponentMeta.props.error.name).toBe('error');
    const storyPath = folder + 'story-docs/visit.json';
    const docs = read(storyPath);
    expect(docs.components.visit.stories['visit--one'].snippet).toBe('<Sample />');
    expect(JSON.stringify(docs)).not.toContain('implementation source');
    expect(read(folder + 'docgen/flow.json').components.flow.error).toBeUndefined();
    expect(readFileSync(join(source, folder + 'docgen/flow.json'), 'utf8')).toContain('implementation source');
    expect(readFileSync(join(source, controlPath), 'utf8')).toContain('reactComponentMeta');
    writeFileSync(join(output, storyPath), readFileSync(join(source, storyPath)));
    expect(() => checkStorybookSite(output, directory)).toThrow('diagnostics');
    writeFileSync(join(output, storyPath), JSON.stringify(docs));
    writeFileSync(join(output, controlPath), readFileSync(join(source, controlPath)));
    expect(() => checkStorybookSite(output, directory)).toThrow(/Duplicate Storybook API|Invalid Storybook API owner/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('shared APIs require a single explicit owner', () => {
  const { directory } = temporaryStore();
  try {
    for (const owners of [[], ['sample', 'visit']]) {
      writeCatalogue(directory, owners);
      expect(() => publishStorybookMetadata(directory)).toThrow(
        owners.length ? 'Keep the tag on just one of sample, visit.' : 'Add the tag to one of',
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('publication keeps local debuggers private and rechecks oversized assets and broken shards on reuse', () => {
  const { directory } = temporaryStore();
  const source = join(directory, 'raw');
  const output = join(directory, 'public');
  try {
    for (const id of catalogues) writeCatalogue(join(source, id));
    stageStorybookSite(source, output);
    mkdirSync(join(directory, 'docs'));
    for (const id of catalogues) {
      expect(existsSync(join(source, id, 'manifests/components.html'))).toBe(true);
      expect(existsSync(join(output, id, 'manifests/components.html'))).toBe(false);
    }
    const asset = join(output, 'ui/large.js');
    writeFileSync(asset, '');
    truncateSync(asset, 25 * 1024 * 1024);
    const warnings: string[] = [];
    checkStorybookSite(output, directory, (message) => warnings.push(message));
    expect(warnings[0]).toContain('large.js');
    truncateSync(asset, 25 * 1024 * 1024 + 1);
    expect(() => checkStorybookSite(output, directory)).toThrow('large.js');
    rmSync(asset);
    const shard = join(output, 'library/services/core/story-docs/sample.json');
    const data = JSON.parse(readFileSync(shard, 'utf8'));
    data.components.sample.stories = { 'sample--other': {} };
    writeFileSync(shard, JSON.stringify(data));
    expect(() => checkStorybookSite(output, directory)).toThrow('sample--one');
    writeFileSync(shard, JSON.stringify({ components: {} }));
    expect(() => checkStorybookSite(output, directory)).toThrow('Unresolved Storybook reference');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('cached catalogues resolve visible links in workspace guides, child MDX and Hub shortcuts', () => {
  const { directory } = temporaryStore();
  const source = join(directory, 'raw');
  const output = join(directory, 'public');
  try {
    for (const id of catalogues) writeCatalogue(join(source, id));
    stageStorybookSite(source, output);
    // A docs-only edit can reuse a good artifact but point readers at a hidden child story.
    const guide = join(directory, 'apps/web/docs/example.md');
    const hub = join(directory, 'apps/developer-hub/src/index.html');
    const overview = join(directory, 'packages/ui/src/stories/overview.mdx');
    for (const file of [guide, hub, overview]) mkdirSync(dirname(file), { recursive: true });
    const link = '[Open the example](https://storybook.rezics.dev/?path=/story/ui_sample--one)';
    writeFileSync(guide, link);
    expect(() => checkStorybookSite(output, directory)).toThrow('example.md:1');
    const uiIndex = join(output, 'ui/index.json');
    const index = JSON.parse(readFileSync(uiIndex, 'utf8'));
    index.entries['sample--one'].tags.push('dev');
    writeFileSync(uiIndex, JSON.stringify(index));
    checkStorybookSite(output, directory);
    writeFileSync(guide, link.replace('/story/', '/docs/'));
    expect(() => checkStorybookSite(output, directory)).toThrow('example.md:1');
    writeFileSync(guide, link.replace('/?path=/story/ui_', '/ui/?path=/story/'));
    checkStorybookSite(output, directory);

    // A child overview resolves a local ID, while the Hub opens the composed manager.
    writeFileSync(overview, '<a href="./?path=/story/sample--one">Example</a>');
    writeFileSync(hub, '<a href="{{storybook}}/?path=/story/ui_sample--one">Example</a>');
    checkStorybookSite(output, directory);
    writeFileSync(hub, '<a href="{{storybook}}/?path=/story/sample--one">Example</a>');
    expect(() => checkStorybookSite(output, directory)).toThrow('index.html:1');
    rmSync(hub);
    writeFileSync(overview, '[Example](?path=/story/sample--missing)');
    expect(() => checkStorybookSite(output, directory)).toThrow('overview.mdx:1');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
