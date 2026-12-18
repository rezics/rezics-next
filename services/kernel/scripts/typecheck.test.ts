import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'bun:test';
import { withCommandPhase } from './command-phases.ts';
import { prepareReyloAnalysisCache } from './reylo-cache.ts';
import { runKernelTypecheck } from './typecheck.ts';

test('generation-only client emission uses the admitted compiler database and return tree', async () => {
  const databaseUrl = 'postgres://rezics:rezics@127.0.0.1:5432/rezics';
  const events: string[] = [];
  const status = await runKernelTypecheck(
    {},
    {
      recognize: () => ({
        outcome: 'admitted',
        runId: 'kernel-generation-only-test',
        scope: 'kernel-generation-only-test.scope',
        supervisor: { pid: 1, started: '1', group: 1 },
      }),
      outputTree: async (_root, run) => {
        events.push('return tree');
        return run();
      },
      withThrowawayDatabase: async (run, options) => {
        expect(options).toEqual({ analysis: false });
        events.push('compiler database');
        return run({ DATABASE_URL: databaseUrl });
      },
      typecheck: async (env, emitClient, emitSchema, emitOpenApi, _prepareSqlAnalysis, generationOnly) => {
        expect(env.DATABASE_URL).toBe(databaseUrl);
        expect([emitClient, emitSchema, emitOpenApi, generationOnly]).toEqual([true, undefined, false, true]);
        events.push('generation');
        return 0;
      },
    },
    ['--generate-only', '--emit-client'],
  );

  expect(status).toBe(0);
  expect(events).toEqual(['return tree', 'compiler database', 'generation']);
});

