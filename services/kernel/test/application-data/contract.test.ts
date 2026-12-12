import { expect, test } from 'bun:test';
import { Compile } from 'typebox/compile';
import {
  applicationDataSchemas,
  isApplicationDataKey,
  isApplicationDataValue,
  isLauncherPreferences,
  launcherShortcuts,
} from '../../src/application-data/contract.ts';
import { applicationDataClient, atlasAccess, launcherAccess } from '../../src/application-data/access.ts';
import { isGameSaveKey, isGameSaveValue } from '../../src/application-data/game-saves.ts';

test('application discovery also honors the product when the launcher and website share scopes', () => {
  const website = { clientId: atlasAccess.clientId, requestedBy: null };
  const device = { clientId: launcherAccess.clientId, requestedBy: null };
  expect(applicationDataClient(website, 'app_data:read', 'application_data.atlas_read')).toBe(true);
  expect(applicationDataClient(website, 'app_data:read', 'application_data.list')).toBe(false);
  expect(applicationDataClient(website, 'game_save:write', 'game_save.write')).toBe(true);
  expect(applicationDataClient(device, 'game_save:write', 'game_save.write')).toBe(false);
  expect(applicationDataClient(device, 'app_data:write', 'application_data.atlas_write')).toBe(false);
  expect(applicationDataClient(device, 'app_data:write', 'application_data.clear')).toBe(true);
});

test('browser games use lowercase keys and distinct, case-sensitive names within one decoded budget', () => {
  const game = 'c592ab51-b5a0-8f31-8b3e-6d067330307b';
  expect(isGameSaveKey(game)).toBe(true);
  for (const key of [game.toUpperCase(), game + '\n', 'game', '../' + game, 0, null])
    expect(isGameSaveKey(key)).toBe(false);
  expect(isApplicationDataKey({ kind: 'game', id: game })).toBe(false);
  const slot = { name: 'Save_1-A', data: '' };
  const full = { name: 's'.repeat(48), data: 'AAAA'.repeat(32768) };
  const slots = Array.from({ length: 15 }, (_, index) => ({ name: String(index), data: '' }));
  expect(isGameSaveValue({ slots: [...slots, full] })).toBe(true);
  expect(isGameSaveValue({ slots: [...slots, full, slot] })).toBe(false);
  expect(isGameSaveValue({ slots: [slot, { ...slot, name: 'save_1-a' }] })).toBe(true);
  expect(isGameSaveValue({ slots: [full, { ...slot, data: 'AA==' }] })).toBe(false);
  expect(
    isGameSaveValue({
      slots: [
        { ...full, data: 'AAAA'.repeat(32767) + '/w==' },
        { ...slot, data: '//8=' },
      ],
    }),
  ).toBe(true);
  for (const value of [
    null,
    { slots: [] },
    { slots: [slot, { ...slot, data: 'AQ==' }] },
    { slots: [slot], gameKey: game },
    { slots: [{ ...slot, token: 'secret' }] },
    ...['', '../slot', 'a.b', 'a\n', 'x'.repeat(49)].map((name) => ({ slots: [{ ...slot, name }] })),
  ])
    expect(isGameSaveValue(value)).toBe(false);
});

test('base64 rejects missing, excessive, misplaced and nonzero padding, whitespace and URL encoding', () => {
  const valid = (data: string) => isGameSaveValue({ slots: [{ name: 'auto', data }] });
  for (const data of ['', 'Zg==', 'Zm8=', 'Zm9v', '+/8=', '////']) expect(valid(data)).toBe(true);
  for (const data of ['Zg', 'Zg=', 'Zg===', 'Zg==AA==', 'Zh==', 'Zm9=', 'Zm 8', 'Zm8=\n', '-_8=', 'A'.repeat(131076)])
    expect(valid(data)).toBe(false);
});

test('the portable preferences contract excludes device-specific data at both API and client boundaries', () => {
  const validator = Compile(applicationDataSchemas.settings);
  const favorites = Array.from({ length: 100 }, (_, index) => 'u'.repeat(48) + '.' + ('ext' + index).padEnd(48, 'a'));
  for (const value of [
    {},
    { favoriteExtensions: [] },
    ...launcherShortcuts.map((shortcut) => ({ overlay: { enabled: false, shortcut }, favoriteExtensions: favorites })),
  ]) {
    expect(isLauncherPreferences(value)).toBe(true);
    expect(validator.Check(value)).toBe(true);
  }
  for (const value of [
    undefined,
    null,
    [],
    { overlay: null },
    { overlay: { enabled: 1, shortcut: 'ctrl-shift-f9' } },
    { overlay: { enabled: true, shortcut: 'ctrl-shift-f10', token: 'forbidden' } },
    { overlay: { enabled: false, shortcut: 'unknown' } },
    { credentials: {} },
    { grants: ['network'] },
    { autoEnable: true },
    { gameDir: 'C:/Games' },
    { favoriteExtensions: ['unsafe.repository/file'] },
    { favoriteExtensions: ['extra.member.suffix'] },
    { favoriteExtensions: ['dev.tool\n'] },
    { favoriteExtensions: ['team.plugin', 'team.plugin'] },
    { favoriteExtensions: ['other.favorite', ...favorites] },
  ]) {
    expect(isLauncherPreferences(value)).toBe(false);
    expect(validator.Check(value)).toBe(false);
  }
});

