import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'bun:test';
import {
  KERNEL_DERIVED_NONCE_LABEL,
  derivedAction,
  derivedDatabaseFingerprint,
  openApiCacheMatches,
  openApiSourceFingerprint,
  reusableDerivedDatabase,
  startThrowawayDatabaseContainer,
  throwawayDatabaseRunArgs,
} from './derived.ts';
import { cleanupStale } from './check.ts';
import { dockerNetworkArgs } from '../../../scripts/compiler-database.ts';

const repository = resolve(import.meta.dir, '../../..');

test('SQL-only preparation retains the existing schema and contract actions', () => {
  expect(derivedAction([])).toBe('contracts');
  expect(derivedAction(['schema'])).toBe('schema');
  expect(derivedAction(['analysis'])).toBe('analysis');
  expect(() => derivedAction(['analysis', 'schema'])).toThrow('Unsupported derived arguments');
});

test('derived caches invalidate on installation, source, output, and container changes', () => {
  mkdirSync(resolve(repository, '.temp'), { recursive: true });
  const fixture = mkdtempSync(resolve(repository, '.temp', 'kernel-derived-test-'));
  const kernel = resolve(fixture, 'services/kernel');
  try {
    mkdirSync(resolve(kernel, 'db/migrations'), { recursive: true });
    mkdirSync(resolve(kernel, 'src/http'), { recursive: true });
    mkdirSync(resolve(kernel, 'scripts'), { recursive: true });
    mkdirSync(resolve(kernel, 'test/support'), { recursive: true });
    mkdirSync(resolve(fixture, 'packages/example/src'), { recursive: true });
    const migration = 'db/migrations/1_initial.sql';
    writeFileSync(resolve(kernel, migration), 'CREATE TABLE example (id integer);\n');
    writeFileSync(resolve(kernel, 'src/http/route.ts'), 'export const route = 1;\n');
    writeFileSync(resolve(kernel, 'scripts/openapi.ts'), 'export const generator = 1;\n');
    writeFileSync(resolve(kernel, 'test/support/receipt-keys.ts'), 'export const keys = [];\n');
    const packageSource = resolve(fixture, 'packages/example/src/schema.ts');
    writeFileSync(packageSource, 'export const schema = 1;\n');

    const installer = resolve(kernel, 'scripts/migrations.ts');
    const patch = 'patches/dbos.patch';
    mkdirSync(resolve(fixture, 'patches'));
    writeFileSync(installer, 'install();\n');
    writeFileSync(resolve(fixture, patch), 'first schema');
    writeFileSync(
      resolve(kernel, 'package.json'),
      JSON.stringify({ dependencies: { '@dbos-inc/dbos-sdk': '5.9.0' }, devDependencies: { dbmate: '2.39.0' } }),
    );
    const manifest = (patches: Record<string, string>) =>
      writeFileSync(resolve(fixture, 'package.json'), JSON.stringify({ patchedDependencies: patches }));
    const selected = { '@dbos-inc/dbos-sdk@5.9.0': patch };
    manifest(selected);
    const fingerprint = () => derivedDatabaseFingerprint(kernel, 'postgres');
    const installation = fingerprint();
    const state = { version: 2 as const, checkout: 'checkout', installation, container: 'container-id' };
    const container = { id: 'container-id', running: true, checkout: 'checkout' };
    manifest({ ...selected, '@dbos-inc/dbos-sdk@5.8.0': 'patches/unused.patch' });
    expect(reusableDerivedDatabase(state, container, 'checkout', fingerprint())).toBe(true);
    expect(reusableDerivedDatabase(state, { ...container, running: false }, 'checkout', installation)).toBe(false);
    writeFileSync(resolve(fixture, patch), 'add workflow status index');
    const patched = fingerprint();
    expect(reusableDerivedDatabase(state, container, 'checkout', patched)).toBe(false);
    writeFileSync(installer, 'migrateExisting();\n');
    const changedInstaller = fingerprint();
    expect(changedInstaller).not.toBe(patched);
    writeFileSync(resolve(kernel, migration), 'CREATE TABLE example (id bigint);\n');
    expect(fingerprint()).not.toBe(changedInstaller);

    const sources = openApiSourceFingerprint(kernel, fixture);
    writeFileSync(packageSource, 'export const schema = 2;\n');
    expect(openApiSourceFingerprint(kernel, fixture)).not.toBe(sources);
    const contract = 'contract-hash';
    expect(openApiCacheMatches({ version: 1, sources, output: contract }, sources, contract)).toBe(true);
    expect(openApiCacheMatches({ version: 1, sources, output: contract }, sources, 'edited-contract')).toBe(false);
    expect(openApiCacheMatches({ version: 1, sources, output: contract }, 'changed-source', contract)).toBe(false);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('throwaway databases use --rm and refuse Linux namespace paths as Docker networks', () => {
  const args = throwawayDatabaseRunArgs(7, 'nonce-7');
  expect(args[0]).toBe('run');
  expect(args).toContain('--stop-timeout');
  expect(args).toContain('--rm');
  expect(args).toContain('rezics.kernel.derived.pid=7');
  expect(args).toContain(`${KERNEL_DERIVED_NONCE_LABEL}=nonce-7`);
  expect(args).not.toContain('--network');
  expect(args).toContain('-p');
  expect(() => dockerNetworkArgs({ REZICS_DOCKER_NETWORK: 'ns:/proc/9/ns/net' })).toThrow(
    'Docker treats ns:/proc/... as a network name',
  );
  expect(dockerNetworkArgs({ REZICS_ISOLATED_STACK_CONTAINER: 'isolated-pause' })).toEqual([
    '--network',
    'container:isolated-pause',
  ]);
  const previous = process.env.REZICS_ISOLATED_STACK_CONTAINER;
  process.env.REZICS_ISOLATED_STACK_CONTAINER = 'isolated-pause';
  try {
    const isolated = throwawayDatabaseRunArgs(7, 'nonce-7');
    expect(isolated).toContain('--network');
    expect(isolated).toContain('container:isolated-pause');
    expect(isolated).toContain(`/tmp/rzpg-7:/var/run/postgresql`);
    expect(isolated).not.toContain('-p');
  } finally {
    if (previous === undefined) delete process.env.REZICS_ISOLATED_STACK_CONTAINER;
    else process.env.REZICS_ISOLATED_STACK_CONTAINER = previous;
  }
});

test('a derived docker run spawn timeout reaps the nonce, retries once, then keeps the second failure', () => {
  const calls: string[][] = [];
  const docker = (args: string[]): string => {
    calls.push(args);
    if (args[0] === 'run') throw Object.assign(new Error('spawnSync docker ETIMEDOUT'), { code: 'ETIMEDOUT' });
    return args[0] === 'ps' ? 'created-unstarted' : '';
  };
  expect(() => startThrowawayDatabaseContainer(7, 'nonce-fail', docker)).toThrow(/ETIMEDOUT/);
  const runs = calls.filter((args) => args[0] === 'run');
  expect(runs).toHaveLength(2);
  expect(runs[0]).toContain(`${KERNEL_DERIVED_NONCE_LABEL}=nonce-fail`);
  expect(calls[1]).toEqual(['ps', '-aq', '--filter', `label=${KERNEL_DERIVED_NONCE_LABEL}=nonce-fail`]);
  expect(calls[2]).toEqual(['rm', '-f', '-v', 'created-unstarted']);
  const retryNonce = runs[1]!
    .find((arg, index) => runs[1]![index - 1] === '--label' && arg.startsWith(`${KERNEL_DERIVED_NONCE_LABEL}=`))
    ?.slice(`${KERNEL_DERIVED_NONCE_LABEL}=`.length);
  expect(retryNonce).toBeDefined();
  expect(retryNonce).not.toBe('nonce-fail');
});

test('stale derived databases whose owner pid is gone are removed with their volumes', () => {
  const calls: string[][] = [];
  const docker = (args: string[]): string => {
    calls.push(args);
    return args[0] === 'ps' ? 'dead-derived 2147483647' : '';
  };
  cleanupStale('derived', docker);
  expect(calls[0]).toEqual([
    'ps',
    '-a',
    '--filter',
    'label=rezics.kernel.derived.pid',
    '--format',
    '{{.ID}} {{.Label "rezics.kernel.derived.pid"}}',
  ]);
  expect(calls[1]).toEqual(['rm', '-f', '-v', 'dead-derived']);
});
