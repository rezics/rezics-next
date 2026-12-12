import { committedOpenApi } from '../support/committed-openapi.ts';
import { expect, test } from 'bun:test';
import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import { unwrapSchema } from '@elysia/openapi/openapi';
import { launcherPreferencesSchema } from '../../src/access/launcher-preferences-schema.ts';
import { isLauncherPreferences, launcherShortcuts } from '../../src/access/launcher-preferences.ts';

test('the portable preferences contract excludes device-specific data at both API and client boundaries', () => {
  const validator = Compile(launcherPreferencesSchema);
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

test('the public preferences contract advertises the same Launcher choices on read, change and reset', () => {
  const path = committedOpenApi().paths['/v1/accounts/{accountId}/preferences']!;
  type Preferences = { required: string[]; properties: { launcher: unknown } };
  for (const operation of [path.get, path.patch]) {
    const response = operation?.responses?.['200']?.content?.['application/json']?.schema as Preferences;
    expect(response.required).toContain('launcher');
    expect(response.properties.launcher).toEqual(unwrapSchema(launcherPreferencesSchema));
  }
  const body = path.patch?.requestBody?.content?.['application/json']?.schema as Preferences;
  expect(body.required).toEqual(['expectedVersion']);
  expect(body.properties.launcher).toEqual(unwrapSchema(t.Union([launcherPreferencesSchema, t.Null()])));
});
