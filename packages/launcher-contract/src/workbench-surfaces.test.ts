import schema from '@rezics/launcher-contract/extension.schema.json' with { type: 'json' };
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  bundledSurfaces,
  gameSurfaceSlots,
  globalSurfaceSlots,
  surfaceWidgets,
  validateExtensionManifest,
} from './workbench.ts';

const game = 'rezics.minecraft';
const widget = { kind: 'widget', id: 'minecraft.installation' };
const surface = { id: 'tools', title: 'Tools', game, slot: 'overview', mode: 'replace', blocks: [widget] };
function validate(contributes: unknown) {
  return validateExtensionManifest({
    schemaVersion: 1,
    id: 'test.surface',
    name: 'Test',
    version: '1.0.0',
    contributes,
  });
}

test('the schema and public examples expose the same game slots and host controls as the preinstalled manifests', () => {
  expect(schema.$defs.surface.properties.slot.enum).toEqual([...gameSurfaceSlots, ...globalSurfaceSlots]);
  expect(globalSurfaceSlots).toEqual(['downloads', 'online']);
  const open = schema.$defs.surfaceBlock.oneOf.find((block) => block.properties.kind.const === 'open');
  expect(open?.properties.slot?.enum).toEqual([...gameSurfaceSlots]);
  const widgets = schema.$defs.surfaceBlock.oneOf.find((block) => block.properties.kind.const === 'widget');
  expect(widgets?.properties.id?.enum).toEqual(Object.keys(surfaceWidgets));
  expect(bundledSurfaces.map(({ id }) => id)).toEqual([
    'builtin:rezics.minecraft/overview',
    'builtin:rezics.visual-novel/overview',
  ]);
  for (const name of ['minecraft-workspace', 'novel-workspace', 'starlight-workspace']) {
    const file = new URL('../../../examples/launcher/extensions/' + name + '/manifest.json', import.meta.url);
    const extension = validateExtensionManifest(JSON.parse(readFileSync(file, 'utf8')));
    expect(extension.id).toBe('example.' + name);
    expect(extension.contributes.surfaces?.length).toBeGreaterThan(0);
  }
});

test('online views retain the host shelf exactly once and accept only global contributions', () => {
  const standard = { kind: 'default' };
  const text = { kind: 'text', text: 'Check installed games before travelling.' };
  const online = { id: 'travel', title: 'Travel', slot: 'online', mode: 'replace', blocks: [text, standard] };
  const command = { id: 'check', title: 'Check', script: '() => "ready"' };
  const run = { kind: 'command', command: command.id };
  const extend = { ...online, mode: 'extend', blocks: [text, run] };
  expect(() => validate({ surfaces: [online] })).not.toThrow();
  expect(() => validate({ surfaces: [extend], commands: [command] })).not.toThrow();
  expect(() => validate({ surfaces: [extend], commands: [{ ...command, game }] })).toThrow('command');
  for (const change of [
    { game },
    { mode: 'extend' },
    { blocks: [text] },
    { blocks: [standard, standard] },
    { blocks: [standard, { kind: 'open', slot: 'settings' }] },
    { blocks: [widget] },
    { blocks: [{ kind: 'default', token: true }] },
    { blocks: [standard, { kind: 'fetch', url: 'https://example.invalid' }] },
    { blocks: [standard, { kind: 'invoke', method: 'beginRezicsShelf' }] },
  ])
    expect(() => validate({ surfaces: [{ ...online, ...change }] })).toThrow('Invalid extension');
  expect(() => validate({ surfaces: [{ ...surface, blocks: [{ kind: 'open', slot: 'online' }] }] })).toThrow('slot');
});

test('only an explicit boolean can opt a matching executable into a collection', () => {
  const game = { id: 'game', title: 'Demo', executable: 'Demo.exe' };
  for (const collection of [true, false]) {
    expect(validate({ games: [{ ...game, collection }] }).contributes.games![0]!.collection).toBe(collection);
  }
  for (const collection of ['true', 1, {}, null]) {
    expect(() => validate({ games: [{ ...game, collection }] })).toThrow('collection');
  }
});

test('a surface cannot opt itself into the default, run an unrelated command or borrow another game’s controls', () => {
  for (const change of [
    { builtin: true },
    { mode: 'default' },
    { mode: 'extend' },
    { slot: 'launch' },
    { slot: 'downloads' },
    { game: 'rezics.local' },
    { game: 'publisher.other/game' },
    { slot: 'saves' },
    { blocks: [] },
    { blocks: Array(13).fill({ kind: 'text', text: 'a' }) },
    { blocks: [widget, widget] },
    { blocks: [{ kind: 'default' }, widget] },
    { blocks: [widget, { kind: 'default' }] },
    { blocks: [{ kind: 'widget', id: 'constructor' }] },
    { blocks: [{ ...widget, instanceId: 'other' }] },
    { blocks: [{ kind: 'open', slot: 'overview' }] },
    { blocks: [{ kind: 'open', slot: 'https://example.org' }] },
    { blocks: [{ kind: 'command', command: 'other.extension/command' }] },
    { blocks: [{ kind: 'command', command: 'missing' }] },
    { blocks: [{ kind: 'text', text: 'a', html: true }] },
    { blocks: [{ kind: 'text', text: 'a'.repeat(2049) }] },
    { blocks: [{ kind: 'invoke', method: 'launch' }] },
  ])
    expect(() => validate({ surfaces: [{ ...surface, ...change }] })).toThrow('Invalid extension');
  const { game: _game, ...generic } = surface;
  const standard = { kind: 'default' };
  expect(() => validate({ surfaces: [{ ...generic, blocks: [standard] }] })).toThrow('game');
  expect(() =>
    validate({ surfaces: [{ ...generic, slot: 'downloads', blocks: [{ kind: 'open', slot: 'saves' }] }] }),
  ).toThrow();
  expect(() =>
    validate({ surfaces: [{ ...generic, slot: 'downloads', mode: 'extend', blocks: [standard] }] }),
  ).toThrow();
  const action = { ...surface, blocks: [{ kind: 'command', command: 'release' }] };
  const release = { id: 'release', title: 'Release', script: '() => "1"' };
  expect(() => validate({ surfaces: [action], commands: [release] })).toThrow('command');
  expect(() => validate({ surfaces: [action], commands: [{ ...release, game }] })).not.toThrow();
});