test('Kernel typecheck reuses SQL analysis, keeps diagnostics, and scopes invalidation to changed inputs', async () => {
  const repository = mkdtempSync(join(tmpdir(), 'kernel-typecheck-cache-'));
  const workspace = join(repository, 'services/kernel');
  const cacheRoot = join(repository, 'cache');
  const bin = join(repository, 'bin');
  const diagnosticsFile = join(repository, 'diagnostics.txt');
  const phasesFile = join(repository, 'command-phases.tsv');
  mkdirSync(join(workspace, 'src'), { recursive: true });
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(workspace, 'src/first.sql'), 'select 1;\n');
  writeFileSync(join(workspace, 'src/second.sql'), 'select 2;\n');
  const tsc = join(bin, 'tsc');
  writeFileSync(
    tsc,
    '#!/bin/sh\n[ -n "$REYLO_CONFIG" ] || exit 9\n[ -z "$DATABASE_URL" ] || exit 9\nprintf \'%s\\n\' \'services/kernel/src/query.ts(12,3): error TS2345: same cold/warm diagnostic\' > "$DIAGNOSTIC_FILE"\nexit 2\n',
  );
  chmodSync(tsc, 0o755);
  const emitter = join(bin, 'bun');
  writeFileSync(
    emitter,
    '#!/bin/sh\n[ -n "$DATABASE_URL" ] || exit 9\n[ "$1" = scripts/client.ts ] || exit 9\nexit 0\n',
  );
  chmodSync(emitter, 0o755);
  let dumps = {
    'db/schema.sql': 'create table first (id integer);',
    'db/access/schema.sql': 'create table second (id integer);',
  };
  const generated: string[][] = [];
  const diagnostics = ['services/kernel/src/query.ts(12,3): error TS2345: same cold/warm diagnostic'];
  const analysisResults: { analyzed: number; total: number }[] = [];
  let phaseClock = 0n;
  const phaseEnv = { REZICS_CHECK_PHASES: phasesFile };
  const options = {
    repository,
    workspace,
    cacheRoot,
    identity: () => 'fixed-toolchain',
    schemaDumps: () => ({ ...dumps }),
    generate: async (files: readonly string[], configFile: string) => {
      expect(readFileSync(configFile, 'utf8')).toContain('direct_url:');
      generated.push([...files]);
      const configDirectory = dirname(configFile);
      const output = join(configDirectory, 'reylo/.cache/queries');
      mkdirSync(output, { recursive: true });
      for (const file of files)
        writeFileSync(join(output, `${randomUUID()}.json`), readFileSync(join(workspace, file)));
      return { status: 0, stdout: '', stderr: '' };
    },
  };
  const check = async (emitClient = false) => {
    const status = await runKernelTypecheck(
      {
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        DATABASE_URL: 'postgres://rezics:rezics@127.0.0.1:5432/rezics',
        KERNEL_DATABASE_CONTAINER: 'fixture-container',
        DIAGNOSTIC_FILE: diagnosticsFile,
        REZICS_CHECK_PHASES: phasesFile,
      },
      {
        recognize: () => ({
          outcome: 'admitted',
          runId: 'fixture',
          scope: 'fixture.scope',
          supervisor: { pid: 1, started: '1', group: 1 },
        }),
        outputTree: async (_root, command) => command(),
        assertCompilerDatabaseReady: async (container, url) => {
          expect(container).toBe('fixture-container');
          expect(url).toBe('postgres://rezics:rezics@127.0.0.1:5432/rezics');
        },
        prepareSqlAnalysis: async (env) => {
          const prepared = await prepareReyloAnalysisCache(env, options);
          analysisResults.push({ analyzed: prepared.analyzedFiles, total: prepared.totalFiles });
          return prepared;
        },
      },
      emitClient ? ['--emit-client'] : [],
    );
    return { status, ...analysisResults.at(-1)!, diagnostics: [readFileSync(diagnosticsFile, 'utf8').trim()] };
  };

  try {
    await withCommandPhase(
      'database-image',
      () => undefined,
      phaseEnv,
      () => (phaseClock += 1_000_000_000n),
    );
    await withCommandPhase(
      'migrations',
      () => undefined,
      phaseEnv,
      () => (phaseClock += 1_000_000_000n),
    );
    const cold = await check();
    const warm = await check();
    expect(cold).toEqual({ status: 2, analyzed: 2, total: 2, diagnostics });
    expect(warm).toEqual({ status: 2, analyzed: 0, total: 2, diagnostics });
    expect(generated).toEqual([['src/first.sql', 'src/second.sql']]);

    writeFileSync(join(workspace, 'src/first.sql'), 'select 10;\n');
    expect((await check()).analyzed).toBe(1);
    expect(generated.at(-1)).toEqual(['src/first.sql']);

    dumps = { ...dumps, 'db/access/schema.sql': 'create table second (id bigint);' };
    expect((await check()).analyzed).toBe(2);
    expect(generated.at(-1)).toEqual(['src/first.sql', 'src/second.sql']);

    for (const pointer of new Bun.Glob('reylo-kernel/*/*/current').scanSync({ cwd: cacheRoot }))
      writeFileSync(join(cacheRoot, pointer), 'invalid snapshot id\n');
    expect((await check()).analyzed).toBe(2);
    expect(generated.at(-1)).toEqual(['src/first.sql', 'src/second.sql']);

    const open = new Map<string, number>();
    const durations: Record<string, number> = {};
    for (const line of readFileSync(phasesFile, 'utf8').trim().split('\n')) {
      const [phase, edge, timestamp] = line.split('\t');
      if (edge === 'start') open.set(phase!, Number(timestamp));
      else {
        const started = open.get(phase!);
        expect(started).toBeDefined();
        open.delete(phase!);
        durations[phase!] = (durations[phase!] ?? 0) + (Number(timestamp) - started!);
      }
    }
    // Emission keeps its database while the following tsc still uses database-free cached analysis.
    expect((await check(true)).status).toBe(2);
    expect(open.size).toBe(0);
    for (const phase of ['database-image', 'migrations', 'sql-analysis', 'typecheck'])
      expect(durations[phase]).toBeGreaterThan(0);
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
});

