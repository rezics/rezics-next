import { bunCheckArgs } from '../../../scripts/bun-check.ts';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMigrations } from 'better-auth/db/migration';
import { Pool } from 'pg';
import type { CandidateSourceManifest } from '../../../scripts/check-source.ts';
import { capture, runLaneSuite } from '../../../scripts/test-lanes.ts';
import { validateKernelMigrationVersions } from '../../kernel/scripts/migration-versions.ts';
import { betterAuthSchemaOptions } from '../src/better-auth.ts';
import {
  databaseCheck,
  kernelTemplateUrl,
  KERNEL_TEMPLATE_DATABASE,
  migrate,
  migrateKernelTemplate,
  ownDatabase,
  run,
  schemaDump,
  TEMPLATE_DATABASE,
  withCompilerSchema,
} from './database.ts';
import { disposeDevelopmentNative, prepareDevelopmentNative } from './dev-stack-native.ts';

type CheckPlan = { files: string[] | null; tests: string[]; testArguments?: string[] };

const bunFlagsWithValue = new Set([
  '--timeout',
  '--preload',
  '--rerun-each',
  '--retry',
  '--coverage-reporter',
  '--coverage-dir',
  '--test-name-pattern',
  '--reporter',
  '--reporter-outfile',
  '--max-concurrency',
  '--path-ignore-patterns',
  '--changed',
  '--seed',
  '--shard',
  '--timings',
  '--parallel-delay',
  '--parallel',
  '-t',
]);

function checkArguments(args: readonly string[]): { paths: string[]; testArguments: string[] } {
  const paths: string[] = [];
  const testArguments: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]!;
    if (argument === '--') {
      testArguments.push(argument, ...args.slice(index + 1));
      break;
    }
    if (argument.startsWith('-')) {
      testArguments.push(argument);
      if (bunFlagsWithValue.has(argument) && index + 1 < args.length) testArguments.push(args[++index]!);
      continue;
    }
    paths.push(argument);
  }
  return { paths, testArguments };
}

function moduleTests(moduleDirectory: string): string[] {
  return Array.from(new Bun.Glob('test/**/*.test.ts').scanSync({ cwd: moduleDirectory })).sort();
}

