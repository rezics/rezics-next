import { expect, test } from 'bun:test';
import {
  compileExposureCatalogue,
  decideExposure,
  exposureAuthorityActions,
  isExposureGroup,
  isRouteExposureGroup,
  parseExposureDeclaration,
} from '../src/index.ts';

test('route declarations and native opening groups keep their separate admitted sets', () => {
  expect(parseExposureDeclaration('public')).toEqual({ kind: 'public' });
  expect(parseExposureDeclaration('gate:catalogue_import')).toEqual({ kind: 'gate', group: 'catalogue_import' });
  expect(isRouteExposureGroup('feature-name')).toBe(false);
  expect(isExposureGroup('feature-name')).toBe(true);
  expect(exposureAuthorityActions('feature-name')).toEqual(['gate:feature-name', 'gate:any']);
  expect(exposureAuthorityActions('vault')).toEqual(['gate:vault']);
  for (const value of ['gate:feature-name', 'gate:any', 'gate:open', 'gate:close', 'gate:feature1']) {
    expect(() => parseExposureDeclaration(value)).toThrow();
  }
});

test('exposure combines public, current opening, client scope and native gate authority', () => {
  const closed = { kind: 'gate' as const, group: 'feature' };
  const decide = (input: Partial<Parameters<typeof decideExposure>[0]> = {}) =>
    decideExposure({
      exposure: closed,
      open: false,
      actor: 'account',
      clientScope: true,
      gateAuthority: false,
      ...input,
    });
  expect(
    decideExposure({
      exposure: { kind: 'public' },
      open: false,
      actor: 'anonymous',
      clientScope: false,
      gateAuthority: false,
    }),
  ).toMatchObject({ allowed: true, reason: 'public' });
  expect(decide({ actor: 'anonymous' })).toMatchObject({ allowed: false, reason: 'anonymous' });
  expect(decide({ clientScope: false, gateAuthority: true })).toMatchObject({ allowed: false, reason: 'scope' });
  expect(decide()).toMatchObject({ allowed: false, reason: 'gate' });
  expect(decide({ gateAuthority: true })).toMatchObject({ allowed: true, reason: 'gate-authority' });
  expect(decide({ open: true, actor: 'anonymous' })).toMatchObject({ allowed: true, reason: 'open' });
  expect(decide({ exposure: { kind: 'gate', group: 'vault' }, open: true })).toEqual({
    allowed: false,
    reason: 'gate',
  });
});

test('catalogue facts are normalized, bounded to installed groups and immutable', () => {
  const source = [
    {
      method: 'GET',
      path: '/a',
      operationId: 'a.read',
      action: 'thing:read',
      exposure: { kind: 'gate' as const, group: 'z' },
    },
    {
      method: 'GET',
      path: '/b',
      operationId: 'b.read',
      action: 'thing:read',
      exposure: { kind: 'gate' as const, group: 'a' },
    },
    {
      method: 'GET',
      path: '/c',
      operationId: 'c.read',
      action: 'thing:read',
      exposure: { kind: 'gate' as const, group: 'z' },
    },
  ];
  const catalogue = compileExposureCatalogue(source);
  expect(catalogue.groups).toEqual(['a', 'z']);
  expect(catalogue.digestEntries).toHaveLength(3);
  expect(Object.isFrozen(catalogue)).toBe(true);
  expect(Object.isFrozen(catalogue.groups)).toBe(true);
  expect(Object.isFrozen(catalogue.operations[0])).toBe(true);
});

test('a shared operation binds each required gate and scope into the deployment digest', () => {
  const operation = {
    method: 'POST',
    path: '/review',
    operationId: 'archive.review',
    action: 'progress_session:read',
    exposure: { kind: 'gate' as const, group: 'reading_progress' },
    requiredGroups: ['personal_library', 'reading_progress'],
    requiredActions: ['copy:list', 'progress_session:read'],
  };
  const catalogue = compileExposureCatalogue([operation]);
  operation.requiredGroups.shift();
  operation.requiredActions.shift();
  expect(catalogue.groups).toEqual(['personal_library', 'reading_progress']);
  expect(catalogue.operations[0]?.requiredActions).toContain('copy:list');
  expect(catalogue.digestEntries).not.toEqual(compileExposureCatalogue([operation]).digestEntries);
});
