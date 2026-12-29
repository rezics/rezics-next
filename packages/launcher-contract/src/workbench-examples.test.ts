import schema from '@rezics/launcher-contract/extension.schema.json' with { type: 'json' };
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { builtInGameTargets, extensionIdPattern, maxExtensionBytes, validateExtensionManifest } from './workbench.ts';

function example(name: string) {
  const bytes = readFileSync(new URL(`../../../examples/launcher/extensions/${name}/manifest.json`, import.meta.url));
  expect(bytes.length).toBeLessThanOrEqual(maxExtensionBytes);
  const manifest = validateExtensionManifest(JSON.parse(bytes.toString('utf8')));
  expect(manifest.id).toBe('example.' + name);
  return manifest;
}

test('a separate loader can target an example game without modifying its manifest or adding dependencies', () => {
  const game = example('starlight');
  const target = game.id + '/' + game.contributes.games![0].id;
  expect(target).toBe('example.starlight/game');
  expect(game.contributes.games![0].executable).toBe('Starlight.exe');
  expect(game.contributes.loaders).toBeUndefined();
  expect(game.contributes.views?.map((view) => view.location)).toEqual(['game', 'overlay']);
  const scripted = example('starlight-loader').contributes;
  const folders = example('starlight-folders').contributes;
  const loaders = [...scripted.loaders!, ...folders.loaders!];
  expect(loaders.map((loader) => loader.strategy)).toEqual(['script', 'list', 'rename']);
  expect(loaders.every((loader) => loader.game === target)).toBe(true);
  expect(scripted.commands![0].game).toBe(target);
  expect(scripted.settings![0]).toMatchObject({ id: 'details', default: true });
  expect(example('minecraft-info').contributes.commands![0].game).toBe('rezics.minecraft');
});

test('the exported schema and host share extension IDs, built-in targets and contribution shapes', () => {
  expect(schema.properties.id.pattern).toBe(extensionIdPattern.source);
  expect(schema.$defs.gameTarget.anyOf[1].enum).toEqual([...builtInGameTargets]);
  expect(schema.additionalProperties).toBe(false);
  expect(schema.properties.contributes.additionalProperties).toBe(false);
  const kinds = schema.properties.contributes.properties;
  const workspaces = ['minecraft-workspace', 'novel-workspace', 'starlight-workspace'];
  for (const name of [
    'orchard',
    'orchard-loader',
    'starlight',
    'starlight-loader',
    'starlight-folders',
    'minecraft-info',
    'fabric-check',
    'shelves',
    'sunday',
    ...workspaces,
  ]) {
    const manifest = example(name);
    if (workspaces.includes(name)) expect(manifest.contributes.surfaces?.length).toBeGreaterThan(0);
    expect(schema.properties.schemaVersion.const).toBe(manifest.schemaVersion);
    expect(manifest.version).toMatch(new RegExp(schema.properties.version.pattern, 'u'));
    for (const [key, items] of Object.entries(manifest.contributes)) {
      const list = kinds[key as keyof typeof kinds];
      expect(items.length).toBeGreaterThanOrEqual(list.minItems);
      expect(items.length).toBeLessThanOrEqual(list.maxItems);
      const type = list.items.$ref.replace('#/$defs/', '') as
        | 'game'
        | 'server'
        | 'loader'
        | 'view'
        | 'command'
        | 'setting'
        | 'library'
        | 'surface';
      const definition = schema.$defs[type];
      expect(definition.additionalProperties).toBe(false);
      for (const item of items) {
        for (const key of definition.required) expect(Object.hasOwn(item, key)).toBe(true);
        for (const key of Object.keys(item)) expect(Object.hasOwn(definition.properties, key)).toBe(true);
      }
    }
  }
});

test('the host rejects unsafe SDK edits and conflicts that need cross-field checks', () => {
  const list = example('sunday');
  const server = list.contributes.servers![0];
  for (const edit of [{ address: 'https://lantern.example' }, { script: 'connect()' }, { token: 'invite' }]) {
    expect(() => validateExtensionManifest({ ...list, contributes: { servers: [{ ...server, ...edit }] } })).toThrow();
  }
  const manifest = example('starlight-loader');
  const loader = manifest.contributes.loaders![0];
  for (const change of [
    { additionalRoots: [{ directory: 'Other', extensions: ['.pak'] }] },
    { additionalRoots: [{ directory: 'mods/nested', extensions: ['.other'] }] },
    { additionalRoots: [{ directory: '../Bad', extensions: ['.other'] }] },
    { additionalRoots: [{ directory: 'Data', extensions: ['.exe'] }] },
    { additionalRoots: [{ directory: 'Data', extensions: ['.other'], stateFile: 'override.txt' }] },
    { directory: '../Saves' },
    { directory: 'Mods/CON' },
    { directory: 'C:/Game' },
    { game: 'rezics.minecraft' },
    { game: 'starlight' },
    { strategy: 'list' },
    { stateFile: 'Mods/loader.json' },
    { extensions: ['.json'] },
    { extensions: ['.pak', '.pak'] },
    { extensions: ['.exe'] },
  ]) {
    expect(() =>
      validateExtensionManifest({ ...manifest, contributes: { loaders: [{ ...loader, ...change }] } }),
    ).toThrow();
  }
  const duplicate = { ...manifest.contributes.settings![0], id: loader.id };
  const contributes = { ...manifest.contributes, settings: [duplicate] };
  expect(() => validateExtensionManifest({ ...manifest, contributes })).toThrow('duplicate id');
  expect(() => validateExtensionManifest({ ...manifest, entrypoint: 'main.js' })).toThrow();
  expect(() => validateExtensionManifest({ ...manifest, version: '1.0.0-beta' })).toThrow();
});

test('library examples contribute layouts without gaining access to files or code', () => {
  const manifest = example('shelves');
  const [grid, compact] = manifest.contributes.libraries!;
  expect(grid).toMatchObject({ layout: 'grid', groupBy: 'kind' });
  expect(compact).toMatchObject({ layout: 'compact', descending: true });
  for (const change of [
    { layout: 'html' },
    { sort: 'recent' },
    { descending: 1 },
    { script: '() => 0' },
    { groupBy: 'path' },
  ]) {
    expect(() =>
      validateExtensionManifest({ ...manifest, contributes: { libraries: [{ ...grid, ...change }] } }),
    ).toThrow();
  }
});

test('edition markers and save suggestions cannot escape or alias the installation', () => {
  const manifest = example('orchard');
  for (const field of ['evidence', 'saveDirectories']) {
    for (const value of [['../save'], ['/home'], ['data', 'DATA'], ['Bad/CON'], ['C:/outside'], [], ['dir/*']]) {
      const game = { ...manifest.contributes.games![0], [field]: value };
      expect(() => validateExtensionManifest({ ...manifest, contributes: { games: [game] } })).toThrow(field);
    }
  }
});