function pathIsWithin(parent: string, candidate: string): boolean {
  const path = relative(parent, candidate);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

/** Follow local fixture imports only. Pure Auth tests do not pay for Kernel SQL analysis. */
export function nativeKernelTests(files: readonly string[], directory: string): Set<string> {
  const entry = resolve(directory, 'test/support/native-kernel.ts');
  const sources = new Set(
    Array.from(new Bun.Glob('test/**/*.ts').scanSync({ cwd: directory }), (file) => resolve(directory, file)),
  );
  const parser = new Bun.Transpiler({ loader: 'ts', target: 'bun' });
  const imports = new Map<string, string[]>();
  const selected = new Set<string>();
  for (const file of files) {
    const pending = new Set([resolve(directory, file)]);
    for (const source of pending) {
      if (source === entry) {
        selected.add(file);
        break;
      }
      if (!imports.has(source)) {
        const direct = parser
          .scanImports(readFileSync(source, 'utf8'))
          .filter(({ path }) => path.startsWith('.'))
          .map(({ path }) => resolve(dirname(source), path))
          .filter((path) => sources.has(path));
        imports.set(source, direct);
      }
      for (const dependency of imports.get(source)!) pending.add(dependency);
    }
  }
  return selected;
}

export function checkPlan(args: string[], moduleDirectory: string, options: { testsOnly?: boolean } = {}): CheckPlan {
  const root = resolve(moduleDirectory);
  const allTests = moduleTests(root);
  if (args.length === 0) {
    if (options.testsOnly) throw new Error('Auth tests-only mode requires explicit test files');
    return { files: null, tests: allTests };
  }
  const { paths: selections, testArguments } = checkArguments(args);
  if (!selections.length) {
    if (options.testsOnly) throw new Error('Auth tests-only mode requires explicit test files');
    return { files: null, tests: allTests, ...(testArguments.length ? { testArguments } : {}) };
  }

  let rootRealPath: string | null;
  try {
    rootRealPath = realpathSync(root);
  } catch {
    rootRealPath = null;
  }
  const files = new Set<string>();
  for (const argument of selections) {
    const normalized = resolve(root, argument.startsWith('./') ? argument.slice(2) : argument);
    if (!rootRealPath || !pathIsWithin(root, normalized)) {
      throw new Error(`Check path must name an existing file inside ${moduleDirectory}: ${argument}`);
    }

    try {
      if (!statSync(normalized).isFile() || !pathIsWithin(rootRealPath, realpathSync(normalized))) {
        throw new Error();
      }
    } catch {
      throw new Error(`Check path must name an existing file inside ${moduleDirectory}: ${argument}`);
    }

    files.add(relative(root, normalized).split(sep).join('/'));
  }

  const sortedFiles = Array.from(files).sort();
  const testFiles = new Set(allTests);
  const plan = {
    files: sortedFiles,
    tests: sortedFiles.filter((file) => testFiles.has(file)),
    ...(testArguments.length ? { testArguments } : {}),
  };
  if (options.testsOnly && (plan.tests.length === 0 || plan.tests.length !== plan.files.length))
    throw new Error('Auth tests-only mode requires explicit test files');
  return plan;
}

type CheckStage = { name: string; after?: readonly string[]; run: () => unknown };

export async function runAuthCheckStages(stages: readonly CheckStage[]): Promise<void> {
  const passed = new Set<string>();
  const issues: string[] = [];
  for (const stage of stages) {
    const blocked = stage.after?.filter((name) => !passed.has(name)) ?? [];
    if (blocked.length) {
      issues.push(`${stage.name}: unrun (requires ${blocked.join(', ')})`);
      continue;
    }
    try {
      await stage.run();
      passed.add(stage.name);
    } catch (error) {
      issues.push(`${stage.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (issues.length) throw new Error(`Auth check results:\n${issues.join('\n')}`);
}

function authFileProgressSource(directory: string, run: string | undefined) {
  const fileDigests = new Map<string, string>();
  let source: { run: string; revision?: string; sourceSha256?: string } | undefined;
  if (run && /^[a-zA-Z0-9-]+$/.test(run)) {
    source = { run };
    try {
      const path = resolve(directory, '../../.temp/check-host', `source-manifest-${run}.json`);
      const manifest = JSON.parse(readFileSync(path, 'utf8')) as CandidateSourceManifest;
      if (/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(manifest.head) && /^[a-f0-9]{64}$/.test(manifest.sourceSha256)) {
        source = { run, revision: manifest.head, sourceSha256: manifest.sourceSha256 };
        const prefix = 'services/auth/';
        for (const entry of Array.isArray(manifest.entries) ? manifest.entries : []) {
          if (entry?.kind === 'file' && entry.path.startsWith(prefix) && /^[a-f0-9]{64}$/.test(entry.sha256)) {
            fileDigests.set(entry.path.slice(prefix.length), entry.sha256);
          }
        }
      }
    } catch {
      // A direct check can report progress without a prepared source manifest.
    }
  }
  return (file: string) => ({ ...source, fileSha256: fileDigests.get(file) });
}

if (import.meta.main) {
  const directory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const originalArgs = process.argv.slice(2);
  const testsOnly = originalArgs[0] === '--tests-only';
  const args = testsOnly ? originalArgs.slice(1) : originalArgs;
  // A bad path is reported here, before any stack is started or a host is asked.
  const plan = checkPlan(args, directory, { testsOnly });
  validateKernelMigrationVersions(resolve(directory, '../kernel'), new Date());
  process.exitCode = await databaseCheck(['bun', 'scripts/check.ts', ...originalArgs], async () => {
    const database = ownDatabase();
    try {
      const env = { ...process.env, AUTH_TEST_DATABASE_URL: database.url };
      // ownDatabase applies Auth once. Reapply it here to verify the migration contract.
      const migration = 'Auth migration';
      const template = 'Kernel test template';
      const stages: CheckStage[] = [
        { name: migration, run: () => migrate(database.url) },
        {
          name: 'schema dump',
          after: [migration],
          run: async () => {
            if (schemaDump(database.url, database) !== (await Bun.file('db/schema.sql').text()))
              throw new Error('Auth schema dump differs; run db dump against a freshly migrated separate database');
          },
        },
        {
          name: 'installed Better Auth schema',
          after: [migration],
          run: async () => {
            const pool = new Pool({ connectionString: database.url });
            try {
              const shape = await getMigrations(
                betterAuthSchemaOptions(pool, 'https://auth.invalid', 'schema-verification-only-secret-32-bytes'),
              );
              // Report model differences on the disposable database, without schema SQL or row values.
              const issues = [
                ...shape.toBeCreated.map(({ table }) => `missing table ${table}`),
                ...shape.toBeAdded.map(
                  ({ table, fields }) => `missing columns ${table} (${Object.keys(fields).join(', ')})`,
                ),
                ...shape.toBeAddedIndexes.map(({ table, name }) => `missing index ${table}.${name}`),
                ...shape.unsafeChanges,
                ...shape.schemaProblems,
              ];
              if (issues.length) {
                const detail = issues
                  .slice(0, 8)
                  .map((issue) => issue.slice(0, 320))
                  .join('\n');
                throw new Error(
                  `Committed schema differs from the installed Better Auth schema (${issues.length})\n${detail}`,
                );
              }
            } finally {
              await pool.end();
            }
          },
        },
        { name: template, after: [migration], run: () => migrateKernelTemplate(database.url) },
      ];
      if (!testsOnly) {
        stages.push(
          {
            name: 'typecheck',
            after: [template],
            run: () =>
              withCompilerSchema(database, async (compilerUrl) => {
                run(
                  resolve('../../node_modules/.bin/bun'),
                  bunCheckArgs('tsconfig.json', { mapped: true }),
                  { ...env, DATABASE_URL: compilerUrl },
                  { timeout: 600_000 },
                );
              }),
          },
          {
            name: 'lint',
            run: () =>
              run(
                process.execPath,
                ['lint', '--no-script', '--config', '../../.oxlintrc.json', ...(plan.files ?? ['.'])],
                env,
              ),
          },
          {
            name: 'format',
            run: () => run(resolve('../../node_modules/.bin/oxfmt'), ['--check', ...(plan.files ?? ['.'])], env),
          },
        );
      }
      if (plan.tests.length > 0) {
        const psql = async (sql: string): Promise<void> => {
          const result = await capture(
            'docker',
            ['exec', database.container, 'psql', '-U', 'rezics', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', sql],
            process.env,
            directory,
          );
          if (result.status !== 0) throw new Error(`psql -c ${sql} failed:\n${result.output}`);
        };
        stages.push({
          name: 'native test files',
          after: [template],
          run: async () => {
            // Finish cold analysis once, outside the file deadlines. Native fixtures clone
            // this exact template. Only share the offline view, never its database URL.
            const kernelTests = nativeKernelTests(plan.tests, directory);
            let config: string | undefined;
            if (kernelTests.size) {
              const prepared = await prepareDevelopmentNative({
                ...env,
                DATABASE_URL: kernelTemplateUrl(database.url),
                KERNEL_DATABASE_CONTAINER: database.container,
              });
              config = prepared.REYLO_CONFIG;
              if (!config) throw new Error('No offline SQL view for native Auth fixtures');
            }
            const progressSource = authFileProgressSource(directory, process.env.REZICS_CHECK_RUN);
            const { failed } = await runLaneSuite({
              service: 'auth',
              directory,
              files: plan.tests,
              ...(plan.testArguments ? { testArguments: plan.testArguments } : {}),
              partial: plan.files !== null,
              // Two lanes reduce memory pressure on the check host's command scope.
              env: { ...process.env, AUTH_CHECK_CONCURRENCY: process.env.AUTH_CHECK_CONCURRENCY ?? '2' },
              createDatabase: (name) => psql(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE_DATABASE}`),
              dropDatabase: (name) => psql(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
              environment: (name, file) => {
                const url = database.url.replace(`/${TEMPLATE_DATABASE}?`, `/${name}?`);
                return {
                  ...env,
                  ...(kernelTests.has(file) ? { REYLO_CONFIG: config } : {}),
                  AUTH_CHECK_CONTAINER: database.container,
                  AUTH_CHECK_LANE_OWNER: String(process.pid),
                  AUTH_CHECK_KERNEL_TEMPLATE: KERNEL_TEMPLATE_DATABASE,
                  DATABASE_URL: url,
                  AUTH_TEST_DATABASE_URL: url,
                };
              },
              onFileComplete: (outcome, timing, retry) => {
                const progress = {
                  ...progressSource(outcome.file),
                  file: outcome.file,
                  attempt: retry === 'complete' ? 2 : 1,
                  result: retry === 'pending' ? 'retry-pending' : outcome.error ? 'failed' : 'passed',
                  seconds: timing.wall,
                };
                process.stdout.write(`[auth-file] ${JSON.stringify(progress)}\n`);
              },
            });
            if (failed.length) throw new Error(`${failed.length} file(s) failed:\n${failed.join('\n')}`);
          },
        });
      }
      await runAuthCheckStages(stages);
    } finally {
      try {
        disposeDevelopmentNative();
      } finally {
        database.close();
      }
    }
    return 0;
  });
}
