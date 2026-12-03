import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { main, runHostTests, runWebHostTests, webReleaseHostCommand } from '../scripts/check.ts';
import {
  readWebTestSelectionContext,
  resolveWebTestSelection,
  selectedWebTestFiles,
  webTestNamePatterns,
} from '../scripts/selection.ts';
import { prebuiltSitemapFixtureEnv, releaseWebOutputEnv } from '../scripts/bundled-web-startup.ts';
import { testCommand } from '../../../scripts/test-lanes.ts';

const app = resolve(import.meta.dir, '..');
const root = resolve(app, '../..');
mkdirSync(join(root, '.temp'), { recursive: true });
const temporary = mkdtempSync(join(root, '.temp/web-host-placement-'));

afterAll(() => rmSync(temporary, { recursive: true, force: true }));

type Route = { file: string; placement: 'auth-lane' | 'raw-host' };

function hostFiles(directory = app): string[] {
  return [...new Set(new Bun.Glob('tests/**/*.host.test.ts').scanSync({ cwd: directory }))].sort();
}

function packageTokens(script: string): string[] {
  return (script.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((part) => part.replace(/^(['"])(.*)\1$/, '$2'));
}

test('release qualification reaches admission with a closed native HTTP selection', async () => {
  const previousExit = process.exitCode;
  try {
    await main(['--release'], {
      route: async (run) => {
        expect(run.cwd).toBe(app);
        expect(run.command).toEqual(['bun', 'scripts/check.ts', '--release']);
        expect(run.returns).toEqual(['apps/web/.cache/check-timings.json']);
        return 0;
      },
    });
  } finally {
    process.exitCode = previousExit;
  }
  await expect(main(['--release', '--stories'])).rejects.toThrow('Usage: bun run check:release');
  const command = webReleaseHostCommand();
  expect(command).toContain('--config=./bunfig.host.toml');
  const files = selectedWebTestFiles(command);
  expect(files).toEqual(['./tests/native/stack.host.test.ts', './tests/native/search-stack.host.test.ts']);
  const pattern = new RegExp(webTestNamePatterns(command)[0]!);
  for (const file of files) {
    const source = readFileSync(resolve(app, file), 'utf8');
    expect(source.match(new RegExp(pattern.source, 'g'))).toHaveLength(1);
  }
});

test.each([
  ['tests/native/first-public-personal.host.test.ts', '^W17 ', undefined],
  ['tests/native/first-public-community.host.test.ts', '^CI-QA-02 ', undefined],
  [
    'tests/native/web-publication-outcomes.host.test.ts',
    'public-discovery-and-cache: robots and every sitemap shard publish exactly eligible native feed URLs$',
    '1',
  ],
  [
    'tests/native/web-publication-outcomes.host.test.ts',
    'stale slug redirects to the canonical localized slug$',
    undefined,
  ],
] as const)('prebuilds %s with selector %s before starting the fixture', async (file, pattern, sitemap) => {
  const selection = resolveWebTestSelection(['--host', file, '--test-name-pattern', pattern], {
    rootDirectory: root,
    appDirectory: app,
    invocationDirectory: app,
    commandKind: 'web-check',
    source: 'apps/web/scripts/check.ts',
  });
  let output: string | undefined;
  const commands: string[] = [];
  await runWebHostTests(
    { NATIVE_WEB_BUNDLED_CLIENT: 'prebuild' },
    {
      execute: async (label, command, args, env, cwd) => {
        commands.push(label);
        expect(cwd).toBe(app);
        expect(env.NATIVE_WEB_BUNDLED_CLIENT).toBe('1');
        expect(env[prebuiltSitemapFixtureEnv]).toBe(sitemap);
        expect(env.NATIVE_WEB_SITEMAP_EXPORT_TOKEN).toBeUndefined();
        if (label === 'production Worker build') {
          expect([command, ...args]).toEqual(['bun', 'run', 'dev', '--build-bundled']);
          expect(env.REZICS_TEST_RUNTIME).toBe('1');
          output = env[releaseWebOutputEnv]!;
          writeFileSync(join(output, 'built'), 'worker');
        } else {
          expect(env[releaseWebOutputEnv]).toBe(output);
          expect(readFileSync(join(output!, 'built'), 'utf8')).toBe('worker');
          expect(selectedWebTestFiles([command, ...args])).toEqual([`./${file}`]);
          expect(webTestNamePatterns([command, ...args])).toEqual([pattern]);
        }
      },
    },
    selection,
  );
  expect(commands).toEqual(['production Worker build', 'host tests']);
  expect(existsSync(output!)).toBe(false);
});

test('the host command used by the general Web check routes Auth through its owned database lane', async () => {
  const packageJson = JSON.parse(readFileSync(resolve(app, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  const routeCounts = new Map<string, Route['placement'][]>();
  const record = (file: string, placement: Route['placement']) => {
    const routes = routeCounts.get(file) ?? [];
    routes.push(placement);
    routeCounts.set(file, routes);
  };
  let placements = 0;
  let commands = 0;

  await runHostTests(
    { GOAL_TASK_ID: 'web-host-placement', WEB_TEST_MARKER: 'preserved' },
    async (run, local, env) => {
      placements += 1;
      expect(env.WEB_TEST_MARKER).toBe('preserved');
      expect(run.command).toEqual(['bun', 'run', 'test:host']);
      return local({ REZICS_STACK_SLOT: '1' });
    },
    async (label, command, args, env) => {
      commands += 1;
      expect([label, command, ...args]).toEqual(['host tests', 'bun', 'run', 'test:host']);
      expect(env).toMatchObject({ WEB_TEST_MARKER: 'preserved', REZICS_STACK_SLOT: '1' });

      const dispatch = packageTokens(packageJson.scripts['test:host']!);
      if (dispatch[0] !== 'bun') throw new Error(`Unsupported test:host command: ${packageJson.scripts['test:host']}`);

      if (dispatch[1] === 'scripts/check.ts' && dispatch[2] === '--host') {
        const check = (await import('../scripts/check.ts')) as unknown as {
          main(
            args: string[],
            runtime: {
              hostTests: {
                directory: string;
                runAuthBinding: () => Promise<void>;
                runNative: (files: string[]) => Promise<void>;
              };
            },
          ): Promise<void>;
        };
        await check.main(dispatch.slice(2), {
          hostTests: {
            directory: app,
            runAuthBinding: async () => record('tests/auth-binding.host.test.ts', 'auth-lane'),
            runNative: async (files) => files.forEach((file) => record(file, 'raw-host')),
          },
        });
        return;
      }

      if (dispatch[1] === 'test') {
        // Model the package runner's test invocation after its shell expands the existing host-file glob.
        for (const file of hostFiles()) record(file, 'raw-host');
        return;
      }

      throw new Error(`Unsupported test:host command: ${packageJson.scripts['test:host']}`);
    },
  );

  const files = hostFiles();
  expect(placements).toBe(1);
  expect(commands).toBe(1);
  expect([...routeCounts.keys()].sort()).toEqual(files);
  for (const file of files) expect(routeCounts.get(file)).toHaveLength(1);
  expect(routeCounts.get('tests/auth-binding.host.test.ts')).toEqual(['auth-lane']);
  expect([...routeCounts].filter(([, routes]) => routes.includes('auth-lane'))).toHaveLength(1);
});

test('discovers a newly added host file and routes every selected file exactly once', async () => {
  const directory = join(temporary, 'discovery');
  const tests = join(directory, 'tests');
  mkdirSync(join(tests, 'native', 'deeper'), { recursive: true });
  mkdirSync(join(directory, 'other'), { recursive: true });
  const selected = [
    'tests/auth-binding.host.test.ts',
    'tests/check-fresh.host.test.ts',
    'tests/native/deeper/stack.host.test.ts',
    'tests/native/native-purchases.host.test.ts',
  ];
  for (const file of selected) writeFileSync(join(directory, file), '');
  writeFileSync(join(tests, 'ordinary.test.ts'), '');
  writeFileSync(join(tests, 'native', 'helper.ts'), '');
  writeFileSync(join(directory, 'other', 'outside.host.test.ts'), '');

  let authRuns = 0;
  const nativeRuns: string[][] = [];
  const nativeEnvironments: Array<string | undefined> = [];
  await runWebHostTests(
    { WEB_TEST_MARKER: 'preserved' },
    {
      directory,
      runAuthBinding: async (env) => {
        authRuns += 1;
        expect(env.WEB_TEST_MARKER).toBe('preserved');
      },
      runNative: async (files, env) => {
        nativeEnvironments.push(env.WEB_TEST_MARKER);
        nativeRuns.push(files);
      },
    },
  );

  expect(authRuns).toBe(1);
  expect(nativeEnvironments).toEqual(['preserved']);
  expect(nativeRuns).toEqual([
    [
      'tests/check-fresh.host.test.ts',
      'tests/native/deeper/stack.host.test.ts',
      'tests/native/native-purchases.host.test.ts',
    ],
  ]);
  expect([...selected].sort()).toEqual(['tests/auth-binding.host.test.ts', ...nativeRuns[0]!].sort());
});

test('the explicit Auth-only entry stays focused and propagates a lane failure', async () => {
  let authRuns = 0;
  await main(['--auth-binding-host'], {
    authBindingHostTest: async () => {
      authRuns += 1;
    },
    hostTests: {
      directory: join(temporary, 'missing'),
      runAuthBinding: async () => {
        throw new Error('general host dispatch must not run');
      },
    },
  });
  expect(authRuns).toBe(1);

  await expect(
    main(['--auth-binding-host'], {
      authBindingHostTest: async () => {
        throw new Error('auth lane failed');
      },
    }),
  ).rejects.toThrow('auth lane failed');
  await expect(main(['--auth-binding-host', 'tests/auth-binding.host.test.ts'])).rejects.toThrow(
    '--auth-binding-host accepts Bun test options, not file selectors',
  );

  let authArguments: string[] = [];
  await main(
    [
      '--auth-binding-host',
      '--timeout',
      '12345',
      '--preload',
      'apps/web/tests/native/option-value.test.ts',
      '--test-name-pattern',
      'binding',
    ],
    {
      route: async () => null,
      authBindingHostTest: async (_env, arguments_) => {
        authArguments = arguments_;
      },
    },
  );
  expect(authArguments).toEqual([
    '--timeout',
    '12345',
    '--preload',
    'apps/web/tests/native/option-value.test.ts',
    '--test-name-pattern',
    'binding',
  ]);
  expect(testCommand('apps/web/tests/auth-binding.host.test.ts', 'auth-report.xml', undefined, authArguments)).toEqual([
    'test',
    '--timeout',
    '12345',
    '--reporter=junit',
    '--reporter-outfile=auth-report.xml',
    '--dots',
    '--preload',
    'apps/web/tests/native/option-value.test.ts',
    '--test-name-pattern',
    'binding',
    './apps/web/tests/auth-binding.host.test.ts',
  ]);
});

test('Auth and native host failures remain nonzero and the Auth lane cleanup runs', async () => {
  const directory = join(temporary, 'failures');
  const tests = join(directory, 'tests');
  mkdirSync(join(tests, 'native'), { recursive: true });
  writeFileSync(join(tests, 'auth-binding.host.test.ts'), '');
  writeFileSync(join(tests, 'native-failure.host.test.ts'), '');
  writeFileSync(join(tests, 'native', 'nested-failure.host.test.ts'), '');
  let cleanup = false;
  let nativeRun = false;

  await expect(
    runWebHostTests(
      { WEB_TEST_MARKER: 'preserved' },
      {
        directory,
        runAuthBinding: async () => {
          try {
            throw new Error('auth lane failed');
          } finally {
            cleanup = true;
          }
        },
        runNative: async (files, env) => {
          nativeRun = true;
          expect(env.WEB_TEST_MARKER).toBe('preserved');
          expect(files).toEqual(['tests/native-failure.host.test.ts', 'tests/native/nested-failure.host.test.ts']);
          throw new Error('native host test failed: tests/native/nested-failure.host.test.ts');
        },
      },
    ),
  ).rejects.toThrow(/auth lane failed[\s\S]*native host test failed: tests\/native\/nested-failure\.host\.test\.ts/);

  expect(cleanup).toBe(true);
  expect(nativeRun).toBe(true);
});

test('selected host files retain repository or Web argv through placement and Bun runs them from apps/web', async () => {
  const selectionDirectory = mkdtempSync(join(app, '.temp/web-host-selection-'));
  const tests = join(selectionDirectory, 'tests', 'native');
  const marker = join(selectionDirectory, 'executed.txt');
  mkdirSync(tests, { recursive: true });
  for (const name of [
    'selected.host.test.ts',
    'selected-sibling.host.test.ts',
    'glob-one.host.test.ts',
    'glob-two.host.test.ts',
  ]) {
    writeFileSync(
      join(tests, name),
      `import { appendFileSync } from 'node:fs';
import { expect, test } from 'bun:test';
import { env } from 'cloudflare:workers';
import { semanticRenderPort } from '../../../../src/features/pages/subject-page-application';
test(${JSON.stringify(name)}, () => {
  expect(env).toEqual({});
  expect(semanticRenderPort).toThrow('Subject page Semantic render port is not installed');
  appendFileSync(${JSON.stringify(marker)}, ${JSON.stringify(`${name}\n`)});
});
`,
    );
  }

  const observed: Array<{ cwd: string; argv: string[]; files: string[]; source: string; invocationCwd: string }> = [];
  const executeSelection = async (selector: string, invocationDirectory: string, runChild = false) => {
    await main(['--host', selector], {
      invocationDirectory,
      route: async (run, env) => {
        const selection = readWebTestSelectionContext(env)!;
        observed.push({
          cwd: run.cwd,
          argv: selection.originalArgv,
          files: selection.selectedFiles,
          source: selection.source,
          invocationCwd: selection.invocationCwd,
        });
        expect(run.cwd).toBe(app);
        expect(run.command).toEqual(['bun', 'scripts/check.ts', '--routed-selection']);
        expect(selection.normalizedArgv[0]).toBe('--host');
        return null;
      },
      hostTests: {
        runNative: async (files, env, execution) => {
          expect(execution.cwd).toBe(app);
          expect(execution.command).toEqual([
            'bun',
            'test',
            '--path-ignore-patterns=node_modules/**',
            '--config=./bunfig.host.toml',
            ...files.map((file) => `./${file}`),
          ]);
          if (!runChild) return;
          const childEnvironment = { ...env };
          delete childEnvironment.REZICS_WEB_TEST_SELECTION_CONTEXT;
          const result = Bun.spawnSync([process.execPath, ...execution.command.slice(1)], {
            cwd: execution.cwd,
            env: childEnvironment,
            stdout: 'pipe',
            stderr: 'pipe',
          });
          expect(result.exitCode, result.stderr.toString()).toBe(0);
        },
      },
    });
  };

  try {
    const relativeToRoot = `apps/web/${relative(app, selectionDirectory)}/tests/native/selected.host.test.ts`;
    const relativeToWeb = `${relative(app, selectionDirectory)}/tests/native/selected.host.test.ts`;
    const absolute = join(tests, 'selected.host.test.ts');
    const quotedGlob = `apps/web/${relative(app, selectionDirectory)}/tests/native/glob-*.host.test.ts`;
    const absoluteGlob = join(tests, 'glob-*.host.test.ts');
    await executeSelection(relativeToRoot, root);
    await executeSelection(relativeToWeb, app);
    await executeSelection(absolute, app);
    await executeSelection(quotedGlob, root, true);
    await executeSelection(absoluteGlob, app);

    expect(observed.map(({ cwd }) => cwd)).toEqual([app, app, app, app, app]);
    expect(observed.map(({ invocationCwd }) => invocationCwd)).toEqual([root, app, app, root, app]);
    expect(observed.map(({ source }) => source)).toEqual(Array(5).fill('apps/web/scripts/check.ts'));
    expect(observed.map(({ files }) => files)).toEqual([
      [relative(app, join(tests, 'selected.host.test.ts'))],
      [relative(app, join(tests, 'selected.host.test.ts'))],
      [relative(app, join(tests, 'selected.host.test.ts'))],
      [relative(app, join(tests, 'glob-one.host.test.ts')), relative(app, join(tests, 'glob-two.host.test.ts'))],
      [relative(app, join(tests, 'glob-one.host.test.ts')), relative(app, join(tests, 'glob-two.host.test.ts'))],
    ]);
    expect(observed.map(({ argv }) => argv)).toEqual([
      ['--host', relativeToRoot],
      ['--host', relativeToWeb],
      ['--host', absolute],
      ['--host', quotedGlob],
      ['--host', absoluteGlob],
    ]);
    expect(readFileSync(marker, 'utf8').trim().split('\n').sort()).toEqual([
      'glob-one.host.test.ts',
      'glob-two.host.test.ts',
    ]);
  } finally {
    rmSync(selectionDirectory, { recursive: true, force: true });
  }
});

test('focused Web fixtures recognize both forms of the exact name selector', () => {
  const name = '^a focused private return$';
  expect(webTestNamePatterns(['--host', 'path.test.ts', '--test-name-pattern', name])).toEqual([name]);
  expect(webTestNamePatterns([`--test-name-pattern=${name}`, '--', '-t', 'unrelated'])).toEqual([name]);
});
