import { expect, test } from 'bun:test';
import { Compile } from 'typebox/compile';
import {
  applicationDataSchemas,
  isApplicationDataKey,
  isApplicationDataValue,
  isLauncherPreferences,
  launcherShortcuts,
} from '../../src/application-data/contract.ts';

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
