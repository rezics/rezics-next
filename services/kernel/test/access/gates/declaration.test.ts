import { afterAll, expect, test } from 'bun:test';
import { parseExposure } from '../../../src/access/gates/declaration.ts';
import { createPool } from '../../../src/database/pool.ts';
import { createApp } from '../../../src/http/app.ts';
import { createKernel, createKernelActionCatalogue } from '../../../src/http/kernel.ts';
import { actionCatalogue } from '../../../src/http/request.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';

const pool = createPool('postgres://kernel.invalid/exposure');
const dependencies = { pool, routeKey: new Uint8Array(32), receiptKeys: testReceiptKeys() };
afterAll(() => pool.end());

const invalid = [
  undefined,
  null,
  false,
  1,
  {},
  [],
  '',
  'PUBLIC',
  'public ',
  'gate:',
  'gate:Any',
  'gate:any',
  'gate:open',
  'gate:close',
  'gate:_feature',
  'gate:feature1',
  'gate:feature-name',
  'gate:feature:other',
  'gate:feature\n',
  'gate:feature ',
  `gate:${'a'.repeat(64)}`,
];

test('parseExposure accepts public and gate groups and refuses missing malformed and reserved values', () => {
  expect(parseExposure({ 'x-exposure': 'public' })).toEqual({ kind: 'public' });
  for (const group of [
    'a',
    'catalogue_import',
    'realm_appeals',
    'any_feature',
    'open_feature',
    'agent_verification',
    'a'.repeat(63),
  ]) {
    expect(parseExposure({ 'x-exposure': `gate:${group}` })).toEqual({ kind: 'gate', group });
  }
  for (const value of invalid) {
    expect(() => parseExposure({ operationId: 'thing.read', 'x-exposure': value })).toThrow('thing.read');
  }
  for (const detail of [undefined, null, false, 1, 'public', [], {}]) expect(() => parseExposure(detail)).toThrow();
});

test('Kernel refuses missing and malformed exposure before resolving resource types', () => {
  const detail = { operationId: 'thing.read', 'x-action': 'thing:read', security: [{}] };
  // Standalone apps do not enforce the Kernel's exposure declaration.
  const standalone = createApp({ pool }).get('/v1/standalone', { detail }, () => 'ok');
  expect(actionCatalogue(standalone).has('thing:read')).toBe(true);
  for (const value of [undefined, 'gate:two-words']) {
    expect(() =>
      createKernelActionCatalogue({
        ...dependencies,
        modules: [
          (app) => {
            app.get(
              '/v1/undeclared',
              {
                detail: { ...detail, 'x-exposure': value, 'x-resource-types': ['fixture.unresolved'] },
              },
              () => 'ok',
            );
          },
        ],
      }),
    ).toThrow('GET /v1/undeclared: invalid x-exposure declaration');
  }
});

test('every visible production route declares a valid exposure and hidden routes are exempt', () => {
  const routes = createKernel({
    ...dependencies,
    modules: [
      (app) => {
        app.get('/hidden', { detail: { hide: true } }, () => 'ok');
      },
    ],
  }).routes;
  expect(routes.some(({ path }) => path === '/hidden')).toBe(true);
  const exposures = new Set<string>();
  for (const route of routes) {
    if (route.hooks.detail?.hide === true) continue;
    const exposure = parseExposure(route.hooks.detail);
    exposures.add(exposure.kind === 'public' ? 'public' : exposure.group);
  }
  expect(exposures).toContain('public');
  expect(exposures).toContain('personal_library');
  expect(exposures).toContain('reading_progress');
  expect(exposures).toContain('collections');
  expect(exposures).toContain('agent_verification');
});