test('Auth SQL preparation reuses the Kernel snapshot and invalidates either workspace or its schema', async () => {
  const repository = mkdtempSync(join(tmpdir(), 'auth-typecheck-cache-'));
  const kernel = join(repository, 'services/kernel');
  const auth = join(repository, 'services/auth');
  const cacheRoot = join(repository, 'cache');
  mkdirSync(join(kernel, 'src'), { recursive: true });
  mkdirSync(join(auth, 'src'), { recursive: true });
  writeFileSync(join(kernel, 'src/kernel-query.sql'), 'select 1;\n');
  writeFileSync(join(auth, 'src/auth-query.sql'), 'select 2;\n');

  const env = {
    DATABASE_URL: 'postgres://rezics:rezics@127.0.0.1:5432/rezics',
    KERNEL_DATABASE_CONTAINER: 'compiler-container',
  };
  let schema = 'create table auth_query (id integer);';
  const generated: string[][] = [];
  const identity = (_repository: string, workspace: string): string =>
    workspace === kernel ? 'kernel-toolchain' : 'auth-toolchain';
  const common = {
    repository,
    cacheRoot,
    identity,
    schemaWorkspace: kernel,
    schemaDumps: () => ({ 'db/combined.sql': schema }),
    generate: async (files: readonly string[], config: string) => {
      generated.push([...files]);
      const queries = join(dirname(config), 'reylo/.cache/queries');
      mkdirSync(queries, { recursive: true });
      writeFileSync(join(queries, `entry-${generated.length}.json`), JSON.stringify({ files }));
      return { status: 0, stdout: '', stderr: '' };
    },
  };
  const prepareKernel = () =>
    prepareReyloAnalysisCache(env, { ...common, workspace: kernel, sourceWorkspaces: [kernel] });
  const prepareAuth = () =>
    prepareReyloAnalysisCache(env, {
      ...common,
      workspace: auth,
      sourceWorkspaces: [auth, kernel],
      seedWorkspace: kernel,
    });

  try {
    const kernelAnalysis = await prepareKernel();
    expect(kernelAnalysis.analyzedFiles).toBe(1);
    kernelAnalysis.dispose();

    const coldAuth = await prepareAuth();
    expect(coldAuth).toMatchObject({ available: true, analyzedFiles: 1, totalFiles: 2 });
    expect(generated).toEqual([['src/kernel-query.sql'], ['src/auth-query.sql']]);
    coldAuth.dispose();

    const warmAuth = await prepareAuth();
    expect(warmAuth).toMatchObject({ available: true, analyzedFiles: 0, totalFiles: 2 });
    warmAuth.dispose();
    expect(generated).toHaveLength(2);

    writeFileSync(join(auth, 'src/auth-query.sql'), 'select 20;\n');
    const changedAuth = await prepareAuth();
    expect(changedAuth.analyzedFiles).toBe(1);
    expect(generated.at(-1)).toEqual(['src/auth-query.sql']);
    changedAuth.dispose();

    writeFileSync(join(kernel, 'src/kernel-query.sql'), 'select 10;\n');
    const changedKernel = await prepareAuth();
    expect(changedKernel.analyzedFiles).toBe(1);
    expect(generated.at(-1)).toEqual(['../kernel/src/kernel-query.sql']);
    changedKernel.dispose();

    schema = 'create table auth_query (id bigint);';
    const invalidated = await prepareAuth();
    expect(invalidated).toMatchObject({ available: true, analyzedFiles: 2, totalFiles: 2 });
    expect(generated.at(-1)).toEqual(['src/auth-query.sql', '../kernel/src/kernel-query.sql']);
    invalidated.dispose();

    const explicitOwner = await prepareAuthWithConfig();
    expect(explicitOwner).toMatchObject({ available: false, environment: { REYLO_CONFIG: '.reylo.yaml' } });
    explicitOwner.dispose();
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }

  function prepareAuthWithConfig() {
    return prepareReyloAnalysisCache(
      { ...env, REYLO_CONFIG: '.reylo.yaml' },
      { ...common, workspace: auth, sourceWorkspaces: [auth, kernel], seedWorkspace: kernel },
    );
  }
});