test('an identified portable edition never accepts a device binding, path or permission', () => {
  const id = crypto.randomUUID();
  const profile = { kind: 'visual-novel', label: 'Two paths', edition: 'First', patch: '1.0', subjectId: id };
  expect(isApplicationDataKey({ kind: 'profile', id })).toBe(true);
  expect(isApplicationDataKey({ kind: 'profile', id: 'default' })).toBe(false);
  expect(isApplicationDataKey({ kind: 'settings', id })).toBe(false);
  expect(isApplicationDataKey({ kind: 'journal', id, accountId: id })).toBe(false);
  expect(isApplicationDataKey({ kind: 'atlas', id })).toBe(false);
  expect(isApplicationDataValue('profile', profile)).toBe(true);
  for (const field of [
    { label: ' ' },
    { edition: '/home/user/games' },
    { patch: 'C:\\game' },
    { patch: 'https://example.com/file' },
    { executable: 'play' },
    { launch: true },
    { instanceId: id },
    { enabled: true },
    { auth: {} },
  ]) {
    expect(isApplicationDataValue('profile', { ...profile, ...field })).toBe(false);
  }
  const route = { name: 'Coast', completed: false };
  const journal = { status: 'reading', rating: null, routes: [route], notes: null };
  expect(isApplicationDataValue('journal', journal)).toBe(true);
  expect(isApplicationDataValue('journal', { ...journal, notes: '私'.repeat(16000) })).toBe(true);
  expect(isApplicationDataValue('journal', { ...journal, notes: 'a'.repeat(16001) })).toBe(false);
  expect(isApplicationDataValue('journal', { ...journal, rating: 11 })).toBe(false);
  expect(isApplicationDataValue('journal', { ...journal, routes: [route, { name: ' COAST ', completed: true }] })).toBe(
    false,
  );
});

test('source selections and collection filters contain only declared portable references', () => {
  const id = crypto.randomUUID();
  const first = { kind: 'collection', id };
  expect(isApplicationDataValue('sources', { sources: [first, { kind: 'shelf', id: 'video-games' }] })).toBe(true);
  expect(isApplicationDataValue('sources', { sources: [first, first] })).toBe(false);
  expect(isApplicationDataValue('sources', { sources: [{ ...first, token: 'private' }] })).toBe(false);
  const manual = { mode: 'manual', title: 'Favorites', members: [id] };
  expect(isApplicationDataValue('collection', manual)).toBe(true);
  expect(isApplicationDataValue('collection', { ...manual, members: ['game-' + id] })).toBe(false);
  const dynamic = {
    mode: 'dynamic',
    title: 'Next',
    filter: { kinds: ['visual-novel'], reading: ['plan'], linked: true },
  };
  expect(isApplicationDataValue('collection', dynamic)).toBe(true);
  expect(isApplicationDataValue('collection', { ...dynamic, filter: { paths: ['/tmp'] } })).toBe(false);
});

test('ordered mod selections contain exact digests and allow missing dependencies for review', () => {
  const artifact = {
    id: 'mod.42',
    source: 'modrinth',
    digest: 'a'.repeat(128),
    enabled: true,
    releaseId: 'f4',
    version: '1.0+build',
    requires: ['missing'],
  };
  const selection = {
    game: 'studio.game/title',
    version: '1',
    loader: 'studio.loader/main',
    loaderVersion: '',
    artifacts: [artifact],
  };
  expect(isApplicationDataValue('mods', selection)).toBe(true);
  for (const changed of [
    { digest: 'a'.repeat(63) },
    { url: 'https://example.org' },
    { releaseId: '../version' },
    { requires: [artifact.id] },
    { source: 'custom' },
    { script: 'run' },
  ]) {
    expect(isApplicationDataValue('mods', { ...selection, artifacts: [{ ...artifact, ...changed }] })).toBe(false);
  }
  expect(isApplicationDataValue('mods', { ...selection, artifacts: [artifact, artifact] })).toBe(false);
  const large = Array.from({ length: 512 }, (_, i) => ({
    ...artifact,
    id: 'mod.' + i,
    requires: ['a'.repeat(128), 'b'.repeat(128)],
  }));
  expect(isApplicationDataValue('mods', { ...selection, artifacts: large })).toBe(false);
});
