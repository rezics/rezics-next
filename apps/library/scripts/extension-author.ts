import { validateExtensionManifest, type ExtensionManifest } from '@rezics/launcher-contract';
import schema from '@rezics/launcher-contract/extension.schema.json';
import { packExtension, validateExtensionFile } from '@rezics/launcher-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import wardrobe from '../../../examples/launcher/agent-sdk/diorama/manifest.json';
import wardrobeFixture from '../../../examples/launcher/agent-sdk/diorama/fixture.json';
import sunday from '../../../examples/launcher/extensions/sunday/manifest.json';
import sundayFixture from '../../../examples/launcher/extensions/sunday/fixture.json';
// Bun imports the portable TypeScript source as text for the compiled host.
import sdk from '../../../examples/launcher/agent-sdk/sdk.ts' with { type: 'text' };
import type { Fixture } from '../../../examples/launcher/agent-sdk/sdk';
import { text } from '../src/main/rpc-values';
import { fields, parseFixture, runFixture, withScratch } from './extension-fixture';

function starter(id: string, template: unknown): { contributes: ExtensionManifest['contributes']; fixture: Fixture } {
  const manifest = 'manifest.json';
  const game = { name: 'Star Harbor', executable: 'Harbor.exe' };
  const games = [{ id: 'game', title: game.name, executable: game.executable }];
  switch (template) {
    case 'command':
      return {
        contributes: {
          commands: [
            {
              id: 'welcome',
              title: 'Welcome a player',
              script: "({ argument, settings }) => settings.greeting ? 'Welcome, ' + argument + '!' : argument",
            },
          ],
          settings: [{ id: 'greeting', title: 'Include greeting', default: true }],
        },
        fixture: {
          manifest,
          checks: [{ kind: 'commands', id: 'welcome', argument: 'Nova', expect: 'Welcome, Nova!' }],
        },
      };
    case 'library':
      return {
        contributes: {
          libraries: [{ id: 'shelves', title: 'Shelves by kind', layout: 'grid', sort: 'name', groupBy: 'kind' }],
        },
        fixture: { manifest, checks: [{ kind: 'libraries', id: 'shelves' }] },
      };
    case 'game':
      return {
        contributes: {
          games,
          surfaces: [
            {
              id: 'guide',
              title: 'Harbor save guide',
              slot: 'saves',
              mode: 'extend',
              game: id + '/game',
              blocks: [{ kind: 'text', text: 'Wait until the ship is docked before saving your voyage.' }],
            },
          ],
        },
        fixture: {
          manifest,
          game,
          checks: [
            { kind: 'games', id: 'game' },
            { kind: 'surfaces', id: 'guide' },
          ],
        },
      };
    case 'resource':
      return { contributes: validateExtensionManifest(wardrobe).contributes, fixture: parseFixture(wardrobeFixture) };
    case 'servers':
      return { contributes: validateExtensionManifest(sunday).contributes, fixture: parseFixture(sundayFixture) };
    case 'loader':
      return {
        contributes: {
          games,
          loaders: [
            {
              id: 'mods',
              title: 'Harbor mods',
              game: id + '/game',
              strategy: 'list',
              directory: 'Mods',
              stateFile: 'enabled.txt',
              extensions: ['.pak'],
            },
          ],
        },
        fixture: {
          manifest,
          game,
          checks: [
            {
              kind: 'loaders',
              id: 'mods',
              files: ['sky.pak', 'water.pak'],
              state: 'water.pak\n',
              expect: [
                { name: 'water.pak', enabled: true },
                { name: 'sky.pak', enabled: false },
              ],
            },
          ],
        },
      };
    default:
      throw new Error('Choose a command, library, game, servers, resource or loader template.');
  }
}

function json(value: unknown) {
  return JSON.stringify(value, null, 2) + '\n';
}

export async function initExtension(base: string, input: unknown) {
  const values = fields(input, ['directory', 'id', 'name', 'template']);
  const directory = resolve(base, text(values.directory, 32767));
  const id = text(values.id, 97);
  const template = values.template === undefined ? 'command' : values.template;
  const { contributes, fixture } = starter(id, template);
  const manifest = validateExtensionManifest({
    schemaVersion: 1,
    id,
    name: values.name === undefined ? id : values.name,
    version: '1.0.0',
    contributes,
  });
  // An existing folder may contain a symlink or private files. Start in a new one.
  await mkdir(directory);
  await mkdir(join(directory, '.vscode'));
  const files = {
    'manifest.json': json(manifest),
    'fixture.json': json(fixture),
    'sdk.ts': sdk,
    'extension.schema.json': json(schema),
    '.vscode/settings.json': json({
      'json.schemas': [{ fileMatch: ['/manifest.json'], url: './extension.schema.json' }],
    }),
    'pack.json': json({ manifest: 'manifest.json', file: id + '.rezext' }),
    'README.md': [
      '# ' + id,
      '',
      'Edit manifest.json and the expected results in fixture.json. Run these commands from this folder with a disposable profile.',
      '',
      '    rezics-launcher-host.exe --data-dir .temp/profile validate-extension manifest.json',
      '    rezics-launcher-host.exe --data-dir .temp/profile extension-test fixture.json',
      '    rezics-launcher-host.exe --data-dir .temp/profile extension-debug fixture.json',
      '    rezics-launcher-host.exe --data-dir .temp/profile pack-extension pack.json',
      '',
      'The SDK in sdk.ts is optional. Use command() or loader() in a trusted TypeScript build script to serialize a self-contained guest function.',
      'Only the manifest travels in the package. Review the generated scripts and share the .rezext and SHA-256.',
      '',
    ].join('\n'),
    '.gitignore': '.temp/\n*.rezext\n',
  };
  for (const [name, content] of Object.entries(files)) await writeFile(join(directory, name), content, { flag: 'wx' });
  return {
    id,
    directory,
    template,
    manifest: join(directory, 'manifest.json'),
    fixture: join(directory, 'fixture.json'),
    files: Object.keys(files),
  };
}

export async function testExtension(dataDir: string, base: string, input: unknown, debug: boolean) {
  const fixture = parseFixture(input);
  return withScratch(dataDir, (root) => runFixture(root, resolve(base, fixture.manifest), fixture, debug, base));
}

export async function prepareExtension(dataDir: string, base: string, input: unknown) {
  const values = fields(input, ['fixture', 'repository', 'directory']);
  const repository = text(values.repository, 140);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/u.test(repository))
    throw new Error('Supply a public GitHub repository as owner/repository.');
  const directory = resolve(base, text(values.directory, 32767));
  const path = resolve(base, text(values.fixture, 32767));
  const fixture = parseFixture(JSON.parse(await readFile(path, 'utf8')));
  return withScratch(dataDir, async (root) => {
    const packed = await packExtension(resolve(dirname(path), fixture.manifest), join(root, 'release.rezext'));
    const report = await runFixture(root, packed.file, fixture, false, dirname(path));
    if (!report.passed) return report;
    const { id, version, sha256 } = packed;
    const tag = 'v' + version;
    const asset = id + '.rezext';
    const file = join(directory, asset);
    const url = 'https://github.com/' + repository + '/releases/download/' + tag + '/' + asset;
    const verified = await validateExtensionFile(packed.file);
    if (verified.source.sha256 !== sha256 || report.sha256 !== sha256)
      throw new Error('The package changed during testing.');
    await mkdir(directory, { recursive: true });
    await writeFile(file, verified.bytes, { flag: 'wx', flush: true });
    return { ...report, file, tag, repository, preview: { source: { kind: 'github', url, sha256 } } };
  });
}
