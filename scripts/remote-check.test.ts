import { afterAll, afterEach, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  linkSync,
  lutimesSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { copyCheckDriver } from './test-support/check-driver.ts';
import { dirname, join, resolve } from 'node:path';
import { startPostgresContainer } from '../services/kernel/scripts/check.ts';
import { currentCheckSourceManifest } from './check-run.ts';
import {
  KERNEL_CLIENT_OUTPUT as PROFILE,
  collectOutputTree,
  encodeOutputTree,
  outputTreeDigest,
} from './check-output-tree.ts';
import { isCheckHostRunCandidate } from './check-placement.ts';
import { onCheckHost } from './stack-run.ts';
import { stopSpawned } from './walk-stack.ts';
import { remoteLifetimeInfrastructureCause } from './worker-check.ts';
import { CHECK_ARTIFACTS_MAX_BYTES, CHECK_ARTIFACTS_MAX_FILES } from './check-artifacts.ts';
import {
  processGroupMembers,
  processIdentity,
  remoteRunCustodyPath,
  sameProcess,
  writeAtomicJson,
  type CheckRemoteRunCustody,
} from './check-custody.ts';
import { stageCheckGit } from './check-git.ts';
import {
  DEFAULT_PREPARATION_TIMEOUT_MS,
  dependencyPreparationProgram,
  effectiveRunLifetimeMs,
  parseRemoteCommandStatus,
  RUN_LIFETIME_FAILURE_MARKER,
  rsyncCompressionArguments,
  parseRunLifetimeFailure,
  parseRemotePhysicalRunReceipt,
  parseRemotePreparationAbortEvidence,
  remotePreparationAbortSettlementReady,
  requestExecutionCancellation,
  CHECK_SLOT_MEMORY_BYTES,
  CHECK_RUN_MEMORY_GIB,
  CHECK_SLOT_PROCESSORS,
  EMPTY_DIRECTORY_DIGEST,
  hostAdmittedRunCapacity,
  CHECK_HOST_MIN_TMP_BYTES,
  CHECK_HOST_MIN_TMP_INODES,
  BASE_REFRESH_INTERVAL_SECONDS,
  BASE_RETENTION_SECONDS,
  refreshBaseScript,
  retireExpiredBasesShell,
  sshControlDirectory,
  unixListenerFits,
  installedPackageCacheCheck,
  landingMarkerScript,
  returnsProbe,
  readHosts,
  reconcileRemoteRun,
  runScript,
  statusScript,
  preparationStatusScript,
  retainedPreparationAbortScript,
  repositoryBun,
  remoteLaunch,
  MAX_REMOTE_LAUNCH_BYTES,
  selectSlotClass,
  slotScript,
  workspaceFiles,
  gitWorkspaceOverlay,
  withCheckGitTransfer,
  parseCommandPhases,
  remoteCheckPhaseReceipt,
  remoteCheckPhaseReporter,
  type PhysicalResourceReceipt,
  type TryOnce,
} from './remote-check.ts';
import { cleanTestEnvironment, isolateCheckSuite } from './test-support/check-environment.ts';

const repository = resolve(import.meta.dir, '..');
const kernel = join(repository, 'services/kernel');
const remoteCheck = join(repository, 'scripts/remote-check.ts');
const checkHost = join(repository, 'scripts/check-host');
const kernelFiles = ['test/access-hook.test.ts', 'test/admission.test.ts'];
const fixtureBunRevision = 'c'.repeat(40);

setDefaultTimeout(60_000);

function installPinnedBun(root: string, version = '1.2.3', revision = fixtureBunRevision) {
  const installed = join(root, 'node_modules/bun');
  mkdirSync(join(installed, 'bin'), { recursive: true });
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'bun', version }));
  writeFileSync(
    join(installed, 'bin/bun.exe'),
    `#!/bin/sh
if [ "$1" = --eval ]; then
  printf '%s\\n' '{"version":"${version.split(/[+-]/)[0]}","revision":"${revision}"}'
  exit 0
fi
exit 1
`,
  );
  chmodSync(join(installed, 'bin/bun.exe'), 0o755);
  return { version, revision, pin: `bun@${version}` };
}

function hostRuntime() {
  return repositoryBun(repository);
}

function seedGit(directory: string) {
  const git = (...args: string[]) => {
    const result = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
      cwd: directory,
      encoding: 'utf8',
    });
    if (result.status !== 0) throw new Error(result.stderr || `git ${args[0]} failed`);
  };
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'seed');
}

function repositoryPin(): string {
  return JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8')).packageManager as string;
}

function linkRepositoryBun(directory: string) {
  mkdirSync(join(directory, 'node_modules/.bin'), { recursive: true });
  const bunPackage = join(directory, 'node_modules/bun');
  const bunBin = join(directory, 'node_modules/.bin/bun');
  if (!existsSync(bunPackage)) symlinkSync(join(repository, 'node_modules/bun'), bunPackage);
  if (!existsSync(bunBin)) symlinkSync(join(repository, 'node_modules/.bin/bun'), bunBin);
}

test('ledger command phases pair monotonic markers and report malformed or unpaired lines', () => {
  expect(
    parseCommandPhases('migrations\tstart\t1000000000\nmigrations\tend\t3500000000\nbad\ncompile\tstart\t4000000000'),
  ).toEqual({
    durations: { migrations: 2.5 },
    problems: ['line 3: malformed', 'unmatched start for compile'],
  });
});

function resourceClock() {
  return {
    schema: 1 as const,
    boot: 'boot-7',
    supervisor: { pid: 7, start: '1234', group: 7 },
    cgroup: null,
    cadenceMs: 5000 as const,
    startedMonoMs: 100,
    commandStartedMonoMs: 250,
    terminalMonoMs: 410,
    samples: [],
    sampledMaxCores: null,
  };
}

test('remote phase receipts keep host boundaries, caller slot wait and missing live-start authority distinct', () => {
  const resources = { ...resourceClock(), host: 'check-a', run: 'run-7' };
  const completed = remoteCheckPhaseReceipt({
    host: 'check-a',
    run: 'run-7',
    resources,
    slotWait: { clockId: 'remote-check-client:7', startedMs: 2, completedMs: 9 },
    settlement: { clockId: 'remote-check-client:7', startedMs: 411, completedMs: 430 },
    liveExecutionStartObserved: true,
  });
  expect(completed).toMatchObject({
    runner: { kind: 'check-host', id: 'run-7', host: 'check-a' },
    phases: {
      queue: { status: 'measured', clockId: 'remote-check-client:7', startedMs: 2, completedMs: 9 },
      preparation: { status: 'measured', clockId: 'check-host:check-a:boot-7', startedMs: 100, completedMs: 250 },
      execution: { status: 'measured', clockId: 'check-host:check-a:boot-7', startedMs: 250, completedMs: 410 },
      settlement: { status: 'measured', clockId: 'remote-check-client:7', startedMs: 411, completedMs: 430 },
    },
    liveExecutionStart: { status: 'observed', authority: 'remote-command-started-marker' },
  });

  const unreached = remoteCheckPhaseReceipt({
    host: 'check-a',
    run: 'run-7',
    resources: { ...resources, commandStartedMonoMs: null, terminalMonoMs: 340 },
    liveExecutionStartObserved: false,
    executionNotStartedConfirmed: true,
  });
  expect(unreached.phases).toMatchObject({
    preparation: { status: 'measured', startedMs: 100, completedMs: 340 },
    execution: { status: 'unreached' },
    settlement: { status: 'unknown' },
  });
  expect(unreached.liveExecutionStart).toMatchObject({ status: 'unavailable' });

  const unavailable = remoteCheckPhaseReceipt({
    host: 'check-a',
    run: 'run-7',
    resources: null,
    liveExecutionStartObserved: false,
  });
  expect(unavailable.phases.preparation.status).toBe('unknown');
  expect(unavailable.phases.execution.status).toBe('unknown');
  const wrongRun = remoteCheckPhaseReceipt({
    host: 'check-a',
    run: 'run-7',
    resources: { ...resources, run: 'foreign-run' },
    liveExecutionStartObserved: false,
  });
  expect(wrongRun.phases.preparation).toMatchObject({
    status: 'unknown',
    reason: expect.stringContaining('another host/run'),
  });
  expect(wrongRun.phases.execution.status).toBe('unknown');
});

test('phase event transport is opt-in and bound to the caller nonce', () => {
  const lines: Record<string, unknown>[] = [];
  const event = {
    schema: 1 as const,
    kind: 'execution-started' as const,
    runner: { kind: 'check-host' as const, id: 'run-7', host: 'check-a' },
    authority: 'remote-command-started-marker' as const,
  };
  expect(remoteCheckPhaseReporter({})).toBeUndefined();
  const report = remoteCheckPhaseReporter(
    { REMOTE_CHECK_RECEIPT_FD: '3', REMOTE_CHECK_RECEIPT_NONCE: 'execution-7' },
    (line) => lines.push(JSON.parse(line) as Record<string, unknown>),
  );
  report?.(event);
  expect(lines).toEqual([{ nonce: 'execution-7', phaseEvent: event }]);
  expect(() =>
    remoteCheckPhaseReporter({ REMOTE_CHECK_RECEIPT_FD: '4', REMOTE_CHECK_RECEIPT_NONCE: 'execution-7' }),
  ).toThrow('Invalid remote-check receipt channel');
});

function generatedHostRun(): string {
  return runScript('cache-test', '/srv/rezics-check/runs/cache-test', '.', ['true'], 'check-a', hostRuntime());
}

test('a trusted driver without a Bun pin binds a candidate runtime through remote entry points', () => {
  const driver = mkdtempSync(join(root, 'no-pin-driver-'));
  copyCheckDriver(driver);
  writeFileSync(join(driver, 'package.json'), JSON.stringify({ name: 'driver', private: true }));
  const candidate = mkdtempSync(join(root, 'pinned-candidate-'));
  const pin = { version: '1.2.3', revision: 'a'.repeat(40), pin: 'bun@1.2.3' };
  writeFileSync(join(candidate, 'package.json'), JSON.stringify({ packageManager: pin.pin }));
  seedGit(candidate);
  installPinnedBun(candidate, pin.version, pin.revision);
  const frozen = mkdtempSync(join(root, 'frozen-candidate-'));
  writeFileSync(join(frozen, 'package.json'), JSON.stringify({ packageManager: pin.pin }));
  seedGit(frozen);
  const first = mkdtempSync(join(root, 'runtime-a-'));
  const second = mkdtempSync(join(root, 'runtime-b-'));
  const pinA = installPinnedBun(first, '1.2.3', 'a'.repeat(40));
  const pinB = installPinnedBun(second, '2.0.0', 'b'.repeat(40));
  writeFileSync(join(first, 'package.json'), JSON.stringify({ packageManager: pinA.pin }));
  writeFileSync(join(second, 'package.json'), JSON.stringify({ packageManager: pinB.pin }));
  const result = spawnSync(
    process.execPath,
    [
      '--eval',
      `const spawn = Bun.spawn, spawnSync = Bun.spawnSync;
       Bun.spawn = Bun.spawnSync = () => { throw new Error('import started a process'); };
       const module = await import(${JSON.stringify(join(driver, 'scripts/remote-check.ts'))});
       Bun.spawn = spawn; Bun.spawnSync = spawnSync;
       const signal = new AbortController().signal;
       const command = ['true'];
       const frozen = ${JSON.stringify(frozen)};
       const candidate = ${JSON.stringify(candidate)};
       async function pastPin(entry) {
         try {
           const result = await entry({ hosts: [], workspace: frozen, runtimeProducer: candidate, command }, signal);
           if (result && result.status === 'no-slot') return;
           throw new Error('unexpected placement ' + JSON.stringify(result));
         } catch (error) {
           const message = error instanceof Error ? error.message : String(error);
           if (message.includes('packageManager must pin')) throw new Error('used driver pin: ' + message);
           if (!message.includes('no performance-approved host is configured')) throw error;
         }
       }
       await pastPin(module.tryRemoteCheck);
       await pastPin(module.remoteCheck);
       await pastPin(module.remoteCheckUnlessUnreachable);
       const runtime = module.repositoryBun(frozen, candidate);
       if (runtime.version !== ${JSON.stringify(pin.version)} || runtime.revision !== ${JSON.stringify(pin.revision)})
         throw new Error('wrong candidate runtime');
       const script = module.runScript('test', '/run', '.', command, 'host', runtime);
       if (!script.includes('expected_bun=' + ${JSON.stringify(pin.version)})) throw new Error('lost pin');
       if (!script.includes('expected_revision=' + runtime.revision)) throw new Error('lost runtime binding');
       try { await module.tryRemoteCheck({ hosts: [], workspace: frozen, command }, signal); throw new Error('used ancestor bun'); }
       catch (error) {
         if (!(error instanceof Error) || !error.message.includes('absent installed package')) throw error;
       }
       try { await module.tryRemoteCheck({ hosts: [], workspace: ${JSON.stringify(driver)}, command }, signal); throw new Error('used driver pin'); }
       catch (error) {
         if (!(error instanceof Error) || !error.message.includes('packageManager must pin')) throw error;
       }
       const runtimeA = module.repositoryBun(${JSON.stringify(first)});
       const runtimeB = module.repositoryBun(${JSON.stringify(second)});
       if (runtimeA.revision !== ${JSON.stringify(pinA.revision)} || runtimeB.revision !== ${JSON.stringify(pinB.revision)})
         throw new Error('cache leaked');
       const scriptA = module.runScript('a', '/run/a', '.', command, 'host', runtimeA);
       const scriptB = module.runScript('b', '/run/b', '.', command, 'host', runtimeB);
       if (!scriptA.includes('expected_bun=' + ${JSON.stringify(pinA.version)}) || !scriptB.includes('expected_bun=' + ${JSON.stringify(pinB.version)}))
         throw new Error('mixed pins');`,
    ],
    {
      cwd: driver,
      encoding: 'utf8',
      timeout: 15_000,
    },
  );
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toBe('');
  expect(existsSync(join(driver, 'node_modules'))).toBe(false);
});

test('pinned runtime diagnostics distinguish absent, failed, malformed and mismatched identities', () => {
  const checkout = mkdtempSync(join(root, 'runtime-identity-'));
  writeFileSync(join(checkout, 'package.json'), JSON.stringify({ name: 'bare' }));
  expect(() => repositoryBun(checkout)).toThrow('packageManager must pin an exact Bun version');
  writeFileSync(join(checkout, 'package.json'), JSON.stringify({ packageManager: 'bun@1.2.3' }));
  const installed = join(checkout, 'node_modules/bun');
  mkdirSync(join(installed, 'bin'), { recursive: true });
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'bun', version: '1.2.3' }));
  const binary = join(installed, 'bin/bun.exe');
  expect(() => repositoryBun(checkout)).toThrow('absent binary');
  const cases = [
    ['echo failed >&2; exit 7', 'execution failed'],
    ['echo not-json', 'malformed runtime identity'],
    [`echo '{"version":"1.2.3","revision":"invalid"}'`, 'malformed runtime identity'],
    [`echo '{"version":"1.2.4","revision":"${'a'.repeat(40)}"}'`, 'runtime identity mismatch'],
  ];
  for (const [body, diagnostic] of cases) {
    writeFileSync(binary, `#!/bin/sh\n${body}\n`);
    chmodSync(binary, 0o755);
    expect(() => repositoryBun(checkout)).toThrow(diagnostic!);
    expect(() => repositoryBun(checkout)).toThrow(binary);
  }
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'bun', version: '1.2.4' }));
  expect(() => repositoryBun(checkout)).toThrow('package identity mismatch');
});

// Execute the generated runtime setup with a local host root and a registry archive served by a curl fixture.
// The rest of systemd, installation and command execution is outside this cache boundary.
function pinnedRuntimeFixture(cachedRevision?: 'verified' | 'stale', concurrent = false) {
  const directory = mkdtempSync(join(root, 'pinned-runtime-'));
  const script = generatedHostRun();
  const encoded = script.slice(
    script.indexOf('systemd_script=') + 'systemd_script='.length,
    script.indexOf('\n# systemd 259'),
  );
  const body = encoded.slice(1, -1).replaceAll("'\\''", "'").replaceAll('/srv/rezics-check', directory);
  const setup = body.slice(
    body.indexOf('host=$REMOTE_CHECK_HOST'),
    body.indexOf('    "$bun" install --frozen-lockfile'),
  );
  const revision = setup.match(/expected_revision=([a-f0-9]+)/)![1]!;
  const bin = join(directory, 'bin');
  const archive = join(directory, 'archive');
  const log = join(directory, 'events');
  mkdirSync(bin);
  mkdirSync(join(archive, 'package/bin'), { recursive: true });
  function binary(path: string, value: string) {
    mkdirSync(resolve(path, '..'), { recursive: true });
    writeFileSync(
      path,
      `#!/bin/sh
if [ "$1" = --eval ]; then
  printf 'verify:%s:%s\\n' "$0" '${value}' >> "$CACHE_TEST_LOG"
  [ "$3" = '${value}' ]
else
  printf 'use:%s:%s\\n' "$0" '${value}' >> "$CACHE_TEST_LOG"
fi
`,
    );
    chmodSync(path, 0o755);
  }
  binary(join(archive, 'package/bin/bun'), revision);
  const packed = spawnSync('tar', ['-czf', join(directory, 'bun.tgz'), '-C', archive, 'package'], { encoding: 'utf8' });
  expect(packed.status, packed.stderr).toBe(0);
  writeFileSync(join(bin, 'uname'), '#!/bin/sh\n echo aarch64\n');
  writeFileSync(
    join(bin, 'curl'),
    `#!/bin/sh
printf 'download:%s\\n' "$*" >> "$CACHE_TEST_LOG"
if [ "$CACHE_TEST_CONCURRENT" = 1 ]; then
  touch "$CACHE_TEST_DIR/ready-$$"
  for attempt in $(seq 1 1000); do
    set -- "$CACHE_TEST_DIR"/ready-*
    [ "$#" -ge 2 ] && break
    sleep 0.01
  done
  [ "$#" -ge 2 ] || exit 1
fi
cat "$CACHE_TEST_DIR/bun.tgz"
`,
  );
  chmodSync(join(bin, 'uname'), 0o755);
  chmodSync(join(bin, 'curl'), 0o755);
  const entry = join(
    directory,
    'pinned-bun',
    `${JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8')).packageManager.slice(4)}-aarch64`,
  );
  const cached = join(entry, 'package/bin/bun');
  if (cachedRevision) binary(cached, cachedRevision === 'verified' ? revision : 'stale');
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    REMOTE_CHECK_PINNED_BUN_PATH: '',
    CACHE_TEST_LOG: log,
    CACHE_TEST_DIR: directory,
    CACHE_TEST_CONCURRENT: concurrent ? '1' : '',
  };
  const command = `preparation_phase() { :; }\n${setup}\n"$bun" use`;
  return {
    script,
    cached,
    entry,
    revision,
    directory,
    env,
    command,
    run: () => spawnSync('sh', ['-c', command], { env, encoding: 'utf8', timeout: 20_000 }),
    events: () => readFileSync(log, 'utf8').trim().split('\n'),
    complete() {
      expect(existsSync(cached)).toBe(true);
      expect(readdirSync(join(directory, 'pinned-bun'))).toEqual([entry.split('/').at(-1)!]);
      expect(readFileSync(cached, 'utf8')).toContain(revision);
    },
  };
}

test('a run on a host whose cache already holds the verified pinned Bun for this version and build does not download Bun', () => {
  const fixture = pinnedRuntimeFixture('verified');
  expect(fixture.script).toContain('pinned_cache=/srv/rezics-check/pinned-bun/$expected_bun-$build');
  expect(fixture.script).toContain('bun="$pinned_cache/package/bin/bun"');
  expect(fixture.script).toContain('REMOTE_CHECK_PINNED_BUN_PATH');
  expect(fixture.script).not.toContain('.temp/pinned-bun');
  const result = fixture.run();
  expect(result.status, result.stderr).toBe(0);
  expect(fixture.events()).toEqual([
    `verify:${fixture.cached}:${fixture.revision}`,
    `use:${fixture.cached}:${fixture.revision}`,
  ]);
  fixture.complete();
});

test('a run on a host without a cached pinned Bun downloads it once, verifies its revision and places it in the host cache by an atomic rename', () => {
  const fixture = pinnedRuntimeFixture();
  const { script } = fixture;
  const download = script.indexOf('curl -fsSL');
  const verify = script.indexOf('"$pinned_download/package/bin/bun" --eval');
  const publish = script.indexOf('mv -T "$pinned_download" "$pinned_cache"');
  expect(download).toBeGreaterThan(-1);
  expect(verify).toBeGreaterThan(download);
  expect(publish).toBeGreaterThan(verify);
  expect(script).toContain('mktemp -d /srv/rezics-check/pinned-bun/.download.XXXXXX');
  expect(script.match(/curl -fsSL/g)).toHaveLength(1);
  const result = fixture.run();
  expect(result.status, result.stderr).toBe(0);
  const events = fixture.events();
  expect(events.filter((event) => event.startsWith('download:'))).toHaveLength(1);
  expect(events[0]).toContain('--retry 5 --retry-all-errors --retry-delay 2');
  expect(events[1]).toContain('/.download.');
  expect(events[1]).toEndWith(`:${fixture.revision}`);
  expect(events.slice(2)).toEqual([
    `verify:${fixture.cached}:${fixture.revision}`,
    `use:${fixture.cached}:${fixture.revision}`,
  ]);
  fixture.complete();
});

test('two runs that miss the cache at the same time leave one complete cached Bun and both use a verified binary', async () => {
  const fixture = pinnedRuntimeFixture(undefined, true);
  const children = [0, 1].map(() =>
    Bun.spawn(['sh', '-c', fixture.command], {
      env: fixture.env,
      stdout: 'pipe',
      stderr: 'pipe',
    }),
  );
  const results = await Promise.all(
    children.map(async (child) => ({
      code: await child.exited,
      stderr: await new Response(child.stderr).text(),
    })),
  );
  for (const result of results) expect(result.code, result.stderr).toBe(0);
  const events = fixture.events();
  expect(events.filter((event) => event.startsWith('download:'))).toHaveLength(2);
  expect(events.filter((event) => event.startsWith('verify:') && event.includes('/.download.'))).toHaveLength(2);
  expect(
    events.filter((event) => event === `verify:${fixture.cached}:${fixture.revision}`).length,
  ).toBeGreaterThanOrEqual(2);
  expect(events.filter((event) => event === `use:${fixture.cached}:${fixture.revision}`)).toHaveLength(2);
  fixture.complete();
}, 20_000);

test('a cached Bun whose revision does not match is not used, and the run downloads and verifies a fresh one', () => {
  const fixture = pinnedRuntimeFixture('stale');
  expect(fixture.script).toContain('if ! cache_matches; then');
  expect(fixture.script).toContain('mv -T "$pinned_download/package/bin/bun" "$pinned_cache/package/bin/bun"');
  expect(fixture.script).toContain('Bun.revision === process.argv[1]');
  expect(fixture.script).toContain(
    'if ! cache_matches; then echo "remote-check: cached Bun does not match packageManager',
  );
  const staleInode = statSync(fixture.cached).ino;
  const result = fixture.run();
  expect(result.status, result.stderr).toBe(0);
  const events = fixture.events();
  expect(events[0]).toBe(`verify:${fixture.cached}:stale`);
  expect(events.filter((event) => event.startsWith('download:'))).toHaveLength(1);
  expect(events.find((event) => event.startsWith('verify:') && event.includes('/.download.'))).toEndWith(
    `:${fixture.revision}`,
  );
  expect(events.filter((event) => event.startsWith('use:'))).toEqual([`use:${fixture.cached}:${fixture.revision}`]);
  expect(statSync(fixture.cached).ino).not.toBe(staleInode);
  fixture.complete();
  const second = fixture.run();
  expect(second.status, second.stderr).toBe(0);
  expect(fixture.events().filter((event) => event.startsWith('download:'))).toHaveLength(1);
});

// A fake ssh answers each kind of remote script by what it contains, so the tests see which host was chosen, what ran
// there and what was released, without a network.
const fakeSsh = `#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
const dir = process.env.FAKE_DIR!;
const args = process.argv.slice(2);
const positionals: string[] = [];
const options: string[] = [];
const reject = (detail: string): never => {
  process.stderr.write('fake ssh: ' + detail + '\\n');
  process.exit(2);
};
for (let index = 0; index < args.length;) {
  const argument = args[index]!;
  if (argument === '-o' || argument === '-i' || argument === '-O') {
    const value = args[index + 1];
    if (!value || value.startsWith('-')) reject('option ' + argument + ' must have one value');
    if (argument === '-o' && !/^[A-Za-z][A-Za-z0-9]*=.+$/.test(value)) reject('invalid -o configuration');
    if (argument === '-O' && value !== 'exit' && value !== 'check') reject('unsupported -O operation');
    options.push(argument, value);
    index += 2;
  } else if (argument.startsWith('-')) reject('unexpected option ' + argument);
  else {
    positionals.push(argument);
    index += 1;
  }
}
const controlOperation = options.includes('-O') ? options[options.indexOf('-O') + 1] : undefined;
if (options.filter((argument) => argument === '-O').length > 1) reject('duplicate -O operation');
if (positionals.length !== (controlOperation ? 1 : 2)) reject('expected host and optional command positionals');
const address = positionals[0]!;
if (!/^ops@[^:]+\.test$/.test(address)) reject('invalid host position');
let script = controlOperation === 'exit' ? 'REMOTE_CHECK_CONTROL_CLOSE' : (positionals[1] ?? '');
const launchCommand = script;
if (script.startsWith('python3 -c ') && script.includes('truncated launch')) {
  const bytes = Buffer.from(await Bun.stdin.text());
  const [size, digest] = script.trim().split(/\\s+/).slice(-2);
  if (bytes.length !== Number(size) || createHash('sha256').update(bytes).digest('hex') !== digest)
    reject('launch digest/length mismatch');
  script = bytes.toString();
}
const hostConfigs = JSON.parse(readFileSync(dir + '/config.json', 'utf8'));
const knownHost = Object.hasOwn(hostConfigs, address);
const config = hostConfigs[address] ?? {};
const reply = (kind: string, line: string) => {
  if (config.receiptWarning) console.error(config.receiptWarning);
  if (config.stderrOnly === kind) console.error(line);
  else console.log(line);
};
const controlPath = options.find((option) => option.startsWith('ControlPath='));
const updateConfig = (updates: Record<string, unknown>) => {
  const file = dir + '/config.json';
  const all = JSON.parse(readFileSync(file, 'utf8'));
  all[address] = { ...all[address], ...updates };
  writeFileSync(file, JSON.stringify(all));
};
const hostKey = address.replace(/[^a-z0-9]/gi, '_');
const multiMarkerPrefix = hostKey + '.multi-marker.';
const multiMarkerIndex = dir + '/' + hostKey + '.multi-markers-present';
const landingMarkerPrefix = hostKey + '.landing-marker.';
const landingMarkerIndex = dir + '/' + hostKey + '.landing-markers-present';
const readMultiMarkers = () => readdirSync(dir)
  .filter((name) => name.startsWith(multiMarkerPrefix))
  .map((name) => JSON.parse(readFileSync(dir + '/' + name, 'utf8')) as { id: string; slots: number; beganAt: number; sequence: number })
  .sort((left, right) => left.beganAt - right.beganAt || left.sequence - right.sequence);
const readLandingMarkers = () => readdirSync(dir)
  .filter((name) => name.startsWith(landingMarkerPrefix))
  .map((name) => JSON.parse(readFileSync(dir + '/' + name, 'utf8')) as { id: string; slots: number; beganAt: number; arrivalOrder: string; estimateMs: number | null; memoryBytes: number; sequence: number; opportunityDeadline?: number })
  .sort((left, right) => Number(left.sequence) - Number(right.sequence));
const count = (name: string) => {
  const file = dir + '/' + hostKey + '.' + name;
  const seen = existsSync(file) ? Number(readFileSync(file, 'utf8')) : 0;
  writeFileSync(file, String(seen + 1));
  return seen;
};
const connectionNumber = count('connection');
const refusedControlSession = Boolean(config.refuseControlSession && controlPath && connectionNumber > 0);
// OpenSSH 10.2 retries a refused multiplexed session over a new connection in the same ssh process.
const transport = refusedControlSession ? 'standalone-fallback' : controlPath && controlPath !== 'ControlPath=none' ? 'control-master' : 'standalone';
const log = (event: Record<string, unknown>) => appendFileSync(dir + '/log.jsonl', JSON.stringify({ address, argv: args, options, transport, observedAt: Date.now(), ...event }) + '\\n');
const slotHeld = () => readdirSync(dir).some((name) => name.startsWith(hostKey + '.slot.'));
const holdUntilRelease = (release: (reason: string) => void) => {
  let done = false;
  const once = (reason: string) => {
    if (done) return;
    done = true;
    release(reason);
  };
  process.stdin.on('end', () => once('stdin-end'));
  process.stdin.on('close', () => once('stdin-close'));
  process.stdin.on('data', () => {});
  process.on('SIGTERM', () => once('SIGTERM'));
  process.on('SIGHUP', () => once('SIGHUP'));
  process.stdin.resume();
};
if (controlOperation === 'exit') {
  log({ kind: 'control-close' });
  process.exit(0);
}
if (controlOperation === 'check') {
  log({ kind: 'control-check' });
  if (config.controlCheckDead) { console.error('Connection refused'); process.exit(255); }
  if (config.controlCheckFail) process.exit(255);
  process.exit(0);
}
if (script.includes('REMOTE_CHECK_CONTROL_PROBE')) {
  const attempt = count('control-probe');
  log({ kind: 'control-probe', attempt, script, controlPath, slotHeld: slotHeld() });
  if (attempt < (config.stalledControlProbes ?? 0)) {
    process.on('SIGTERM', () => {
      log({ kind: 'control-probe-stopped', attempt });
      process.exit(143);
    });
    await new Promise<void>(() => setInterval(() => {}, 1000));
  }
  if (attempt < (config.failedControlProbes ?? 0)) process.exit(255);
  console.log('REMOTE_CHECK_CONTROL_OK');
  process.exit(0);
}
if (refusedControlSession) {
  log({ kind: 'master-session-refused' });
  log({ kind: 'standalone-fallback' });
}
if (script.includes('REMOTE_CHECK_MEMORY_RECLAIM')) {
  const bytes = Number(script.match(/# REMOTE_CHECK_MEMORY_RECLAIM (\\d+)/)?.[1] ?? 0);
  const writable = !config.reclaimMissing && !config.reclaimUnwritable;
  log({ kind: 'reclaim', bytes, writable, script });
  if (writable) {
    const configuredMaximum = config.memoryMax ?? Math.max(16 * 2 ** 30, config.available ?? 16 * 2 ** 30);
    const current = Number(config.memoryCurrent ?? Math.max(0, configuredMaximum - (config.memoryHeadroom ?? config.available ?? configuredMaximum)));
    const inactive = Number(config.inactiveFile ?? 0);
    const reclaimed = Math.min(bytes, inactive, current);
    updateConfig({ memoryCurrent: current - reclaimed, inactiveFile: inactive - reclaimed });
  }
  process.exit(0);
}
if (script.includes('/proc/loadavg')) {
  const probeAttempt = count('placement-probe');
  if (config.probeProxyDescendant) {
    const proxy = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], {
      stdio: 'inherit',
    });
    log({ kind: 'probe-proxy-descendant', pid: proxy.pid, operationPid: process.pid });
  }
  if (probeAttempt < (config.stalledProbes ?? 0)) {
    log({ kind: 'probe', stalled: true, attempt: probeAttempt });
    process.on('SIGTERM', () => {
      log({ kind: 'probe-stopped', attempt: probeAttempt });
      process.exit(143);
    });
    await new Promise(() => setInterval(() => {}, 1000));
  }
  if (!knownHost || config.down) {
  if (config.probeError) console.error(config.probeError);
  process.exit(255);
}
  const configuredMaximum = config.memoryMax ?? Math.max(16 * 2 ** 30, config.available ?? 16 * 2 ** 30);
  const memoryMaximum = config.memoryUnreadable ? '-' : configuredMaximum;
  const memoryCurrent = config.memoryUnreadable
    ? '-'
    : (config.memoryCurrent ?? Math.max(0, configuredMaximum - (config.memoryHeadroom ?? config.available ?? configuredMaximum)));
  const inactiveFile = config.memoryUnreadable ? 0 : Math.min(Number(memoryCurrent), config.inactiveFile ?? 0);
  const memoryHeadroom = config.memoryUnreadable
    ? (config.available ?? 0)
    : Math.max(0, configuredMaximum - Number(memoryCurrent) + inactiveFile);
  const memoryReclaimable = inactiveFile;
  const processors = config.processors ?? 16;
  const sliceProcessors = config.cpuMaxUnreadable || config.cpuMaxIsMax
    ? (config.cpuQuotaPercent ?? 800) / 100
    : (config.sliceProcessors ?? (config.cpuQuotaPercent ?? 800) / 100);
  const load = config.load ?? 0;
  const available = config.available ?? 16 * 2 ** 30;
  const slots = config.slots ?? 2;
  const ordinaryCapacity = Math.max(0, slots - 1);
  const memoryReserved = Array.from({ length: ordinaryCapacity }, (_, index) => index)
    .filter((index) => existsSync(dir + '/' + hostKey + '.slot.' + index))
    .reduce((sum, index) => sum + Number(readFileSync(dir + '/' + hostKey + '.slot.' + index + '.memory', 'utf8') || 0), 0)
    + (existsSync(dir + '/' + hostKey + '.slot.express') ? Number(readFileSync(dir + '/' + hostKey + '.slot.express.memory', 'utf8') || 0) : 0);
  const ordinarySlotsUsed = Array.from({ length: ordinaryCapacity }, (_, index) => existsSync(dir + '/' + hostKey + '.slot.' + index)).filter(Boolean).length;
  const expressSlotUsed = existsSync(dir + '/' + hostKey + '.slot.express');
  const gateWaiting = existsSync(dir + '/' + hostKey + '.gate-marker');
  const multiMarkers = readMultiMarkers();
  const multiWaitingSlots = multiMarkers[0]?.slots ?? 0;
  const multiWaitingId = multiMarkers[0]?.id ?? '-';
  const landingMarkers = readLandingMarkers();
  const landingWaitingSlots = landingMarkers[0]?.slots ?? 0;
  const landingWaitingId = landingMarkers[0]?.id ?? '-';
  const landingWaitingStarted = landingMarkers[0]?.arrivalOrder ?? '-';
  const landingWaitingEstimate = landingMarkers[0]?.estimateMs ?? -1;
  const landingWaitingMemory = landingMarkers[0]?.memoryBytes ?? Math.round(2.5 * 2 ** 30);
  const landingPollMs = Number(process.env.REMOTE_CHECK_POLL_MS ?? 5000);
  const landingEstimate = landingMarkers[0]?.estimateMs ?? null;
  const landingOpportunityMs = Math.max(1, Math.min(landingPollMs, landingEstimate ?? 3 * 60 * 60 * 1000));
  const landingOpportunityActive = Boolean(landingMarkers[0] && Date.now() - Number(landingMarkers[0].arrivalOrder) < landingOpportunityMs);
  const probeScriptFile = dir + '/' + hostKey + '.probe-script-recorded';
  const pinnedProbe = script.includes('Keep this uploaded placement alive');
  const pressureFile = dir + '/' + hostKey + '.pressure';
  if (pinnedProbe && config.pinnedPressure) {
    const observation = config.pinnedPressure[count('pinned-pressure')];
    if (observation) writeFileSync(pressureFile, observation);
  }
  const pressure = existsSync(pressureFile) ? readFileSync(pressureFile, 'utf8') : config.pressure ?? 'clear';
  const probeEvent = {
    kind: 'probe',
    uploadedPlacement: pinnedProbe,
    ...(existsSync(probeScriptFile) ? {} : { script }),
    processors,
    sliceProcessors,
    load,
    pressure,
    tmpBytes: config.tmpBytes ?? 16 * 2 ** 30,
    tmpInodes: config.tmpInodes ?? 1_000_000,
    diskFree: config.diskFree ?? 512 * 2 ** 30,
    memoryCurrent,
    memoryMaximum,
    memoryHeadroom,
    memoryReclaimable,
    memoryReserved,
    ordinarySlotsUsed,
    expressSlotUsed,
    gateWaiting,
    multiWaitingSlots,
    multiWaitingId,
    landingWaitingSlots,
    landingWaitingId,
    landingWaitingStarted,
    landingWaitingEstimate,
    landingWaitingMemory,

    landingOpportunityActive,
    landingMarkers,
    landingMarkerFiles: readdirSync(dir).filter((name) => name.startsWith(landingMarkerPrefix)),
  };
  log(probeEvent);
  writeFileSync(probeScriptFile, '1');
  console.log('MEMORY_CURRENT ' + memoryCurrent);
  console.log('MEMORY_MAX ' + memoryMaximum);
  console.log('MEMORY_HEADROOM ' + memoryHeadroom);
  console.log('MEMORY_RECLAIMABLE ' + memoryReclaimable);
  console.log('MEMORY_RESERVED ' + memoryReserved);
  console.log('PROCESSORS ' + processors);
  console.log('SLICE_PROCESSORS ' + sliceProcessors);
  console.log('LOAD ' + load);
  console.log('HOST_PRESSURE ' + pressure);
  console.log('AVAILABLE ' + available);
  if (!config.omitTmpBytes) console.log('TMP_BYTES ' + (config.tmpBytes ?? 16 * 2 ** 30));
  if (!config.omitTmpInodes) console.log('TMP_INODES ' + (config.tmpInodes ?? 1_000_000));
  if (!config.omitDiskFree) console.log('DISK_FREE ' + (config.diskFree ?? 512 * 2 ** 30));
  console.log('ORDINARY_SLOTS_USED ' + ordinarySlotsUsed);
  console.log('EXPRESS_SLOT_USED ' + (expressSlotUsed ? 1 : 0));
  console.log('GATE_WAITING ' + (gateWaiting ? 1 : 0));
  console.log('MULTI_SLOT_WAITING_SLOTS ' + multiWaitingSlots);
  console.log('MULTI_SLOT_WAITING_ID ' + multiWaitingId);
  console.log('LANDING_WAITING_SLOTS ' + landingWaitingSlots);
  console.log('LANDING_WAITING_ID ' + landingWaitingId);
  console.log('LANDING_WAITING_STARTED ' + landingWaitingStarted);
  console.log('LANDING_WAITING_ESTIMATE_MS ' + landingWaitingEstimate);
  console.log('LANDING_WAITING_MEMORY_BYTES ' + landingWaitingMemory);

  console.log('LANDING_OPPORTUNITY_ACTIVE ' + (landingOpportunityActive ? 1 : 0));
  if (config.heldProbePipe) {
    // A multiplexed peer outlives the client and owns one output writer outside its group.
    const peer = spawn('sh', ['-c',
      'i=0; while [ ! -e "$1/release" ] && [ "$i" -lt 200 ]; do sleep 0.05; i=$((i+1)); done; touch "$1/$2.closed"',
      'peer', dir, hostKey,
    ], {
      detached: true,
      stdio: ['ignore', config.heldProbePipe === 'stdout' ? 'inherit' : 'ignore',
        config.heldProbePipe === 'stderr' ? 'inherit' : 'ignore'],
    });
    peer.unref();
    process.exit(0);
  }
} else if (script.includes('REMOTE_CHECK_GATE_MARKER')) {
  const lock = dir + '/' + hostKey + '.gate-marker';
  if (existsSync(lock)) process.exit(75);
  mkdirSync(lock);
  log({ kind: 'gate-marker', fakeStartedAt: Number(readFileSync(dir + '/clock', 'utf8')) });
  console.log('GATE_MARKER');
  const release = (reason = 'stdin-end') => {
    rmSync(lock, { recursive: true, force: true });
    log({ kind: 'gate-marker-release', reason });
    process.exit(0);
  };
  holdUntilRelease(release);
  setInterval(() => {}, 1000);
} else if (script.includes('REMOTE_CHECK_MULTI_SLOT_MARKER')) {
  const id = script.match(/# REMOTE_CHECK_MULTI_SLOT_ID ([a-zA-Z0-9-]+)/)?.[1] ?? 'unknown';
  const slots = Number(script.match(/# REMOTE_CHECK_MULTI_SLOT_COUNT (\\d+)/)?.[1] ?? 0);
  const marker = dir + '/' + hostKey + '.multi-marker.' + id;
  if (existsSync(marker)) process.exit(75);
  const sequence = count('multi-marker-sequence');
  const beganAt = Number(readFileSync(dir + '/clock', 'utf8'));
  writeFileSync(marker, JSON.stringify({ id, slots, beganAt, sequence }));
  writeFileSync(multiMarkerIndex, '1');
  log({ kind: 'multi-marker', id, slots, fakeStartedAt: beganAt, sequence });
  console.log('MULTI_SLOT_MARKER');
  const release = (reason = 'stdin-end') => {
    rmSync(marker, { force: true });
    if (!readdirSync(dir).some((name) => name.startsWith(multiMarkerPrefix))) rmSync(multiMarkerIndex, { force: true });
    log({ kind: 'multi-marker-release', id, reason });
    process.exit(0);
  };
  holdUntilRelease(release);
  setInterval(() => {}, 1000);
} else if (script.includes('REMOTE_CHECK_LANDING_MARKER')) {
  const id = script.match(/# REMOTE_CHECK_LANDING_ID ([a-zA-Z0-9-]+)/)?.[1] ?? 'unknown';
  const slots = Number(script.split('\\n').find((line) => line.startsWith('# REMOTE_CHECK_LANDING_COUNT '))?.split(' ').at(-1) ?? 0);
  const arrivalOrder = script.split('\\n').find((line) => line.startsWith('# REMOTE_CHECK_LANDING_ARRIVAL '))?.split(' ').at(-1) ?? '0';
  const estimateValue = script.match(/# REMOTE_CHECK_LANDING_ESTIMATE_MS (none|\\d+)/)?.[1] ?? 'none';
  const estimateMs = estimateValue === 'none' ? null : Number(estimateValue);
  const memoryBytes = Number(script.match(/# REMOTE_CHECK_LANDING_MEMORY_BYTES (\\d+)/)?.[1] ?? Math.round(2.5 * 2 ** 30));

  const marker = dir + '/' + landingMarkerPrefix + id;
  if (existsSync(marker)) process.exit(75);
  const sequence = count('landing-marker-sequence');
  const beganAt = Number(readFileSync(dir + '/clock', 'utf8'));
  writeFileSync(marker, JSON.stringify({ id, slots, beganAt, arrivalOrder, estimateMs, memoryBytes, sequence }));
  writeFileSync(landingMarkerIndex, '1');
  log({ kind: 'landing-marker', id, slots, arrivalOrder, estimateMs, memoryBytes, fakeStartedAt: beganAt, sequence });
  console.log('LANDING_MARKER');
  const release = (reason = 'stdin-end') => {
    rmSync(marker, { force: true });
    if (!readdirSync(dir).some((name) => name.startsWith(landingMarkerPrefix))) rmSync(landingMarkerIndex, { force: true });
    log({ kind: 'landing-marker-release', id, reason });
    process.exit(0);
  };
  holdUntilRelease(release);
  setInterval(() => {}, 1000);
} else if (script.includes('REMOTE_CHECK_SLOT_TAKE')) {
  const requested = Number(script.match(/# REMOTE_CHECK_SLOT_COUNT (\\d+)/)?.[1] ?? 1);
  const reservationBytes = Number(script.match(/# REMOTE_CHECK_MEMORY_RESERVATION_BYTES (\\d+)/)?.[1] ?? Math.round(2.5 * 2 ** 30));
  const slotClass = script.match(/# REMOTE_CHECK_SLOT_CLASS (ordinary|short)/)?.[1] ?? 'ordinary';
  const call = count('slot');
  if(config.slotStderrBytes) await new Promise<void>((done)=>process.stderr.write('n'.repeat(config.slotStderrBytes),()=>done()));
  if(config.slotStderr) await new Promise<void>((done)=>process.stderr.write(config.slotStderr,()=>done()));
  if(config.slotStdoutBytes) await new Promise<void>((done)=>process.stdout.write('o'.repeat(config.slotStdoutBytes),()=>done()));
  if(config.slotSignal) {process.kill(process.pid,config.slotSignal);await new Promise(()=>{});}
  if(config.slotExit!==undefined) {log({kind:'slot-transport-exit',call,code:config.slotExit});process.exit(config.slotExit);}
  if (call < (config.stallSlotTakes ?? 0)) {
    process.on('SIGTERM', () => {
      log({ kind: 'slot-take-stopped', call });
      process.exit(143);
    });
    log({ kind: 'slot-take-stalled', call, slotHeld: slotHeld(), script });
    await new Promise<void>(() => setInterval(() => {}, 1000));
  }
  if (call < (config.busy ?? 0)) {
    log({ kind: 'slot', granted: false, reason: 'busy', requested, call, slotClass, slotHeld: slotHeld(), script });
    process.exit(75);
  }
  const grants = existsSync(dir + '/' + hostKey + '.granted')
    ? Number(readFileSync(dir + '/' + hostKey + '.granted', 'utf8'))
    : 0;
  if (config.grantOnly !== undefined && grants >= config.grantOnly) {
    log({ kind: 'slot', granted: false, reason: 'grant-limit', requested, call, slotClass, script });
    process.exit(75);
  }
  const capacity = config.slots ?? 2;
  const ordinaryCapacity = Number(
    script.match(/# REMOTE_CHECK_ORDINARY_COUNT (\\d+)/)?.[1] ?? Math.max(0, capacity - 1),
  );
  const ordinaryAdmissionLimit = Number(
    script.match(/# REMOTE_CHECK_ORDINARY_ADMISSION_LIMIT (\\d+)/)?.[1] ?? ordinaryCapacity,
  );
  const isGate = script.includes('# REMOTE_CHECK_GATE_REQUEST 1');
  const priority = script.match(/# REMOTE_CHECK_PRIORITY (landing|critical|ordinary)/)?.[1] ?? 'ordinary';
  const waiterIdValue = script.match(/# REMOTE_CHECK_MULTI_SLOT_WAITER_ID ([a-zA-Z0-9-]+)/)?.[1];
  const waiterId = waiterIdValue && waiterIdValue !== '-' ? waiterIdValue : undefined;
  const landingIdValue = script.match(/# REMOTE_CHECK_LANDING_WAITER_ID ([a-zA-Z0-9-]+)/)?.[1];
  const landingId = landingIdValue && landingIdValue !== '-' ? landingIdValue : undefined;
  if (waiterId && existsSync(dir + '/' + hostKey + '.hold-multi-grant')) {
    log({ kind: 'slot', granted: false, reason: 'held-multi-grant', requested, call, slotClass, script });
    process.exit(75);
  }
  if (priority !== 'ordinary' && config.holdLandingGrant) {
    log({ kind: 'slot', granted: false, reason: 'held-priority-grant', requested, call, slotClass, script });
    process.exit(75);
  }
  const gateWaiting = existsSync(dir + '/' + hostKey + '.gate-marker');
  const landingMarkers = readLandingMarkers();
  const oldestLanding = landingMarkers[0];
  const multiMarkers = readMultiMarkers();
  let actualAdmissionLimit = ordinaryAdmissionLimit;
  let waitBehindOlderMulti = false;
  if (gateWaiting) {
    actualAdmissionLimit = isGate ? ordinaryCapacity : ordinaryCapacity - Math.max(0, ordinaryCapacity - 1);
  } else if (!isGate && oldestLanding) {
    const occupiedSlots = Array.from({ length: ordinaryCapacity }, (_, index) => index)
      .filter((index) => existsSync(dir + '/' + hostKey + '.slot.' + index));
    const reserved = occupiedSlots.reduce((sum, index) => sum + Number(readFileSync(dir + '/' + hostKey + '.slot.' + index + '.memory', 'utf8') || 0), 0)
      + (existsSync(dir + '/' + hostKey + '.slot.express') ? Number(readFileSync(dir + '/' + hostKey + '.slot.express.memory', 'utf8') || 0) : 0);
    const opportunityMs = Math.min(
      Math.max(1, Number(process.env.REMOTE_CHECK_POLL_MS ?? 5000)),
      Math.max(1, Math.min(oldestLanding.estimateMs ?? 3 * 60 * 60 * 1000, 3 * 60 * 60 * 1000)),
    );
    const expired = Date.now() - Number(oldestLanding.arrivalOrder) >= opportunityMs;
    const headFits = ordinaryCapacity - occupiedSlots.length >= oldestLanding.slots
      && reserved + oldestLanding.slots * oldestLanding.memoryBytes <= (config.memoryMax ?? (16 * 2 ** 30));
    if (priority !== 'ordinary' && landingId === oldestLanding.id) actualAdmissionLimit = ordinaryCapacity;
    else if (!expired && headFits) actualAdmissionLimit = Math.max(0, ordinaryCapacity - oldestLanding.slots);
    else actualAdmissionLimit = ordinaryCapacity;
  } else if (!isGate && multiMarkers.length > 0) {
    const oldest = multiMarkers[0]!;
    if (waiterId === oldest.id) actualAdmissionLimit = ordinaryCapacity;
    else {
      actualAdmissionLimit = ordinaryCapacity - oldest.slots;
      waitBehindOlderMulti = requested > 1 && waiterId !== undefined;
    }
  }
  const slotLimit = Number(script.match(/# REMOTE_CHECK_SLOT_LIMIT (\\d+)/)?.[1] ?? ordinaryCapacity);
  const reserved = Array.from({ length: ordinaryCapacity }, (_, index) => index)
    .filter((index) => existsSync(dir + '/' + hostKey + '.slot.' + index))
    .reduce((sum, index) => sum + Number(readFileSync(dir + '/' + hostKey + '.slot.' + index + '.memory', 'utf8') || 0), 0)
    + (existsSync(dir + '/' + hostKey + '.slot.express') ? Number(readFileSync(dir + '/' + hostKey + '.slot.express.memory', 'utf8') || 0) : 0);
  if (reserved + requested * reservationBytes > (config.memoryMax ?? (16 * 2 ** 30))) {
    log({ kind: 'slot', granted: false, reason: 'memory', reserved, requestedBytes: reservationBytes, script });
    process.exit(75);
  }
  const occupied = Array.from({ length: ordinaryCapacity }, (_, index) => index).filter((index) => existsSync(dir + '/' + hostKey + '.slot.' + index));
  const expressOccupied = existsSync(dir + '/' + hostKey + '.slot.express');
  const taking = dir + '/' + hostKey + '.taking';
  try {
    mkdirSync(taking);
  } catch {
    log({ kind: 'slot', granted: false, reason: 'reserved', requested, call, slotClass, script });
    process.exit(75);
  }
  const hasBusyCountPass = script.includes('# REMOTE_CHECK_ORDINARY_BUSY_COUNT_PASS');
  const selected: Array<number | 'express'> = [];
  let occupiedCount = hasBusyCountPass ? occupied.length : 0;
  let ordinaryUsed = hasBusyCountPass ? occupied.length : 0;
  for (let index = 0; index < ordinaryCapacity; index += 1) {
    if (occupied.includes(index)) {
      if (!hasBusyCountPass) {
        occupiedCount += 1;
        ordinaryUsed += 1;
      }
    } else if (
      selected.length < requested &&
      (hasBusyCountPass ? ordinaryUsed + selected.length : ordinaryUsed) < actualAdmissionLimit
    ) {
      selected.push(index);
      if (!hasBusyCountPass) ordinaryUsed += 1;
    }
  }
  if (slotClass === 'short' && selected.length < requested) {
    if (expressOccupied) occupiedCount += 1;
    else selected.push('express');
  }
  if (waitBehindOlderMulti || (priority !== 'ordinary' && gateWaiting) || occupiedCount + selected.length > slotLimit || selected.length < requested) {
    rmSync(taking, { recursive: true, force: true });
    log({ kind: 'slot', granted: false, reason: 'capacity', requested, slotClass, script, occupied: occupiedCount, slotLimit, call });
    process.exit(75);
  }
  for (const slot of selected) {
    mkdirSync(dir + '/' + hostKey + '.slot.' + slot);
    writeFileSync(dir + '/' + hostKey + '.slot.' + slot + '.memory', String(reservationBytes));
  }
  writeFileSync(dir + '/' + hostKey + '.granted', String(grants + selected.length));
  rmSync(taking, { recursive: true, force: true });
  for (const slot of selected) log({ kind: 'slot', granted: true, requested, slotClass, script, call, slot, slotHeld: slotHeld(), actualAdmissionLimit, landingMarkerIds: landingMarkers.map(({ id }) => id) });
  console.log('SLOTS ' + requested);
  const release = () => {
    for (const slot of selected) {
      rmSync(dir + '/' + hostKey + '.slot.' + slot, { recursive: true, force: true });
      rmSync(dir + '/' + hostKey + '.slot.' + slot + '.memory', { force: true });
      log({ kind: 'release', slot, slotHeld: slotHeld() });
    }
    process.exit(config.slotReleaseExit ?? 0);
  };
  holdUntilRelease(() => release());
} else if (script.includes("printf 'STOPPED")) {
  log({ kind: 'stop', slotHeld: slotHeld(), script });
  reply('stop', 'STOPPED');
} else if (script.includes('REMOTE_CHECK_RECONCILE_STATUS')) {
  log({ kind: 'reconciliation-status' });
  if (config.receiptWarning) console.error(config.receiptWarning);
  if (config.retainedPreparationAbort) {
    const host = address.slice(address.indexOf('@') + 1).replace(/\\.test$/, '');
    const run = readFileSync(dir + '/' + hostKey + '.run-id', 'utf8');
    console.log(JSON.stringify({ native: null, preparedInputs: null, lifetimeFailure: null,
      preparationAbortUnavailable: null, preparationAbort: {
        schema: 1, host, run, status: 'infrastructure-failure', phase: 'abort',
        preparationReceiptSha256: 'a'.repeat(64), resourcesReceiptSha256: 'b'.repeat(64),
        resources: { schema: 1, host, run, boot: 'fixture-boot',
          supervisor: { pid: 42, start: '900', group: 42 }, startedMonoMs: 100,
          commandStartedMonoMs: null, terminalMonoMs: 300, terminalSampleMonoMs: 299,
          sampleCount: 4, commandSampleCount: 0 } } }));
    process.exit(0);
  }
  if (config.reconciliationStatus === undefined) process.exit(4);
  console.log(JSON.stringify(config.reconciliationStatus));
} else if (script.includes('REMOTE_CHECK_STATUS')) {
  if (config.retainedPreparationAbort && existsSync(dir + '/' + hostKey + '.run-id')) {
    log({ kind: 'retained-abort' });
    console.log('PREPARATION_ABORTED');
    process.exit(0);
  }
  // Recorded exit is hostKey.status; this counter must not share that file.
  const attempt = count('status-probe') + 1;
  // The live start observer shares this channel. Only a reconnect asks for retained output.
  const reconnect = script.includes('/disconnected-output');
  log({ kind: 'status', attempt, reconnect });
  if (config.statusWarning) console.error(config.statusWarning);
  if (config.statusAlwaysFails || config.statusFailureProbes?.includes(attempt)) process.exit(255);
  const statusFile = dir + '/' + hostKey + '.status';
  if (config.statusPreparingProbes?.includes(attempt)) console.log('PREPARING');
  else if (config.statusUnknownProbes?.includes(attempt)) console.log('UNKNOWN');
  else if (existsSync(statusFile)) console.log(readFileSync(statusFile, 'utf8'));
  else {
    const runCount = Number(existsSync(dir + '/' + hostKey + '.run') ? readFileSync(dir + '/' + hostKey + '.run', 'utf8') : '0');
    if (runCount > 0 && runCount <= (config.preCommandFailures ?? 0)) console.log('NOT_STARTED');
    else if (config.statusCleaningProbes?.includes(attempt)) console.log('CLEANING');
    else if (config.statusCleanupIncomplete && reconnect) console.log('CLEANUP_INCOMPLETE');
    else if (config.statusCompleteAfter !== undefined && attempt >= config.statusCompleteAfter) {
      const result = config.exit ?? 0;
      writeFileSync(statusFile, String(result));
      console.log(result);
    } else console.log('STARTED');
  }
  if (existsSync(statusFile) && config.recoveredOutput) {
    const runId = readFileSync(dir + '/' + hostKey + '.run-id', 'utf8');
    process.stderr.write(
      'remote-check: recovered command output after disconnect run=' + runId + '\\n' +
      config.recoveredOutput + '\\nremote-check: end recovered command output run=' + runId + '\\n',
    );
    if (config.cleanupError) process.stderr.write(config.cleanupError + '\\n');
  }
} else if (script.includes('REMOTE_CHECK_RUN_LIFETIME_STATUS')) {
  log({ kind: 'lifetime-status', slotHeld: slotHeld() });
  const receipt = dir + '/' + hostKey + '.lifetime';
  if (existsSync(receipt)) reply('lifetime', 'remote-check: infrastructure failure: remote run timed out ' + readFileSync(receipt, 'utf8'));
} else if (script.includes('REMOTE_CHECK_PHYSICAL_RESOURCES')) {
  if (config.resources) {
    const host = address.slice(address.indexOf('@') + 1).replace(/\\.test$/, '');
    const run = readFileSync(dir + '/' + hostKey + '.run-id', 'utf8');
    if (config.firstResourceReply || config.firstPreparedReply) {
      log({ kind: 'resource-read', slotHeld: slotHeld() });
      if (config.firstResourceReply && count('resource-read') === 0) {
        if (config.firstResourceReply === 'timeout') await Bun.sleep(10_000);
        reply('resources', '{');
        process.exit(0);
      }
    }
    reply('resources', JSON.stringify({ ...config.resources, host, run }));
  }
} else if (script.includes('REMOTE_CHECK_PREPARED_INPUTS')) {
  if (config.firstResourceReply || config.firstPreparedReply) log({ kind: 'prepared-read', slotHeld: slotHeld() });
  if (!config.preparedInputs) process.exit(4);
  if (config.firstPreparedReply && count('prepared-read') === 0) {
    if (config.firstPreparedReply === 'invalid-manifest') {
      const inputs = config.preparedInputs;
      writeFileSync(1, JSON.stringify({ ...inputs, manifestSha256: [inputs.manifestSha256] }));
      process.exit(0);
    }
    if (config.firstPreparedReply === 'partial-timeout') writeFileSync(1, '{');
    await Bun.sleep(10_000);
    process.exit(1);
  }
  if (config.receiptWarning) console.error(config.receiptWarning);
  console.log(JSON.stringify(config.preparedInputs));
} else if (script.includes('REMOTE_CHECK_RETURNS')) {
  const paths = [...script.matchAll(/^# PATH (.*)$/gm)].map((match) => match[1]);
  log({ kind: 'returns', paths, slotHeld: slotHeld() });
  if (config.stallReturnsProbe) {
    process.on('SIGTERM', () => {
      log({ kind: 'returns-probe-stopped' });
      process.exit(143);
    });
    await new Promise<void>(() => setInterval(() => {}, 1000));
  }
  const present = new Set(config.present ?? []);
  for (const path of paths) {
    const matched = [...present].filter(file => file === path || file.startsWith(path + '/'));
    if (matched.length) for (const file of matched) console.log('PRESENT ' + file);
    else console.log('ABSENT ' + path);
  }
  const contents = config.returnedBytesFile ? readFileSync(config.returnedBytesFile) : Buffer.from(config.returnedContent ?? 'fake returned artifact\\n');
  const manifest = [...present]
    .filter((path) => paths.some((declared) => path === declared || path.startsWith(declared + '/')))
    .map((path) => {
      const bytes = config.returnedFiles?.[path] ? Buffer.from(config.returnedFiles[path], 'base64') : contents;
      return { path, size: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), kind: 'file' };
    });
  if (config.invalidProbeLine) console.log('unexpected probe line');
  reply('manifest', 'MANIFEST ' + Buffer.from(JSON.stringify(manifest)).toString('base64'));
  console.log('ZSTD ' + (config.zstd === false ? '0' : '1'));
} else if (script.includes('REMOTE_CHECK_BASE_STATE')) {
  log({ kind: 'base', script, slotHeld: slotHeld() });
  console.log('BASE ' + (config.base ?? '-'));
  console.log('AGE ' + (config.baseAgeSeconds === undefined ? '-' : String(config.baseAgeSeconds)));
  console.log('ZSTD ' + (config.zstd === false ? '0' : '1'));
} else if (script.includes('REMOTE_CHECK_GITHUB_FETCH')) {
  log({ kind: 'github-fetch', script, slotHeld: slotHeld() });
  console.log('REMOTE_CHECK_PHASE\\tshared-store lock/fetch\\t1200000000');
  console.log('REMOTE_CHECK_PHASE\\tcheckout\\t340000000');
  const exit = config.gitFetchExit ?? 0;
  if (exit !== 0 && exit !== 73 && exit !== 255) console.error('check-git: preparation failed before publication');
  process.exit(exit);
} else if (script.startsWith('touch ') && config.stallHeartbeats) {
  log({ kind: 'heartbeat-start' });
  process.on('SIGTERM', () => { log({ kind: 'heartbeat-stop' }); process.exit(143); });
  await new Promise<void>(() => setInterval(() => {}, 1000));
} else if (script.includes('systemd-run')) {
  const runNumber = count('run');
  if (runNumber < (config.preCommandFailures ?? 0)) {
    log({ kind: 'pre-command-transport-failure' });
    process.exit(255);
  }
  const hang = Boolean(config.hang && runNumber < (config.hangRuns ?? Number.POSITIVE_INFINITY));
  if (hang && config.memoryHeadroomOnHang !== undefined) updateConfig({ memoryHeadroom: config.memoryHeadroomOnHang });
  const fakeStartedAt = config.runDurationMs === undefined ? undefined : Number(readFileSync(dir + '/clock', 'utf8'));
  const releaseFile = config.controlledRuns ? dir + '/' + hostKey + '.release-run.' + process.pid : undefined;
  log({ kind: 'run', script, launchCommand, identity: args[args.indexOf('-i') + 1], fakeStartedAt, slotHeld: slotHeld(), releaseFile });
  const runId = script.match(/--unit=rezics-check-([a-z0-9-]+)/)?.[1];
  if (runId) writeFileSync(dir + '/' + hostKey + '.run-id', runId);
  if (config.proxyDescendant) {
    const proxy = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], {
      stdio: 'inherit',
    });
    log({ kind: 'proxy-descendant', pid: proxy.pid, operationPid: process.pid });
  }
  const host = address.slice(address.indexOf('@') + 1).replace(/\\.test$/, '');
  const statusFile = dir + '/' + hostKey + '.status';
  if (config.treeBundle) {
    const physicalRun = script.match(/--unit=rezics-check-([a-z0-9-]+)/)![1];
    const original = Buffer.from(config.treeBundle, 'base64');
    const start = original.indexOf(10) + 1;
    const end = original.indexOf(10, start);
    const header = JSON.parse(original.subarray(start, end).toString('utf8'));
    if (!config.treeWrongRun) header.run = physicalRun;
    header.host = host;
    const bytes = Buffer.concat([original.subarray(0, start), Buffer.from(JSON.stringify(header) + '\\n'), original.subarray(end + 1)]);
    if (config.treeCorrupt) bytes[bytes.length - 1] ^= 1;
    const returnedBytesFile = dir + '/' + hostKey + '.tree';
    writeFileSync(returnedBytesFile, bytes);
    if (config.treeArtifact) {
      const transport = '.temp/check-output-tree/kernel-client-v1.bin';
      const stage = '.temp/goal/checks/artifact-returns/' + config.treeArtifact;
      const envelope = { version: 1, physicalRunId: config.treeArtifact, declarations: [transport], entries: [
        { path: transport, status: 'returned', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), file: 'files/000.bin' }
      ] };
      updateConfig({ returnedFiles: { [transport]: bytes.toString('base64'),
        [stage + '/manifest.json']: Buffer.from(JSON.stringify(envelope)).toString('base64'),
        [stage + '/files/000.bin']: bytes.toString('base64') },
        present: [transport, stage + '/manifest.json', stage + '/files/000.bin'] });
    }
    updateConfig({ returnedBytesFile });
  }
  if (config.preparedSource) updateConfig({ preparedInputs: { schema: 1, host, run: runId,
    sourceSha256: config.preparedSource, manifestSha256: 'a'.repeat(64), fileCount: 1, totalBytes: 12 } });
  if (runNumber < (config.transportFailures ?? 0)) {
    rmSync(statusFile, { force: true });
    process.exit(255);
  }
  const result = config.exit ?? 0;
  if (config.lifetimeFailure) {
    const limitMs = Number(script.match(/# REMOTE_CHECK_RUN_LIFETIME_MS (\\d+)/)![1]);
    writeFileSync(dir + '/' + hostKey + '.lifetime', JSON.stringify({ schema: 1, status: 'infrastructure-failure', phase: 'run-lifetime', host, run: script.match(/--unit=rezics-check-([a-z0-9-]+)/)![1], limitMs, elapsedMs: limitMs + 200, command: 'bun test [2 arguments]' }));
  }
  writeFileSync(statusFile, String(result));
  if (script.includes('remote-check: runtime and dependency setup') && script.includes('remote-check: command')) {
    console.error('remote-check: runtime and dependency setup 0.125 s on ' + host);
    console.error('remote-check: command 0.250 s on ' + host);
  }
  if (config.stdout) console.log(config.stdout);
  if (config.stderr) console.error(config.stderr);
  if (releaseFile) {
    await new Promise<void>((resolve) => {
      const released = () => {
        if (!existsSync(releaseFile)) return;
        watcher.close();
        resolve();
      };
      const watcher = watch(dir, released);
      released();
    });
    log({ kind: 'run-complete', releaseFile });
    process.exit(result);
  } else if (hang) {
    if (!config.silentHang) console.log('started');
    process.on('SIGTERM', () => {
      if (config.memoryHeadroomAfterHang !== undefined) updateConfig({ memoryHeadroom: config.memoryHeadroomAfterHang });
      process.exit(143);
    });
    setInterval(() => {}, 1000);
  } else if (config.runDurationMs !== undefined) {
    const clock = dir + '/clock';
    const finishAt = fakeStartedAt! + config.runDurationMs;
    while (Number(readFileSync(clock, 'utf8')) < finishAt) await Bun.sleep(2);
    process.exit(result);
  } else process.exit(result);
} else {
  log({ kind: 'cleanup', script, slotHeld: slotHeld() });
  const runId = script.match(/^run_id=([^\\r\\n]+)$/m)?.[1]?.replace(/^'|'$/g, '');
  if (script.includes('original lease release remains unverified')) {
    const host = address.slice(address.indexOf('@') + 1).replace(/\\.test$/, '');
    if (!config.verifyUnacknowledgedLease || !script.includes('"$run_directory" ' + host + ' ' + (config.exit ?? 0) + ' ||')) {
      console.error('lease still held');
      process.exit(75);
    }
  }
  if (runId) reply('cleanup', 'CLEANED ' + runId);
}
`;

const fakeRsync = `#!/usr/bin/env bun
import { appendFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
const args = process.argv.slice(2);
if (args.includes('--version')) {
  console.log('rsync version 3.3.0\\nCapabilities: zstd zlib');
  process.exit(0);
}
const remote = args.find((argument) => /ops@[^:]+\\.test:/.test(argument));
const address = remote?.slice(0, remote.indexOf(':'));
const config = address ? JSON.parse(readFileSync(process.env.FAKE_DIR + '/config.json', 'utf8'))[address] ?? {} : {};
const rshIndex = args.indexOf('-e');
const isBack = args.at(-1)?.endsWith('/') && !args.at(-1)?.startsWith('ops@');
const hostKey = (address ?? '').replace(/[^a-z0-9]/gi, '_');
const attemptFile = process.env.FAKE_DIR + '/' + hostKey + (isBack ? '.rsync-back-attempt' : '.rsync-upload-attempt');
const { existsSync, writeFileSync } = await import('node:fs');
const attempt = Number(existsSync(attemptFile) ? readFileSync(attemptFile, 'utf8') : '0');
writeFileSync(attemptFile, String(attempt + 1));
const code = isBack
  ? attempt < (config.rsyncBackFailures ?? 0)
    ? (config.rsyncBackFailureCode ?? 20)
    : (config.rsyncBackExit ?? 0)
  : attempt < (config.rsyncFailures ?? 0)
    ? (config.rsyncFailureCode ?? 12)
    : (config.rsyncExit ?? 0);
const stalled = isBack ? config.stallReturnsCopy : config.stallUpload;
const progressMode = isBack ? (config.returnsProgressMode ?? 'increasing') : (config.uploadProgressMode ?? 'increasing');
const stopped = () => {
  appendFileSync(process.env.FAKE_DIR + '/log.jsonl', JSON.stringify({
    kind: 'rsync-stopped',
    step: isBack ? 'returns copy' : 'workspace upload',
    pid: process.pid,
  }) + '\\n');
  process.exit(143);
};
process.on('SIGTERM', stopped);
const recordRsync = (files) => appendFileSync(process.env.FAKE_DIR + '/log.jsonl', JSON.stringify({
  kind: 'rsync',
  step: isBack ? 'returns copy' : 'workspace upload',
  pid: process.pid,
  args,
  destination: args.at(-1),
  rsh: rshIndex >= 0 ? args[rshIndex + 1] : undefined,
  files,
  code,
  slotHeld: readdirSync(process.env.FAKE_DIR!).some((name) => name.startsWith(hostKey + '.slot.')),
}) + '\\n');
if (stalled) {
  recordRsync([]);
  await new Promise<void>(() => setInterval(() => {}, 1000));
}
const input = await Bun.stdin.text();
recordRsync(input.split('\\0').filter(Boolean));
const writeProgress = async (value, tick) => {
  const record = String(value) + ' 10%';
  if (progressMode === 'fragmented') {
    process.stdout.write(value.toLocaleString('en-US'));
    await Bun.sleep(1);
    process.stdout.write('B  14%    451KB/s    0:15:59' + (tick % 2 === 0 ? '\\r' : '\\n'));
  } else if (progressMode === 'malformed') {
    process.stdout.write('bytes=' + record + '\\r');
  } else if (progressMode === 'diagnostic-only') {
    process.stderr.write(record + '\\rdiagnostic heartbeat\\n');
  } else {
    process.stdout.write(record + (tick % 2 === 0 ? '\\r' : '\\n'));
  }
  if (progressMode !== 'diagnostic-only') {
    appendFileSync(process.env.FAKE_DIR + '/log.jsonl', JSON.stringify({ kind: 'rsync-progress', step: isBack ? 'returns copy' : 'workspace upload', pid: process.pid, bytes: value, mode: progressMode }) + '\\n');
  }
};
if (progressMode === 'progress-then-stall') {
  await writeProgress(1_024, 0);
  await new Promise<void>(() => setInterval(() => {}, 1000));
}
const slowFor = isBack ? (config.slowReturnsMs ?? 0) : (config.slowUploadMs ?? 0);
const started = Date.now();
let bytes = progressMode === 'fragmented' ? 70_668_257 - 1024 : 0;
let tick = 0;
while (Date.now() - started < slowFor) {
  tick += 1;
  bytes += 1024;
  const value = progressMode === 'repeated' ? 1_024 : progressMode === 'decreasing' ? (tick === 1 ? 2_048 : 1_024) : bytes;
  await writeProgress(value, tick);
  await Bun.sleep(config.rsyncProgressIntervalMs ?? 10);
}
if (progressMode === 'increasing' || progressMode === 'fragmented') {
  await writeProgress(slowFor === 0 ? 10_000 : bytes + 1_024, tick + 1);
} else if (slowFor === 0 && progressMode !== 'diagnostic-only' && progressMode !== 'malformed') {
  await writeProgress(10_000, 0);
}
console.error('sent 1,234 bytes 10,000 bytes/sec');
for (const file of config.vanishedFiles ?? []) console.error('rsync: [sender] file has vanished: ' + file);
if (isBack) {
  const contents = config.returnedBytesFile ? readFileSync(config.returnedBytesFile) : config.returnedContent ?? 'fake returned artifact\\n';
  const present = new Set(config.present ?? []);
  for (const file of input.split('\\0').filter(Boolean)) {
    if (!present.has(file)) continue;
    const target = join(args.at(-1), file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, config.returnedFiles?.[file] ? Buffer.from(config.returnedFiles[file], 'base64') : contents);
  }
}
process.exit(code);
`;

const fakeDocker = `#!/usr/bin/env bun
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.FAKE_DIR + '/log.jsonl', JSON.stringify({ kind: 'docker', args: process.argv.slice(2) }) + '\\n');
process.exit(99);
`;

function nodeFixture(source: string): string {
  // The 100-client queue cases launch hundreds of fake transports; Node avoids a Bun startup for each one.
  const javascript = new Bun.Transpiler({ loader: 'ts', target: 'node' })
    .transformSync(source.replace(/^#![^\r\n]*(?:\r?\n|$)/, ''))
    .replace(/^import (\{[^\r\n]*\}) from "([^"]+)";$/gm, 'const $1 = require("$2");')
    .replace(/await import\("([^"]+)"\)/g, 'require("$1")')
    .replaceAll('Bun.stdin.text()', 'readStdin()')
    .replaceAll('Bun.sleep(', 'sleep(');
  if (/\bBun\./.test(javascript)) throw new Error('Node fake transport still contains a Bun runtime call');
  return `#!/usr/bin/env node
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const readStdin = async () => {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString();
};
(async () => {
${javascript}
})().catch((error) => { console.error(error); process.exit(1); });
`;
}

type Event = { kind: string; address?: string; [key: string]: unknown };
type HostConfig = {
  reconciliationStatus?: Record<string, unknown>;
  receiptWarning?: string;
  stderrOnly?: 'stop' | 'cleanup' | 'lifetime';
  invalidProbeLine?: boolean;
  resources?: Omit<PhysicalResourceReceipt, 'host' | 'run'>;
  firstResourceReply?: 'timeout' | 'malformed';
  firstPreparedReply?: 'timeout' | 'partial-timeout' | 'invalid-manifest';
  preparedSource?: string;
  retainedPreparationAbort?: boolean;
  stallHeartbeats?: boolean;
  slotReleaseExit?: number;
  verifyUnacknowledgedLease?: boolean;
  gitFetchExit?: number;
  available?: number;
  tmpBytes?: number;
  tmpInodes?: number;
  omitTmpBytes?: boolean;
  omitTmpInodes?: boolean;
  diskFree?: number;
  omitDiskFree?: boolean;
  freeDiskFloorBytes?: number;
  dependencyArtifactBudgetBytes?: number;
  memoryCurrent?: number;
  memoryMax?: number;
  memoryHeadroom?: number;
  inactiveFile?: number;
  reclaimMissing?: boolean;
  reclaimUnwritable?: boolean;
  memoryUnreadable?: boolean;
  processors?: number;
  sliceProcessors?: number;
  cpuMaxUnreadable?: boolean;
  cpuMaxIsMax?: boolean;
  memoryHeadroomOnHang?: number;
  memoryHeadroomAfterHang?: number;
  load?: number;
  pressure?: string;
  pinnedPressure?: string[];
  cpuQuotaPercent?: number;
  memoryMaxGiB?: number;
  memoryPerRunGiB?: number;
  busy?: number;
  grantOnly?: number;
  slots?: number;
  processorsPerSlot?: number;
  ordinaryBusy?: number;
  busyMemoryGiB?: number;
  expressBusy?: boolean;
  holdLandingGrant?: boolean;
  down?: boolean;
  probeError?: string;
  stalledProbes?: number;
  probeProxyDescendant?: boolean;
  heldProbePipe?: 'stdout' | 'stderr';
  controlCheckFail?: boolean;
  controlCheckDead?: boolean;
  exit?: number;
  proxyDescendant?: boolean;
  lifetimeFailure?: boolean;
  transportFailures?: number;
  statusAlwaysFails?: boolean;
  statusFailureProbes?: number[];
  statusPreparingProbes?: number[];
  statusUnknownProbes?: number[];
  statusCleaningProbes?: number[];
  statusCleanupIncomplete?: boolean;
  statusCompleteAfter?: number;
  statusWarning?: string;
  recoveredOutput?: string;
  cleanupError?: string;
  rsyncExit?: number;
  rsyncBackExit?: number;
  rsyncBackFailures?: number;
  rsyncBackFailureCode?: number;
  slowUploadMs?: number;
  slowReturnsMs?: number;
  uploadProgressMode?:
    | 'increasing'
    | 'fragmented'
    | 'repeated'
    | 'decreasing'
    | 'malformed'
    | 'diagnostic-only'
    | 'progress-then-stall';
  returnsProgressMode?:
    | 'increasing'
    | 'fragmented'
    | 'repeated'
    | 'decreasing'
    | 'malformed'
    | 'diagnostic-only'
    | 'progress-then-stall';
  rsyncProgressIntervalMs?: number;
  returnedContent?: string;
  returnedBytesFile?: string;
  returnedFiles?: Record<string, string>;
  treeArtifact?: string;
  treeBundle?: string;
  treeWrongRun?: boolean;
  treeCorrupt?: boolean;
  stallUpload?: boolean;
  stallReturnsCopy?: boolean;
  stallReturnsProbe?: boolean;
  stallSlotTakes?: number;
  slotStderrBytes?: number;
  slotStderr?: string;
  slotStdoutBytes?: number;
  slotExit?: number;
  slotSignal?: string;
  stalledControlProbes?: number;
  failedControlProbes?: number;
  refuseControlSession?: boolean;
  vanishedFiles?: string[];
  rsyncFailures?: number;
  rsyncFailureCode?: number;
  preCommandFailures?: number;
  stdout?: string;
  stderr?: string;
  hang?: boolean;
  silentHang?: boolean;
  hangRuns?: number;
  runDurationMs?: number;
  controlledRuns?: boolean;
  present?: readonly string[];
  ordinaryBusySlots?: number[];
  base?: string;
  baseAgeSeconds?: number;
  zstd?: boolean;
  baseRefreshExit?: number;
  fallback?: boolean;
};

let root: string;
const treeWorkspaces: string[] = [];
let counter = 0;
let suite: ReturnType<typeof isolateCheckSuite>;

beforeAll(() => {
  mkdirSync(join(repository, '.temp'), { recursive: true });
  const fixtureRoot = isCheckHostRunCandidate(repository) ? tmpdir() : join(repository, '.temp');
  mkdirSync(fixtureRoot, { recursive: true });
  root = mkdtempSync(join(fixtureRoot, 'remote-check-test-'));
  suite = isolateCheckSuite(repository, root);
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'bin/package.json'), JSON.stringify({ type: 'commonjs' }));
  for (const [name, source] of [
    ['ssh', fakeSsh],
    ['rsync', fakeRsync],
    ['docker', fakeDocker],
  ] as const) {
    const file = join(root, 'bin', name);
    writeFileSync(file, nodeFixture(source));
    chmodSync(file, 0o755);
  }
});

// Result waits can fail before the test's normal await. Reap every owned client before removing its fixtures.
const activeRemoteRuns = new Set<ReturnType<typeof startRemote>>();
afterEach(async () => {
  const runs = [...activeRemoteRuns];
  activeRemoteRuns.clear();
  await Promise.all(
    runs.map(async (run) => {
      await stopSpawned(run.child);
      await Promise.all([run.child.exited, run.stdout, run.stderr]);
    }),
  );
});

afterAll(() => {
  try {
    suite.finish(treeWorkspaces);
  } finally {
    for (const directory of treeWorkspaces) {
      if (dirname(directory) !== root) rmSync(directory, { recursive: true, force: true });
    }
    rmSync(root, { recursive: true, force: true });
  }
});

function scenario(hosts: Record<string, HostConfig>): { env: Record<string, string>; events: () => Event[] } {
  const dir = join(root, `scenario-${counter++}`);
  mkdirSync(dir);
  writeFileSync(join(dir, 'clock'), '0');
  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify(Object.fromEntries(Object.entries(hosts).map(([name, config]) => [`ops@${name}.test`, config]))),
  );
  writeFileSync(
    join(dir, 'hosts.json'),
    JSON.stringify({
      hosts: Object.keys(hosts).map((name) => ({
        name,
        performance: true,
        address: `ops@${name}.test`,
        identity: `/keys/${name}`,
        memoryMaxGiB: hosts[name]!.memoryMaxGiB ?? 16,
        memoryPerRunGiB: hosts[name]!.memoryPerRunGiB ?? 1,
        cpuQuotaPercent: hosts[name]!.cpuQuotaPercent ?? 800,
        slots: hosts[name]!.slots ?? 2,
        ...(hosts[name]!.fallback ? { fallback: true } : {}),
        ...(hosts[name]!.processorsPerSlot === undefined ? {} : { processorsPerSlot: hosts[name]!.processorsPerSlot }),
        ...(hosts[name]!.freeDiskFloorBytes === undefined
          ? {}
          : { freeDiskFloorBytes: hosts[name]!.freeDiskFloorBytes }),
        ...(hosts[name]!.dependencyArtifactBudgetBytes === undefined
          ? {}
          : { dependencyArtifactBudgetBytes: hosts[name]!.dependencyArtifactBudgetBytes }),
      })),
    }),
  );
  for (const [name, config] of Object.entries(hosts)) {
    const hostKey = `ops@${name}.test`.replace(/[^a-z0-9]/gi, '_');
    const occupiedSlots =
      config.ordinaryBusySlots ?? Array.from({ length: config.ordinaryBusy ?? 0 }, (_, index) => index);
    for (const index of occupiedSlots) {
      mkdirSync(join(dir, `${hostKey}.slot.${index}`));
      writeFileSync(join(dir, `${hostKey}.slot.${index}.memory`), String((config.busyMemoryGiB ?? 2.5) * 2 ** 30));
    }
    if (config.expressBusy) mkdirSync(join(dir, `${hostKey}.slot.express`));
  }
  const env: Record<string, string> = {
    ...cleanTestEnvironment(process.env as Record<string, string>),
    PATH: `${join(root, 'bin')}:${process.env.PATH}`,
    FAKE_DIR: dir,
    XDG_RUNTIME_DIR: join(dir, 'runtime'),
    KERNEL_CHECK_REMOTE: join(dir, 'hosts.json'),
    REMOTE_CHECK_POLL_MS: '20',
  };
  delete env.GOAL_CHECK_WAIT_FILE;
  return {
    env,
    events: () => {
      const file = join(dir, 'log.jsonl');
      if (!existsSync(file)) return [];
      const contents = readFileSync(file, 'utf8');
      const completeContents = contents.endsWith('\n') ? contents : contents.slice(0, contents.lastIndexOf('\n') + 1);
      return completeContents
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Event);
    },
  };
}

function hostKey(name: string): string {
  return `ops@${name}.test`.replace(/[^a-z0-9]/gi, '_');
}

function slotMarkers(environment: Record<string, string>, name: string): string[] {
  return readdirSync(environment.FAKE_DIR!).filter((entry) =>
    new RegExp(`^${hostKey(name)}\\.slot\\.(?:\\d+|express)$`).test(entry),
  );
}

function rewriteHosts(
  environment: Record<string, string>,
  hosts: Array<{ name: string; slots: number; fallback?: boolean }>,
): void {
  writeFileSync(
    environment.KERNEL_CHECK_REMOTE!,
    JSON.stringify({
      hosts: hosts.map(({ name, slots, fallback }) => ({
        name,
        performance: true,
        address: `ops@${name}.test`,
        identity: `/keys/${name}`,
        memoryMaxGiB: 16,
        memoryPerRunGiB: 1,
        cpuQuotaPercent: 800,
        slots,
        ...(fallback ? { fallback: true } : {}),
      })),
    }),
  );
}

function rewriteHostConfig(environment: Record<string, string>, name: string, update: Partial<HostConfig>): void {
  const file = join(environment.FAKE_DIR!, 'config.json');
  const config = JSON.parse(readFileSync(file, 'utf8')) as Record<string, HostConfig>;
  const key = `ops@${name}.test`;
  config[key] = { ...config[key], ...update };
  writeFileSync(file, JSON.stringify(config));
}

function slotScriptFor(
  rootPath: string,
  slots: number,
  shortRun = false,
  gate = false,
  count = 1,
  memoryReservationBytes = CHECK_SLOT_MEMORY_BYTES,
  memoryMaxGiB = 16,
): string {
  return slotScript(
    {
      name: 'test',
      address: 'test',
      identity: 'test',
      memoryMaxGiB,
      cpuQuotaPercent: 800,
      slots,
      processorsPerSlot: 2,
    },
    count,
    slots,
    slots - 1,
    slots - 1,
    shortRun,
    shortRun ? 40 : undefined,
    gate,
    undefined,
    undefined,
    memoryReservationBytes,
    undefined,
  ).replaceAll('/srv/rezics-check', rootPath);
}

function nativeSlotScript(
  rootPath: string,
  options: {
    slots?: number;
    count?: number;
    slotLimit?: number;
    ordinaryCapacity?: number;
    ordinaryAdmissionLimit?: number;
    memoryMaxGiB?: number;
    memoryReservationBytes?: number;
    shortRun?: boolean;
    estimateMs?: number;
    gate?: boolean;
    priority?: 'landing' | 'critical';
    multiWaiterId?: string;
    landingWaiterId?: string;
    pollMs?: number;
  } = {},
): string {
  const slots = options.slots ?? 4;
  const ordinaryCapacity = options.ordinaryCapacity ?? slots - 1;
  return slotScript(
    {
      name: 'test',
      address: 'test',
      identity: 'test',
      memoryMaxGiB: options.memoryMaxGiB ?? 16,
      cpuQuotaPercent: 800,
      slots,
      processorsPerSlot: 2,
    },
    options.count ?? 1,
    options.slotLimit ?? slots,
    ordinaryCapacity,
    options.ordinaryAdmissionLimit ?? ordinaryCapacity,
    options.shortRun ?? false,
    options.estimateMs,
    options.gate ?? false,
    options.priority,
    options.multiWaiterId,
    options.memoryReservationBytes ?? CHECK_SLOT_MEMORY_BYTES,
    options.landingWaiterId,
    options.pollMs ?? 5000,
  ).replaceAll('/srv/rezics-check', rootPath);
}

function slotScriptEnvironment(testRoot: string, tasksCurrent = 0): Record<string, string> {
  const bin = join(testRoot, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, 'systemctl'),
    `#!/bin/sh
case "$1" in
 show)
   case "$*" in
     *LoadState*)
       if [ "\${CLEANUP_QUERY_FAIL:-0}" = 1 ]; then echo 'injected system bus unavailable' >&2; exit 1; fi
       printf 'LoadState=%s\\nActiveState=%s\\n' "\${CLEANUP_LOAD_STATE:-not-found}" "\${CLEANUP_ACTIVE_STATE:-inactive}" ;;
     *) printf '%s\\n' "\${TASKS_CURRENT:-0}" ;;
   esac ;;
 is-active) [ "\${TASKS_CURRENT:-0}" -gt 0 ] ;;
 list-units) ;;
 stop)
   if [ -n "\${STOP_LOG:-}" ]; then printf '%s\\n' "$*" >> "$STOP_LOG"; fi
   if [ "\${CLEANUP_LOAD_STATE:-not-found}" = not-found ]; then exit 5; fi
   if [ "\${CLEANUP_STOP_FAIL:-0}" != 0 ]; then echo 'injected owned unit stop failure' >&2; exit "$CLEANUP_STOP_FAIL"; fi ;;
 *) exit 1 ;;
esac
`,
  );
  writeFileSync(join(bin, 'docker'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(bin, 'systemctl'), 0o755);
  chmodSync(join(bin, 'docker'), 0o755);
  return { ...process.env, PATH: `${bin}:${process.env.PATH}`, TASKS_CURRENT: String(tasksCurrent) };
}

async function waitForSlotToken(
  holder: Pick<Bun.Subprocess<'pipe', 'pipe', 'pipe'>, 'stdout'>,
  count: number,
): Promise<void> {
  await waitForOutput(holder, `SLOTS ${count}\n`);
}

async function waitForOutput(
  holder: Pick<Bun.Subprocess<'pipe', 'pipe', 'pipe'>, 'stdout'>,
  token: string,
): Promise<void> {
  const reader = holder.stdout.getReader();
  let output = '';
  while (!output.includes(token)) {
    const part = await reader.read();
    if (part.done) throw new Error(`script exited before writing ${token}: ${output}`);
    output += new TextDecoder().decode(part.value);
  }
  reader.releaseLock();
}

async function stopBlockingProcess(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null || child.pid === undefined) return;
  // flock's child inherits its lock descriptor. End that owned command before ending/reaping flock itself.
  const descendants: number[] = [];
  const collect = (pid: number) => {
    try {
      const children = readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(Number);
      for (const owned of children) {
        collect(owned);
        descendants.push(owned);
      }
    } catch {}
  };
  collect(child.pid);
  for (const owned of descendants) {
    try {
      process.kill(owned, 'SIGTERM');
    } catch {}
  }
  for (
    let attempt = 0;
    attempt < 100 &&
    descendants.some((pid) => {
      try {
        return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]?.[0] !== 'Z';
      } catch {
        return false;
      }
    });
    attempt += 1
  )
    await Bun.sleep(10);
  if (child.exitCode !== null) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  child.kill();
  if (child.exitCode === null) await exited;
}

test('generated slot scripts use only slot locks in their reserved descriptor range', () => {
  for (const slots of [1, 3, 5]) {
    for (const [shortRun, gate] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const) {
      const script = slotScriptFor('/tmp/descriptor-check', slots, shortRun, gate);
      const firstSlotFd = 10;
      const lastSlotFd = firstSlotFd + slots - 1;
      for (const match of script.matchAll(/^exec (\d+)[<>](.*)$/gm)) {
        const fd = Number(match[1]);
        if (fd >= firstSlotFd && fd <= lastSlotFd && !match[2]!.startsWith('&-')) {
          expect(match[2]).toMatch(/"[^\n]*\/slots\/(?:\d+|express)\.lock"/);
        }
      }
      expect(script).toContain('exec 9>"/tmp/descriptor-check/bases/.lock"');
    }
  }
});

test('ordinary and express slot locks stay held until the slot holder input closes', async () => {
  const testRoot = mkdtempSync(join(root, 'slot-locks-'));
  const hostRoot = join(testRoot, 'host');
  const environment = slotScriptEnvironment(testRoot);
  mkdirSync(testRoot, { recursive: true });
  for (const slots of [1, 3, 5]) {
    const ordinaryCount = slots - 1;
    for (let target = 0; target < ordinaryCount; target += 1) {
      const blockers: ReturnType<typeof spawn>[] = [];
      for (let index = 0; index < target; index += 1) {
        const lock = join(hostRoot, 'slots', `${index}.lock`);
        mkdirSync(join(hostRoot, 'slots'), { recursive: true });
        const blocker = spawn('flock', ['-n', lock, 'sh', '-c', 'sleep 30']);
        blockers.push(blocker);
        await Bun.sleep(25);
        expect(blocker.exitCode).toBeNull();
      }
      const script = slotScriptFor(hostRoot, slots);
      const holder = Bun.spawn(['/bin/sh', '-c', script], {
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
        env: environment,
      });
      try {
        holder.stdin.write(`ordinary-${slots}-${target}\n`);
        await holder.stdin.flush();
        await waitForSlotToken(holder, 1);
        const selectedLock = join(hostRoot, 'slots', `${target}.lock`);
        const runSlots = join(hostRoot, 'runs', `ordinary-${slots}-${target}`, '.remote-check-slot-count');
        await waitFor(() => existsSync(runSlots));
        expect(readFileSync(runSlots, 'utf8')).toBe('1\n');
        expect(spawnSync('flock', ['-n', selectedLock, '-c', 'true']).status).not.toBe(0);
        await holder.stdin.end();
        expect(await holder.exited).toBe(0);
        expect(spawnSync('flock', ['-n', selectedLock, '-c', 'true']).status).toBe(0);
      } finally {
        try {
          await holder.stdin.end();
        } catch {}
        await Promise.all(blockers.map(stopBlockingProcess));
      }
    }

    const blockers: ReturnType<typeof spawn>[] = [];
    for (let index = 0; index < ordinaryCount; index += 1) {
      const lock = join(hostRoot, 'slots', `${index}.lock`);
      mkdirSync(join(hostRoot, 'slots'), { recursive: true });
      const blocker = spawn('flock', ['-n', lock, 'sh', '-c', 'sleep 30']);
      blockers.push(blocker);
      await Bun.sleep(25);
      expect(blocker.exitCode).toBeNull();
    }
    const holder = Bun.spawn(['/bin/sh', '-c', slotScriptFor(hostRoot, slots, true)], {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
      env: environment,
    });
    try {
      holder.stdin.write(`express-${slots}\n`);
      await holder.stdin.flush();
      await waitForSlotToken(holder, 1);
      const expressLock = join(hostRoot, 'slots', 'express.lock');
      expect(spawnSync('flock', ['-n', expressLock, '-c', 'true']).status).not.toBe(0);
      await holder.stdin.end();
      expect(await holder.exited).toBe(0);
      expect(spawnSync('flock', ['-n', expressLock, '-c', 'true']).status).toBe(0);
    } finally {
      try {
        await holder.stdin.end();
      } catch {}
      await Promise.all(blockers.map(stopBlockingProcess));
    }
  }
});

test('the /bin/sh slot entry delegates multi-digit descriptors to provisioned Bash and holds its lease until stdin ends', async () => {
  const testRoot = mkdtempSync(join(root, 'sh-slot-entry-'));
  const hostRoot = join(testRoot, 'host');
  const environment = slotScriptEnvironment(testRoot);
  const provision = readFileSync(join(repository, 'scripts/provision-check-host.sh'), 'utf8');
  expect(provision).toContain('for package in git rsync unzip xz curl ca-certificates util-linux bash; do');
  expect(provision).toContain('for package in git rsync unzip xz-utils curl ca-certificates util-linux bash; do');
  expect(slotScriptFor(hostRoot, 2)).toMatch(/^exec bash -c /);

  const shellFamily = realpathSync('/bin/sh').split('/').at(-1)!;
  expect(['bash', 'dash']).toContain(shellFamily);
  if (shellFamily === 'dash') {
    const rawMultiDigitRedirection = spawnSync('/bin/sh', ['-c', 'exec 10>/dev/null'], { encoding: 'utf8' });
    expect(rawMultiDigitRedirection.status).toBe(127);
    expect(rawMultiDigitRedirection.stderr).toContain('exec: 10: not found');
  }
  const holder = Bun.spawn(['/bin/sh', '-c', slotScriptFor(hostRoot, 2)], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: environment,
  });
  const lock = join(hostRoot, 'slots', '0.lock');
  try {
    holder.stdin.write('sh-entry-holder\n');
    await holder.stdin.flush();
    await waitForSlotToken(holder, 1);
    expect(spawnSync('flock', ['-n', lock, '-c', 'true']).status).not.toBe(0);
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
    expect(spawnSync('flock', ['-n', lock, '-c', 'true']).status).toBe(0);
  } finally {
    try {
      await holder.stdin.end();
    } catch {}
  }
});

test('live runs with recorded slots bound admission when all slot locks are free', async () => {
  const testRoot = mkdtempSync(join(root, 'live-slot-count-'));
  const hostRoot = join(testRoot, 'host');
  const liveRun = join(hostRoot, 'runs', 'live-run');
  mkdirSync(liveRun, { recursive: true });
  writeFileSync(join(liveRun, '.remote-check-slot-count'), '2\n');
  const run = Bun.spawn(['/bin/sh', '-c', slotScriptFor(hostRoot, 3, false, false, 2)], {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: slotScriptEnvironment(testRoot, 4),
  });
  expect(await run.exited).toBe(75);
  expect(existsSync(join(hostRoot, 'slots', '0.lock'))).toBe(false);
  expect(existsSync(join(hostRoot, 'slots', '1.lock'))).toBe(false);
});

test('a live landing head gets one bounded fitting opportunity, then native admission backfills all eligible capacity', async () => {
  const testRoot = mkdtempSync(join(root, 'landing-backfill-'));
  const hostRoot = join(testRoot, 'host');
  const marker = join(hostRoot, 'slots', 'landing-wait-head.lock');
  mkdirSync(dirname(marker), { recursive: true });
  for (const [headSlots, requestSlots] of [
    [1, 3],
    [2, 2],
  ] as const) {
    for (const [deadline, expected] of [
      [Date.now() + 30_000, 75],
      [Date.now() - 1_000, 0],
    ] as const) {
      const markerHolder = spawn(
        'python3',
        [
          '-c',
          'import fcntl,os,time; f=open(os.environ["MARKER_PATH"],"w"); fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB); f.write(os.environ["MARKER_RECORD"]+"\\n"); f.flush(); time.sleep(20)',
        ],
        {
          env: {
            ...process.env,
            MARKER_PATH: marker,
            MARKER_RECORD: `${headSlots} ${deadline} 1 -1 ${CHECK_SLOT_MEMORY_BYTES}`,
          },
          stdio: 'ignore',
        },
      );
      await Bun.sleep(30);
      expect(markerHolder.exitCode).toBeNull();
      const script = slotScript(
        {
          name: 'test',
          address: 'test',
          identity: 'test',
          memoryMaxGiB: 16,
          cpuQuotaPercent: 800,
          slots: 4,
          processorsPerSlot: 2,
        },
        requestSlots,
        3,
        3,
        3,
        false,
        undefined,
        false,
        undefined,
        undefined,
        CHECK_SLOT_MEMORY_BYTES,
        undefined,
        20,
      ).replaceAll('/srv/rezics-check', hostRoot);
      const take = Bun.spawn(['/bin/sh', '-c', script], {
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
        env: slotScriptEnvironment(testRoot),
      });
      try {
        take.stdin.write(`backfill-${deadline}\n`);
        await take.stdin.flush();
        if (expected === 75) {
          expect(await take.exited).toBe(expected);
        } else {
          await waitForSlotToken(take, requestSlots);
          const heldLocks = Array.from({ length: requestSlots }, (_, slot) => join(hostRoot, 'slots', `${slot}.lock`));
          expect(heldLocks.every((lock) => spawnSync('flock', ['-n', lock, '-c', 'true']).status !== 0)).toBe(true);
          await take.stdin.end();
          expect(await take.exited).toBe(expected);
          expect(heldLocks.every((lock) => spawnSync('flock', ['-n', lock, '-c', 'true']).status === 0)).toBe(true);
        }
      } finally {
        try {
          await take.stdin.end();
        } catch {}
        if (markerHolder.exitCode === null) {
          markerHolder.kill('SIGTERM');
          await new Promise<void>((resolve) => markerHolder.once('exit', () => resolve()));
        }
      }
    }
  }
  writeFileSync(marker, '1 1 1 0\n');
  const staleTake = Bun.spawn(
    [
      '/bin/sh',
      '-c',
      slotScript(
        {
          name: 'test',
          address: 'test',
          identity: 'test',
          memoryMaxGiB: 16,
          cpuQuotaPercent: 800,
          slots: 4,
          processorsPerSlot: 2,
        },
        1,
        3,
        3,
        3,
        false,
        undefined,
        false,
        undefined,
        undefined,
        CHECK_SLOT_MEMORY_BYTES,
        undefined,
      ).replaceAll('/srv/rezics-check', hostRoot),
    ],
    {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
      env: slotScriptEnvironment(testRoot),
    },
  );
  staleTake.stdin.write('stale-marker-reap\n');
  await staleTake.stdin.end();
  expect(await staleTake.exited).toBe(0);
  expect(existsSync(marker)).toBe(false);
});

function workspace(tmpfs = false): string {
  const directory = mkdtempSync(tmpfs ? '/dev/shm/rezics-remote-receive-' : join(root, 'workspace-'));
  treeWorkspaces.push(directory);
  const git = (...args: string[]) => spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
  git('init', '-q');
  mkdirSync(join(directory, 'src'));
  mkdirSync(join(directory, 'node_modules/x'), { recursive: true });
  mkdirSync(join(directory, '.temp'));
  writeFileSync(join(directory, '.gitignore'), 'ignored.txt\n');
  writeFileSync(join(directory, 'src/tracked.ts'), 'export {};\n');
  writeFileSync(join(directory, 'src/gone.ts'), 'export {};\n');
  writeFileSync(
    join(directory, 'package.json'),
    JSON.stringify({ name: 'fixture', private: true, packageManager: repositoryPin() }) + '\n',
  );
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'seed');
  rmSync(join(directory, 'src/gone.ts'));
  writeFileSync(join(directory, 'src/untracked.ts'), 'export {};\n');
  writeFileSync(join(directory, 'ignored.txt'), 'x');
  writeFileSync(join(directory, 'node_modules/x/index.js'), 'x');
  writeFileSync(join(directory, '.temp/scratch'), 'x');
  linkRepositoryBun(directory);
  return directory;
}

test('cleanup-only reconciliation requires stop and cleanup acknowledgements on stdout for the exact run', async () => {
  const fixture = scenario({ other: {}, a: { receiptWarning: 'transport warning' } });
  const previous = {
    PATH: process.env.PATH,
    FAKE_DIR: process.env.FAKE_DIR,
    XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
    KERNEL_CHECK_REMOTE: process.env.KERNEL_CHECK_REMOTE,
  };
  Object.assign(process.env, {
    PATH: fixture.env.PATH,
    FAKE_DIR: fixture.env.FAKE_DIR,
    XDG_RUNTIME_DIR: fixture.env.XDG_RUNTIME_DIR,
    KERNEL_CHECK_REMOTE: fixture.env.KERNEL_CHECK_REMOTE,
  });
  const physical = { host: 'a', run: randomUUID() };
  try {
    const reconcile = () =>
      reconcileRemoteRun({
        hosts: readHosts(fixture.env.KERNEL_CHECK_REMOTE!),
        physical,
        workspace: root,
        returns: [],
        allowedHosts: ['a'],
        cleanupOnly: true,
      });
    const settlement = await reconcile();
    expect(settlement).toMatchObject({
      host: physical.host,
      run: physical.run,
      native: null,
      returns: { status: 'empty', entries: [], missing: [], failures: [] },
      cleanup: {
        status: 'verified',
        host: physical.host,
        run: physical.run,
        supervisorStopped: true,
        commandGroupTerminal: true,
        containersRemoved: true,
        runDirectoryRemoved: true,
        failures: [],
      },
      transportChildReaped: true,
    });
    const events = fixture.events();
    expect(events.some((event) => event.kind === 'cleanup')).toBe(true);
    expect(new Set(events.map((event) => event.address))).toEqual(new Set(['ops@a.test']));
    expect(events.some((event) => event.kind === 'rsync' || event.kind === 'run')).toBe(false);
    expect(events.some((event) => event.kind === 'status')).toBe(false);
    expect(events.some((event) => event.kind === 'returns')).toBe(false);

    rewriteHostConfig(fixture.env, 'a', { receiptWarning: '', stderrOnly: 'cleanup' });
    const missing = await reconcile();
    expect(missing.cleanup.status).toBe('unknown');
    expect(missing.cleanup.failures.join(' ')).toContain('expected run cleanup acknowledgement was missing');
    rewriteHostConfig(fixture.env, 'a', { stderrOnly: 'stop' });
    await expect(reconcile()).rejects.toThrow('original run stop verification');
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('reconciliation binds a no-command abort census before verified remote cleanup', async () => {
  const run = randomUUID();
  const abort = {
    schema: 1,
    host: 'a',
    run,
    status: 'infrastructure-failure',
    phase: 'abort',
    preparationReceiptSha256: 'a'.repeat(64),
    resourcesReceiptSha256: 'b'.repeat(64),
    resources: {
      schema: 1,
      host: 'a',
      run,
      boot: 'fixture-boot',
      supervisor: { pid: 42, start: '900', group: 42 },
      startedMonoMs: 100,
      commandStartedMonoMs: null,
      terminalMonoMs: 300,
      terminalSampleMonoMs: 299,
      sampleCount: 4,
      commandSampleCount: 0,
    },
  };
  const fixture = scenario({
    a: {
      available: 8e9,
      receiptWarning: 'ControlPath stale; disabling multiplexing',
      reconciliationStatus: {
        native: null,
        preparedInputs: null,
        lifetimeFailure: null,
        preparationAbort: abort,
        preparationAbortUnavailable: null,
      },
    },
  });
  const previous = {
    PATH: process.env.PATH,
    FAKE_DIR: process.env.FAKE_DIR,
    XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
    KERNEL_CHECK_REMOTE: process.env.KERNEL_CHECK_REMOTE,
  };
  Object.assign(process.env, {
    PATH: fixture.env.PATH,
    FAKE_DIR: fixture.env.FAKE_DIR,
    XDG_RUNTIME_DIR: fixture.env.XDG_RUNTIME_DIR,
    KERNEL_CHECK_REMOTE: fixture.env.KERNEL_CHECK_REMOTE,
  });
  try {
    const settlement = await reconcileRemoteRun({
      hosts: readHosts(fixture.env.KERNEL_CHECK_REMOTE!),
      physical: { host: 'a', run },
      workspace: root,
      returns: [],
      allowedHosts: ['a'],
    });
    expect(remotePreparationAbortSettlementReady(settlement, { host: 'a', run })).toBe(true);
    expect(settlement).toMatchObject({
      native: null,
      preparationAbort: abort,
      returns: { status: 'empty', entries: [], missing: [], failures: [] },
      cleanup: { status: 'verified', supervisorStopped: true, commandGroupTerminal: true },
      transportChildReaped: true,
    });
    const events = fixture.events();
    expect(events.map((event) => event.kind).indexOf('cleanup')).toBeGreaterThan(
      events.map((event) => event.kind).indexOf('reconciliation-status'),
    );
    expect(parseRemotePreparationAbortEvidence({ ...abort, host: 'other' }, { host: 'a', run })).toBeNull();
    expect(
      parseRemotePreparationAbortEvidence(
        {
          ...abort,
          resources: { ...abort.resources, commandStartedMonoMs: 200, commandSampleCount: 1 },
        },
        { host: 'a', run },
      ),
    ).toBeNull();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

async function remote(
  environment: Record<string, string>,
  directory: string,
  command: string[] = ['bun', 'test'],
  options: string[] = [],
): Promise<{ code: number; stdout: string; stderr: string }> {
  const run = startRemote(environment, directory, command, options);
  const [code, stdout, stderr] = await Promise.all([run.child.exited, run.stdout, run.stderr]);
  return { code, stdout, stderr };
}

function startRemote(
  environment: Record<string, string>,
  directory: string,
  command: string[] = ['bun', 'test'],
  options: string[] = [],
  detached = false,
): {
  child: ReturnType<typeof Bun.spawn>;
  stdout: Promise<string>;
  stderr: Promise<string>;
  output: { stderr: string };
} {
  const child = Bun.spawn(['bun', remoteCheck, ...options, directory, '--', ...command], {
    cwd: repository,
    env: environment,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    detached,
  });
  const output = { stderr: '' };
  const stderr = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of child.stderr) output.stderr += decoder.decode(chunk, { stream: true });
    output.stderr += decoder.decode();
    return output.stderr;
  })();
  const run = { child, stdout: new Response(child.stdout).text(), stderr, output };
  activeRemoteRuns.add(run);
  return run;
}

async function waitFor(condition: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition() && Date.now() < deadline) await Bun.sleep(10);
  expect(
    condition(),
    `${condition.toString()}\n${[...activeRemoteRuns]
      .map((run) => `remote client status=${run.child.exitCode}: ${run.output.stderr.slice(-4096)}`)
      .join('\n')}`,
  ).toBe(true);
}

async function kernelCheck(
  environment: Record<string, string>,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const child = Bun.spawn(['bun', 'scripts/check.ts', ...kernelFiles], {
    cwd: kernel,
    env: environment,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, stdout, stderr };
}

test('only a single non-gate slot with an estimate up to two minutes may use free express capacity', () => {
  expect(selectSlotClass(1, true, 1, 120_000)).toBe('ordinary');
  expect(selectSlotClass(0, true, 1, 120_000)).toBe('express');
  expect(selectSlotClass(0, false, 1, 120_000)).toBeNull();
  expect(selectSlotClass(0, true, 1, 120_001)).toBeNull();
  expect(selectSlotClass(0, true, 1, undefined)).toBeNull();
  expect(selectSlotClass(0, true, 1, 120_000, true)).toBeNull();
  expect(selectSlotClass(1, true, 2, 120_000)).toBeNull();
});

test('a long or unestimated run never takes the express slot', async () => {
  for (const options of [[], ['--estimate-ms', '120001']]) {
    const ordinary = scenario({ a: { available: 20e9, slots: 2 } });
    const result = await remote(ordinary.env, workspace(), ['true'], options);
    expect(result.code, JSON.stringify({ ...result, events: ordinary.events() })).toBe(0);
    const admitted = ordinary.events().find((event) => event.kind === 'slot' && event.granted)!;
    expect(admitted.slotClass).toBe('ordinary');
    expect(admitted.script).not.toContain('/slots/express.lock');

    const { env, events } = scenario({ a: { available: 20e9, slots: 2, ordinaryBusy: 1 } });
    const pending = startRemote(env, workspace(), ['true'], options);
    try {
      await waitFor(() => events().some((event) => event.kind === 'probe'));
      await Bun.sleep(50);
      expect(events().filter((event) => event.kind === 'slot' && event.granted)).toEqual([]);
      expect(events().filter((event) => event.kind === 'run')).toEqual([]);
    } finally {
      pending.child.kill('SIGTERM');
      await pending.child.exited;
      await Promise.all([pending.stdout, pending.stderr]);
    }
  }
});

test('the gate never takes the express slot', async () => {
  const { env, events } = scenario({ a: { available: 20e9, slots: 4 } });
  const result = await remote(env, workspace(), ['true'], ['--gate', '--slots', '2']);
  expect(result.code).toBe(0);
  const takes = events().filter((event) => event.kind === 'slot' && event.granted);
  expect(takes).toHaveLength(2);
  expect(takes.every((event) => event.slotClass === 'ordinary')).toBe(true);
  expect(takes.every((event) => event.slot !== 'express')).toBe(true);
  expect(takes.every((event) => !String(event.script).includes('/slots/express.lock'))).toBe(true);
  expect(takes[0]?.script).toContain('# REMOTE_CHECK_SLOT_LIMIT 2');
});

test('a short run takes an ordinary free slot before the express slot', async () => {
  const ordinary = scenario({ a: { available: 20e9, slots: 2 } });
  expect((await remote(ordinary.env, workspace(), ['true'], ['--estimate-ms', '40'])).code).toBe(0);
  expect(ordinary.events().find((event) => event.kind === 'slot' && event.granted)).toMatchObject({
    slotClass: 'short',
    slot: 0,
  });
  expect(String(ordinary.events().find((event) => event.kind === 'probe')?.script)).toContain('ORDINARY_SLOTS_USED');
  expect(String(ordinary.events().find((event) => event.kind === 'probe')?.script)).toContain('EXPRESS_SLOT_USED');

  const express = scenario({ a: { available: 20e9, slots: 2, ordinaryBusy: 1 } });
  expect((await remote(express.env, workspace(), ['true'], ['--estimate-ms', '40'])).code).toBe(0);
  expect(express.events().find((event) => event.kind === 'slot' && event.granted)).toMatchObject({
    slotClass: 'short',
    slot: 'express',
  });
  expect(String(express.events().find((event) => event.kind === 'slot' && event.granted)?.script)).toContain(
    '/slots/express.lock',
  );
});

test('--estimate-ms is a non-negative integer of milliseconds', async () => {
  const directory = workspace();
  const valid = scenario({ a: { available: 20e9 } });
  const completed = await remote(valid.env, directory, ['true'], ['--estimate-ms', '0']);
  expect(completed.code).toBe(0);
  expect(valid.events().find((event) => event.kind === 'slot' && event.granted)?.script).toContain(
    '# REMOTE_CHECK_ESTIMATE_MS 0',
  );

  for (const estimate of ['-1', '1.5', '9007199254740992', 'Infinity']) {
    const invalid = scenario({ a: { available: 20e9 } });
    const refused = await remote(invalid.env, directory, ['true'], ['--estimate-ms', estimate]);
    expect(refused.code, estimate).not.toBe(0);
    expect(refused.stderr, estimate).toContain('--estimate-ms');
    expect(invalid.events(), estimate).toEqual([]);
  }

  const missing = scenario({ a: { available: 20e9 } });
  const refused = await remote(missing.env, directory, ['true'], ['--estimate-ms']);
  expect(refused.code).not.toBe(0);
  expect(refused.stderr).toContain('--estimate-ms');
  expect(missing.events()).toEqual([]);
});

test('compile cache: each remote run keeps Node compile cache inside its own run directory', async () => {
  const { env, events } = scenario({ a: { available: 8e9 } });
  const work = workspace();

  expect((await remote(env, work, ['true'])).code).toBe(0);
  expect((await remote(env, work, ['true'])).code).toBe(0);

  const seen = events();
  const runDirectories = seen
    .filter((event) => event.kind === 'rsync')
    .map((event) => String(event.destination).match(/:(\/srv\/rezics-check\/runs\/[^/]+)\/$/)?.[1]);
  const scripts = seen.filter((event) => event.kind === 'run').map((event) => String(event.script));
  expect(runDirectories).toHaveLength(2);
  expect(runDirectories[0]).not.toBe(runDirectories[1]);
  expect(scripts).toHaveLength(2);

  for (const [index, script] of scripts.entries()) {
    const cachePath = script.match(/(?:^|\s)BUN_RUNTIME_TRANSPILER_CACHE_PATH=([^\s]+)/)?.[1];
    expect(cachePath).toBe(`${runDirectories[index]}/bun-runtime-transpiler-cache`);
    expect(script).toContain('export NODE_DISABLE_COMPILE_CACHE=1');
    expect(script).toContain('unset NODE_COMPILE_CACHE');
    expect(script).toContain(`BUN_RUNTIME_TRANSPILER_CACHE_PATH=${runDirectories[index]}/bun-runtime-transpiler-cache`);
    expect(script).not.toContain('/tmp/node-compile-cache');
    expect(script.indexOf('unset NODE_COMPILE_CACHE')).toBeLessThan(script.indexOf('"$bun" install --frozen-lockfile'));
  }
});

test('an in-place write to a shared installed package fails and removes its host cache entry', () => {
  for (const scoped of [false, true]) {
    const directory = mkdtempSync(join(root, 'package-cache-'));
    const cache = join(directory, 'cache');
    const run = join(directory, 'run');
    const packageEntry = scoped ? '@scope/pkg@3.0.0@@@1' : 'pkg@1.0.0@@@1';
    const cacheFile = join(cache, packageEntry, scoped ? 'b.js' : 'src/a.js');
    const runFile = join(run, 'node_modules/.bun', packageEntry, scoped ? 'b.js' : 'src/a.js');
    const otherEntry = join(cache, scoped ? 'other@2.0.0@@@1' : '@scope/pkg@3.0.0@@@1');
    mkdirSync(join(cache, packageEntry, scoped ? '' : 'src'), { recursive: true });
    mkdirSync(join(cache, 'other@2.0.0@@@1'), { recursive: true });
    mkdirSync(join(cache, '@scope/pkg@3.0.0@@@1'), { recursive: true });
    mkdirSync(join(runFile, '..'), { recursive: true });
    writeFileSync(cacheFile, 'original');
    writeFileSync(join(cache, 'other@2.0.0@@@1/index.js'), 'other');
    if (!scoped) writeFileSync(join(cache, '@scope/pkg@3.0.0@@@1/b.js'), 'scoped');
    linkSync(cacheFile, runFile);
    if (!scoped) {
      const scopedRunFile = join(run, 'node_modules/.bun/@scope/pkg@3.0.0@@@1/b.js');
      mkdirSync(join(scopedRunFile, '..'), { recursive: true });
      linkSync(join(cache, '@scope/pkg@3.0.0@@@1/b.js'), scopedRunFile);
    }
    const installedTime = new Date(Date.now() - 5_000);
    utimesSync(cacheFile, installedTime, installedTime);
    if (!scoped) {
      const scopedCacheFile = join(cache, '@scope/pkg@3.0.0@@@1/b.js');
      utimesSync(scopedCacheFile, installedTime, installedTime);
    }
    const marker = join(run, '.bun-install-complete');
    writeFileSync(marker, '');
    const markerTime = new Date(Date.now() - 2_000);
    utimesSync(marker, markerTime, markerTime);

    const script = `code=0\nprintf changed > ${JSON.stringify(runFile)}\n${installedPackageCacheCheck(run, 'check-a', cache)}\nprintf '%s\\n' "$code"`;
    const result = spawnSync('bash', ['-c', script], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe('1');
    expect(result.stderr).toContain('modified 1 installed package files shared with the host package cache on check-a');
    expect(result.stderr).toContain(`node_modules/.bun/${packageEntry}/${scoped ? 'b.js' : 'src/a.js'}`);
    expect(existsSync(join(cache, packageEntry))).toBe(false);
    expect(existsSync(join(cache, 'other@2.0.0@@@1'))).toBe(true);
    if (!scoped) expect(existsSync(otherEntry)).toBe(true);
  }
});

test('cache-shared installed package files use one host package cache walk', () => {
  const directory = mkdtempSync(join(root, 'package-cache-walk-'));
  const cache = join(directory, 'cache');
  const run = join(directory, 'run');
  const bin = join(directory, 'bin');
  const findLog = join(directory, 'find.log');
  mkdirSync(bin);
  const findWrapper = join(bin, 'find');
  writeFileSync(
    findWrapper,
    '#!/bin/sh\nif [ "$1" = "$CACHE_ROOT" ]; then printf "%s\\n" "$*" >> "$FIND_LOG"; fi\nexec /usr/bin/find "$@"\n',
  );
  chmodSync(findWrapper, 0o755);

  const entries: string[] = [];
  for (let index = 0; index < 20; index += 1) {
    const scoped = index % 2 === 0;
    const entry = scoped ? `@scope${index}/pkg${index}@1.0.0@@@1` : `pkg${index}@1.0.0@@@1`;
    const cacheFile = join(cache, entry, 'file.js');
    const runFile = join(run, 'node_modules/.bun', entry, 'file.js');
    mkdirSync(join(cacheFile, '..'), { recursive: true });
    mkdirSync(join(runFile, '..'), { recursive: true });
    writeFileSync(cacheFile, 'original');
    linkSync(cacheFile, runFile);
    entries.push(scoped ? join(cache, entry.split('/')[0]!, entry.split('/')[1]!) : join(cache, entry));
  }

  const installedTime = new Date(Date.now() - 5_000);
  for (const entry of entries) {
    const cacheFile = join(entry, 'file.js');
    utimesSync(cacheFile, installedTime, installedTime);
  }
  const marker = join(run, '.bun-install-complete');
  writeFileSync(marker, '');
  const markerTime = new Date(Date.now() - 2_000);
  utimesSync(marker, markerTime, markerTime);
  const runFiles = entries.map((entry) => join(run, 'node_modules/.bun', entry.slice(cache.length + 1), 'file.js'));
  const script = `code=0\n${runFiles.map((file) => `printf changed > ${JSON.stringify(file)}`).join('\n')}\n${installedPackageCacheCheck(run, 'check-a', cache)}\nprintf '%s\\n' "$code"`;
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, CACHE_ROOT: cache, FIND_LOG: findLog },
  });

  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim()).toBe('1');
  expect(result.stderr).toContain('modified 20 installed package files shared with the host package cache on check-a');
  expect(readFileSync(findLog, 'utf8').trim().split('\n')).toHaveLength(1);
  for (const entry of entries) expect(existsSync(entry)).toBe(false);
});

test('new package files and files replaced by a new inode do not fail or evict cache entries', () => {
  const directory = mkdtempSync(join(root, 'package-cache-'));
  const cache = join(directory, 'cache');
  const run = join(directory, 'run');
  const cacheFile = join(cache, '@scope/pkg@3.0.0@@@1/b.js');
  const runFile = join(run, 'node_modules/.bun/@scope/pkg@3.0.0@@@1/b.js');
  mkdirSync(join(cache, '@scope/pkg@3.0.0@@@1'), { recursive: true });
  mkdirSync(join(runFile, '..'), { recursive: true });
  writeFileSync(cacheFile, 'original');
  linkSync(cacheFile, runFile);
  writeFileSync(join(run, '.bun-install-complete'), '');

  const replacement = `${runFile}.replacement`;
  const script = `code=0\nprintf added > ${JSON.stringify(join(run, 'node_modules/.bun/new-file.js'))}\nprintf replaced > ${JSON.stringify(replacement)}\nmv ${JSON.stringify(replacement)} ${JSON.stringify(runFile)}\n${installedPackageCacheCheck(run, 'check-a', cache)}\nprintf '%s\\n' "$code"`;
  const result = spawnSync('bash', ['-c', script], { encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim()).toBe('0');
  expect(result.stderr).toBe('');
  expect(existsSync(join(cache, '@scope/pkg@3.0.0@@@1'))).toBe(true);
});

test('the package cache failure lists at most ten changed run-relative paths', () => {
  const directory = mkdtempSync(join(root, 'package-cache-'));
  const cache = join(directory, 'cache');
  const run = join(directory, 'run');
  const runPackages = join(run, 'node_modules/.bun');
  mkdirSync(runPackages, { recursive: true });
  for (let index = 0; index < 11; index += 1) {
    const name = `pkg${index}@1.0.0@@@1`;
    mkdirSync(join(cache, name), { recursive: true });
    mkdirSync(join(runPackages, name), { recursive: true });
    writeFileSync(join(cache, name, 'file.js'), 'original');
    linkSync(join(cache, name, 'file.js'), join(runPackages, name, 'file.js'));
  }
  const installedTime = new Date(Date.now() - 5_000);
  for (let index = 0; index < 11; index += 1) {
    const name = `pkg${index}@1.0.0@@@1`;
    utimesSync(join(cache, name, 'file.js'), installedTime, installedTime);
  }
  const marker = join(run, '.bun-install-complete');
  writeFileSync(marker, '');
  const markerTime = new Date(Date.now() - 2_000);
  utimesSync(marker, markerTime, markerTime);
  const script = `code=0\nfor file in ${JSON.stringify(runPackages)}/*/file.js; do printf changed > "$file"; done\n${installedPackageCacheCheck(run, 'check-a', cache)}\nprintf '%s\\n' "$code"`;
  const result = spawnSync('bash', ['-c', script], { encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim()).toBe('1');
  expect(result.stderr).toContain('modified 11 installed package files shared with the host package cache');
  expect(result.stderr.trim().split('\n').slice(1)).toHaveLength(10);
  expect(result.stderr).toContain('node_modules/.bun/');
});

test('with KERNEL_CHECK_REMOTE set the kernel check selects its files locally and runs them on the host with the most free capacity', async () => {
  const { env, events } = scenario({ a: { available: 4.5e9 }, b: { available: 30e9 } });
  const result = await kernelCheck({ ...env, REMOTE_CHECK_PRIORITY: 'critical' });
  if (onCheckHost(kernel)) {
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain('stack-run: kernel check already on an approved remote-check run');
    expect(events().filter((event) => event.kind === 'run')).toEqual([]);
    return;
  }

  expect(result.code, result.stderr).toBe(0);
  const seen = events();
  expect(seen.find((event) => event.kind === 'slot' && event.granted)?.script).toContain(
    '# REMOTE_CHECK_PRIORITY critical',
  );
  expect(seen.filter((event) => event.kind === 'docker')).toEqual([]);
  const sync = seen.find((event) => event.kind === 'rsync')!;
  expect(sync.destination).toStartWith('ops@b.test:/srv/rezics-check/runs/');
  const run = seen.find((event) => event.kind === 'run')!;
  expect(run.address).toBe('ops@b.test');
  expect(run.identity).toBe('/keys/b');
  const script = run.script as string;
  expect(script).toContain('systemd-run --scope');
  expect(script).toMatch(/--slice=rezics-check-[a-z0-9_]+\.slice/);
  expect(script).toContain('KERNEL_CHECK_ON_REMOTE=1');
  expect(script).toContain('KERNEL_CHECK_TIMINGS=');
  expect(script).toContain('/.temp/kernel-check/timings');
  expect(script).toContain('AUTH_CHECK_TIMINGS=');
  expect(script).toContain('/.temp/auth-check/timings');
  expect(script).toContain('"$bun" install --frozen-lockfile');
  expect(script).toContain(`bun scripts/check.ts ${kernelFiles.join(' ')}`);
  expect(script).toContain('services/kernel');
  expect(script.indexOf('"$bun" install --frozen-lockfile')).toBeLessThan(script.indexOf('scripts/check.ts'));
  expect(script.indexOf('curl -fsSL')).toBeLessThan(script.indexOf('Bun.revision'));
  expect(script.indexOf('Bun.revision')).toBeLessThan(script.indexOf('"$bun" install --frozen-lockfile'));
  // The command completes, the slot is released, then the run directory is removed.
  const runId = script.match(/--unit=rezics-check-([a-z0-9-]+)/)![1]!;
  const kinds = seen
    .filter(
      (event) =>
        event.address === 'ops@b.test' &&
        (event.kind !== 'cleanup' || String(event.script).includes(`run_id=${runId}\n`)),
    )
    .map((event) => event.kind);
  const runAt = kinds.indexOf('run');
  const releaseAt = kinds.indexOf('release');
  const cleanupAt = kinds.indexOf('cleanup');
  expect(runAt).toBeLessThan(releaseAt);
  expect(releaseAt).toBeLessThan(cleanupAt);
});

test('among hosts that pass load and available-memory admission, free slots and memory headroom choose the host', async () => {
  const unavailableHosts: HostConfig[] = [
    {
      available: 64 * 2 ** 30,
      memoryMax: 2 * CHECK_SLOT_MEMORY_BYTES,
      memoryHeadroom: CHECK_SLOT_MEMORY_BYTES - 1,
      cpuQuotaPercent: 400,
      slots: 4,
    },
    {
      available: 64 * 2 ** 30,
      memoryMax: 2 * CHECK_SLOT_MEMORY_BYTES,
      memoryHeadroom: 2 * CHECK_SLOT_MEMORY_BYTES,
      cpuQuotaPercent: 800,
      slots: 4,
      ordinaryBusy: 3,
    },
  ];
  for (const unavailable of unavailableHosts) {
    const { env, events } = scenario({
      a: unavailable,
      b: {
        available: 4 * 2 ** 30,
        memoryMax: 2 * CHECK_SLOT_MEMORY_BYTES,
        memoryHeadroom: CHECK_SLOT_MEMORY_BYTES,
        cpuQuotaPercent: 400,
        processors: 16,
        load: 0,
        slots: 4,
      },
    });
    const result = await remote(env, workspace());

    expect(result.code).toBe(0);
    expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@b.test:');
    const probe = events().find((event) => event.kind === 'probe')!.script as string;
    for (const reportedValue of [
      'nproc',
      '/proc/loadavg',
      'systemctl show --property=ControlGroup',
      'memory.current',
      'memory.max',
      'memory.stat',
      'inactive_file',
      'cpu.max',
      '/proc/meminfo',
    ])
      expect(probe).toContain(reportedValue);
    expect(
      events()
        .filter((event) => event.kind === 'slot')
        .map((event) => event.address),
    ).toEqual(['ops@b.test']);
  }
});

test('configured slots and slice resources bound the admission capacity', async () => {
  const { env, events } = scenario({
    a: {
      available: 64 * 2 ** 30,
      memoryMax: 64 * 2 ** 30,
      memoryHeadroom: 64 * 2 ** 30,
      cpuQuotaPercent: 1600,
      processors: 16,
      load: 0,
      slots: 1,
    },
  });
  const result = await remote(env, workspace(), ['true'], ['--slots', '2']);

  expect(result.code).toBe(64);
  expect(result.stderr).toContain('cap of 1');
  expect(events().filter((event) => event.kind === 'probe')).toHaveLength(1);
  expect(events().some((event) => event.kind === 'slot')).toBe(false);
});

test('a host with 1.5 processors per slot and 11 slice processors offers 7 slots', async () => {
  const { env, events } = scenario({
    a: {
      available: 30 * 2 ** 30,
      memoryMax: 30 * 2 ** 30,
      memoryHeadroom: 30 * 2 ** 30,
      sliceProcessors: 11,
      cpuQuotaPercent: 1100,
      processors: 11,
      processorsPerSlot: 1.5,
      slots: 8,
    },
  });
  const result = await remote(env, workspace(), ['true'], ['--slots', '3']);

  expect(result.code).toBe(0);
  const slotScript = String(events().find((event) => event.kind === 'slot')?.script);
  expect(slotScript).toContain('# REMOTE_CHECK_ORDINARY_COUNT 6');
  expect(slotScript).toContain('# REMOTE_CHECK_SLOT_LIMIT 6');
});

test('a processor-bounded host does not lose slots to its memoryMaxGiB', async () => {
  const { env, events } = scenario({
    a: {
      available: 16 * 2 ** 30,
      memoryMax: 4 * 2 ** 30,
      memoryMaxGiB: 4,
      memoryPerRunGiB: 0.5,
      memoryHeadroom: 4 * 2 ** 30,
      sliceProcessors: 12,
      cpuQuotaPercent: 1200,
      slots: 8,
    },
  });
  const result = await remote(env, workspace(), ['true'], ['--slots', '3', '--memory-gib', '1']);
  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'slot')?.script).toContain('# REMOTE_CHECK_ORDINARY_COUNT 5');
});

test('memory reservations that exceed a host limit queue with the host and both amounts', async () => {
  const { env } = scenario({
    a: { slots: 3, memoryMax: 8 * 2 ** 30, memoryMaxGiB: 8, ordinaryBusy: 1, busyMemoryGiB: 6 },
  });
  const directory = workspace();
  const run = startRemote(env, directory, ['true'], ['--memory-gib', '4']);
  await waitFor(() => run.output.stderr.includes('6 GiB reserved + 4 GiB requested of 8 GiB'));
  const hostKey = 'ops_a_test';
  rmSync(join(env.FAKE_DIR!, `${hostKey}.slot.0`), { recursive: true, force: true });
  rmSync(join(env.FAKE_DIR!, `${hostKey}.slot.0.memory`), { force: true });
  expect(await run.child.exited).toBe(0);
  const waiting = await run.stderr;
  expect(waiting).toContain('a 0/2 free');
  expect(waiting).toContain('6 GiB reserved + 4 GiB requested of 8 GiB');
  expect(waiting).toContain('0 GiB reclaimable file cache');
});

test('effective slice maximum bounds reservations even when retained host configuration is larger', async () => {
  const { env } = scenario({
    a: {
      slots: 3,
      memoryMax: 8 * 2 ** 30,
      memoryMaxGiB: 16,
      memoryHeadroom: 8 * 2 ** 30,
      ordinaryBusy: 1,
      busyMemoryGiB: 6,
    },
  });
  const directory = workspace();
  const run = startRemote(env, directory, ['true'], ['--memory-gib', '4']);
  await waitFor(() => run.output.stderr.includes('6 GiB reserved + 4 GiB requested of 8 GiB'));
  const hostKey = 'ops_a_test';
  rmSync(join(env.FAKE_DIR!, `${hostKey}.slot.0`), { recursive: true, force: true });
  rmSync(join(env.FAKE_DIR!, `${hostKey}.slot.0.memory`), { force: true });
  expect(await run.child.exited).toBe(0);
  const waiting = await run.stderr;
  expect(waiting).toContain('a 0/2 free');
  expect(waiting).toContain('6 GiB reserved + 4 GiB requested of 8 GiB');
  expect(waiting).toContain('0 GiB reclaimable file cache');
});

test('a request fits beside held reservations when their total equals the host memory limit', async () => {
  const { env, events } = scenario({
    a: {
      slots: 3,
      memoryMax: 8 * 2 ** 30,
      memoryMaxGiB: 8,
      memoryHeadroom: 8 * 2 ** 30,
      ordinaryBusy: 1,
      busyMemoryGiB: 4,
    },
  });
  const result = await remote(env, workspace(), ['true'], ['--memory-gib', '4']);
  expect(result.code).toBe(0);
  expect(events().filter((event) => event.kind === 'slot' && event.granted)).toHaveLength(1);
});

test('releasing a slot frees its memory reservation for a queued run', async () => {
  const { env, events } = scenario({
    a: { slots: 4, memoryMax: 8 * 2 ** 30, memoryMaxGiB: 8, memoryHeadroom: 8 * 2 ** 30, runDurationMs: 100 },
  });
  const directory = workspace();
  const holder = startRemote(env, directory, ['true'], ['--memory-gib', '6']);
  await waitFor(() => events().some((event) => event.kind === 'run'));
  const waiting = startRemote(env, directory, ['true'], ['--memory-gib', '4']);
  await Bun.sleep(80);
  expect(waiting.child.exitCode).toBeNull();
  writeFileSync(join(env.FAKE_DIR!, 'clock'), '100');
  expect(await holder.child.exited).toBe(0);
  await waitFor(() => events().filter((event) => event.kind === 'run').length === 2);
  writeFileSync(join(env.FAKE_DIR!, 'clock'), '200');
  expect(await waiting.child.exited).toBe(0);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(2);
});

test('a caller without a memory request keeps the 2.5 GiB reservation', async () => {
  const { env, events } = scenario({ a: {} });
  const result = await remote(env, workspace(), ['true']);
  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'slot')?.script).toContain(
    `# REMOTE_CHECK_MEMORY_RESERVATION_BYTES ${CHECK_SLOT_MEMORY_BYTES}`,
  );
});

test('real slot locks enforce reservations, ignore stale files and free memory on release', async () => {
  for (const heldGiB of [4, 6]) {
    const directory = mkdtempSync(join(root, 'memory-locks-'));
    mkdirSync(join(directory, 'slots'));
    mkdirSync(join(directory, 'bases'));
    const environment = slotScriptEnvironment(directory);
    // An unlocked slot's old reservation must not count, even when it exceeds the entire host limit.
    writeFileSync(join(directory, 'slots/0.memory'), String(100 * 2 ** 30));
    const localScript = (memoryGiB: number) => slotScriptFor(directory, 3, false, false, 1, memoryGiB * 2 ** 30, 8);
    const output = join(directory, 'holder-output');
    const holder = Bun.spawn(['/bin/sh', '-c', localScript(heldGiB)], {
      stdin: 'pipe',
      stdout: Bun.file(output),
      stderr: 'pipe',
      env: environment,
    });
    const stderr = new Response(holder.stderr).text();
    holder.stdin.write('\n');
    await holder.stdin.flush();
    try {
      await waitFor(() => existsSync(output) && readFileSync(output, 'utf8').includes('SLOTS 1'));
      expect(readFileSync(join(directory, 'slots/0.memory'), 'utf8').trim()).toBe(String(heldGiB * 2 ** 30));
      const contender = spawnSync('/bin/sh', ['-c', localScript(4)], {
        input: '\n',
        encoding: 'utf8',
        timeout: 5_000,
        env: environment,
      });
      expect(contender.status, contender.stderr).toBe(heldGiB === 4 ? 0 : 75);
      if (heldGiB === 4) expect(contender.stdout).toContain('SLOTS 1');
    } finally {
      holder.stdin.end();
      expect(await holder.exited, await stderr).toBe(0);
    }
    expect(existsSync(join(directory, 'slots/0.memory'))).toBe(false);
    const next = spawnSync('/bin/sh', ['-c', localScript(4)], {
      input: '\n',
      encoding: 'utf8',
      timeout: 5_000,
      env: environment,
    });
    expect(next.status, next.stderr).toBe(0);
    expect(next.stdout).toContain('SLOTS 1');
  }
});

async function tryOnce(
  env: Record<string, string>,
  directory: string,
  options: { memoryGiB?: number; estimateMs?: number } = {},
): Promise<{ result: TryOnce; stderr: string }> {
  const child = Bun.spawn(
    [
      process.execPath,
      '--eval',
      `import { readHosts, tryRemoteCheck } from ${JSON.stringify(remoteCheck)};
       const result = await tryRemoteCheck({
         hosts: readHosts(process.env.KERNEL_CHECK_REMOTE),
         workspace: ${JSON.stringify(directory)},
         command: ['true'],
         ...${JSON.stringify(options)},
       }, new AbortController().signal);
       console.log('TRY_ONCE ' + JSON.stringify(result));`,
    ],
    { env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
  );
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(code, stderr).toBe(0);
  const results = stdout.split('\n').filter((line) => line.startsWith('TRY_ONCE '));
  expect(results, stderr).toHaveLength(1);
  return { result: JSON.parse(results[0]!.slice('TRY_ONCE '.length)), stderr };
}

test('try-once callers apply their memory request when ranking and acquiring hosts', async () => {
  const directory = workspace();
  for (const memoryGiB of [4, 2]) {
    const { env, events } = scenario({
      a: { slots: 3, memoryMaxGiB: 8, memoryMax: 8 * 2 ** 30, ordinaryBusy: 1, busyMemoryGiB: 6 },
    });
    const { result } = await tryOnce(env, directory, { memoryGiB });
    expect(result.status).toBe(memoryGiB === 4 ? 'no-slot' : 'ran');
    const granted = events().find((event) => event.kind === 'slot' && event.granted);
    if (memoryGiB === 4) expect(granted).toBeUndefined();
    else expect(granted?.script).toContain(`# REMOTE_CHECK_MEMORY_RESERVATION_BYTES ${2 * 2 ** 30}`);
  }
});

test('a slice full of inactive file cache admits a reservation that fits that reclaimable headroom', async () => {
  const max = 8 * 2 ** 30;
  const current = 7 * 2 ** 30;
  const inactive = 4 * 2 ** 30;
  const { env, events } = scenario({
    a: {
      available: 16 * 2 ** 30,
      memoryMax: max,
      memoryMaxGiB: 8,
      memoryCurrent: current,
      inactiveFile: inactive,
      cpuQuotaPercent: 800,
      slots: 4,
    },
  });
  const result = await remote(env, workspace(), ['true']);
  expect(result.code, result.stderr).toBe(0);
  const probe = events().find((event) => event.kind === 'probe')!;
  expect(probe.memoryCurrent).toBe(current);
  expect(probe.memoryHeadroom).toBe(max - current + inactive);
  expect(probe.memoryReclaimable).toBe(inactive);
  expect(String(probe.script)).toContain('inactive_file');
  expect(events().some((event) => event.kind === 'reclaim')).toBe(false);
  expect(events().some((event) => event.kind === 'slot' && event.granted)).toBe(true);
});

test('admission reclaims inactive file pages once, re-probes, then reports no-slot when the reservation still does not fit', async () => {
  const max = 8 * 2 ** 30;
  const current = max - 2 ** 29;
  const inactive = 2 ** 29;
  const { env, events } = scenario({
    a: {
      available: 16 * 2 ** 30,
      memoryMax: max,
      memoryMaxGiB: 8,
      memoryCurrent: current,
      inactiveFile: inactive,
      cpuQuotaPercent: 800,
      slots: 4,
    },
  });
  const { result } = await tryOnce(env, workspace());
  expect(result.status).toBe('no-slot');
  const reclaim = events().filter((event) => event.kind === 'reclaim');
  expect(reclaim).toHaveLength(1);
  expect(reclaim[0]).toMatchObject({ bytes: inactive, writable: true });
  expect(events().some((event) => event.kind === 'slot' && event.granted)).toBe(false);
  const probesAfterReclaim = events().filter(
    (event) => event.kind === 'probe' && Number(event.observedAt) >= Number(reclaim[0]!.observedAt),
  );
  expect(probesAfterReclaim.length).toBeGreaterThan(0);
});

test('a host without writable memory.reclaim keeps current admission and never fails the run for it', async () => {
  const directory = workspace();
  const max = 8 * 2 ** 30;
  const current = max - 2 ** 29;
  const inactive = 2 ** 29;
  for (const blocked of [{ reclaimMissing: true }, { reclaimUnwritable: true }] as const) {
    const { env, events } = scenario({
      a: {
        available: 16 * 2 ** 30,
        memoryMax: max,
        memoryMaxGiB: 8,
        memoryCurrent: current,
        inactiveFile: inactive,
        cpuQuotaPercent: 800,
        slots: 4,
        ...blocked,
      },
    });
    const { result, stderr } = await tryOnce(env, directory);
    expect(result.status).toBe('no-slot');
    expect(stderr).not.toContain('memory.reclaim');
    const reclaim = events().filter((event) => event.kind === 'reclaim');
    expect(reclaim).toHaveLength(1);
    expect(reclaim[0]).toMatchObject({ writable: false });
    expect(events().some((event) => event.kind === 'slot' && event.granted)).toBe(false);
  }
});

test('memory requests must be positive integers before any host is contacted', async () => {
  const directory = workspace();
  for (const value of ['0', '-1', '2.5', 'NaN', 'Infinity']) {
    const { env, events } = scenario({ a: {} });
    const result = await remote(env, directory, ['true'], ['--memory-gib', value]);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain('--memory-gib must be a positive integer');
    expect(events()).toEqual([]);
  }
});

test('a host without processorsPerSlot keeps 2 processors per slot', () => {
  const { env } = scenario({ a: {} });
  expect(readHosts(env.KERNEL_CHECK_REMOTE!)[0]?.processorsPerSlot).toBe(CHECK_SLOT_PROCESSORS);
});

test('a host without memoryPerRunGiB keeps a 6 GiB per-run memory cap', () => {
  const { env } = scenario({ a: {} });
  const hostsFile = env.KERNEL_CHECK_REMOTE!;
  const parsed = JSON.parse(readFileSync(hostsFile, 'utf8')) as { hosts: Array<Record<string, unknown>> };
  delete parsed.hosts[0]!.memoryPerRunGiB;
  writeFileSync(hostsFile, JSON.stringify(parsed));
  expect(readHosts(hostsFile)[0]?.memoryPerRunGiB).toBe(CHECK_RUN_MEMORY_GIB);
});

test('a non-positive memoryPerRunGiB or one above memoryMaxGiB fails host loading with the host name', () => {
  const { env } = scenario({ namedHost: {} });
  const hostsFile = env.KERNEL_CHECK_REMOTE!;
  const contents = readFileSync(hostsFile, 'utf8');
  for (const invalid of ['null', '0', '-1']) {
    writeFileSync(hostsFile, contents.replace('"memoryPerRunGiB":1', `"memoryPerRunGiB":${invalid}`));
    expect(() => readHosts(hostsFile)).toThrow('host namedHost: bad memoryPerRunGiB');
  }
  writeFileSync(hostsFile, contents.replace('"memoryPerRunGiB":1', '"memoryPerRunGiB":32'));
  expect(() => readHosts(hostsFile)).toThrow('host namedHost: memoryPerRunGiB exceeds memoryMaxGiB');
});

test('a host with 28 GiB and 6 GiB per run admits at most 4 concurrent slot units', () => {
  expect(
    hostAdmittedRunCapacity(
      {
        name: 'a',
        address: 'ops@a.test',
        identity: '/keys/a',
        memoryMaxGiB: 28,
        memoryPerRunGiB: 6,
        cpuQuotaPercent: 1100,
        slots: 5,
        processorsPerSlot: 2,
      },
      11,
    ),
  ).toBe(4);
});

test('a 28 GiB host at 6 GiB per run takes no ordinary run once three ordinary slots are busy', async () => {
  const { env, events } = scenario({
    a: {
      slots: 5,
      memoryMaxGiB: 28,
      memoryPerRunGiB: 6,
      memoryMax: 28 * 2 ** 30,
      memoryHeadroom: 28 * 2 ** 30,
      cpuQuotaPercent: 1100,
      ordinaryBusy: 3,
    },
  });
  const { result } = await tryOnce(env, workspace());
  expect(result.status).toBe('no-slot');
  expect(events().some((event) => event.kind === 'slot' && event.granted)).toBe(false);
});

test('a non-positive or non-finite processorsPerSlot fails host loading with the host name', () => {
  const { env } = scenario({ namedHost: {} });
  const hostsFile = env.KERNEL_CHECK_REMOTE!;
  const contents = readFileSync(hostsFile, 'utf8');
  for (const invalid of ['null', '0', '-1', '1e999']) {
    writeFileSync(hostsFile, contents.replace('"slots":2', `"slots":2,"processorsPerSlot":${invalid}`));
    expect(() => readHosts(hostsFile)).toThrow('host namedHost: bad processorsPerSlot');
  }
});

test('optional artifact budget and free-disk floor must be positive safe integers', () => {
  const { env } = scenario({ namedHost: {} });
  const hostsFile = env.KERNEL_CHECK_REMOTE!;
  const contents = readFileSync(hostsFile, 'utf8');
  for (const [field, invalid] of [
    ['dependencyArtifactBudgetBytes', '0'],
    ['dependencyArtifactBudgetBytes', '-1'],
    ['dependencyArtifactBudgetBytes', '1.5'],
    ['freeDiskFloorBytes', '0'],
    ['freeDiskFloorBytes', 'null'],
  ] as const) {
    writeFileSync(hostsFile, contents.replace('"slots":2', `"slots":2,"${field}":${invalid}`));
    expect(() => readHosts(hostsFile)).toThrow(`host namedHost: bad ${field}`);
  }
  writeFileSync(
    hostsFile,
    contents.replace('"slots":2', '"slots":2,"dependencyArtifactBudgetBytes":2048,"freeDiskFloorBytes":4096'),
  );
  expect(readHosts(hostsFile)[0]).toMatchObject({ dependencyArtifactBudgetBytes: 2048, freeDiskFloorBytes: 4096 });
});

test('a request above half the smallest answering host capacity is refused before waiting', async () => {
  const { env, events } = scenario({
    a: { slots: 4, memoryMax: 16 * 2 ** 30, memoryHeadroom: 16 * 2 ** 30, cpuQuotaPercent: 800 },
    b: { slots: 8, memoryMax: 48 * 2 ** 30, memoryHeadroom: 48 * 2 ** 30, cpuQuotaPercent: 1600 },
  });
  const directory = workspace();
  const result = await remote(env, directory, ['true'], ['--slots', '3']);
  expect(result.code).toBe(64);
  expect(result.stderr).toContain('cap of 2');
  expect(result.stderr).toContain("lower the run's concurrency to match");
  expect(result.stderr).not.toContain('waiting for a free one');
  expect(events().filter((event) => event.kind === 'probe')).toHaveLength(2);
  expect(events().some((event) => event.kind === 'slot')).toBe(false);

  const libraryCall = Bun.spawn(
    [
      process.execPath,
      '-e',
      `import { readHosts, remoteCheck, SlotRequestTooLarge } from ${JSON.stringify(remoteCheck)};
try {
  await remoteCheck({ hosts: readHosts(process.env.KERNEL_CHECK_REMOTE), workspace: ${JSON.stringify(directory)}, command: ['true'], slots: 3, pollMs: 20 }, new AbortController().signal);
  process.exit(2);
} catch (error) {
  if (error instanceof SlotRequestTooLarge) process.exit(0);
  console.error(error);
  process.exit(1);
}`,
    ],
    { cwd: repository, env, stdin: 'ignore', stdout: 'ignore', stderr: 'pipe' },
  );
  const [libraryCode, libraryError] = await Promise.all([libraryCall.exited, new Response(libraryCall.stderr).text()]);
  expect(libraryCode, libraryError).toBe(0);
});

test('a remote slot wait is appended to GOAL_CHECK_WAIT_FILE while it is still waiting', async () => {
  const { env, events } = scenario({ a: { available: 8 * 2 ** 30, slots: 2, busy: 12 } });
  const waitFile = join(env.FAKE_DIR!, 'goal-check-wait-ms');
  env.GOAL_CHECK_WAIT_FILE = waitFile;
  env.REMOTE_CHECK_POLL_MS = '20';
  env.REMOTE_CHECK_WAIT_REPEAT_MS = '10';
  const run = startRemote(env, workspace(), ['true']);

  await waitFor(
    () => existsSync(waitFile) && events().filter((event) => event.kind === 'slot' && !event.granted).length > 0,
  );
  const whileWaiting = readFileSync(waitFile, 'utf8');
  expect(run.child.exitCode).toBeNull();
  await Bun.sleep(60);
  const whileStillWaiting = readFileSync(waitFile, 'utf8');
  expect(whileStillWaiting.length).toBeGreaterThanOrEqual(whileWaiting.length);

  const [code, , stderr] = await Promise.all([run.child.exited, run.stdout, run.stderr]);
  expect(code).toBe(0);
  const slotWaitLines = stderr.split('\n').filter((line) => line.includes('every check slot is busy'));
  expect(slotWaitLines.length).toBeGreaterThanOrEqual(2);
  expect(slotWaitLines.every((line) => /a \d+\/\d+ free, disk \d+ bytes free/.test(line))).toBe(true);
  const lines = readFileSync(waitFile, 'utf8').trim().split('\n');
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.every((line) => /^\d+$/.test(line) && Number(line) > 0 && Number(line) <= 60_000)).toBe(true);
});

test.each(['answered', 'unanswered'])(
  'placement memory: cancelling an %s remote admission records its physical wait before exit 143',
  async (state) => {
    const { env, events } = scenario({
      a: state === 'answered' ? { available: 8 * 2 ** 30, slots: 2, busy: 100 } : { down: true },
    });
    const run = startRemote(env, workspace(), ['true']);
    if (state === 'answered') {
      await waitFor(() => events().some((event) => event.kind === 'slot' && event.granted === false));
    } else {
      await waitFor(() => existsSync(join(env.FAKE_DIR!, 'ops_a_test.connection')));
    }
    await Bun.sleep(100);
    run.child.kill('SIGTERM');
    const [code, stderr] = await Promise.all([run.child.exited, run.stderr, run.stdout]);
    expect(code).toBe(143);
    const wait = stderr.match(/remote-check: slot wait ([0-9.]+) s \(cancelled before a slot was acquired\)/);
    expect(wait).not.toBeNull();
    expect(Number(wait![1])).toBeGreaterThan(0);
  },
);

test('without GOAL_CHECK_WAIT_FILE no wait is recorded', async () => {
  const { env } = scenario({ a: { available: 8 * 2 ** 30, slots: 2, busy: 4 } });
  const waitFile = join(env.FAKE_DIR!, 'goal-check-wait-ms');
  delete env.GOAL_CHECK_WAIT_FILE;
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(existsSync(waitFile)).toBe(false);
});

test('acquisition prefers the host with the most free capacity', async () => {
  const { env, events } = scenario({
    a: {
      available: 64 * 2 ** 30,
      memoryMax: 8 * CHECK_SLOT_MEMORY_BYTES,
      memoryHeadroom: 8 * CHECK_SLOT_MEMORY_BYTES,
      cpuQuotaPercent: 800,
      processors: 16,
      ordinaryBusy: 2,
      slots: 4,
    },
    b: {
      available: 4 * 2 ** 30,
      memoryMax: 4 * CHECK_SLOT_MEMORY_BYTES,
      memoryHeadroom: 4 * CHECK_SLOT_MEMORY_BYTES,
      cpuQuotaPercent: 800,
      processors: 16,
      load: 0,
      slots: 4,
    },
  });
  const result = await remote(env, workspace(), ['true'], ['--slots', '2']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@b.test:');
  const probes = events().filter((event) => event.kind === 'probe');
  expect(probes).toHaveLength(4);
  expect(probes.slice(0, 2).every((event) => event.transport === 'control-master')).toBe(true);
  expect(probes.slice(2).every((event) => event.transport === 'control-master')).toBe(true);
  const granted = events().filter((event) => event.kind === 'slot' && event.address === 'ops@b.test' && event.granted);
  expect(granted).toHaveLength(2);
  expect(new Set(granted.map((event) => event.call)).size).toBe(1);
});

test('a host over 1.5 times its slice processors in load is skipped and logged with its load limit', async () => {
  const { env, events } = scenario({
    a: { available: 16 * 2 ** 30, load: 13, sliceProcessors: 8 },
    b: { available: 16 * 2 ** 30, load: 0 },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
  expect(result.stderr).toContain('skipped a: load 13 exceeds limit 12');
});

test('a host with less than 4 GiB MemAvailable is skipped and logged with its available memory', async () => {
  const { env, events } = scenario({
    a: { available: 3 * 2 ** 30, memoryMax: 16 * 2 ** 30, memoryHeadroom: 16 * 2 ** 30 },
    b: { available: 16 * 2 ** 30 },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
  expect(result.stderr).toContain(`skipped a: MemAvailable ${3 * 2 ** 30} bytes is under ${4 * 2 ** 30} bytes`);
});

test('tmp floor: the probe reports free /tmp bytes and inodes, and missing values make it invalid', async () => {
  const { env, events } = scenario({
    a: { available: 16 * 2 ** 30, tmpBytes: CHECK_HOST_MIN_TMP_BYTES, tmpInodes: CHECK_HOST_MIN_TMP_INODES },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  const probe = events().find((event) => event.kind === 'probe')!.script as string;
  expect(probe).toContain('df -P -B1 /tmp');
  expect(probe).toContain('df -P -i /tmp');
  expect(probe).toContain('TMP_BYTES');
  expect(probe).toContain('TMP_INODES');

  for (const missing of ['omitTmpBytes', 'omitTmpInodes'] as const) {
    const invalid = scenario({
      a: { available: 16 * 2 ** 30, [missing]: true },
      b: { available: 16 * 2 ** 30 },
    });
    const admitted = await remote(invalid.env, workspace(), ['true']);
    expect(admitted.code).toBe(0);
    expect(invalid.events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
    expect(
      invalid
        .events()
        .filter((event) => event.kind === 'slot')
        .map((event) => event.address),
    ).not.toContain('ops@a.test');
  }
});

test('tmp floor: a host under the free byte floor is skipped for a ready host', async () => {
  const freeBytes = CHECK_HOST_MIN_TMP_BYTES - 1;
  const { env, events } = scenario({
    a: { available: 16 * 2 ** 30, tmpBytes: freeBytes, tmpInodes: CHECK_HOST_MIN_TMP_INODES },
    b: { available: 16 * 2 ** 30 },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
  expect(result.stderr).toContain(
    `skipped a: /tmp ${freeBytes} free bytes is under ${CHECK_HOST_MIN_TMP_BYTES} required bytes`,
  );
  expect(
    events()
      .filter((event) => event.kind === 'slot')
      .map((event) => event.address),
  ).not.toContain('ops@a.test');
});

test('tmp floor: a host under the free inode floor is skipped even with enough free bytes', async () => {
  const freeInodes = CHECK_HOST_MIN_TMP_INODES - 1;
  const { env, events } = scenario({
    a: { available: 16 * 2 ** 30, tmpBytes: CHECK_HOST_MIN_TMP_BYTES + 1, tmpInodes: freeInodes },
    b: { available: 16 * 2 ** 30 },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
  expect(result.stderr).toContain(
    `skipped a: /tmp ${freeInodes} free inodes is under ${CHECK_HOST_MIN_TMP_INODES} required inodes`,
  );
  expect(
    events()
      .filter((event) => event.kind === 'slot')
      .map((event) => event.address),
  ).not.toContain('ops@a.test');
});

test('a host below the free-disk floor after eviction is skipped for a ready host', async () => {
  const floor = 8 * 2 ** 30;
  const free = floor - 1;
  const { env, events } = scenario({
    a: { available: 16 * 2 ** 30, diskFree: free, freeDiskFloorBytes: floor },
    b: { available: 16 * 2 ** 30 },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
  const probe = events().find((event) => event.kind === 'probe' && event.address === 'ops@a.test')!.script as string;
  expect(probe).toContain('df -P -B1 /srv/rezics-check');
  expect(probe).toContain('cache-maintenance.py admit');
  expect(result.stderr).toContain(`skipped a: free disk ${free} bytes is under ${floor} bytes`);
  expect(
    events()
      .filter((event) => event.kind === 'slot')
      .map((event) => event.address),
  ).not.toContain('ops@a.test');
});

test('tmp floor: a host at the byte and inode floors is admitted', async () => {
  const { env, events } = scenario({
    a: { available: 16 * 2 ** 30, tmpBytes: CHECK_HOST_MIN_TMP_BYTES, tmpInodes: CHECK_HOST_MIN_TMP_INODES },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@a.test');
  expect(result.stderr).not.toContain('skipped a: /tmp');
});

test('when every host is skipped for load or memory the check waits and names both reasons', async () => {
  const { env, events } = scenario({
    a: { available: 16 * 2 ** 30, load: 13, sliceProcessors: 8 },
    b: { available: 3 * 2 ** 30, memoryMax: 16 * 2 ** 30, memoryHeadroom: 16 * 2 ** 30 },
  });
  const waitFile = join(env.FAKE_DIR!, 'admission-wait-ms');
  env.GOAL_CHECK_WAIT_FILE = waitFile;
  const run = startRemote(env, workspace(), ['true']);
  await waitFor(
    () =>
      existsSync(waitFile) &&
      run.output.stderr.includes('waiting for an eligible check host') &&
      run.output.stderr.includes('a: load 13 exceeds limit 12') &&
      run.output.stderr.includes(`b: MemAvailable ${3 * 2 ** 30} bytes is under ${4 * 2 ** 30} bytes`),
  );
  run.child.kill('SIGTERM');
  const [, , stderr] = await Promise.all([run.child.exited, run.stdout, run.stderr]);

  expect(stderr).toContain('waiting for an eligible check host (no responding hosts); configured a 2 slots, b 2 slots');
  expect(stderr).toContain('a: load 13 exceeds limit 12');
  expect(stderr).toContain(`b: MemAvailable ${3 * 2 ** 30} bytes is under ${4 * 2 ** 30} bytes`);
  expect(events().some((event) => event.kind === 'slot')).toBe(false);
});

test('non-gate runs prefer any startable non-fallback host over a fallback host', async () => {
  const { env, events } = scenario({ a: { available: 8e9 }, b: { available: 8e9, fallback: true } });
  const directory = workspace();
  try {
    const result = await remote(env, directory, ['echo', 'preferred']);
    expect(result.code).toBe(0);
    expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@a.test');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('only an explicit clear pressure observation allows upload', async () => {
  const { env, events } = scenario({
    a: { pressure: 'paused' },
    b: { pressure: 'state-lock' },
    c: { pressure: 'unavailable' },
    d: { pressure: 'unknown' },
    e: { fallback: true },
  });
  const directory = workspace();
  try {
    const result = await remote(env, directory, ['echo', 'pressure-aware placement']);
    expect(result.code).toBe(0);
    const upload = events().find((event) => event.kind === 'rsync' && event.step === 'workspace upload');
    expect(String(upload?.destination)).toStartWith('ops@e.test:');
    expect(result.stderr).toContain('skipped a: host pressure paused');
    expect(result.stderr).toContain('skipped b: host pressure state lock busy');
    expect(result.stderr).toContain('skipped c: host pressure observation unavailable');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

for (const second of ['clear', 'state-lock']) {
  test(`a pinned pressure lock collision allows one poll before a ${second} observation`, async () => {
    const { env, events } = scenario({
      a: { slots: 3, pinnedPressure: ['state-lock', second, 'clear'] },
      b: { slots: 2 },
    });
    const directory = workspace();
    try {
      const result = await remote(env, directory, ['echo', 'pressure lock']);
      expect(result.code, result.stderr).toBe(0);
      expect(result.stderr).toContain('waiting for pressure admission');
      const log = events();
      const destination = second === 'clear' ? 'ops@a.test' : 'ops@b.test';
      expect(
        log
          .filter((event) => event.kind === 'rsync' && event.step === 'workspace upload')
          .map((event) => String(event.destination).split(':')[0]),
      ).toEqual(second === 'clear' ? ['ops@a.test'] : ['ops@a.test', 'ops@b.test']);
      expect(
        log
          .filter((event) => event.kind === 'probe' && event.address === 'ops@a.test' && event.uploadedPlacement)
          .map((event) => event.pressure),
      ).toEqual(['state-lock', second]);
      expect(
        log.filter((event) => event.kind === 'slot' || event.kind === 'run').map((event) => event.address),
      ).toEqual([destination, destination]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}

test('a pinned placement rehomes only after a healthy alternative can take its pre-command request', async () => {
  const { env, events } = scenario({
    a: { pressure: 'paused' },
    b: { pinnedPressure: ['paused'], slots: 2 },
    c: { slots: 2, ordinaryBusy: 1 },
  });
  const directory = workspace();
  const command = ['echo', 'rehome before command'];
  const checkId = randomUUID();
  const physicalRunId = randomUUID();
  const custodyFile = remoteRunCustodyPath(env.FAKE_DIR!, physicalRunId);
  writeAtomicJson(custodyFile, {
    version: 1,
    physicalRunId,
    binding: { checkId, argv: command, remoteArgv: command, hostsFile: env.KERNEL_CHECK_REMOTE!, returns: [] },
    status: 'running',
    attempts: [],
    updatedAt: new Date().toISOString(),
  } satisfies CheckRemoteRunCustody);
  env.REZICS_CHECK_REMOTE_CUSTODY_FILE = custodyFile;
  env.REZICS_CHECK_REMOTE_CUSTODY_ID = checkId;
  env.REZICS_CHECK_PHYSICAL_RUN_ID = physicalRunId;
  const run = startRemote(env, directory, command);
  let exited = false;
  try {
    await waitFor(() =>
      events().some(
        (event) =>
          event.kind === 'probe' &&
          event.address === 'ops@b.test' &&
          event.uploadedPlacement === true &&
          event.pressure === 'paused',
      ),
    );
    await Bun.sleep(60);
    expect(
      events()
        .filter((event) => event.kind === 'rsync' && event.step === 'workspace upload')
        .map((event) => String(event.destination).split(':')[0]),
    ).toEqual(['ops@b.test']);
    expect(events().filter((event) => event.kind === 'run')).toHaveLength(0);

    rmSync(join(env.FAKE_DIR!, `${hostKey('c')}.slot.0`), { recursive: true, force: true });
    rmSync(join(env.FAKE_DIR!, `${hostKey('c')}.slot.0.memory`), { force: true });
    const code = await run.child.exited;
    exited = true;
    const stderr = await run.stderr;
    await run.stdout;
    expect(code, stderr).toBe(0);
    const pinned = stderr.indexOf('pinned placement b');
    const rehomed = stderr.indexOf('rehoming before command start from b to c');
    expect(pinned).toBeGreaterThanOrEqual(0);
    expect(rehomed).toBeGreaterThan(pinned);
    expect(
      events()
        .filter((event) => event.kind === 'rsync' && event.step === 'workspace upload')
        .map((event) => String(event.destination).split(':')[0]),
    ).toEqual(['ops@b.test', 'ops@c.test']);
    expect(
      events()
        .filter((event) => event.kind === 'run')
        .map((event) => event.address),
    ).toEqual(['ops@c.test']);

    const custody = JSON.parse(readFileSync(custodyFile, 'utf8')) as CheckRemoteRunCustody;
    expect(custody.status).toBe('terminal');
    expect(custody.attempts).toHaveLength(2);
    const [retired, successor] = custody.attempts;
    expect(retired).toMatchObject({ host: 'b', status: 'not-started', endedAt: expect.any(String) });
    expect(retired!.cleanup).toEqual({
      schema: 1,
      host: 'b',
      run: retired!.id,
      status: 'verified',
      supervisorStopped: true,
      commandGroupTerminal: true,
      containersRemoved: true,
      runDirectoryRemoved: true,
      failures: [],
    });
    const originalCleanup = events().filter((event) => event.kind === 'cleanup' && event.address === 'ops@b.test');
    expect(originalCleanup).toHaveLength(1);
    expect(originalCleanup[0]!.script).toContain(`run_id=${retired!.id}\n`);
    expect(successor).toMatchObject({ host: 'c', status: 'terminal' });
  } finally {
    if (!exited) {
      run.child.kill('SIGTERM');
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a fallback host starts a non-gate run only when every non-fallback host is unable to start it', async () => {
  const { env, events } = scenario({ a: { available: 8e9, ordinaryBusy: 1 }, b: { available: 8e9, fallback: true } });
  const directory = workspace();
  try {
    const result = await remote(env, directory, ['echo', 'fallback']);
    expect(result.code).toBe(0);
    expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('when every host is busy, the uploaded placement stays on the selected non-fallback host', async () => {
  const { env, events } = scenario({
    a: { available: 8e9, slots: 4, ordinaryBusySlots: [0, 1] },
    b: { available: 16e9, slots: 4, ordinaryBusySlots: [0, 1], fallback: true },
  });
  const directory = workspace();
  const waitFile = join(env.FAKE_DIR!, 'soonest-wait-ms');
  env.GOAL_CHECK_WAIT_FILE = waitFile;
  const run = startRemote(env, directory, ['echo', 'soonest'], ['--slots', '2']);
  try {
    await waitFor(() => events().some((event) => event.kind === 'multi-marker'));
    await waitFor(() => existsSync(waitFile));
    expect(events().filter((event) => event.kind === 'run')).toHaveLength(0);
    const selectedHost = events().find((event) => event.kind === 'multi-marker')?.address;
    expect(selectedHost).toBe('ops@a.test');
    expect(events().find((event) => event.kind === 'rsync')?.destination).toStartWith(`${selectedHost}:`);

    const selectedKey = selectedHost!.replace(/[^a-z0-9]/gi, '_');
    rmSync(join(env.FAKE_DIR!, `${selectedKey}.slot.1`), { recursive: true });
    await waitFor(() => events().some((event) => event.kind === 'run'));
    expect(events().find((event) => event.kind === 'run')?.address).toBe(selectedHost);
    expect(await run.child.exited).toBe(0);
  } finally {
    try {
      run.child.kill('SIGTERM');
    } catch {}
    await run.child.exited;
    await Promise.all([run.stdout, run.stderr]);
    rmSync(directory, { recursive: true, force: true });
  }
});

test('gate runs ignore the fallback preference', async () => {
  const { env, events } = scenario({
    a: { available: 12e9, slots: 4 },
    c: { available: 12e9, slots: 4, ordinaryBusy: 1, fallback: true },
  });
  const directory = workspace();
  try {
    const result = await remote(env, directory, ['echo', 'gate'], ['--gate']);
    expect(result.code).toBe(0);
    expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@a.test');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an unreadable check slice memory limit falls back to MemAvailable', async () => {
  const { env, events } = scenario({
    a: {
      available: 4 * 2 ** 30,
      memoryUnreadable: true,
      cpuQuotaPercent: 800,
      processors: 16,
      load: 0,
    },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'probe')).toMatchObject({
    memoryCurrent: '-',
    memoryMaximum: '-',
    memoryHeadroom: 4 * 2 ** 30,
    memoryReclaimable: 0,
  });
  expect(events().find((event) => event.kind === 'run')!.address).toBe('ops@a.test');
});

test('remote admission stops stale liveness slices but preserves fresh runs and removes empty slices', async () => {
  const { env, events } = scenario({ a: { available: 8e9 } });
  const result = await remote(env, workspace(), ['true']);
  expect(result.code).toBe(0);
  const admission = events().find((event) => event.kind === 'slot')!.script as string;
  expect(admission).toContain('age="$((now - touched))"');
  expect(admission).toContain('[ "$age" -gt 600 ]');
  expect(admission).toContain('stop_owned_check_unit "$run_slice"');
  expect(admission).toContain('remote-check: stopped stale run');
  expect(admission).toContain('if [ -e "$run_directory/command-started" ]; then');
  expect(admission).toContain('preserving started run $run_id for stale-run cleanup');
  expect(admission).toContain('if [ -e "$run/command-started" ] && python3 -c');
  expect(admission).toContain('TasksCurrent');
  expect(admission).toContain('[ "$tasks" = 0 ]');
  const run = events().find((event) => event.kind === 'run')!.script as string;
  expect(run).toContain('.alive');
});

test('a run whose client stops renewing liveness is stopped by the next host run with its containers', async () => {
  const { env, events } = scenario({ a: { available: 8e9 } });
  expect((await remote(env, workspace(), ['true'])).code).toBe(0);
  const slot = events().find((event) => event.kind === 'slot')!.script as string;
  expect(slot).toContain('age="$((now - touched))"');
  expect(slot).toContain('[ "$age" -gt 600 ]');
  expect(slot).toContain('systemctl stop "$run_slice"');
  expect(slot).toContain('docker ps -aq --filter "label=rezics.check.run=$run_id"');
  expect(slot).toContain('remote-check: stopped stale run $run_id (alive file age $age s)');
});

test('a run whose client remains alive is preserved by another host run within its deadline', async () => {
  const { env, events } = scenario({ a: { available: 8e9 } });
  expect((await remote(env, workspace(), ['true'])).code).toBe(0);
  const run = events().find((event) => event.kind === 'run')!.script as string;
  const slot = events().find((event) => event.kind === 'slot')!.script as string;
  expect(run).toContain('.alive');
  expect(slot).toContain('if [ "$age" -gt 600 ]; then');
  expect(run).not.toContain('systemctl stop "$run_slice"');
});

test('an empty leftover run slice is removed by the next host run', async () => {
  const { env, events } = scenario({ a: { available: 8e9 } });
  expect((await remote(env, workspace(), ['true'])).code).toBe(0);
  const slot = events().find((event) => event.kind === 'slot')!.script as string;
  expect(slot).toContain('systemctl list-units --all --type=slice');
  expect(slot).toContain('systemctl show --property=TasksCurrent --value "$unit"');
  expect(slot).toContain('[ "$tasks" = 0 ]');
  expect(slot).toContain('systemctl stop "$unit"');
});

test('a run that reaches its deadline stops its slice and returns a distinct deadline code', async () => {
  const { env } = scenario({ a: { available: 8e9, hang: true } });
  const result = await remote(env, workspace(), ['true'], ['--max-ms', '25']);
  expect(result.code).toBe(124);
  expect(result.stderr).toContain('remote-check: deadline reached after 25 ms');
});

test('a forced deadline collects declared evidence before releasing the stopped run directory', async () => {
  const proof = '.temp/captured-proof.json';
  const { env, events } = scenario({ a: { available: 8e9, hang: true, present: [proof] } });
  const result = await remote(env, workspace(), ['true'], ['--max-ms', '25', '--returns', proof]);
  expect(result.code).toBe(124);
  const observed = events();
  const kinds = observed.map(({ kind }) => kind);
  const stopped = kinds.indexOf('stop');
  const returned = kinds.indexOf('returns');
  expect(stopped).toBeGreaterThanOrEqual(0);
  expect(observed[stopped]!.script).not.toContain("lease_fields(owner['pid'])");
  expect(returned).toBeGreaterThan(stopped);
  expect(observed[returned]!.slotHeld).toBe(true);
  expect(kinds.indexOf('release')).toBeGreaterThan(kinds.lastIndexOf('rsync'));
});

test('deadline, command failure and transport failure keep distinct exit codes', async () => {
  const commandFailure = scenario({ a: { available: 8e9, exit: 7 } });
  expect((await remote(commandFailure.env, workspace(), ['true'])).code).toBe(7);

  const transportFailure = scenario({
    a: { available: 8e9, transportFailures: 1, statusAlwaysFails: true },
  });
  expect((await remote(transportFailure.env, workspace(), ['true'], ['--max-ms', '25'])).code).toBe(75);

  const deadline = scenario({ a: { available: 8e9, hang: true } });
  expect((await remote(deadline.env, workspace(), ['true'], ['--max-ms', '25'])).code).toBe(124);
});

test("the remote run's output streams back and its exit code becomes the local exit code", async () => {
  const { env, events } = scenario({
    a: { available: 8e9, exit: 7, stdout: 'remote says hello', stderr: 'remote complains' },
  });
  const directory = workspace();
  const result = await remote(env, directory, ['bun', 'test'], ['--cwd', 'src']);

  expect(result.code).toBe(7);
  expect(result.stdout).toContain('remote says hello');
  expect(result.stderr).toContain('remote complains');
  const seen = events();
  const script = seen.find((event) => event.kind === 'run')!.script as string;
  expect(script).toMatch(/\/srv\/rezics-check\/runs\/[a-z0-9-]+/);
  expect(script).toContain('src bun test');
  const files = (seen.find((event) => event.kind === 'rsync')!.files as string[]).sort();
  expect(files.filter((file) => !file.startsWith('.temp/remote-check-git-'))).toEqual([
    '.gitignore',
    'package.json',
    'src/tracked.ts',
    'src/untracked.ts',
  ]);
  expect(files.filter((file) => file.endsWith('/manifest.json'))).toHaveLength(1);
  expect(files.filter((file) => file.endsWith('/snapshot.pack'))).toHaveLength(1);
  const cleanup = seen.find((event) => event.kind === 'cleanup')!.script as string;
  expect(cleanup).toContain('rm -rf');
  expect(cleanup).toMatch(/\/srv\/rezics-check\/runs\/[a-z0-9-]+/);
});

test('a dropped run reconnects through repeated status losses, then returns its results from the same run', async () => {
  const { env, events } = scenario({
    a: {
      available: 8e9,
      transportFailures: 1,
      slotReleaseExit: 255,
      verifyUnacknowledgedLease: true,
      statusFailureProbes: [1, 2, 4],
      statusCompleteAfter: 5,
      statusWarning: 'ControlPath stale; disabling multiplexing',
      receiptWarning: 'transport warning',
      present: ['.temp/output'],
      returnedContent: 'completed output\n',
    },
  });
  env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const directory = workspace();
  const result = await remote(env, directory, ['true'], ['--returns', '.temp/output']);

  expect(result.code, result.stderr).toBe(0);
  expect(readFileSync(join(directory, '.temp/output'), 'utf8')).toBe('completed output\n');
  expect(result.stderr).toMatch(/reconnected to a in [0-9.]+ s/);
  expect(result.stderr.match(/reconnected to a in [0-9.]+ s/g)).toHaveLength(2);
  expect(result.stderr).toContain('exit 255; independently verified cleanup on a run=');
  expect(
    events()
      .filter((event) => event.kind === 'status')
      .map((event) => event.attempt),
  ).toEqual([1, 2, 3, 4, 5]);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(events().filter((event) => event.kind === 'rsync' && event.step === 'returns copy')).toHaveLength(1);
  expect(events().filter((event) => event.kind === 'stop')).toHaveLength(0);
});

test('unexpected returns stdout blocks copying and a lifetime marker on stderr cannot classify exit 124', async () => {
  const { env, events } = scenario({
    a: {
      available: 8e9,
      exit: 124,
      lifetimeFailure: true,
      stderrOnly: 'lifetime',
      present: ['artifact'],
      invalidProbeLine: true,
    },
  });
  const result = await remote(env, workspace(), ['true'], ['--returns', 'artifact']);
  expect(result.code, result.stderr).toBe(124);
  expect(result.stderr).toContain('returns failed after native command exit 124: remote-check: invalid returns probe');
  expect(result.stderr).not.toContain(RUN_LIFETIME_FAILURE_MARKER);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(events().some((event) => event.kind === 'rsync' && event.step === 'returns copy')).toBe(false);
});

test('reconnect recovers a command diagnostic retained before streaming and keeps cleanup secondary', async () => {
  const diagnostic = '(fail) retained assertion: expected 1, received 2';
  const { env, events } = scenario({
    a: {
      available: 8e9,
      transportFailures: 1,
      statusCompleteAfter: 2,
      exit: 7,
      recoveredOutput: diagnostic,
      cleanupError: 'remote-check: cleanup timed out after terminal command result',
    },
  });
  env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(7);
  expect(result.stderr.match(/retained assertion/g)).toHaveLength(1);
  expect(result.stderr).toContain('remote-check: recovered command output after disconnect run=');
  expect(result.stderr).toContain('remote-check: cleanup timed out after terminal command result');
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(events().filter((event) => event.kind === 'status')).toHaveLength(2);
});

test('a reconnect treats a root result as cleaning until the host publishes terminal exit status', async () => {
  const { env, events } = scenario({
    a: {
      available: 8e9,
      transportFailures: 1,
      statusCleaningProbes: [1, 2],
      statusCompleteAfter: 3,
      exit: 7,
      present: ['.temp/output'],
      returnedContent: 'native result retained through cleanup\n',
    },
  });
  const directory = workspace();
  const result = await remote(env, directory, ['true'], ['--returns', '.temp/output']);

  expect(parseRemoteCommandStatus({ name: 'a' }, { code: 0, output: 'CLEANING', stdout: 'CLEANING\n' })).toEqual({
    kind: 'cleaning',
  });
  expect(result.code).toBe(7);
  expect(
    events()
      .filter((event) => event.kind === 'status')
      .map((event) => event.attempt),
  ).toEqual([1, 2, 3]);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(events().filter((event) => event.kind === 'returns')).toHaveLength(1);
});

test('the reconnect status script hides retained root and lifetime results until cleanup is terminal', () => {
  const directory = mkdtempSync(join(tmpdir(), 'remote-check-cleanup-status-'));
  try {
    const host = 'a';
    const run = 'status-fixture';
    writeFileSync(join(directory, '.remote-check-supervisor'), JSON.stringify({ schema: 1, host, run }));
    writeFileSync(join(directory, '.command-result'), '7\n');
    const pending = spawnSync('sh', ['-c', statusScript(directory, host, run, false)], { encoding: 'utf8' });
    expect(pending.status).toBe(0);
    expect(pending.stdout.trim()).toBe('CLEANING');
    writeFileSync(join(directory, 'run-lifetime-status.json'), '{}\n');
    const lifetime = spawnSync('sh', ['-c', statusScript(directory, host, run, false)], { encoding: 'utf8' });
    expect(lifetime.stdout.trim()).toBe('CLEANING');
    writeFileSync(join(directory, 'exit-status'), '7\n');
    const terminal = spawnSync('sh', ['-c', statusScript(directory, host, run, false)], { encoding: 'utf8' });
    expect(terminal.stdout.trim()).toBe('7');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a reconnect reports incomplete cleanup only for a matching durable receipt and never exposes the root exit', () => {
  const root = mkdtempSync(join(tmpdir(), 'remote-check-incomplete-status-'));
  const run = 'cleanup-incomplete';
  const directory = join(root, 'runs', run);
  const receipts = join(root, 'receipts', run);
  const identity = { schema: 1, host: 'a', run };
  const receipt = { ...identity, status: 'incomplete', rootExitCode: 0 };
  const probe = () => {
    const result = spawnSync('sh', ['-c', statusScript(directory, 'a', run, false)], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    return result.stdout.trim();
  };
  try {
    mkdirSync(directory, { recursive: true });
    mkdirSync(receipts, { recursive: true });
    writeFileSync(join(directory, '.remote-check-supervisor'), JSON.stringify(identity));
    writeFileSync(join(directory, '.command-result'), '0\n');
    for (const name of ['.owned-cleanup-incomplete.json', '.owned-resources-incomplete.json']) {
      const local = join(directory, name);
      const retained = join(receipts, name);
      const foreign = JSON.stringify({ ...receipt, host: 'b' });
      writeFileSync(local, foreign);
      writeFileSync(retained, foreign);
      expect(probe()).toBe('CLEANING');
      writeFileSync(local, JSON.stringify(receipt));
      expect(probe()).toBe('CLEANING');
      writeFileSync(retained, JSON.stringify(receipt));
      expect(probe()).toBe('CLEANUP_INCOMPLETE');
      rmSync(local);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a reconnect ends the wait on incomplete cleanup without stopping, retrying or copying the run', async () => {
  const { env, events } = scenario({
    a: { available: 8e9, transportFailures: 1, statusCleanupIncomplete: true, present: ['.temp/output'] },
  });
  const result = await remote(env, workspace(), ['true'], ['--max-ms', '3000', '--returns', '.temp/output']);
  expect(result.code, result.stderr).toBe(75);
  expect(result.stderr).toContain('the host reported incomplete cleanup');
  expect(events().filter((event) => event.kind === 'status' && event.reconnect)).toHaveLength(1);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(events().filter((event) => ['stop', 'cleanup', 'returns'].includes(event.kind))).toHaveLength(0);
});

test('unknown or mismatched run identity cannot return a foreign status or diagnostic tail', () => {
  const directory = mkdtempSync(join(tmpdir(), 'remote-check-status-identity-'));
  try {
    const foreignTail = join(directory, '.temp/check-host/disconnected-output');
    mkdirSync(join(directory, '.temp/check-host'), { recursive: true });
    writeFileSync(join(directory, 'exit-status'), '7\n');
    writeFileSync(foreignTail, 'foreign command assertion\n');
    for (const marker of [
      undefined,
      JSON.stringify({ schema: 1, host: 'b', run: 'foreign-run' }),
      JSON.stringify({ schema: 1, host: 'a', run: 'foreign-run' }),
    ]) {
      if (marker === undefined) rmSync(join(directory, '.remote-check-supervisor'), { force: true });
      else writeFileSync(join(directory, '.remote-check-supervisor'), marker);
      const result = spawnSync('sh', ['-c', statusScript(directory, 'a', 'expected-run')], { encoding: 'utf8' });
      expect(result.status).toBe(75);
      expect(result.stdout).toBe('');
      expect(result.stderr).not.toContain('foreign command assertion');
      expect(result.stderr).toContain('run identity unavailable');
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a run unreachable through its deadline is retained for stale cleanup without a stop or results cleanup', async () => {
  const { env, events } = scenario({
    a: { available: 8e9, transportFailures: 1, statusAlwaysFails: true },
  });
  env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const result = await remote(env, workspace(), ['true'], ['--max-ms', '25']);

  expect(result.code).toBe(75);
  expect(result.stderr).toContain('connection to a failed during remote command before a result');
  expect(events().filter((event) => event.kind === 'status').length).toBeGreaterThan(1);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(events().filter((event) => event.kind === 'stop' || event.kind === 'cleanup')).toHaveLength(0);
  expect(events().find((event) => event.kind === 'slot')!.script).toContain(
    'preserving started run $run_id for stale-run cleanup',
  );
});

test('a remote command that itself exits 255 keeps its exit code', async () => {
  const { env, events } = scenario({ a: { available: 8e9, exit: 255 } });
  const result = await remote(env, workspace());

  expect(result.code).toBe(255);
  expect(result.stderr).not.toContain('before a result');
  expect(events().filter((event) => event.kind === 'status')).toHaveLength(1);
});

test('rsync connection errors retry on another host before the command runs', async () => {
  for (const exit of [10, 12, 30, 35, 255]) {
    const { env, events } = scenario({
      a: { available: 8e9, rsyncFailures: 1, rsyncFailureCode: exit },
      b: { available: 8e9 },
    });
    env.REMOTE_CHECK_POLL_MS = '1';
    env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
    const result = await remote(env, workspace(), ['true']);

    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`retrying transport failure on a with code ${exit}`);
    expect(
      events()
        .filter((event) => event.kind === 'run')
        .map((event) => event.address),
    ).toEqual(['ops@b.test']);
  }
});

test('transport retries reconsider recovered hosts when the last untried host is pressure-paused', async () => {
  const { env, events } = scenario({
    a: { available: 9e9, rsyncFailures: 1, rsyncFailureCode: 30, pinnedPressure: ['paused'] },
    b: { available: 8e9, rsyncFailures: 1, rsyncFailureCode: 255 },
    c: { pressure: 'paused' },
  });
  env.REMOTE_CHECK_POLL_MS = '100';
  env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const run = startRemote(env, workspace(), ['true']);
  try {
    await waitFor(() => run.child.exitCode !== null, 7_000);
    const stderr = await run.stderr;
    expect(await run.child.exited, stderr).toBe(0);
    expect(stderr).toContain('retrying transport failure on a with code 30');
    expect(stderr).toContain('retrying transport failure on b with code 255');
    expect(stderr).toContain('rehoming before command start from a to b; host pressure paused');
    expect(
      events().filter((event) => event.kind === 'probe' && event.address === 'ops@a.test' && event.uploadedPlacement),
    ).toHaveLength(1);
    expect(stderr.match(/retrying transport failure/g)).toHaveLength(2);
    expect(
      events()
        .filter((event) => event.kind === 'rsync' && event.step === 'workspace upload')
        .map((event) => String(event.destination).split(':')[0]),
    ).toEqual(['ops@a.test', 'ops@b.test', 'ops@a.test', 'ops@b.test']);
    expect(
      events()
        .filter((event) => event.kind === 'run')
        .map((event) => event.address),
    ).toEqual(['ops@b.test']);
    expect(slotMarkers(env, 'a')).toEqual([]);
    expect(slotMarkers(env, 'b')).toEqual([]);
    expect(slotMarkers(env, 'c')).toEqual([]);
  } finally {
    if (run.child.exitCode === null) run.child.kill('SIGTERM');
    await Promise.all([run.child.exited, run.stdout, run.stderr]);
  }
});

test('an upload with vanished source files runs and reports the vanished count', async () => {
  const { env, events } = scenario({
    a: { available: 8e9, rsyncExit: 24, vanishedFiles: ['src/one.ts', 'src/two.ts'] },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  expect(result.stderr).toContain('remote-check: rsync to a: 2 files vanished during transfer');
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
});

test('the workspace upload compresses with zstd and sends only what differs from the host base tree', async () => {
  const { env, events } = scenario({
    a: { available: 8e9, base: '/srv/rezics-check/bases/base-one', baseAgeSeconds: 60 },
  });
  const directory = workspace();
  const result = await remote(env, directory, ['true']);

  expect(result.code).toBe(0);
  const upload = events().find((event) => event.kind === 'rsync')!;
  const args = upload.args as string[];
  expect(args).toContain('--compress-choice=zstd');
  expect(args).toContain('--compress-level=3');
  expect(args).toContain('--checksum');
  expect(args).toContain('--copy-dest=/srv/rezics-check/bases/current');
  expect(args).toContain('--stats');
  expect(result.stderr).toContain('remote-check: rsync 0.');
  expect(result.stderr).toContain('1234 bytes sent');
  expect(result.stderr).toContain('checksum copy-dest');
});

test('a fetched staged tree needs only working edits and untracked inputs, with deleted paths removed', () => {
  const directory = workspace();
  mkdirSync(join(directory, 'src/.temp'), { recursive: true });
  writeFileSync(join(directory, 'src/.temp/diagnostic.sql'), 'scratch input\n');
  writeFileSync(join(directory, 'src/staged.ts'), 'staged input\n');
  spawnSync('git', ['add', 'src/staged.ts'], { cwd: directory });
  writeFileSync(join(directory, 'src/tracked.ts'), 'working edit\n');
  const overlay = gitWorkspaceOverlay(directory, workspaceFiles(directory));
  expect(overlay.files.sort()).toEqual(['src/tracked.ts', 'src/untracked.ts']);
  expect(overlay.removed).toEqual(['src/gone.ts']);
  expect(overlay.files).not.toContain('src/staged.ts');
});

test('a Git-clean frozen permission difference enters the fetched overlay without ordinary clean files', async () => {
  const directory = workspace();
  const git = (...args: string[]) => spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
  expect(git('config', 'core.filemode', 'false').status).toBe(0);
  chmodSync(join(directory, '.gitignore'), 0o644);
  chmodSync(join(directory, 'package.json'), 0o644);
  chmodSync(join(directory, 'src/tracked.ts'), 0o644);
  expect(git('diff', '--quiet', '--', 'src/tracked.ts').status).toBe(0);
  chmodSync(join(directory, 'src/tracked.ts'), 0o600);
  expect(git('diff', '--quiet', '--', 'src/tracked.ts').status).toBe(0);

  const frozen = await currentCheckSourceManifest(directory);
  const overlay = gitWorkspaceOverlay(directory, workspaceFiles(directory), frozen);

  expect(overlay.files.sort()).toEqual(['src/tracked.ts', 'src/untracked.ts']);
  expect(overlay.removed).toEqual(['src/gone.ts']);
});

test.each([
  [0, 0, false],
  [1, 0, false],
  [1, 19, false],
  [0, 19, true],
] as const)(
  'GitHub fetch exit %i preserves command exit %i and deletes the shared check ref',
  async (gitFetchExit, commandExit, rejectDelete) => {
    const fixture = scenario({
      a: { available: 8e9, gitFetchExit, exit: commandExit, preCommandFailures: gitFetchExit === 0 ? 1 : 0 },
      ...(gitFetchExit === 0 ? { b: { available: 8e9, gitFetchExit, exit: commandExit } } : {}),
    });
    const directory = workspace();
    const origin = join(directory, '.temp/origin.git');
    const git = (...args: string[]) => spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
    expect(git('init', '--bare', '-q', origin).status).toBe(0);
    expect(git('remote', 'add', 'origin', origin).status).toBe(0);
    expect(git('push', '-q', 'origin', 'HEAD:refs/heads/dev').status).toBe(0);
    if (rejectDelete) {
      const hook = join(origin, 'hooks/pre-receive');
      writeFileSync(
        hook,
        '#!/bin/sh\nread old new ref\ncase "$new" in *[!0]*) exit 0;; *) echo "cleanup refused" >&2; exit 1;; esac\n',
      );
      chmodSync(hook, 0o755);
    }
    const command = `
      import { remoteCheck, readHosts } from ${JSON.stringify(remoteCheck)};
      process.exitCode = await remoteCheck({
        hosts: readHosts(process.env.KERNEL_CHECK_REMOTE),
        workspace: ${JSON.stringify(directory)},
        publishGitSnapshot: true,
        command: ['bun', 'test'],
      }, new AbortController().signal);
    `;
    const check = Bun.spawn([process.execPath, '--eval', command], {
      env: fixture.env,
      stdout: 'ignore',
      stderr: 'pipe',
    });
    const [code, stderr] = await Promise.all([check.exited, new Response(check.stderr).text()]);
    const result = { code, stderr };
    expect(result.code, result.stderr).toBe(commandExit);
    const fetched = fixture.events().filter((event) => event.kind === 'github-fetch');
    expect(fetched).toHaveLength(gitFetchExit === 0 ? 2 : 1);
    expect(fetched.every((event) => event.slotHeld === false)).toBe(true);
    const uploads = fixture.events().filter((event) => event.kind === 'rsync');
    for (const upload of uploads) {
      const files = upload.files as string[];
      if (gitFetchExit === 0) {
        expect(files).toEqual(['src/untracked.ts']);
        expect(upload.args as string[]).toContain('--checksum');
        expect(upload.args as string[]).not.toContain('--ignore-times');
        expect(upload.args as string[]).not.toContain('--copy-dest=/srv/rezics-check/bases/current');
      } else expect(files.some((file) => file.endsWith('/snapshot.pack'))).toBe(true);
    }
    expect(result.stderr.match(/check-git: Writing objects: 100%/g)).toHaveLength(1);
    expect(result.stderr).toMatch(/remote-check: Git snapshot staging \d+\.\d+ s on a/);
    expect(result.stderr).toMatch(/remote-check: GitHub fetch \d+\.\d+ s on a/);
    if (gitFetchExit === 0) {
      expect(result.stderr).toContain('remote-check: shared-store lock/fetch 1.200 s on a');
      expect(result.stderr).toContain('remote-check: checkout 0.340 s on a');
    }
    if (gitFetchExit === 0) expect(result.stderr).toContain('overlay after GitHub fetch');
    else expect(result.stderr).toContain('full tree');
    const remaining = git('--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/').stdout.trim();
    expect(remaining.length > 0).toBe(rejectDelete);
    if (rejectDelete) expect(result.stderr).toContain('cleanup refused');
  },
);

test.each(['push', 'fetch', 'pack'])('a disposable worktree remains removable with %s', async (mode) => {
  const fixture = scenario({ a: { available: 8e9, gitFetchExit: 1 } });
  const candidate = workspace();
  const frozen = join(candidate, '.temp/frozen');
  const origin = join(candidate, '.temp/origin.git');
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: candidate, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
  };
  git('init', '--bare', '-q', origin);
  git('remote', 'add', 'origin', origin);
  git('push', '-q', 'origin', 'HEAD:refs/heads/dev');
  if (mode !== 'fetch')
    writeFileSync(join(origin, 'hooks/pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  git('worktree', 'add', '--detach', frozen, 'HEAD');
  writeFileSync(join(frozen, '.gitignore'), '/.temp/\n');
  const cache = join(frozen, '.temp/remote-check-git-cache/rezics-native-git-snapshot-v1');
  const trace = join(candidate, '.temp/git-trace');
  try {
    const script = `
      import { remoteCheck, readHosts } from ${JSON.stringify(remoteCheck)};
      process.exitCode = await remoteCheck({
        hosts: readHosts(process.env.KERNEL_CHECK_REMOTE),
        workspace: ${JSON.stringify(frozen)},
        runtimeProducer: ${JSON.stringify(candidate)},
        reuseGitSnapshotCache: false,
        ${mode === 'pack' ? '' : 'publishGitSnapshot: true,'}
        command: ['bun', 'test'],
      }, new AbortController().signal);
    `;
    const { status, stderr } = spawnSync(process.execPath, ['--eval', script], {
      env: { ...fixture.env, GIT_TRACE: trace },
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(status, stderr).toBe(0);
    if (mode === 'pack') {
      expect(readFileSync(trace, 'utf8')).not.toMatch(/built-in: git push\b/);
      expect(fixture.events().filter((event) => event.kind === 'github-fetch')).toHaveLength(0);
      expect(existsSync(join(frozen, '.temp/check-git-publications'))).toBe(false);
    } else {
      expect(stderr).toContain(`GitHub ${mode === 'push' ? 'publication' : 'fetch'} unavailable`);
    }
    const upload = fixture.events().find((event) => event.kind === 'rsync');
    expect((upload?.files as string[]).filter((file) => file.endsWith('/snapshot.pack'))).toHaveLength(1);
    git('worktree', 'remove', '--force', frozen);
    expect(existsSync(frozen)).toBe(false);
  } finally {
    if (existsSync(cache)) {
      for (const entry of readdirSync(cache)) chmodSync(join(cache, entry), 0o755);
    }
  }
});

test('a duplicate remote Git identity fails without fallback upload or run cleanup', async () => {
  const fixture = scenario({ a: { available: 8e9, gitFetchExit: 73 } });
  const directory = workspace();
  const origin = join(directory, '.temp/origin.git');
  const git = (...args: string[]) => spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
  expect(git('init', '--bare', '-q', origin).status).toBe(0);
  expect(git('remote', 'add', 'origin', origin).status).toBe(0);
  expect(git('push', '-q', 'origin', 'HEAD:refs/heads/dev').status).toBe(0);

  const result = await remote(fixture.env, directory);
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain('run identity is active or already published');
  expect(fixture.events().filter((event) => event.kind === 'github-fetch')).toHaveLength(1);
  expect(fixture.events().filter((event) => event.kind === 'rsync')).toHaveLength(0);
  expect(fixture.events().filter((event) => event.kind === 'run')).toHaveLength(0);
  expect(fixture.events().filter((event) => event.kind === 'cleanup')).toHaveLength(0);
});

test('a private staged tree goes straight to the check host with its native pack', async () => {
  const fixture = scenario({ a: { available: 8e9 } });
  const directory = workspace();
  const origin = join(directory, '.temp/origin.git');
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
  };
  git('init', '--bare', '-q', origin);
  git('remote', 'add', 'origin', origin);
  git('push', '-q', 'origin', 'HEAD:refs/heads/dev');
  await stageCheckGit(directory, join(directory, '.temp/publication-fixture'), { ref: 'refs/checks/pending' });
  const journal = join(directory, '.temp/check-git-publications/pending.json');
  const record = JSON.parse(readFileSync(journal, 'utf8'));
  record.ownership.state = 'releasable';
  record.ownership.createdAt = 0;
  writeFileSync(journal, JSON.stringify(record));
  writeFileSync(join(directory, 'src/tracked.ts'), 'export const privateStagedSource = 1;\n');
  git('add', 'src/tracked.ts');

  const trace = join(directory, '.temp/git-trace');
  const result = await remote({ ...fixture.env, GIT_TRACE: trace }, directory);
  expect(result.code, result.stderr).toBe(0);
  expect(readFileSync(trace, 'utf8')).not.toMatch(/built-in: git push\b/);
  expect(existsSync(journal)).toBe(true);
  expect(fixture.events().filter((event) => event.kind === 'github-fetch')).toHaveLength(0);
  const upload = fixture.events().find((event) => event.kind === 'rsync')!;
  expect(upload.destination).toContain('ops@a.test:');
  expect(upload.files).toContain('src/tracked.ts');
  expect((upload.files as string[]).filter((file) => file.endsWith('/snapshot.pack'))).toHaveLength(1);
});

test("a host without zstd support uses rsync's default compression", async () => {
  const { env, events } = scenario({ a: { available: 8e9, zstd: false } });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  const args = events().find((event) => event.kind === 'rsync')!.args as string[];
  expect(args).toContain('--compress');
  expect(args).not.toContain('--compress-choice=zstd');
  expect(result.stderr).toContain('rsync zstd unavailable on a; using default compression');
});

test("a run whose upload finds no base on the host uploads the whole workspace and the run sees exactly the workspace's files", async () => {
  const { env, events } = scenario({ a: { available: 8e9 } });
  const directory = workspace();
  const expected = workspaceFiles(directory).sort();
  const result = await remote(env, directory, ['true']);

  expect(result.code).toBe(0);
  const seen = events();
  const upload = seen.find((event) => event.kind === 'rsync')!;
  const args = upload.args as string[];
  expect(args).not.toContain('--checksum');
  expect(args.some((argument) => argument.startsWith('--copy-dest='))).toBe(false);
  expect((upload.files as string[]).sort()).toEqual(expected);
  expect(result.stderr).toContain('full tree');
  expect(seen.find((event) => event.kind === 'run')!.script).toContain('"$bun" install --frozen-lockfile');
  expect(seen.find((event) => event.kind === 'run')!.script).toContain('REMOTE_CHECK_BASE_REFRESH');
});

test('after a successful upload the host refreshes an old base atomically without disturbing a run that reads it', async () => {
  const { env, events } = scenario({
    a: { available: 8e9, base: '/srv/rezics-check/bases/base-old', baseAgeSeconds: BASE_REFRESH_INTERVAL_SECONDS + 1 },
  });
  const result = await remote(env, workspace(), ['true']);

  expect(result.code).toBe(0);
  const seen = events();
  const upload = seen.find((event) => event.kind === 'rsync')!;
  const args = upload.args as string[];
  expect(args).toContain('--rsync-path=flock -s /srv/rezics-check/bases/.lock rsync');
  const refresh = seen.find((event) => event.kind === 'run')!.script as string;
  expect(refresh).toContain(`-ge ${BASE_REFRESH_INTERVAL_SECONDS}`);
  expect(refresh).toContain('flock -n -x 9');
  expect(refresh).toContain('cp -a');
  expect(refresh).toContain('mv -Tf');
  expect(refresh.indexOf('REMOTE_CHECK_BASE_REFRESH')).toBeLessThan(refresh.indexOf('systemd-run'));
});

test('lookup and slot admission leave base retirement to verified run cleanup', async () => {
  const { env, events } = scenario({ a: { available: 8e9 } });
  const result = await remote(env, workspace(), ['true']);
  expect(result.code, result.stderr).toBe(0);

  const trace = events();
  const lookup = trace.find((event) => event.kind === 'base')!;
  const slot = trace.find((event) => event.kind === 'slot' && event.granted === true)!;
  const cleanup = trace.find((event) => event.kind === 'cleanup')!.script as string;
  expect(lookup.script).not.toContain('bases/.lock');
  expect(slot.script).not.toContain('bases/.lock');
  expect(cleanup).toContain(`mmin +${BASE_RETENTION_SECONDS / 60}`);
  expect(cleanup).toContain('current=$(readlink -f /srv/rezics-check/bases/current');
  expect(cleanup).toContain('[ "$base" = "$current" ] && continue');
  expect(cleanup).toContain('flock -n -x 9');
});

test('a stale base refresh skips active readers, then publishes atomically after they release', () => {
  const checkRoot = mkdtempSync(join(repository, '.temp/base-refresh-'));
  try {
    const base = join(checkRoot, 'bases/old');
    const current = join(checkRoot, 'bases/current');
    const run = join(checkRoot, 'runs/test-run');
    mkdirSync(base, { recursive: true });
    mkdirSync(run, { recursive: true });
    const old = new Date(Date.now() - 2 * BASE_REFRESH_INTERVAL_SECONDS * 1000);
    utimesSync(base, old, old);
    symlinkSync(base, current);
    writeFileSync(join(run, 'payload'), 'updated');

    const refresh = refreshBaseScript('test-run', run, undefined, checkRoot);
    const whileReading = spawnSync(
      'timeout',
      ['--kill-after=1s', '2s', 'flock', '-s', join(checkRoot, 'bases/.lock'), 'sh', '-c', refresh],
      { encoding: 'utf8' },
    );
    expect(whileReading.status, whileReading.stderr).toBe(0);
    expect(readlinkSync(current)).toBe(base);
    expect(existsSync(join(current, 'payload'))).toBe(false);

    const refreshed = spawnSync('sh', ['-c', refresh], { encoding: 'utf8' });
    expect(refreshed.status, refreshed.stderr).toBe(0);
    expect(readlinkSync(current)).not.toBe(base);
    expect(readFileSync(join(current, 'payload'), 'utf8')).toBe('updated');
    expect(existsSync(base)).toBe(true);
  } finally {
    rmSync(checkRoot, { recursive: true, force: true });
  }
});

test('base retirement skips active readers and preserves the current base and symlink after release', async () => {
  const checkRoot = mkdtempSync(join(repository, '.temp/base-retire-'));
  try {
    mkdirSync(join(checkRoot, 'bases/base-now'), { recursive: true });
    mkdirSync(join(checkRoot, 'bases/base-old/tree'), { recursive: true });
    writeFileSync(join(checkRoot, 'bases/base-old/tree/payload'), 'old');
    symlinkSync(join(checkRoot, 'bases/base-now'), join(checkRoot, 'bases/current'));
    const old = new Date(Date.now() - 3 * BASE_RETENTION_SECONDS * 1000);
    utimesSync(join(checkRoot, 'bases/base-old'), old, old);
    utimesSync(join(checkRoot, 'bases/base-now'), old, old);
    lutimesSync(join(checkRoot, 'bases/current'), old, old);
    const lock = join(checkRoot, 'bases/.lock');
    const whileReading = spawnSync(
      'timeout',
      ['--kill-after=1s', '2s', 'flock', '-s', lock, 'sh', '-c', retireExpiredBasesShell(checkRoot)],
      { encoding: 'utf8' },
    );
    expect(whileReading.status, whileReading.stderr).toBe(0);
    expect(existsSync(join(checkRoot, 'bases/base-old/tree/payload'))).toBe(true);
    const retire = spawnSync('sh', ['-c', retireExpiredBasesShell(checkRoot)], { encoding: 'utf8' });
    expect(retire.status, retire.stderr).toBe(0);
    expect(existsSync(join(checkRoot, 'bases/base-old'))).toBe(false);
    expect(existsSync(join(checkRoot, 'bases/base-now'))).toBe(true);
    expect(readlinkSync(join(checkRoot, 'bases/current'))).toBe(join(checkRoot, 'bases/base-now'));
    expect(spawnSync('flock', ['-n', lock, 'true']).status).toBe(0);
    for (
      let waited = 0;
      waited < 50 && readdirSync(join(checkRoot, 'bases')).some((name) => name.startsWith('.retired-'));
      waited++
    ) {
      await Bun.sleep(100);
    }
    expect(readdirSync(join(checkRoot, 'bases')).filter((name) => name.startsWith('.retired-'))).toEqual([]);
  } finally {
    rmSync(checkRoot, { recursive: true, force: true });
  }
});

test('an rsync exit 24 completes the upload and changing build outputs stay out of the upload', async () => {
  const { env, events } = scenario({ a: { available: 8e9, rsyncExit: 24 } });
  const directory = workspace();
  mkdirSync(join(directory, 'dist'), { recursive: true });
  mkdirSync(join(directory, '.next/cache'), { recursive: true });
  mkdirSync(join(directory, 'build'), { recursive: true });
  writeFileSync(join(directory, 'dist/output.js'), 'generated');
  writeFileSync(join(directory, '.next/cache/data'), 'generated');
  writeFileSync(join(directory, 'build/intermediate'), 'generated');

  const result = await remote(env, directory, ['true']);

  expect(result.code).toBe(0);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
  const files = events().find((event) => event.kind === 'rsync')!.files as string[];
  expect(files).not.toContain('dist/output.js');
  expect(files).not.toContain('.next/cache/data');
  expect(files).not.toContain('build/intermediate');
});

test('pre-command SSH and rsync transport failures retry with backoff on another host', async () => {
  const retryCases = [10, 12, 30, 35].map((code) => {
    const { env, events } = scenario({
      a: { available: 8e9, rsyncFailures: 1, rsyncFailureCode: code },
      b: { available: 8e9 },
    });
    env.REMOTE_CHECK_POLL_MS = '1';
    env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
    const result = remote(env, workspace(), ['true']);
    return { code, env, events, result };
  });
  const ssh = scenario({
    a: { available: 8e9, preCommandFailures: 1 },
    b: { available: 8e9 },
  });
  ssh.env.REMOTE_CHECK_POLL_MS = '1';
  ssh.env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const sshResult = remote(ssh.env, workspace(), ['true']);
  const exhausted = scenario({ a: { available: 8e9, rsyncFailures: 5, rsyncFailureCode: 30 } });
  exhausted.env.REMOTE_CHECK_POLL_MS = '1';
  exhausted.env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const exhaustedResult = remote(exhausted.env, workspace(), ['true']);
  await Promise.all([...retryCases.map(({ result }) => result), sshResult, exhaustedResult]);

  for (const { code, events, result: resultPromise } of retryCases) {
    const result = await resultPromise;
    expect(result.code).toBe(0);
    expect(
      events()
        .filter((event) => event.kind === 'rsync')
        .map((event) => event.destination),
    ).toEqual([expect.stringContaining('ops@a.test:'), expect.stringContaining('ops@b.test:')]);
    expect(result.stderr).toContain(`retrying transport failure on a with code ${code}`);
    expect(
      events()
        .filter((event) => event.kind === 'run')
        .map((event) => event.address),
    ).toEqual(['ops@b.test']);
  }

  const result = await sshResult;
  expect(result.code).toBe(0);
  expect(result.stderr).toContain('retrying transport failure on a with code 255');
  expect(
    ssh
      .events()
      .filter((event) => event.kind === 'run')
      .map((event) => event.address),
  ).toEqual(['ops@b.test']);

  const failed = await exhaustedResult;
  expect(failed.code).toBe(75);
  expect(exhausted.events().filter((event) => event.kind === 'rsync')).toHaveLength(3);
  expect(failed.stderr.match(/retrying transport failure on a with code 30/g)).toHaveLength(2);
  expect(exhausted.events().filter((event) => event.kind === 'run')).toHaveLength(0);
});

test('a busy selected host is retained until it frees, without falling back to another answering host', async () => {
  const selected = scenario({ a: { available: 4.5e9 }, b: { available: 30e9, busy: 1 } });
  selected.env.REMOTE_CHECK_POLL_MS = '1';
  const first = await remote(selected.env, workspace());
  expect(first.code).toBe(0);
  expect(first.stderr).toContain('waiting for a free one');
  const seen = selected.events();
  expect(seen.find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@b.test:');
  expect(
    seen
      .filter((event) => event.kind === 'slot' && event.address === 'ops@b.test')
      .map(({ kind, granted }) => ({ kind, granted })),
  ).toEqual([
    { kind: 'slot', granted: false },
    { kind: 'slot', granted: true },
  ]);
  expect(seen.find((event) => event.kind === 'run')?.address).toBe('ops@b.test');

  const waiting = scenario({ a: { available: 4.5e9, busy: 2 }, b: { available: 30e9, busy: 2 } });
  waiting.env.REMOTE_CHECK_POLL_MS = '1';
  const second = await remote(waiting.env, workspace());
  expect(second.code).toBe(0);
  expect(second.stderr.match(/waiting/gi)?.length).toBe(1);
  const waited = waiting.events();
  expect(waited.filter((event) => event.kind === 'slot' && event.granted === false).length).toBe(2);
  expect(waited.find((event) => event.kind === 'rsync')?.destination).toStartWith('ops@b.test:');
  expect(waited.filter((event) => event.kind === 'slot').every((event) => event.address === 'ops@b.test')).toBe(true);
  expect(waited.find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
});

test('a host that cannot be reached is skipped', async () => {
  const { env, events } = scenario({ a: { available: 4.5e9 }, b: { down: true } });
  const result = await remote(env, workspace());
  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@a.test:');
});

test('a probe unix_listener error is reported instead of a silent wait', async () => {
  const { env, events } = scenario({
    a: {
      down: true,
      probeError: 'unix_listener: temporary suffix exceeds the Unix socket path limit',
    },
    b: { available: 4.5e9 },
  });
  const result = await remote(env, workspace());
  expect(result.code).toBe(0);
  expect(result.stderr).toContain('unix_listener: temporary suffix exceeds the Unix socket path limit');
  expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@b.test:');
});

test('every ssh and rsync path uses one host ControlMaster under a short shared socket directory', async () => {
  const { env, events } = scenario({ a: { available: 4.5e9, exit: 255, present: ['result.txt'] } });
  const directory = workspace();
  const controlDirectory = sshControlDirectory(directory, env);
  expect(unixListenerFits(join(controlDirectory, 'a'))).toBe(true);
  expect(unixListenerFits(join(directory, '.temp', 'ssh-control', 'a'))).toBe(false);
  const rejected = spawnSync(
    'ssh',
    ['-i', '/keys/a', '-o', '-o', 'ControlMaster=no', 'ops@a.test', 'REMOTE_CHECK_MUST_NOT_RUN'],
    { env, encoding: 'utf8' },
  );
  expect(rejected.status).toBe(2);
  expect(rejected.stderr).toContain('fake ssh: option -o must have one value');
  expect(events()).toEqual([]);

  const result = await remote(env, directory, ['true'], ['--returns', 'result.txt']);
  expect(result.code).toBe(255);

  const sshEvents = events().filter((event) => Array.isArray(event.argv));
  expect(sshEvents.map((event) => event.kind)).toEqual([
    'probe',
    'control-probe',
    'base',
    'probe',
    'slot',
    'run',
    'status',
    'release',
    'returns',
    'cleanup',
  ]);
  const hostSocket = `ControlPath=${join(controlDirectory, 'a')}`;
  for (const event of sshEvents) {
    const options = event.options as string[];
    const argv = event.argv as string[];
    const positionals: string[] = [];
    for (let index = 0; index < argv.length; index += 1) {
      const argument = argv[index]!;
      if (argument === '-i' || argument === '-o' || argument === '-O') {
        const value = argv[index + 1];
        expect(value, `${event.kind}: ${argument} must have one value`).toBeDefined();
        expect(value, `${event.kind}: ${argument} must not consume another option`).not.toStartWith('-');
        if (argument === '-o') expect(value).toMatch(/^[A-Za-z][A-Za-z0-9]*=.+$/);
        if (argument === '-O') expect(['check', 'exit']).toContain(value);
        index += 1;
      } else {
        expect(argument, `${event.kind}: unexpected option`).not.toStartWith('-');
        positionals.push(argument);
      }
    }
    expect(positionals[0]).toBe(event.address);
    if (event.kind === 'control-close' || event.kind === 'control-check') expect(positionals).toHaveLength(1);
    else {
      expect(positionals).toHaveLength(2);
      expect(positionals[1]).toBe(argv.at(-1));
    }

    expect(event.transport).toBe('control-master');
    expect(options).toContain('ControlMaster=auto');
    expect(options).toContain('ControlPersist=10m');
    expect(options).not.toContain('ControlPath=none');
    expect(options.filter((option) => option.startsWith('ControlPath='))).toEqual([hostSocket]);
  }

  const multiplexed = sshEvents.filter((event) => event.transport === 'control-master');
  expect(multiplexed.length).toBeGreaterThan(0);
  const selectedControlPath = (multiplexed[0]!.options as string[]).find((option) => option.startsWith('ControlPath='));
  expect(
    new Set(multiplexed.map((event) => (event.options as string[]).find((option) => option.startsWith('ControlPath='))))
      .size,
  ).toBe(1);

  const rsyncEvents = events().filter((event) => event.kind === 'rsync');
  expect(rsyncEvents).toHaveLength(2);
  for (const event of rsyncEvents) {
    expect(event.rsh as string).toContain('ControlMaster=auto');
    expect(event.rsh as string).toContain('ControlPersist=10m');
    expect(event.rsh as string).toContain(selectedControlPath!);
  }

  expect(statSync(controlDirectory).mode & 0o777).toBe(0o700);
  await remote(env, directory, ['true']);
  const repeated = events()
    .filter((event) => event.kind === 'control-probe')
    .at(-1)!;
  const repeatedPath = (repeated.options as string[]).find((option) => option.startsWith('ControlPath='));
  expect(repeatedPath).toBe(selectedControlPath);
});

test('a placement probe timeout recovers an affirmatively dead ControlMaster and probes again before skipping', async () => {
  const { env, events } = scenario({
    a: { available: 4.5e9, slots: 2 },
    b: { available: 8e9, slots: 10, stalledProbes: 1, controlCheckDead: true },
  });
  env.REMOTE_CHECK_PLACEMENT_PROBE_TIMEOUT_MS = '80';
  const result = await remote(env, workspace());
  expect(result.code).toBe(0);
  expect(result.stderr).toContain('recovered dead ControlMaster on b');
  expect(result.stderr).not.toContain('environment: check host b skipped for probe timeouts');
  const seen = events().filter((event) => event.address === 'ops@b.test');
  const probes = seen.filter((event) => event.kind === 'probe');
  expect(probes[0]).toMatchObject({ stalled: true });
  expect(probes.some((event) => event.stalled !== true)).toBe(true);
  const stalledAt = seen.findIndex((event) => event.kind === 'probe' && event.stalled === true);
  const checkAt = seen.findIndex((event) => event.kind === 'control-check');
  const closeAt = seen.findIndex((event) => event.kind === 'control-close');
  const recoveredAt = seen.findIndex(
    (event, index) => event.kind === 'probe' && event.stalled !== true && index > closeAt,
  );
  expect(stalledAt).toBeGreaterThanOrEqual(0);
  expect(checkAt).toBeGreaterThan(stalledAt);
  expect(closeAt).toBeGreaterThan(checkAt);
  expect(recoveredAt).toBeGreaterThan(closeAt);
  expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@b.test:');
});

test('placement probe close and timeout reap only their proxy groups and keep the shared master and peer alive', async () => {
  const peer = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
  const peerIdentity = processIdentity(peer.pid!)!;
  try {
    for (const stalls of [0, 1]) {
      const hosts = {
        a: { available: 8e9, slots: 4, probeProxyDescendant: true, stalledProbes: stalls },
        ...(stalls ? { b: { available: 8e9, slots: 4 } } : {}),
      };
      const fixture = scenario(hosts);
      fixture.env.REMOTE_CHECK_PLACEMENT_PROBE_TIMEOUT_MS = '80';
      expect((await remote(fixture.env, workspace(), ['true'])).code).toBe(0);
      const probes = fixture.events().filter((event) => event.kind === 'probe-proxy-descendant');
      expect(probes.length).toBeGreaterThan(0);
      for (const probe of probes) expect(processGroupMembers(Number(probe.operationPid))).toEqual([]);
      expect(fixture.events().some((event) => event.kind === 'control-close')).toBe(false);
      expect(sameProcess(peerIdentity)).toBe(true);
    }
  } finally {
    if (peer.exitCode === null && peer.signalCode === null) {
      const exited = new Promise<void>((resolve) => peer.once('exit', () => resolve()));
      peer.kill('SIGTERM');
      await exited;
    }
  }
});

test('placement rejects a complete-looking reply while a multiplexed peer holds either pipe open', async () => {
  const { env, events } = scenario({
    a: { heldProbePipe: 'stdout' },
    b: { heldProbePipe: 'stderr' },
    c: {},
  });
  env.REMOTE_CHECK_PLACEMENT_PROBE_TIMEOUT_MS = '500';
  const closed = (name: string) => existsSync(join(env.FAKE_DIR!, hostKey(name) + '.closed'));
  try {
    const result = spawnSync(
      process.execPath,
      [
        '-e',
        `import { answeringHosts, readHosts } from ${JSON.stringify(remoteCheck)};
         const live = await answeringHosts(readHosts(process.env.KERNEL_CHECK_REMOTE));
         console.log(JSON.stringify(live.map(h => h.name)));`,
      ],
      { cwd: repository, env, encoding: 'utf8', timeout: 5_000 },
    );
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(['c']);
    expect(events().filter((event) => event.kind === 'probe')).toHaveLength(3);
    expect(events().some((event) => event.kind === 'control-close')).toBe(false);
    expect(['a', 'b'].some(closed)).toBe(false);
  } finally {
    writeFileSync(join(env.FAKE_DIR!, 'release'), '');
    await waitFor(() => ['a', 'b'].every(closed));
  }
});

test('concurrent placement probes recover one dead master at most once per host per minute', async () => {
  const { env, events } = scenario({
    a: { available: 4.5e9, slots: 2 },
    b: { available: 8e9, slots: 10, stalledProbes: 99, controlCheckDead: true },
  });
  env.REMOTE_CHECK_PLACEMENT_PROBE_TIMEOUT_MS = '80';
  env.REMOTE_CHECK_POLL_MS = '200';
  const directory = workspace();
  const first = startRemote(env, directory);
  const second = startRemote(env, directory);
  expect(await first.child.exited).toBe(0);
  expect(await second.child.exited).toBe(0);
  expect(events().filter((event) => event.kind === 'control-close' && event.address === 'ops@b.test')).toHaveLength(1);
  expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@a.test:');
});

test('a host skipped for probe timeouts for five minutes reports one environment event', async () => {
  const { env, events } = scenario({
    a: { available: 4.5e9, slots: 2 },
    b: { available: 8e9, slots: 10, stalledProbes: 99, controlCheckFail: true },
  });
  env.REMOTE_CHECK_PLACEMENT_PROBE_TIMEOUT_MS = '80';
  const directory = workspace();
  const control = sshControlDirectory(directory, env);
  mkdirSync(control, { recursive: true, mode: 0o700 });
  writeFileSync(
    join(control, 'b.probe-timeouts'),
    JSON.stringify({ firstAt: Date.now() - 5 * 60_000, reported: false }),
  );
  const result = await remote(env, directory);
  expect(result.code).toBe(0);
  expect(result.stderr).toContain('environment: check host b skipped for probe timeouts: probe timed out');
  expect(result.stderr.match(/environment: check host b skipped for probe timeouts/g)).toHaveLength(1);
  expect(events().filter((event) => event.kind === 'control-close' && event.address === 'ops@b.test').length).toBe(0);
  expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@a.test:');
});

test('a completed run leaves the host ControlMaster for a concurrent caller', async () => {
  const { env, events } = scenario({ a: { available: 8e9, slots: 4, runDurationMs: 100 } });
  const directory = workspace();
  const first = startRemote(env, directory, ['true']);
  await waitFor(() => events().some((event) => event.kind === 'run'));
  const second = startRemote(env, directory, ['true']);
  await waitFor(() => events().filter((event) => event.kind === 'run').length === 2);
  writeFileSync(join(env.FAKE_DIR!, 'clock'), '100');
  expect(await first.child.exited).toBe(0);
  expect(await second.child.exited).toBe(0);
  const seen = events();
  const sockets = new Set(
    seen
      .filter((event) => Array.isArray(event.options))
      .map((event) => (event.options as string[]).find((option) => option.startsWith('ControlPath='))),
  );
  expect(sockets.size).toBe(1);
  expect([...sockets][0]).toBe(`ControlPath=${join(sshControlDirectory(directory, env), 'a')}`);
  expect(seen.some((event) => event.kind === 'control-close')).toBe(false);
});

test('an 11 GiB reservation waits then places on host b and reports the reservation', async () => {
  const { env, events } = scenario({
    a: {
      available: 64 * 2 ** 30,
      memoryMaxGiB: 16,
      memoryMax: 16 * 2 ** 30,
      memoryHeadroom: 16 * 2 ** 30,
      slots: 4,
      ordinaryBusy: 1,
      busyMemoryGiB: 8,
    },
    b: {
      available: 64 * 2 ** 30,
      memoryMaxGiB: 32,
      memoryMax: 32 * 2 ** 30,
      memoryHeadroom: 32 * 2 ** 30,
      slots: 4,
      ordinaryBusy: 4,
      busyMemoryGiB: 2.5,
    },
  });
  env.REMOTE_CHECK_POLL_MS = '20';
  const run = startRemote(env, workspace(), ['true'], ['--memory-gib', '11']);
  await waitFor(() => run.output.stderr.includes('reservation 11 GiB'));
  expect(run.output.stderr).toContain('waiting for a free one');
  for (const name of readdirSync(env.FAKE_DIR!).filter((entry) => entry.startsWith(`${hostKey('b')}.slot.`))) {
    rmSync(join(env.FAKE_DIR!, name), { recursive: true, force: true });
  }
  expect(await run.child.exited).toBe(0);
  expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@b.test');
});

test('excluded hosts stay out of this invocation', async () => {
  const { env, events } = scenario({
    a: { available: 64 * 2 ** 30, slots: 4 },
    b: { available: 4 * 2 ** 30, slots: 4 },
  });
  const result = await remote(env, workspace(), ['true'], ['--exclude-hosts', 'a']);
  expect(result.code).toBe(0);
  expect(events().find((event) => event.kind === 'rsync')!.destination).toStartWith('ops@b.test:');
  expect(events().some((event) => event.address === 'ops@a.test')).toBe(false);
});

function provisionScenario(existing?: string) {
  const directory = mkdtempSync(join(root, 'provision-'));
  const bin = join(directory, 'bin');
  const config = join(directory, '90-rezics-checks.conf');
  const log = join(directory, 'events.jsonl');
  mkdirSync(bin);
  mkdirSync(join(directory, 'work'));
  const identity = join(directory, 'identity');
  writeFileSync(identity, 'fake identity');
  if (existing !== undefined) writeFileSync(config, existing);
  const commands = {
    ssh: `#!/usr/bin/env bun
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const source = await Bun.stdin.text();
writeFileSync(process.env.PROVISION_RECEIVED!, source);
const start = source.indexOf('if [ "$loopback" -eq 1 ]; then');
const end = source.indexOf('\\necho "chromium', start);
const block = source.slice(start, end).replace('sshd_config_dir=/etc/ssh/sshd_config.d', 'sshd_config_dir=$PROVISION_DIRECTORY');
const args = process.argv.slice(2);
const destination = args.findIndex((arg) => /^[A-Za-z0-9._-]+@[A-Za-z0-9.:-]+$/.test(arg));
if (destination < 0) throw new Error('expected ssh destination');
const remoteCommand = args.slice(destination + 1).join(' ');
const testRemoteScript = [
  'set -euo pipefail',
  'bun_version=$1',
  'node_version=$2',
  'memory=$3',
  'cpu=$4',
  'playwright_version=$5',
  'penalty_exemptions=\${6-}',
  'loopback=\${7-0}',
  'sshd_service=sshd.service',
  block,
].join('\\n');
const result = spawnSync('bash', ['-c', remoteCommand], { env: process.env, input: testRemoteScript, encoding: 'utf8' });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exit(result.status ?? 1);
`,
    sshd: `#!/usr/bin/env bun
import { appendFileSync, readFileSync } from 'node:fs';
appendFileSync(process.env.PROVISION_LOG!, JSON.stringify({ command: 'sshd', args: process.argv.slice(2), config: readFileSync(process.env.PROVISION_CONFIG!, 'utf8') }) + '\\n');
process.exit(Number(process.env.PROVISION_VALIDATION_EXIT ?? 0));
`,
    systemctl: `#!/usr/bin/env bun
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.PROVISION_LOG!, JSON.stringify({ command: 'systemctl', args: process.argv.slice(2) }) + '\\n');
`,
  };
  for (const [name, source] of Object.entries(commands)) {
    writeFileSync(join(bin, name), source);
    chmodSync(join(bin, name), 0o755);
  }
  const received = join(directory, 'received');
  return {
    config,
    received,
    events: () =>
      existsSync(log)
        ? readFileSync(log, 'utf8')
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line))
        : [],
    run: (exemptions?: string, validationExit = 0) =>
      spawnSync(
        'bash',
        [
          join(repository, 'scripts/provision-check-host.sh'),
          'root@check.test',
          identity,
          '16',
          '800',
          ...(exemptions === undefined ? [] : [exemptions]),
        ],
        {
          cwd: repository,
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            PROVISION_DIRECTORY: directory,
            PROVISION_CONFIG: config,
            PROVISION_LOG: log,
            PROVISION_RECEIVED: received,
            PROVISION_VALIDATION_EXIT: String(validationExit),
            work: join(directory, 'work'),
          },
          encoding: 'utf8',
          timeout: 20_000,
        },
      ),
  };
}

test('provision-check-host installs and validates the sshd limits before reloading sshd', () => {
  const identity = join(root, 'provision-identity');
  const bin = join(root, 'provision-bin');
  const received = join(root, 'provision-remote-script');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'package.json'), JSON.stringify({ type: 'commonjs' }));
  writeFileSync(identity, 'fake identity');
  const ssh = join(bin, 'ssh');
  writeFileSync(
    ssh,
    `#!/usr/bin/env bun
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
const destination = args.findIndex((arg) => /^[A-Za-z0-9._-]+@[A-Za-z0-9.:-]+$/.test(arg));
if (destination < 0) throw new Error('expected ssh destination');
const remoteCommand = args.slice(destination + 1).join(' ');
const source = await Bun.stdin.text();
const result = spawnSync('/bin/bash', ['-c', remoteCommand], {
  env: { ...process.env, PATH: process.env.PROVISION_BIN + ':' + process.env.PATH },
  input: source,
  encoding: 'utf8',
});
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
process.exit(result.status ?? 1);
`,
  );
  chmodSync(ssh, 0o755);
  const remoteBash = join(bin, 'bash');
  writeFileSync(
    remoteBash,
    `#!/usr/bin/env bun
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === '-s') {
  writeFileSync(process.env.PROVISION_SCRIPT_FILE!, await Bun.stdin.text());
  process.exit(0);
}
const result = spawnSync('/bin/bash', args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
`,
  );
  chmodSync(remoteBash, 0o755);
  const result = spawnSync(
    '/bin/bash',
    [join(repository, 'scripts/provision-check-host.sh'), 'root@check.test', identity, '16', '800'],
    {
      cwd: repository,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PROVISION_BIN: bin, PROVISION_SCRIPT_FILE: received },
      encoding: 'utf8',
      timeout: 20_000,
    },
  );

  expect(result.status).toBe(0);
  const sent = readFileSync(received, 'utf8');
  expect(sent).toContain('sshd_dropin=$sshd_config_dir/90-rezics-checks.conf');
  expect(sent).toContain("sshd_wanted=$(printf 'MaxStartups 100:30:300\\nMaxSessions 64')");
  expect(sent).toContain('sshd_candidate=$(mktemp "$sshd_config_dir/.90-rezics-checks.XXXXXX")');
  expect(sent).toContain('if sshd -t; then');
  const validationStart = sent.indexOf('if sshd -t; then');
  const validationElse = sent.indexOf('\n  else\n', validationStart);
  const validationEnd = sent.indexOf('\n  fi\n', validationElse);
  expect(validationElse).toBeGreaterThan(validationStart);
  expect(validationEnd).toBeGreaterThan(validationElse);
  expect(sent.slice(validationStart, validationElse)).toContain('systemctl reload "$sshd_service"');
  expect(sent.slice(validationElse, validationEnd)).not.toContain('systemctl reload "$sshd_service"');
  expect(sent).toContain('sshd configuration validation failed; sshd was not reloaded');
});

test('provision-check-host removes and reports the old shared runtime transpiler caches', () => {
  const fixture = provisionScenario();
  expect(fixture.run().status).toBe(0);

  const sent = readFileSync(fixture.received, 'utf8');
  expect(sent).toContain('/root/.bun/install/cache/@t@');
  expect(sent).toContain('/srv/rezics-check/bun-cache/@t@');
  expect(sent).toContain('rm -rf -- "$cache"');
  expect(sent).toContain('removed legacy Bun runtime transpiler caches (if present)');
  expect(sent.indexOf('legacy_transpiler_caches=')).toBeLessThan(sent.indexOf('bun x "playwright@'));
});

test('provision-check-host writes the whole sshd drop-in with the penalty exemptions it is given', () => {
  const previous = 'MaxStartups 10:30:100\nPerSourcePenaltyExemptList 192.0.2.0/24\n# obsolete\n';
  const fixture = provisionScenario(previous);
  const exemptions = '192.0.2.1/32,2001:db8::/32';
  const wanted = `MaxStartups 100:30:300\nMaxSessions 64\nPerSourcePenaltyExemptList ${exemptions}\n`;
  expect(fixture.run(exemptions).status).toBe(0);
  expect(readFileSync(fixture.config, 'utf8')).toBe(wanted);
  expect(statSync(fixture.config).mode & 0o777).toBe(0o644);
  expect(fixture.events()).toEqual([
    { command: 'sshd', args: ['-t'], config: wanted },
    { command: 'systemctl', args: ['reload', 'sshd.service'] },
  ]);
  expect(fixture.run(exemptions).status).toBe(0);
  expect(fixture.events().filter((event) => event.command === 'systemctl')).toHaveLength(1);

  writeFileSync(fixture.config, previous);
  expect(fixture.run(exemptions, 1).status).toBe(1);
  expect(readFileSync(fixture.config, 'utf8')).toBe(previous);
  expect(fixture.events().filter((event) => event.command === 'systemctl')).toHaveLength(1);
  const absent = provisionScenario();
  expect(absent.run(exemptions, 1).status).toBe(1);
  expect(existsSync(absent.config)).toBe(false);
});

test('provision-check-host keeps an existing penalty exemption list when it is given none', () => {
  const exemptionLine = '\tPeRsOuRcEpEnAlTyExEmPtLiSt  192.0.2.0/24,2001:db8::/32 # access\t';
  const fixture = provisionScenario(`MaxStartups 10:30:100\n${exemptionLine}\n# obsolete\n`);
  const wanted = `MaxStartups 100:30:300\nMaxSessions 64\n${exemptionLine}\n`;
  expect(fixture.run().status).toBe(0);
  expect(readFileSync(fixture.config, 'utf8')).toBe(wanted);
  expect(fixture.events()).toEqual([
    { command: 'sshd', args: ['-t'], config: wanted },
    { command: 'systemctl', args: ['reload', 'sshd.service'] },
  ]);
  expect(fixture.run().status).toBe(0);
  expect(fixture.events().filter((event) => event.command === 'systemctl')).toHaveLength(1);

  const absent = provisionScenario();
  expect(absent.run().status).toBe(0);
  expect(readFileSync(absent.config, 'utf8')).toBe('MaxStartups 100:30:300\nMaxSessions 64\n');
});

test('provision-check-host validates every penalty exemption CIDR before connecting', () => {
  for (const exemptions of [
    '',
    '192.0.2.0',
    '192.0.2.256/24',
    '192.0.02.0/24',
    '192.0.2.0/33',
    '192.0.2.0/-1',
    '2001:db8::/129',
    '2001:db8::/x',
    '2001:db8:::1/32',
    '2001::db8::1/32',
    '2001:db8/32',
    '2001:db8:0:0:0:0:0:0:1/32',
    '2001:db8::g/32',
    '::ffff:192.0.2.256/128',
    '192.0.2.0/24,',
    ',192.0.2.0/24',
    '192.0.2.0/24,,2001:db8::/32',
    '192.0.2.0/24,2001:db8::/129',
    '192.0.2.0/24\nMaxSessions 1',
    '192.0.2.0/24/1',
  ]) {
    const fixture = provisionScenario();
    const result = fixture.run(exemptions);
    expect(result.status, exemptions).toBe(2);
    expect(result.stderr).toContain('bad penalty exemption CIDR:');
    expect(existsSync(fixture.received)).toBe(false);
  }
  for (const exemptions of [
    '192.0.2.0/0',
    '192.0.2.1/32',
    '2001:db8::/0',
    '2001:db8::1/128',
    '2001:DB8:0:0:0:0:0:1/128',
    '::/128',
    '::ffff:192.0.2.1/128',
    '2001:db8:0:0:0:0:192.0.2.1/128',
  ]) {
    const fixture = provisionScenario();
    const result = fixture.run(exemptions);
    expect(result.status, `${exemptions}: ${result.stderr}`).toBe(0);
    expect(readFileSync(fixture.config, 'utf8')).toContain(`PerSourcePenaltyExemptList ${exemptions}\n`);
  }
});

test('SIGTERM stops the run, removes its directory and releases the slot', async () => {
  const { env, events } = scenario({ a: { available: 4.5e9, hang: true } });
  const child = Bun.spawn(['bun', remoteCheck, workspace(), '--', 'bun', 'test'], {
    cwd: repository,
    env,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'ignore',
  });
  const reader = child.stdout.getReader();
  let text = '';
  while (!text.includes('started')) {
    const chunk = await reader.read();
    if (chunk.done) break;
    text += new TextDecoder().decode(chunk.value);
  }
  expect(text).toContain('started');
  child.kill('SIGTERM');
  expect(await child.exited).toBe(143);
  const kinds = events()
    .filter((event) => event.address === 'ops@a.test')
    .map((event) => event.kind);
  const runAt = kinds.indexOf('run');
  const releaseAt = kinds.indexOf('release');
  const cleanupAt = kinds.indexOf('cleanup');
  expect(runAt).toBeLessThan(releaseAt);
  expect(releaseAt).toBeLessThan(cleanupAt);
  expect(events().find((event) => event.kind === 'cleanup')!.script as string).toContain('systemctl stop');
});

test('containers started on a check host run under its capped cgroup slice', () => {
  const previous = process.env.KERNEL_CHECK_ON_REMOTE;
  const previousSlice = process.env.REZICS_CHECK_SLICE;
  process.env.KERNEL_CHECK_ON_REMOTE = '1';
  try {
    for (const slice of [undefined, 'rezics-check-test_run.slice']) {
      if (slice === undefined) delete process.env.REZICS_CHECK_SLICE;
      else process.env.REZICS_CHECK_SLICE = slice;
      const expected = `--cgroup-parent=${slice ?? 'rezics-check.slice'}`;
      let args: string[] = [];
      startPostgresContainer((given) => ((args = given), 'id'));
      expect(args).toContain(expected);
      const search = spawnSync(
        'bun',
        [
          '-e',
          "import { searchRunArgs } from './services/kernel/scripts/search.ts'; console.log(JSON.stringify(searchRunArgs('image')))",
        ],
        {
          cwd: repository,
          env: { ...process.env, KERNEL_CHECK_ON_REMOTE: '1' },
          encoding: 'utf8',
        },
      );
      expect(JSON.parse(search.stdout) as string[]).toContain(expected);
    }
  } finally {
    if (previous === undefined) delete process.env.KERNEL_CHECK_ON_REMOTE;
    else process.env.KERNEL_CHECK_ON_REMOTE = previous;
    if (previousSlice === undefined) delete process.env.REZICS_CHECK_SLICE;
    else process.env.REZICS_CHECK_SLICE = previousSlice;
  }
});

test('a remote run takes all requested slots in one session on one host and releases them all', async () => {
  // a has room for one legacy slot reservation; b is reachable after three injected take failures.
  const { env, events } = scenario({
    a: { available: 4.5e9, memoryMax: 4 * 2 ** 30, memoryMaxGiB: 4, slots: 4 },
    b: { available: 30e9, memoryMax: 30 * 2 ** 30, memoryMaxGiB: 30, slots: 4, busy: 3 },
  });
  const result = await remote(env, workspace(), ['bun', 'test'], ['--slots', '2']);
  expect(result.code).toBe(0);

  const seen = events();
  const on = (host: string) => seen.filter((event) => event.address === `ops@${host}.test`);
  // a cannot serve this run; b takes both slots in one SSH session after its injected busy responses.
  expect(on('a').filter((event) => event.kind === 'slot')).toEqual([]);
  expect(on('b').filter((event) => event.kind === 'reservation')).toHaveLength(0);
  expect(on('b').filter((event) => event.kind === 'slot' && event.granted === false)).toHaveLength(3);
  expect(on('b').filter((event) => event.kind === 'slot' && event.granted === true)).toHaveLength(2);
  // b holds both slots through the command, then drops them before the run directory is removed.
  const kinds = on('b').map((event) => event.kind);
  expect(
    on('b')
      .filter((event) => event.kind === 'slot')
      .map((event) => event.granted),
  ).toEqual([false, false, false, true, true]);
  const successfulTakes = on('b').filter((event) => event.kind === 'slot' && event.granted);
  expect(new Set(successfulTakes.map((event) => event.call)).size).toBe(1);
  expect(kinds.indexOf('run')).toBeGreaterThan(kinds.lastIndexOf('slot'));
  expect(on('b').find((event) => event.kind === 'run')!.slotHeld).toBe(true);
  const releases = on('b').filter((event) => event.kind === 'release');
  expect(releases).toHaveLength(2);
  expect(releases[0]!.slotHeld).toBe(true);
  expect(releases[1]!.slotHeld).toBe(false);
  const runAt = kinds.indexOf('run');
  const releaseAt = kinds.indexOf('release');
  const cleanupAt = kinds.indexOf('cleanup');
  expect(runAt).toBeLessThan(releaseAt);
  expect(kinds.lastIndexOf('release')).toBeLessThan(cleanupAt);
  expect(seen.filter((event) => event.kind === 'run')).toHaveLength(1);

  // Without the flag a run holds one slot, and a count no host can serve is refused rather than waited for.
  const single = scenario({ a: { available: 4.5e9 } });
  expect((await remote(single.env, workspace())).code).toBe(0);
  expect(single.events().filter((event) => event.kind === 'slot')).toHaveLength(1);
  const tooMany = scenario({ a: { available: 4.5e9 } });
  const refused = await remote(tooMany.env, workspace(), ['bun', 'test'], ['--slots', '3']);
  expect(refused.code).toBe(64);
  expect(refused.stderr).toContain("lower the run's concurrency to match");
  expect(tooMany.events().some((event) => event.kind === 'slot')).toBe(false);
});

test('a multi-slot reservation blocks new runs when existing work already fills its remainder', async () => {
  const { env, events } = scenario({
    a: { available: 0, slots: 4, cpuQuotaPercent: 800 },
    b: {
      available: 20e9,
      memoryMax: 6 * 2 ** 30,
      memoryMaxGiB: 6,
      slots: 4,
      cpuQuotaPercent: 800,
      hang: true,
      hangRuns: 1,
    },
  });
  const waitFile = join(env.FAKE_DIR!, 'multi-wait-ms');
  env.GOAL_CHECK_WAIT_FILE = waitFile;
  const first = startRemote(env, workspace(), ['sleep', '120']);
  let multi: ReturnType<typeof startRemote> | undefined;
  let laterSingle: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => events().some((event) => event.kind === 'run' && event.address === 'ops@b.test'));
    multi = startRemote(env, workspace(), ['true'], ['--slots', '2']);
    await waitFor(() => existsSync(waitFile));
    await waitFor(() => events().some((event) => event.kind === 'multi-marker'));
    const multiMarker = events().find((event) => event.kind === 'multi-marker')!;
    expect(multiMarker.slots).toBe(2);

    const singleWaitFile = join(env.FAKE_DIR!, 'single-wait-ms');
    laterSingle = startRemote({ ...env, GOAL_CHECK_WAIT_FILE: singleWaitFile }, workspace(), ['true']);
    await waitFor(() => existsSync(singleWaitFile));
    await waitFor(() => events().some((event) => event.kind === 'probe' && event.multiWaitingId === multiMarker.id));
    expect(events().filter((event) => event.kind === 'run' && event.address === 'ops@b.test')).toHaveLength(1);
    expect(
      events().filter((event) => event.kind === 'slot' && event.address === 'ops@b.test' && event.granted),
    ).toHaveLength(1);

    first.child.kill('SIGTERM');
    await first.child.exited;
    expect(await multi.child.exited).toBe(0);
    expect(await laterSingle.child.exited).toBe(0);
    const onB = events().filter((event) => event.address === 'ops@b.test');
    expect(onB.filter((event) => event.kind === 'run')).toHaveLength(3);
    expect(onB.some((event) => event.kind === 'multi-marker-release' && event.id === multiMarker.id)).toBe(true);
  } finally {
    for (const run of [laterSingle, multi, first]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
});

// These barriers control command completion independently of admission and marker registration.
async function admissionBarrier(events: () => Event[], condition: (trace: Event[]) => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!condition(events()) && Date.now() < deadline) await Bun.sleep(10);
  expect(condition(events()), JSON.stringify(events())).toBe(true);
}

function releaseControlledRun(event: Event): void {
  expect(typeof event.releaseFile).toBe('string');
  writeFileSync(String(event.releaseFile), 'release\n');
}

function admissionTrace(events: () => Event[]): void {
  // Keep the observed events in the check log after the suite removes its temporary fixture.
  console.error(
    'admission trace: ' +
      JSON.stringify(
        events().map(({ script, ...event }) => ({
          ...event,
          ...(typeof script === 'string'
            ? {
                command: script.match(/echo [a-z0-9-]+/g),
                waiter: script.match(/# REMOTE_CHECK_MULTI_SLOT_WAITER_ID ([a-zA-Z0-9-]+)/)?.[1],
              }
            : {}),
        })),
      ),
  );
}

test('while a multi-slot run waits for a host, runs there use only the slots it leaves free', async () => {
  const { env, events } = scenario({
    b: {
      available: 20e9,
      memoryHeadroom: 20e9,
      slots: 6,
      cpuQuotaPercent: 1200,
      controlledRuns: true,
    },
  });
  const workspaceDirectory = workspace();
  const runEvent = (command: string) =>
    events().find((event) => event.kind === 'run' && String(event.script).includes('echo ' + command));
  let multi: ReturnType<typeof startRemote> | undefined;
  const singles: ReturnType<typeof startRemote>[] = [];
  try {
    for (let index = 0; index < 4; index += 1) {
      singles.push(startRemote(env, workspaceDirectory, ['sh', '-c', `echo single-${index}`], ['--max-ms', '10000']));
    }
    await admissionBarrier(events, () => [0, 1, 2, 3].every((index) => runEvent(`single-${index}`)));
    const initialMarkers = new Set(
      events()
        .filter((event) => event.kind === 'multi-marker')
        .map((event) => event.id),
    );
    multi = startRemote(env, workspaceDirectory, ['sh', '-c', 'echo multi-run'], ['--slots', '2', '--max-ms', '10000']);
    await admissionBarrier(events, (trace) =>
      trace.some((event) => event.kind === 'multi-marker' && !initialMarkers.has(event.id)),
    );
    const marker = events().find((event) => event.kind === 'multi-marker' && !initialMarkers.has(event.id))!;
    expect(marker.slots).toBe(2);
    const blockedSingle = startRemote(
      { ...env, GOAL_CHECK_WAIT_FILE: join(env.FAKE_DIR!, 'blocked-single-wait-ms') },
      workspaceDirectory,
      ['sh', '-c', 'echo blocked-single'],
      ['--max-ms', '10000'],
    );
    singles.push(blockedSingle);
    await admissionBarrier(
      events,
      (trace) =>
        existsSync(join(env.FAKE_DIR!, 'blocked-single-wait-ms')) &&
        trace.some(
          (event) => event.kind === 'probe' && event.multiWaitingId === marker.id && event.ordinarySlotsUsed === 4,
        ),
    );
    expect(runEvent('blocked-single')).toBeUndefined();
    expect(runEvent('multi-run')).toBeUndefined();
    expect(multi.child.exitCode).toBeNull();
    expect(events().filter((event) => event.kind === 'slot' && event.granted)).toHaveLength(4);

    // Releasing one holder lets the two-slot waiter fill all five ordinary slots.
    releaseControlledRun(runEvent('single-0')!);
    expect(await singles[0]!.child.exited).toBe(0);
    await admissionBarrier(
      events,
      (trace) =>
        Boolean(runEvent('multi-run')) &&
        trace.some((event) => event.kind === 'probe' && event.multiWaitingSlots === 0 && event.ordinarySlotsUsed === 5),
    );
    expect(multi.child.exitCode).toBeNull();
    for (const single of singles.slice(1)) expect(single.child.exitCode).toBeNull();
    expect(events().filter((event) => event.kind === 'run' && /echo single-/.test(String(event.script)))).toHaveLength(
      4,
    );
    const grants = events().filter((event) => event.kind === 'slot' && event.granted);
    expect(grants.map((event) => event.requested)).toEqual([1, 1, 1, 1, 2, 2]);
    expect(grants.slice(-2).every((event) => String(event.script).includes('WAITER_ID ' + marker.id))).toBe(true);
    expect(runEvent('blocked-single')).toBeUndefined();

    releaseControlledRun(runEvent('multi-run')!);
    expect(await multi.child.exited).toBe(0);
    await admissionBarrier(events, () => Boolean(runEvent('blocked-single')));
    const trace = events();
    const completedAt = trace.findIndex(
      (event) => event.kind === 'run-complete' && event.releaseFile === runEvent('multi-run')!.releaseFile,
    );
    expect(completedAt).toBeGreaterThanOrEqual(0);
    expect(
      trace.findIndex((event) => event.kind === 'run' && event.releaseFile === runEvent('blocked-single')!.releaseFile),
    ).toBeGreaterThan(completedAt);
    for (const command of ['single-1', 'single-2', 'single-3', 'blocked-single'])
      releaseControlledRun(runEvent(command)!);
    for (const single of singles.slice(1)) expect(await single.child.exited).toBe(0);
  } finally {
    for (const run of [...singles, multi]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
    }
    for (const run of [...singles, multi]) {
      if (!run) continue;
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    admissionTrace(events);
  }
}, 30_000);

test('a multi-slot waiter that stops waiting releases its reservation', async () => {
  const { env, events } = scenario({
    a: {
      available: 20e9,
      memoryMax: 6 * 2 ** 30,
      memoryMaxGiB: 6,
      slots: 4,
      hang: true,
      hangRuns: 1,
    },
  });
  const waitFile = join(env.FAKE_DIR!, 'multi-wait-ms');
  env.GOAL_CHECK_WAIT_FILE = waitFile;
  const first = startRemote(env, workspace(), ['sleep', '120']);
  let multi: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => events().some((event) => event.kind === 'run'));
    multi = startRemote(env, workspace(), ['true'], ['--slots', '2']);
    await waitFor(() => existsSync(waitFile));
    await waitFor(() => events().some((event) => event.kind === 'multi-marker'));
    const waiting = events();
    expect(waiting.filter((event) => event.kind === 'slot' && event.granted)).toHaveLength(1);
    expect(waiting.filter((event) => event.kind === 'slot' && event.requested === 2)).toHaveLength(0);
    expect(waiting.filter((event) => event.kind === 'multi-marker')).toHaveLength(1);
    multi.child.kill('SIGTERM');
    expect(await multi.child.exited).toBe(143);
    await waitFor(() => events().some((event) => event.kind === 'multi-marker-release'));
    expect(events().filter((event) => event.kind === 'slot' && event.granted)).toHaveLength(1);
    expect(readdirSync(env.FAKE_DIR!).filter((name) => name.includes('.multi-marker.'))).toHaveLength(0);
    first.child.kill('SIGTERM');
    await first.child.exited;
  } finally {
    for (const run of [multi, first]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
});

test('a waiting gate keeps priority over a waiting multi-slot run on the same host', async () => {
  const { env, events } = scenario({ b: { available: 20e9, slots: 4, hang: true, hangRuns: 1 } });
  const workspaceDirectory = workspace();
  const holder = startRemote(env, workspaceDirectory, ['true'], ['--slots', '2']);
  let gate: ReturnType<typeof startRemote> | undefined;
  let multi: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => events().some((event) => event.kind === 'run'));
    gate = startRemote(env, workspaceDirectory, ['sh', '-c', 'echo gate-run'], ['--gate', '--slots', '2']);
    await waitFor(() => events().some((event) => event.kind === 'gate-marker'));
    multi = startRemote(env, workspaceDirectory, ['sh', '-c', 'echo multi-run'], ['--slots', '2']);
    await waitFor(() => events().some((event) => event.kind === 'multi-marker'));
    await waitFor(() =>
      events().some((event) => event.kind === 'probe' && event.gateWaiting && event.multiWaitingSlots === 2),
    );
    expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);

    holder.child.kill('SIGTERM');
    await holder.child.exited;
    await waitFor(
      () =>
        events().some((event) => event.kind === 'run' && String(event.script).includes('echo gate-run')) &&
        events().some((event) => event.kind === 'run' && String(event.script).includes('echo multi-run')),
    );
    const started = events()
      .filter((event) => event.kind === 'run' && /echo (?:gate|multi)-run/.test(String(event.script)))
      .map((event) => (String(event.script).includes('echo gate-run') ? 'gate' : 'multi'));
    expect(started).toEqual(['gate', 'multi']);
    expect(await gate.child.exited).toBe(0);
    expect(await multi.child.exited).toBe(0);
  } finally {
    for (const run of [multi, gate, holder]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
});

test('multi-slot waiters on one host start in the order they began waiting', async () => {
  const { env, events } = scenario({
    b: {
      available: 20e9,
      memoryMax: 20 * 2 ** 30,
      memoryMaxGiB: 20,
      slots: 6,
      cpuQuotaPercent: 1200,
      controlledRuns: true,
    },
  });
  const workspaceDirectory = workspace();
  const runEvent = (command: string) =>
    events().find((event) => event.kind === 'run' && String(event.script).includes('echo ' + command));
  const holders = [
    startRemote(env, workspaceDirectory, ['sh', '-c', 'echo holder-one'], ['--slots', '2', '--max-ms', '10000']),
    startRemote(env, workspaceDirectory, ['sh', '-c', 'echo holder-two'], ['--slots', '2', '--max-ms', '10000']),
  ];
  let older: ReturnType<typeof startRemote> | undefined;
  let younger: ReturnType<typeof startRemote> | undefined;
  try {
    await admissionBarrier(events, () => Boolean(runEvent('holder-one') && runEvent('holder-two')));
    expect(
      events()
        .filter((event) => event.kind === 'slot' && event.granted)
        .map((event) => event.requested),
    ).toEqual([2, 2, 2, 2]);
    // Initial holders can briefly register markers after an acquisition race. Those are not our waiters.
    const initialMarkers = new Set(
      events()
        .filter((event) => event.kind === 'multi-marker')
        .map((event) => event.id),
    );
    older = startRemote(env, workspaceDirectory, ['sh', '-c', 'echo older'], ['--slots', '2', '--max-ms', '10000']);
    await admissionBarrier(events, (trace) =>
      trace.some((event) => event.kind === 'multi-marker' && !initialMarkers.has(event.id)),
    );
    const olderMarker = events().find((event) => event.kind === 'multi-marker' && !initialMarkers.has(event.id))!;
    younger = startRemote(env, workspaceDirectory, ['sh', '-c', 'echo younger'], ['--slots', '2', '--max-ms', '10000']);
    await admissionBarrier(events, (trace) =>
      trace.some(
        (event) => event.kind === 'multi-marker' && !initialMarkers.has(event.id) && event.id !== olderMarker.id,
      ),
    );
    const youngerMarker = events().find(
      (event) => event.kind === 'multi-marker' && !initialMarkers.has(event.id) && event.id !== olderMarker.id,
    )!;
    expect(olderMarker.id).not.toBe(youngerMarker.id);
    expect([olderMarker.slots, youngerMarker.slots]).toEqual([2, 2]);
    expect(Number(olderMarker.sequence)).toBeLessThan(Number(youngerMarker.sequence));
    await admissionBarrier(events, (trace) =>
      trace.some(
        (event) =>
          event.kind === 'probe' &&
          event.multiWaitingId === olderMarker.id &&
          event.multiWaitingSlots === 2 &&
          event.ordinarySlotsUsed === 4,
      ),
    );
    expect(runEvent('older')).toBeUndefined();
    expect(runEvent('younger')).toBeUndefined();

    // Release each original holder separately; no command can finish by a shared clock tick.
    releaseControlledRun(runEvent('holder-one')!);
    expect(await holders[0]!.child.exited).toBe(0);
    await admissionBarrier(events, () => Boolean(runEvent('older')));
    expect(older.child.exitCode).toBeNull();
    expect(younger.child.exitCode).toBeNull();
    expect(runEvent('younger')).toBeUndefined();
    releaseControlledRun(runEvent('holder-two')!);
    expect(await holders[1]!.child.exited).toBe(0);
    await admissionBarrier(events, () => Boolean(runEvent('younger')));
    expect(older.child.exitCode).toBeNull();
    expect(younger.child.exitCode).toBeNull();
    const grantedWaiterOrder = events()
      .filter((event) => event.kind === 'slot' && event.granted && event.requested === 2)
      .map((event) => String(event.script).match(/# REMOTE_CHECK_MULTI_SLOT_WAITER_ID ([a-zA-Z0-9-]+)/)?.[1])
      .filter((id) => id === olderMarker.id || id === youngerMarker.id);
    expect(grantedWaiterOrder).toEqual(
      [olderMarker.id, olderMarker.id, youngerMarker.id, youngerMarker.id].map(String),
    );
    expect(
      events()
        .filter((event) => event.kind === 'run' && /echo (?:older|younger)/.test(String(event.script)))
        .map((event) => (String(event.script).includes('echo older') ? 'older' : 'younger')),
    ).toEqual(['older', 'younger']);
    releaseControlledRun(runEvent('older')!);
    releaseControlledRun(runEvent('younger')!);
    expect(await older.child.exited).toBe(0);
    expect(await younger.child.exited).toBe(0);
  } finally {
    for (const run of [younger, older, ...holders]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
    }
    for (const run of [younger, older, ...holders]) {
      if (!run) continue;
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    admissionTrace(events);
  }
}, 30_000);

test('while a gate waits for a host, runs there use only the slots the gate leaves free', async () => {
  const { env, events } = scenario({ b: { available: 20e9, slots: 4, hang: true, hangRuns: 1 } });
  mkdirSync(join(env.FAKE_DIR!, 'ops_b_test.gate-marker'));
  const workspaceDirectory = workspace();
  const multi = startRemote(env, workspaceDirectory, ['true'], ['--slots', '2']);
  let remainder: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => events().some((event) => event.kind === 'probe'));
    expect(events().some((event) => event.kind === 'run')).toBe(false);

    remainder = startRemote(env, workspaceDirectory, ['true']);
    await waitFor(() => events().some((event) => event.kind === 'run'));
    await waitFor(() => events().filter((event) => event.kind === 'probe').length >= 5);
    expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
    expect(events().filter((event) => event.kind === 'slot' && event.granted)).toHaveLength(1);
    expect(remainder.child.exitCode).toBeNull();
    expect(multi.child.exitCode).toBeNull();
  } finally {
    for (const run of [remainder, multi]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
});

test('while a gate waits for a host, a short run may take its express slot', async () => {
  const { env, events } = scenario({ b: { available: 20e9, slots: 4, ordinaryBusy: 1 } });
  mkdirSync(join(env.FAKE_DIR!, 'ops_b_test.gate-marker'));
  const result = await remote(env, workspace(), ['true'], ['--estimate-ms', '120000']);
  expect(result.code).toBe(0);
  const admitted = events().find((event) => event.kind === 'slot' && event.granted)!;
  expect(admitted.slotClass).toBe('short');
  expect(admitted.slot).toBe('express');
});

test('a short run never takes an ordinary slot beyond the remainder on a gated host, whichever slot index is free', async () => {
  for (const freeSlot of [0, 1, 2, 3, 4]) {
    const { env, events } = scenario({
      b: {
        available: 20e9,
        cpuQuotaPercent: 1600,
        slots: 6,
        ordinaryBusySlots: [0, 1, 2, 3, 4].filter((index) => index !== freeSlot),
      },
    });
    mkdirSync(join(env.FAKE_DIR!, 'ops_b_test.gate-marker'));
    const result = await remote(env, workspace(), ['true'], ['--estimate-ms', '120000']);
    expect(result.code).toBe(0);
    const admitted = events().find((event) => event.kind === 'slot' && event.granted)!;
    expect(admitted).toMatchObject({ slotClass: 'short', slot: 'express' });
    expect(admitted.script).toContain('# REMOTE_CHECK_ORDINARY_ADMISSION_LIMIT 1');
  }
});

test('gates waiting on every host still drain their hosts', async () => {
  const { env, events } = scenario({
    a: { available: 20e9, slots: 4, hang: true, hangRuns: 1 },
    b: { available: 20e9, slots: 4, hang: true, hangRuns: 1 },
  });
  for (const host of ['a', 'b']) mkdirSync(join(env.FAKE_DIR!, `ops_${host}_test.gate-marker`));
  const hostEnvironments = ['a', 'b'].map((host) => {
    const configured = JSON.parse(readFileSync(env.KERNEL_CHECK_REMOTE!, 'utf8')) as { hosts: Array<{ name: string }> };
    const hostConfig = configured.hosts.find((entry) => entry.name === host)!;
    const file = join(env.FAKE_DIR!, `hosts-${host}.json`);
    writeFileSync(file, JSON.stringify({ hosts: [hostConfig] }));
    return { ...env, KERNEL_CHECK_REMOTE: file };
  });
  const runs = hostEnvironments.flatMap((hostEnv) =>
    Array.from({ length: 2 }, () => startRemote(hostEnv, workspace(), ['true'])),
  );
  try {
    await waitFor(() => events().filter((event) => event.kind === 'run').length === 2, 20_000);
    await waitFor(
      () => events().filter((event) => event.kind === 'slot' && event.granted === false).length >= 2,
      20_000,
    );
    const started = events().filter((event) => event.kind === 'run');
    expect(started.map((event) => event.address).sort()).toEqual(['ops@a.test', 'ops@b.test']);
    expect(events().filter((event) => event.kind === 'slot' && event.granted)).toHaveLength(2);
  } finally {
    for (const run of runs) {
      try {
        run.child.kill('SIGTERM');
      } catch {}
    }
    for (const run of runs) {
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
});

test('a gate wait is bounded by its original slot holders with 1, 10 and 100 queued runs', async () => {
  const durationMs = 10;
  for (const queueLength of [1, 10, 100]) {
    const { env, events } = scenario({
      b: { available: 20e9, slots: 4, runDurationMs: durationMs },
    });
    env.REMOTE_CHECK_POLL_MS = '1';
    const workspaceDirectory = workspace();
    const holders = Array.from({ length: 2 }, () => startRemote(env, workspaceDirectory, ['sh', '-c', 'echo holder']));
    let gate: ReturnType<typeof startRemote> | undefined;
    const queued: ReturnType<typeof startRemote>[] = [];
    try {
      await waitFor(
        () =>
          events().filter((event) => event.kind === 'run' && String(event.script).includes('echo holder')).length === 2,
        15_000,
      );
      const originalHolders = events().filter(
        (event) => event.kind === 'run' && String(event.script).includes('echo holder'),
      );
      const latestOriginalFinish = Math.max(
        ...originalHolders.map((event) => Number(event.fakeStartedAt) + durationMs),
      );

      gate = startRemote(env, workspaceDirectory, ['sh', '-c', 'echo gate-run'], ['--gate', '--slots', '2']);
      await waitFor(() => events().some((event) => event.kind === 'gate-marker' && event.address === 'ops@b.test'));
      const marker = events().find((event) => event.kind === 'gate-marker')!;
      const gateWaitingBeganAt = Number(marker.fakeStartedAt);
      await waitFor(() =>
        events().some((event) => event.kind === 'probe' && event.address === 'ops@b.test' && event.gateWaiting),
      );

      for (let index = 0; index < queueLength; index += 1) {
        const queueEnv = {
          ...env,
          REMOTE_CHECK_POLL_MS: '100',
          GOAL_CHECK_WAIT_FILE: join(env.FAKE_DIR!, `queued-${index}-wait-ms`),
        };
        queued.push(startRemote(queueEnv, workspaceDirectory, ['sh', '-c', 'echo queued']));
      }
      await waitFor(
        () => queued.every((_, index) => existsSync(join(env.FAKE_DIR!, `queued-${index}-wait-ms`))),
        30_000,
      );
      expect(events().filter((event) => event.kind === 'run')).toHaveLength(2);

      writeFileSync(join(env.FAKE_DIR!, 'clock'), String(latestOriginalFinish));
      await waitFor(
        () => events().some((event) => event.kind === 'run' && String(event.script).includes('echo gate-run')),
        15_000,
      );
      const gateStart = events().find(
        (event) => event.kind === 'run' && String(event.script).includes('echo gate-run'),
      )!;
      expect(Number(gateStart.fakeStartedAt)).toBeLessThanOrEqual(latestOriginalFinish);
      expect(Number(gateStart.fakeStartedAt) - gateWaitingBeganAt).toBeLessThanOrEqual(durationMs);
    } finally {
      for (const run of [...queued, gate, ...holders]) {
        if (!run) continue;
        try {
          run.child.kill('SIGTERM');
        } catch {}
      }
      for (const run of [...queued, gate, ...holders]) {
        if (!run) continue;
        await run.child.exited;
        await Promise.all([run.stdout, run.stderr]);
      }
    }
  }
});

test('a multi-slot wait is bounded by its original slot holders with 1, 10 and 100 queued single-slot runs', async () => {
  const durationMs = 10;
  for (const queueLength of [1, 10, 100]) {
    const { env, events } = scenario({
      b: { available: 20e9, slots: 4, runDurationMs: durationMs },
    });
    env.REMOTE_CHECK_POLL_MS = '1';
    const workspaceDirectory = workspace();
    const holders = Array.from({ length: 2 }, () => startRemote(env, workspaceDirectory, ['sh', '-c', 'echo holder']));
    let multi: ReturnType<typeof startRemote> | undefined;
    const queued: ReturnType<typeof startRemote>[] = [];
    try {
      await waitFor(
        () =>
          events().filter((event) => event.kind === 'run' && String(event.script).includes('echo holder')).length === 2,
        15_000,
      );
      const originalHolders = events().filter(
        (event) => event.kind === 'run' && String(event.script).includes('echo holder'),
      );
      const latestOriginalFinish = Math.max(
        ...originalHolders.map((event) => Number(event.fakeStartedAt) + durationMs),
      );

      multi = startRemote(env, workspaceDirectory, ['sh', '-c', 'echo multi-run'], ['--slots', '2']);
      await waitFor(() => events().some((event) => event.kind === 'multi-marker' && event.address === 'ops@b.test'));
      const marker = events().find((event) => event.kind === 'multi-marker')!;
      const multiWaitingBeganAt = Number(marker.fakeStartedAt);
      await waitFor(() =>
        events().some(
          (event) => event.kind === 'probe' && event.address === 'ops@b.test' && event.multiWaitingId === marker.id,
        ),
      );

      for (let index = 0; index < queueLength; index += 1) {
        const queueEnv = {
          ...env,
          REMOTE_CHECK_POLL_MS: '1',
          GOAL_CHECK_WAIT_FILE: join(env.FAKE_DIR!, `multi-queued-${index}-wait-ms`),
        };
        queued.push(startRemote(queueEnv, workspaceDirectory, ['sh', '-c', 'echo queued']));
      }
      await waitFor(
        () => queued.every((_, index) => existsSync(join(env.FAKE_DIR!, `multi-queued-${index}-wait-ms`))),
        30_000,
      );
      expect(events().filter((event) => event.kind === 'run')).toHaveLength(2);

      writeFileSync(join(env.FAKE_DIR!, 'clock'), String(latestOriginalFinish));
      await waitFor(
        () => events().some((event) => event.kind === 'run' && String(event.script).includes('echo multi-run')),
        15_000,
      );
      const multiStart = events().find(
        (event) => event.kind === 'run' && String(event.script).includes('echo multi-run'),
      )!;
      expect(Number(multiStart.fakeStartedAt)).toBeLessThanOrEqual(latestOriginalFinish);
      expect(Number(multiStart.fakeStartedAt) - multiWaitingBeganAt).toBeLessThanOrEqual(durationMs);
    } finally {
      for (const run of [...queued, multi, ...holders]) {
        if (!run) continue;
        try {
          run.child.kill('SIGTERM');
        } catch {}
      }
      for (const run of [...queued, multi, ...holders]) {
        if (!run) continue;
        await run.child.exited;
        await Promise.all([run.stdout, run.stderr]);
      }
    }
  }
}, 30_000);

test('while a gate waits for a host, single-slot runs prefer other hosts', async () => {
  const { env, events } = scenario({
    a: { available: 20e9, slots: 2, cpuQuotaPercent: 400 },
    b: {
      available: 20e9,
      slots: 6,
      memoryMax: 10 * 2 ** 30,
      memoryMaxGiB: 10,
      cpuQuotaPercent: 1200,
      hang: true,
      hangRuns: 3,
      memoryHeadroomOnHang: CHECK_SLOT_MEMORY_BYTES,
      memoryHeadroomAfterHang: 20e9,
    },
  });
  const waitFile = join(env.FAKE_DIR!, 'gate-wait-ms');
  env.GOAL_CHECK_WAIT_FILE = waitFile;
  const holders = Array.from({ length: 3 }, () => startRemote(env, workspace(), ['sleep', '120']));
  let gateRun: ReturnType<typeof startRemote> | undefined;
  let single: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(
      () => events().filter((event) => event.kind === 'run' && event.address === 'ops@b.test').length === 3,
    );
    gateRun = startRemote(env, workspace(), ['true'], ['--gate', '--slots', '2']);
    await waitFor(() => events().some((event) => event.kind === 'gate-marker' && event.address === 'ops@b.test'));
    await waitFor(() =>
      events().some((event) => event.kind === 'probe' && event.address === 'ops@b.test' && event.gateWaiting === true),
    );
    await waitFor(() => existsSync(waitFile));

    single = startRemote(env, workspace(), ['true']);
    await waitFor(() => events().some((event) => event.kind === 'run' && event.address === 'ops@a.test'));
    expect(await single.child.exited).toBe(0);
    expect(
      events().find((event) => event.kind === 'rsync' && String(event.destination).startsWith('ops@a.test:')),
    ).toBeDefined();

    gateRun.child.kill('SIGTERM');
    expect(await gateRun.child.exited).toBe(143);
    await waitFor(() =>
      events().some((event) => event.kind === 'gate-marker-release' && event.address === 'ops@b.test'),
    );
    for (const holder of holders) holder.child.kill('SIGTERM');
    await Promise.all(holders.map((holder) => holder.child.exited));
  } finally {
    for (const run of [single, gateRun, ...holders]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
});

test('a remote run reports wait, transfer, setup and command durations', async () => {
  const { env, events } = scenario({ b: { available: 20e9, slots: 2 } });
  const result = await remote(env, workspace(), ['true']);
  expect(result.code).toBe(0);
  expect(result.stderr.match(/^remote-check: upload target selection \d+\.\d{3} s$/gm)).toHaveLength(1);
  expect(result.stderr.indexOf('upload target selection')).toBeLessThan(result.stderr.indexOf('remote-check: rsync '));
  for (const phase of ['slot wait', 'rsync', 'runtime and dependency setup', 'command']) {
    expect(result.stderr).toMatch(new RegExp(`remote-check: ${phase} \\d+(?:\\.\\d+)? s on b`));
  }
  const script = events().find((event) => event.kind === 'run')!.script as string;
  expect(script).toContain('remote-check: run used');
});

test('finished SSH runs reap only their proxy group and preserve both native results', async () => {
  const sentinel = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
  const sentinelIdentity = processIdentity(sentinel.pid!);
  expect(sentinelIdentity).not.toBeNull();
  try {
    for (const exit of [0, 1]) {
      const fixture = scenario({ a: { available: 8e9, slots: 2, proxyDescendant: true, exit } });
      const run = startRemote(fixture.env, workspace(), ['true'], [], true);
      const worker = processIdentity(run.child.pid!);
      expect(worker?.group).toBe(run.child.pid);
      const [code, , stderr] = await Promise.all([run.child.exited, run.stdout, run.stderr]);
      expect(code, stderr).toBe(exit);
      const proxy = fixture.events().find((event) => event.kind === 'proxy-descendant');
      expect(proxy).toBeDefined();
      expect(processGroupMembers(Number(proxy!.operationPid))).toEqual([]);
      expect(processGroupMembers(worker!.group)).toEqual([]);
      expect(sameProcess(sentinelIdentity!)).toBe(true);
      expect(fixture.events().filter((event) => event.kind === 'run')).toHaveLength(1);
    }
  } finally {
    if (sentinel.exitCode === null && sentinel.signalCode === null) {
      const exited = new Promise<void>((resolve) => sentinel.once('exit', () => resolve()));
      sentinel.kill('SIGTERM');
      await exited;
    }
  }
});

/** Executes generated host scripts with local cgroup files and command fakes, never SSH or the real Docker daemon. */
function runFixture(systemdMode: 'systemd-259' | 'old' = 'systemd-259') {
  const directory = mkdtempSync(join(root, 'run-'));
  const bin = join(directory, 'bin');
  const pinnedBunDirectory = join(directory, 'pinned-bun');
  mkdirSync(bin);
  mkdirSync(pinnedBunDirectory);
  const source = `#!${process.execPath}
import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const directory = process.env.RUN_FIXTURE!;
const command = process.argv[1]!.split('/').at(-1);
const args = process.argv.slice(2);
appendFileSync(directory + '/events', JSON.stringify({ command, args, slice: process.env.REZICS_CHECK_SLICE, run: process.env.REZICS_CHECK_RUN }) + '\\n');
const stateFile = directory + '/state';
const state = JSON.parse(readFileSync(stateFile, 'utf8'));
const cgroup = (slice: string) => directory + '/cgroup/rezics-check.slice/' + slice;
if (command === 'busctl') {
  const properties = args.slice(args.indexOf('ssa(sv)a(sa(sv))') + 1);
  if (properties[0] !== process.env.REZICS_CHECK_SLICE || properties[1] !== 'fail' ||
      properties.slice(2, 5).join(' ') !== '2 MemoryMax t' || properties.slice(6).join(' ') !== 'MemorySwapMax t 0 0') process.exit(1);
  state.managerMax = properties[5];
  state.managerSwap = '0';
} else if (command === 'systemd-run') {
  if (args.some((arg) => ['--unit=rezics-check-cache-maintenance', '--unit=rezics-check-cache-registration'].includes(arg))) process.exit(0);
  if (args.includes('--help')) {
    if (process.env.SYSTEMD_MODE === 'systemd-259') console.log('--expand-environment\\n--slice-property');
    process.exit(0);
  }
  if (process.env.SYSTEMD_MODE === 'old' && args.some((argument) => argument.startsWith('--expand-environment'))) {
    console.error('systemd-run: unrecognized option --expand-environment=no');
    process.exit(1);
  }
  if (process.env.SYSTEMD_MODE === 'systemd-259' && !args.includes('--expand-environment=no')) {
    const start = args.indexOf('sh');
    const expanded = args.slice(start).map((argument) =>
      argument.replace(/\$([A-Za-z_][A-Za-z0-9_]*)|\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_reference, plain, braced) =>
        process.env[plain ?? braced] ?? '',
      ),
    );
    args.splice(start, args.length - start, ...expanded);
  }
  const path = cgroup(process.env.REZICS_CHECK_SLICE!);
  mkdirSync(path, { recursive: true });
  const max = args.find(arg => arg.startsWith('--slice-property=MemoryMax='));
  if (max) state.managerMax = String(parseFloat(max.split('=').at(-1)!) * 2 ** 30);
  if (args.includes('--slice-property=MemorySwapMax=0')) state.managerSwap = '0';
  writeFileSync(stateFile, JSON.stringify(state));
  if (state.ignoredMemoryLimit) symlinkSync('/dev/null', path + '/memory.max');
  else writeFileSync(path + '/memory.max', state.managerMax ?? 'max');
  writeFileSync(path + '/memory.swap.max', state.managerSwap ?? 'max');
  writeFileSync(directory + '/self-cgroup', '0::/rezics-check.slice/' + process.env.REZICS_CHECK_SLICE + '/command.scope');
  writeFileSync(path + '/cpu.stat', 'usage_usec 500000\\nuser_usec 400000\\nsystem_usec 100000\\n');
  writeFileSync(path + '/memory.peak', String(64 * 1048576));
  const start = args.indexOf('sh');
  const result = spawnSync(args[start]!, args.slice(start + 1), { env: process.env, stdio: 'inherit' });
  process.exit(result.status ?? 1);
} else if (command === 'systemctl') {
  if (args[0] === 'list-units') {
    for (const slice of Object.keys(state.slices ?? {})) console.log(slice + ' loaded active active');
  }
  if (args[0] === 'show') {
    if (args.includes('--property=TasksCurrent')) console.log(state.slices?.[args.at(-1)!] ?? 1);
    else if (args.includes('--property=MemoryMax')) console.log(state.managerMax ?? 'infinity');
    else if (args.includes('--property=MemorySwapMax')) console.log(state.managerSwap ?? 'infinity');
    else if (!state.missingControlGroup) console.log('/rezics-check.slice/' + args.at(-1));
  }
  if (args[0] === 'stop' && state.slices) delete state.slices[args[1]!];
  if (args[0] === 'is-active') process.exit(args.at(-1) === 'rezics-check-active-run.scope' ? 0 : 3);
} else if (command === 'date') {
  console.log(args[0] === '+%s' ? (state.now ?? Math.floor(Date.now() / 1000)) : state.ticks++ * 1000000000);
} else if (command === 'sleep') {
  appendFileSync(directory + '/sleep-pids', process.pid + '\\n');
  const increment = Number(process.env.PROGRESS_INCREMENT ?? 0);
  if (increment) {
    const path = cgroup(process.env.REZICS_CHECK_SLICE!);
    const previous = Number(readFileSync(path + '/cpu.stat', 'utf8').match(/usage_usec (\\d+)/)![1]);
    writeFileSync(path + '/cpu.stat', 'usage_usec ' + (previous + increment) + '\\n');
  }
  const seconds = Number(args[0]);
  const delay = Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : 0;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, delay);
    const stop = (code: number) => {
      clearTimeout(timer);
      process.exit(code);
    };
    process.on('SIGTERM', () => stop(143));
    process.on('SIGINT', () => stop(130));
  });
  process.exit(0);
} else if (command === 'bun') {
  process.exit(args[0] === '--eval' ? 0 : Number(process.env.INSTALL_EXIT ?? 0));
} else if (command === 'docker') {
  const hexId = (value: number) => value.toString(16).padStart(12, '0');
  if (args[0] === 'run' || args[0] === 'create' || (args[0] === 'container' && ['run', 'create'].includes(args[1]!))) {
    const id = hexId(state.containers.length + 1);
    const labelled = args[args.indexOf('--label') + 1];
    const run = typeof labelled === 'string' ? labelled.replace('rezics.check.run=', '') : process.env.REZICS_CHECK_RUN;
    state.containers.push({ id, run });
    state.volumes.push(id);
    state.volumeRuns ??= {};
    state.volumeRuns[id] = run;
    const parent = args.filter((arg) => arg.startsWith('--cgroup-parent=')).at(-1)?.split('=')[1] ?? process.env.REZICS_CHECK_SLICE ?? 'rezics-check.slice';
    const path = cgroup(parent);
    mkdirSync(path, { recursive: true });
    // Starting the Docker scope realizes the parent again from the manager's configuration.
    writeFileSync(path + '/memory.max', state.managerMax ?? 'max');
    writeFileSync(path + '/memory.swap.max', state.managerSwap ?? 'max');
    const previous = existsSync(path + '/cpu.stat') ? Number(readFileSync(path + '/cpu.stat', 'utf8').match(/usage_usec (\\d+)/)![1]) : 0;
    writeFileSync(path + '/cpu.stat', 'usage_usec ' + (previous + 3000000) + '\\n');
    writeFileSync(path + '/memory.peak', String(768 * 1048576));
    process.stdout.write(id + '\\n');
  } else if (args[0] === 'ps') {
    const filter = args.includes('--filter') ? args[args.indexOf('--filter') + 1] : args.find((arg) => arg.startsWith('--filter='))?.slice('--filter='.length);
    const run = (filter ?? '').replace('label=rezics.check.run=', '');
    for (const container of state.containers) {
      if (!run || container.run === run) process.stdout.write(container.id + '\\n');
    }
  } else if (args[0] === 'volume' && args[1] === 'ls') {
    if (state.failVolumeList) {
      console.error('docker volume ls failed: fixture daemon unavailable');
      process.exit(2);
    }
    const filter = args.includes('--filter') ? args[args.indexOf('--filter') + 1] : args.find((arg) => arg.startsWith('--filter='))?.slice('--filter='.length);
    const run = (filter ?? '').replace('label=rezics.check.run=', '');
    for (const volume of state.volumes) {
      if (!run || state.volumeRuns?.[volume] === run) process.stdout.write(volume + '\\n');
    }
  } else if (args[0] === 'volume' && args[1] === 'rm') {
    const id = args.at(-1);
    state.volumes = state.volumes.filter((volume) => volume !== id);
    if (state.volumeRuns) delete state.volumeRuns[id];
  } else if (args[0] === 'inspect') {
    process.stdout.write((state.containers.find((container) => args.includes(container.id))?.id ?? '') + '\\n');
  } else if (args[0] === 'rm') {
    const id = args.at(-1);
    state.containers = state.containers.filter((container) => container.id !== id);
    if (args.includes('-v') && !state.preserveVolumes) {
      state.volumes = state.volumes.filter((volume) => volume !== id);
      if (state.volumeRuns) delete state.volumeRuns[id];
    }
  }
}
writeFileSync(stateFile, JSON.stringify(state));
`;
  for (const command of ['busctl', 'systemd-run', 'systemctl', 'docker', 'date', 'sleep']) {
    writeFileSync(join(bin, command), source);
    chmodSync(join(bin, command), 0o755);
  }
  writeFileSync(join(pinnedBunDirectory, 'bun'), source);
  chmodSync(join(pinnedBunDirectory, 'bun'), 0o755);
  const stateFile = join(directory, 'state');
  writeFileSync(
    stateFile,
    JSON.stringify({
      ticks: 0,
      containers: [{ id: 'unrelated', run: 'other-run' }],
      volumes: ['unrelated'],
      volumeRuns: { unrelated: 'other-run' },
    }),
  );
  return {
    directory,
    state: () => JSON.parse(readFileSync(stateFile, 'utf8')),
    update: (updates: Record<string, unknown>) =>
      writeFileSync(stateFile, JSON.stringify({ ...JSON.parse(readFileSync(stateFile, 'utf8')), ...updates })),
    events: () =>
      readFileSync(join(directory, 'events'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    execute: (script: string, env: Record<string, string> = {}, input = '') => {
      const scriptPath = join(directory, 'run.sh');
      writeFileSync(
        scriptPath,
        script
          .replaceAll('/srv/rezics-check', directory)
          .replaceAll('/sys/fs/cgroup', `${directory}/cgroup`)
          .replaceAll('/proc/self/cgroup', `${directory}/self-cgroup`)
          .replaceAll(':/usr/local/bin:', ':'),
      );
      return spawnSync('sh', [scriptPath], {
        cwd: repository,
        env: {
          ...process.env,
          ...env,
          SYSTEMD_MODE: systemdMode,
          REMOTE_CHECK_PINNED_BUN_PATH: join(pinnedBunDirectory, 'bun'),
          PATH: `${bin}:${process.env.PATH}`,
          RUN_FIXTURE: directory,
        },
        input,
        encoding: 'utf8',
        timeout: 10_000,
      });
    },
  };
}

async function generatedRun(command = ['sh', '-c', 'docker run database; docker container create search; exit 7']) {
  const { env, events } = scenario({ a: { available: 20e9, memoryPerRunGiB: CHECK_RUN_MEMORY_GIB } });
  expect((await remote(env, workspace(), command)).code).toBe(0);
  const script = (kind: string) => String(events().find((event) => event.kind === kind)!.script);
  return { run: script('run'), cleanup: script('cleanup'), slot: script('slot') };
}

test('systemd 259 keeps the run script parameter expansions intact', async () => {
  const { run } = await generatedRun([
    'sh',
    '-c',
    'NAME=suffix; value=${1#prefix}; test "$value" = suffix; test "$NAME" = suffix; test "${NAME}" = suffix; printf "%s" "$value"',
    'sh',
    'prefixsuffix',
  ]);
  const fixture = runFixture('systemd-259');
  const result = fixture.execute(run);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('suffix');
});

test('the generated shell invocation preserves spaces, quotes and dollar text in every command argument', () => {
  const fixture = runFixture();
  const output = '/srv/rezics-check/runs/literal-arguments/command-arguments.bin';
  const marker = 'should-not-exist';
  const argumentsToPreserve = ['two words', "single'quote", '"double quotes"', '$HOME', `$(touch ${marker})`];
  const command = ['sh', '-c', `printf '%s\\n' "$@" > ${output}`, 'sh', ...argumentsToPreserve];
  const script = runScript(
    'literal-arguments',
    '/srv/rezics-check/runs/literal-arguments',
    '.',
    command,
    'a',
    hostRuntime(),
  );
  const result = fixture.execute(script);

  expect(result.status, result.stderr).toBe(0);
  expect(
    readFileSync(join(fixture.directory, 'runs/literal-arguments/command-arguments.bin'), 'utf8')
      .split('\n')
      .slice(0, -1),
  ).toEqual(argumentsToPreserve);
  expect(existsSync(join(fixture.directory, 'runs/literal-arguments/should-not-exist'))).toBe(false);
});

test('a supported quote-heavy command crosses every launch boundary without an oversized argv entry', () => {
  const fixture = runFixture();
  const args = Array.from({ length: 3 }, () => "'".repeat(4096));
  const command = ['sh', '-c', `printf '%s' "$@" > arguments; exit 23`, 'sh', ...args];
  expect(Buffer.byteLength(JSON.stringify(command))).toBeLessThan(16 * 1024);
  const script = runScript('large-launch', '/srv/rezics-check/runs/large-launch', '.', command, 'a', hostRuntime())
    .replaceAll('/srv/rezics-check', fixture.directory)
    .replaceAll('/sys/fs/cgroup', `${fixture.directory}/cgroup`)
    .replaceAll(':/usr/local/bin:', ':');
  expect(Buffer.byteLength(script)).toBeGreaterThan(128 * 1024);
  expect(spawnSync('sh', ['-c', script]).error).toMatchObject({ code: 'E2BIG' });
  const launch = remoteLaunch(script);
  expect(Buffer.byteLength(launch.command)).toBeLessThan(4096);
  const result = fixture.execute(launch.command, { TMPDIR: root }, script);
  expect(result.status, result.stderr).toBe(23);
  expect(readFileSync(join(fixture.directory, 'runs/large-launch/arguments'), 'utf8')).toBe(args.join(''));
  expect(readFileSync(join(fixture.directory, 'runs/large-launch/exit-status'), 'utf8')).toBe('23\n');
  for (const event of fixture.events())
    for (const arg of event.args) expect(Buffer.byteLength(arg)).toBeLessThan(128 * 1024);
});

test('launch receiving rejects truncated, changed, extra and oversized bytes before executing', () => {
  const marker = join(root, 'unverified-launch');
  const script = `touch '${marker}'`;
  const launch = remoteLaunch(script);
  for (const input of [script.slice(1), script.replace('touch', 'false'), script + '\n']) {
    const result = spawnSync('sh', ['-c', launch.command], {
      input,
      env: { ...process.env, TMPDIR: root },
      encoding: 'utf8',
      timeout: 5000,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/truncated launch|launch digest\/length mismatch/);
    expect(existsSync(marker)).toBe(false);
  }
  expect(() => remoteLaunch('x'.repeat(MAX_REMOTE_LAUNCH_BYTES + 1))).toThrow('finite byte bound');
});

test('older systemd starts the command without --expand-environment support', async () => {
  const { run } = await generatedRun(['sh', '-c', 'printf old-systemd-started']);
  const fixture = runFixture('old');
  const result = fixture.execute(run);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('old-systemd-started');
  const scope = fixture.events().find((event) => event.command === 'systemd-run' && !event.args.includes('--help'));
  expect(scope.args).not.toContain('--expand-environment=no');
});

test('the run checks installed packages after the command and before recording its exit status', async () => {
  const { run } = await generatedRun();
  const encoded = run.slice(run.indexOf('systemd_script=') + 'systemd_script='.length, run.indexOf('\n# systemd 259'));
  const body = encoded.slice(1, -1).replaceAll("'\\''", "'");
  const install = body.indexOf('"$bun" install --frozen-lockfile');
  const marker = body.indexOf('.bun-install-complete', install);
  const command = body.indexOf(' "$@" &', install);
  const packageCheck = body.indexOf('modified_files=$(find');
  const exitStatus = body.indexOf('printf \'%s\\n\' "$code" > "$terminal_status"');
  expect(install).toBeGreaterThanOrEqual(0);
  expect(marker).toBeGreaterThan(install);
  expect(command).toBeGreaterThan(marker);
  expect(packageCheck).toBeGreaterThan(command);
  expect(exitStatus).toBeGreaterThan(packageCheck);
});

test('a quiet remote command reports CPU progress and the progress loop exits with it', () => {
  const fixture = runFixture();
  const script = runScript(
    'remote-progress',
    '/srv/rezics-check/runs/remote-progress',
    '.',
    ['/bin/sleep', '0.35'],
    'a',
    hostRuntime(),
    10,
  );
  const result = fixture.execute(script, { PROGRESS_INCREMENT: '1200000', REMOTE_CHECK_HOST: 'a' });
  expect(result.status).toBe(0);
  expect(result.stderr).toMatch(/remote-check: running on a, \d+ CPU seconds/);
  const pids = readFileSync(join(fixture.directory, 'sleep-pids'), 'utf8').trim().split('\n').map(Number);
  expect(pids.every((pid) => !existsSync(`/proc/${pid}`))).toBe(true);
});

test('a quiet remote command without CPU progress writes no progress line', () => {
  const fixture = runFixture();
  const script = runScript(
    'remote-idle',
    '/srv/rezics-check/runs/remote-idle',
    '.',
    ['/bin/sleep', '0.3'],
    'a',
    hostRuntime(),
    10,
  );
  const result = fixture.execute(script, { REMOTE_CHECK_HOST: 'a' });
  expect(result.status).toBe(0);
  expect(result.stderr).not.toContain('remote-check: running on a');
  const pids = readFileSync(join(fixture.directory, 'sleep-pids'), 'utf8').trim().split('\n').map(Number);
  expect(pids.every((pid) => !existsSync(`/proc/${pid}`))).toBe(true);
});

test('a quiet remote command reports every interval with at least one CPU second of progress', () => {
  const fixture = runFixture();
  const command = [
    'sh',
    '-c',
    'until [ -f "$1" ] && [ "$(wc -l < "$1")" -ge 7 ]; do /bin/sleep 0.005; done',
    'progress-command',
    '/srv/rezics-check/sleep-pids',
  ];
  const result = fixture.execute(
    runScript(
      'remote-each-interval',
      '/srv/rezics-check/runs/remote-each-interval',
      '.',
      command,
      'a',
      hostRuntime(),
      10,
    ),
    { PROGRESS_INCREMENT: '1200000' },
  );
  expect(result.status, result.stderr).toBe(0);
  const reports = [...result.stderr.matchAll(/remote-check: running on a, (\d+) CPU seconds/g)];
  const pids = readFileSync(join(fixture.directory, 'sleep-pids'), 'utf8').trim().split('\n').map(Number);
  // Each new sleeper proves the preceding interval finished sampling and reporting.
  expect(reports.length).toBeGreaterThanOrEqual(6);
  expect(reports.length).toBeGreaterThanOrEqual(pids.length - 1);
  expect(reports.map((report) => Number(report[1]))).toEqual(
    reports.map((_, index) => Math.floor((500_000 + (index + 1) * 1_200_000) / 1_000_000)),
  );
  expect(pids.every((pid) => !existsSync(`/proc/${pid}`))).toBe(true);
  expect(result.stderr.lastIndexOf('remote-check: running on')).toBeLessThan(
    result.stderr.indexOf('remote-check: command'),
  );
});

test('remote CPU reports accumulate subsecond work across intervals', () => {
  const fixture = runFixture();
  // End after six completed samples, independent of process startup time on a loaded host.
  const command = [
    'sh',
    '-c',
    'until [ -f "$1" ] && [ "$(wc -l < "$1")" -ge 7 ]; do /bin/sleep 0.005; done',
    'progress-command',
    '/srv/rezics-check/sleep-pids',
  ];
  const script = runScript(
    'remote-fractional',
    '/srv/rezics-check/runs/remote-fractional',
    '.',
    command,
    'a',
    hostRuntime(),
    10,
  );
  const result = fixture.execute(script, { PROGRESS_INCREMENT: '400000', REMOTE_CHECK_HOST: 'a' });
  expect(result.status, result.stderr).toBe(0);
  const reports = [...result.stderr.matchAll(/remote-check: running on a, (\d+) CPU seconds/g)].map((match) =>
    Number(match[1]),
  );
  expect(reports.length).toBeGreaterThanOrEqual(2);
  expect(reports.every((seconds, index) => index === 0 || seconds > reports[index - 1]!)).toBe(true);
  expect(result.stderr.lastIndexOf('remote-check: running on')).toBeLessThan(
    result.stderr.indexOf('remote-check: command'),
  );
});

test('a signal to the remote command wrapper reaps its progress loop and sleeper', () => {
  const fixture = runFixture();
  const script = runScript(
    'remote-signal',
    '/srv/rezics-check/runs/remote-signal',
    '.',
    ['sh', '-c', '/bin/sleep 0.15; kill -TERM "$PPID"; exec /bin/sleep 0.5'],
    'a',
    hostRuntime(),
    10,
  );
  const result = fixture.execute(script, { PROGRESS_INCREMENT: '1200000', REMOTE_CHECK_HOST: 'a' });
  expect(result.status, result.stderr).toBe(143);
  const pids = readFileSync(join(fixture.directory, 'sleep-pids'), 'utf8').trim().split('\n').map(Number);
  expect(pids.length).toBeGreaterThan(0);
  expect(pids.every((pid) => !existsSync(`/proc/${pid}`))).toBe(true);
});

test('each run and every container it starts share one run slice', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  const result = fixture.execute(scripts.run);
  expect(result.status, result.stderr).toBe(7);
  const bunInvocations = fixture
    .events()
    .filter((event) => event.command === 'bun')
    .map((event) => event.args);
  expect(bunInvocations).toHaveLength(2);
  expect(bunInvocations[0]).toEqual(['--eval', expect.any(String), expect.any(String)]);
  expect(bunInvocations[1]).toEqual(['install', '--frozen-lockfile']);
  // The run script first asks systemd-run --help whether --expand-environment exists.
  const scope = fixture.events().find((event) => event.command === 'systemd-run' && !event.args.includes('--help'));
  expect(scope.run).toMatch(/^[a-z0-9-]+$/);
  expect(scope.slice).toBe(`rezics-check-${scope.run.replaceAll('-', '_')}.slice`);
  expect(scope.args).toContain(`--slice=${scope.slice}`);
  expect(scope.args).toContain('--slice-property=MemoryMax=6G');
  expect(scope.args).toContain('--slice-property=MemorySwapMax=0');
  expect(scope.args).toContain('-p');
  expect(scope.args).toContain('MemoryMax=6G');
  expect(scope.args).toContain('MemorySwapMax=0');
  const containers = fixture.events().filter(
    (event) => event.command === 'docker' && (event.args[0] === 'run' || event.args.slice(0, 2).join(' ') === 'container create'),
  );
  expect(containers).toHaveLength(2);
  for (const container of containers) {
    expect(container.args).toContain(`--cgroup-parent=${scope.slice}`);
    expect(container.args).toContain(`rezics.check.run=${scope.run}`);
  }
});

test('the aggregate memory limits survive Docker scope creation when systemd omits ControlGroup', () => {
  const fixture = runFixture('old');
  fixture.update({ missingControlGroup: true });
  const id = 'slice-limit';
  const command = ['sh', '-ec', 'touch entered-command; docker run -d database'];
  const script = runScript(id, '/srv/rezics-check/runs/' + id, '.', command, 'b', hostRuntime());
  const result = fixture.execute(script);
  expect(result.status, result.stderr).toBe(0);
  const group = join(fixture.directory, 'cgroup/rezics-check.slice/rezics-check-slice_limit.slice');
  expect(readFileSync(join(group, 'memory.max'), 'utf8').trim()).toBe(String(CHECK_RUN_MEMORY_GIB * 2 ** 30));
  expect(readFileSync(join(group, 'memory.swap.max'), 'utf8').trim()).toBe('0');

  const broken = runFixture('old');
  broken.update({ ignoredMemoryLimit: true });
  const rejected = broken.execute(script);
  expect(rejected.status, rejected.stderr).toBe(70);
  expect(rejected.stderr).toContain('could not enforce the run slice memory limit');
  expect(existsSync(join(broken.directory, 'runs', id, 'entered-command'))).toBe(false);
});

test('a run drops bun-install inactive file cache before the command starts', () => {
  const script = runScript(
    'install-reclaim',
    '/srv/rezics-check/runs/install-reclaim',
    '.',
    ['true'],
    'a',
    hostRuntime(),
  );
  expect(script).toContain('reclaim_run_inactive_file');
  expect(script).toContain('resolve_run_slice_cgroup');
  expect(script).toContain('/proc/self/cgroup');
  const setup = script.indexOf('remote-check: runtime and dependency setup');
  const reclaim = script.indexOf('reclaim_run_inactive_file', setup);
  const command = script.indexOf('command_started', setup);
  expect(setup).toBeGreaterThan(-1);
  expect(reclaim).toBeGreaterThan(setup);
  expect(command).toBeGreaterThan(reclaim);
});

test('each check run executes in its own cgroup with MemoryMax 6 GiB and MemorySwapMax 0', () => {
  const script = runScript(
    'memory-cap',
    '/srv/rezics-check/runs/memory-cap',
    '.',
    ['bun', 'test', 'services/kernel/test/library/continue-http.test.ts'],
    'a',
    hostRuntime(),
  );
  expect(script).toContain('-p MemoryMax=6G');
  expect(script).toContain('-p MemorySwapMax=0');
  expect(script).toContain("slice_properties='--slice-property=MemoryMax=6G --slice-property=MemorySwapMax=0'");
  expect(script).toContain('memory.max');
  expect(script).toContain('memory.swap.max');
  expect(script).toContain('reclaim_run_file_cache');
  expect(script).toContain('memory.reclaim');
  const install = script.indexOf('"$bun" install --frozen-lockfile');
  const firstReclaim = script.indexOf('reclaim_run_file_cache', install);
  const command = script.indexOf(' "$@" &', install);
  const secondReclaim = script.lastIndexOf('reclaim_run_file_cache', command);
  expect(install).toBeGreaterThanOrEqual(0);
  expect(firstReclaim).toBeGreaterThan(install);
  expect(command).toBeGreaterThan(secondReclaim);
  expect(secondReclaim).toBeGreaterThan(firstReclaim);
});

test('a host memoryPerRunGiB override is the run MemoryMax', () => {
  const script = runScript(
    'memory-override',
    '/srv/rezics-check/runs/memory-override',
    '.',
    ['true'],
    'a',
    hostRuntime(),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    [],
    undefined,
    undefined,
    8,
  );
  expect(script).toContain('-p MemoryMax=8G');
  expect(script).toContain('-p MemorySwapMax=0');
});

test('a run killed for memory reports the configured limit and the running test file', () => {
  const fixture = runFixture();
  const script = runScript(
    'oom-run',
    '/srv/rezics-check/runs/oom-run',
    '.',
    [
      'sh',
      '-c',
      'printf "%s:\\n" "$2"; slice=$(systemctl show --property=ControlGroup --value "$REZICS_CHECK_SLICE"); printf "oom_kill 1\\n" > "/sys/fs/cgroup$slice/memory.events"; exit 137',
      'oom',
      'services/kernel/test/library/continue-http.test.ts',
    ],
    'a',
    hostRuntime(),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    [],
    undefined,
    undefined,
    8,
  );
  const result = fixture.execute(script);
  expect(result.status, result.error?.message ?? result.stderr).toBe(137);
  expect(result.stderr).toContain('check exceeded its memory limit (8 GiB)');
  expect(result.stderr).toContain('services/kernel/test/library/continue-http.test.ts');
  expect(result.stderr).not.toContain('infrastructure failure');
});

test('a run reports its CPU seconds, average cores and peak memory including its containers', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  const result = fixture.execute(scripts.run);
  expect(result.status, result.stderr).toBe(7);
  expect(
    result.stderr.split('\n').filter((line) => line.startsWith('remote-check: run used')),
    result.stderr,
  ).toEqual(['remote-check: run used 6.500 CPU seconds over 4.000 s (1.62 cores), peak memory 768 MiB on a']);
  expect(result.stderr).not.toContain('peak memory of the run');
  const failedInstall = runFixture();
  const failure = failedInstall.execute(scripts.run, { INSTALL_EXIT: '9' });
  expect(failure.status).toBe(9);
  expect(failure.stderr).toContain('run used 0.500 CPU seconds over 2.000 s (0.25 cores), peak memory 64 MiB on a');
});

test('cleaning up a run removes its containers and their volumes', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  fixture.update({ preserveVolumes: true });
  expect(fixture.execute(scripts.run).status).toBe(7);
  expect(fixture.state().containers).toHaveLength(3);
  expect(fixture.execute(scripts.cleanup).status).toBe(0);
  expect(fixture.state().containers).toEqual([{ id: 'unrelated', run: 'other-run' }]);
  expect(fixture.state().volumes).toEqual(['unrelated']);
  const events = fixture.events();
  const stops = events.filter((event) => event.command === 'systemctl' && event.args[0] === 'stop');
  const removals = events.filter((event) => event.command === 'docker' && event.args[0] === 'rm');
  const volumeRemovals = events.filter(
    (event) => event.command === 'docker' && event.args[0] === 'volume' && event.args[1] === 'rm',
  );
  expect(stops).toHaveLength(2);
  expect(stops[0].args[1]).toEndWith('.scope');
  expect(stops[1].args[1]).toEndWith('.slice');
  expect(removals).toHaveLength(2);
  expect(volumeRemovals).toHaveLength(2);
  for (const removal of removals) {
    expect(removal.args.slice(0, 3)).toEqual(['rm', '-f', '-v']);
    expect(events.indexOf(removal)).toBeGreaterThan(events.indexOf(stops[0]));
    expect(events.indexOf(removal)).toBeLessThan(events.indexOf(stops[1]));
  }
  const id = scripts.run.match(/REZICS_CHECK_RUN=([^\s]+)/)![1]!;
  expect(existsSync(join(fixture.directory, 'runs', id))).toBe(false);
  // Retrying cleanup with no matching containers is harmless.
  expect(fixture.execute(scripts.cleanup).status).toBe(0);
  expect(fixture.state().volumes).toEqual(['unrelated']);
});

test('a slot holder preserves a started run without exit-status for stale-run cleanup', async () => {
  const { run, slot } = await generatedRun();
  const id = run.match(/REZICS_CHECK_RUN=([^\s]+)/)![1]!;
  const fixture = runFixture();
  const directory = join(fixture.directory, 'runs', id);
  mkdirSync(directory, { recursive: true });
  expect(fixture.execute(run).status).toBe(7);
  rmSync(join(directory, 'exit-status'));
  const result = fixture.execute(slot, {}, `${id}\n`);

  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toContain(`preserving started run ${id} for stale-run cleanup`);
  expect(existsSync(directory)).toBe(true);
  expect(fixture.events().filter((event) => event.command === 'systemctl' && event.args[0] === 'stop')).toEqual([]);
  expect(fixture.state().containers).toHaveLength(3);
});

test('a slot holder registers its run after the keepalive line and leaves completed run cleanup alone', async () => {
  const { run, slot } = await generatedRun();
  const id = run.match(/REZICS_CHECK_RUN=([^\s]+)/)![1]!;
  const fixture = runFixture();
  const directory = join(fixture.directory, 'runs', id);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'exit-status'), '0\n');

  const result = fixture.execute(slot, {}, `\n${id}\n`);
  expect(result.status, result.stderr).toBe(0);
  expect(readFileSync(join(directory, '.remote-check-slot-count'), 'utf8')).toMatch(/^[1-9][0-9]*\n$/);
  expect(fixture.events().filter((event) => event.command === 'systemctl' && event.args[0] === 'stop')).toEqual([]);
  expect(fixture.events().filter((event) => event.command === 'docker' && event.args[0] === 'rm')).toEqual([]);
  expect(existsSync(directory)).toBe(true);
});

test("a stale run directory's containers are removed with it", async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  expect(fixture.execute(scripts.run).status).toBe(7);
  const id = scripts.run.match(/REZICS_CHECK_RUN=([^\s]+)/)![1]!;
  const stale = join(fixture.directory, 'runs', id);
  const active = join(fixture.directory, 'runs/active-run');
  const fresh = join(fixture.directory, 'runs/fresh-run');
  mkdirSync(active);
  mkdirSync(fresh);
  const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
  utimesSync(join(stale, '.alive'), old, old);
  utimesSync(stale, old, old);
  utimesSync(active, old, old);
  expect(fixture.execute(scripts.slot).status).toBe(0);
  expect(existsSync(stale)).toBe(false);
  expect(existsSync(active)).toBe(true);
  expect(existsSync(fresh)).toBe(true);
  expect(fixture.state().containers).toEqual([{ id: 'unrelated', run: 'other-run' }]);
  expect(fixture.state().volumes).toEqual(['unrelated']);
  const events = fixture.events();
  const scopeStop = events.findIndex(
    (event) => event.command === 'systemctl' && event.args.join(' ') === `stop rezics-check-${id}.scope`,
  );
  const sliceStop = events.findIndex(
    (event) =>
      event.command === 'systemctl' && event.args.join(' ') === `stop rezics-check-${id.replaceAll('-', '_')}.slice`,
  );
  const removals = events.filter((event) => event.command === 'docker' && event.args[0] === 'rm');
  expect(removals).toHaveLength(2);
  for (const removal of removals) {
    expect(removal.args.slice(0, 3)).toEqual(['rm', '-f', '-v']);
    expect(events.indexOf(removal)).toBeGreaterThan(scopeStop);
    expect(events.indexOf(removal)).toBeLessThan(sliceStop);
  }
});

test('unavailable run-volume evidence keeps the native root result nonterminal', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  fixture.update({ failVolumeList: true });
  const result = fixture.execute(scripts.run);
  const id = scripts.run.match(/REZICS_CHECK_RUN=([^\\s]+)/)![1]!;
  const runDirectory = join(fixture.directory, 'runs', id);
  expect(result.status).toBe(7);
  expect(readFileSync(join(runDirectory, '.command-result'), 'utf8').trim()).toBe('7');
  expect(JSON.parse(readFileSync(join(runDirectory, '.owned-resources-incomplete.json'), 'utf8'))).toMatchObject({
    status: 'incomplete',
    rootExitCode: 7,
  });
  expect(existsSync(join(runDirectory, 'exit-status'))).toBe(false);
  expect(spawnSync('sh', ['-c', statusScript(runDirectory, 'a', id, false)], { encoding: 'utf8' }).stdout.trim()).toBe(
    'CLEANING',
  );
});

test('a run whose client stops renewing its liveness file is stopped by the next run that starts on the host, with its slice and containers', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  expect(fixture.execute(scripts.run).status).toBe(7);
  const id = scripts.run.match(/REZICS_CHECK_RUN=([^\s]+)/)![1]!;
  const directory = join(fixture.directory, 'runs', id);
  const now = Math.floor(Date.now() / 1000);
  const expired = new Date((now - 601) * 1000);
  utimesSync(join(directory, '.alive'), expired, expired);
  fixture.update({ now });

  const result = fixture.execute(scripts.slot);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toContain(`remote-check: stopped stale run ${id} (alive file age 601 s)`);
  // Liveness stops resources promptly; directory retention still uses the 60-minute rule.
  expect(existsSync(directory)).toBe(true);
  expect(fixture.state().containers).toEqual([{ id: 'unrelated', run: 'other-run' }]);
  expect(fixture.state().volumes).toEqual(['unrelated']);
  expect(fixture.events()).toContainEqual(
    expect.objectContaining({ command: 'systemctl', args: ['stop', `rezics-check-${id.replaceAll('-', '_')}.slice`] }),
  );
});

test('a run whose client is alive is never stopped by another run, however long it lasts within its deadline', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  expect(fixture.execute(scripts.run).status).toBe(7);
  const id = scripts.run.match(/REZICS_CHECK_RUN=([^\s]+)/)![1]!;
  const directory = join(fixture.directory, 'runs', id);
  const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
  utimesSync(directory, old, old);
  const containers = fixture.state().containers;
  // The command has ended, so its scope is inactive. Its live client may still be copying results back.
  for (const elapsed of [0, 60, 600, 1800]) {
    const now = Math.floor(Date.now() / 1000) + elapsed;
    const renewed = new Date(now * 1000);
    utimesSync(join(directory, '.alive'), renewed, renewed);
    fixture.update({ now });
    expect(fixture.execute(scripts.slot).status).toBe(0);
    expect(existsSync(directory)).toBe(true);
    expect(fixture.state().containers).toEqual(containers);
  }
  expect(fixture.events().filter((event) => event.command === 'systemctl' && event.args[0] === 'stop')).toEqual([]);
});

test('a run directory without a liveness file keeps the older inactive-directory cleanup rule', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  expect(fixture.execute(scripts.run).status).toBe(7);
  const id = scripts.run.match(/REZICS_CHECK_RUN=([^\s]+)/)![1]!;
  const directory = join(fixture.directory, 'runs', id);
  rmSync(join(directory, '.alive'));
  const recentlyAbandoned = new Date(Date.now() - 30 * 60 * 1000);
  utimesSync(directory, recentlyAbandoned, recentlyAbandoned);
  expect(fixture.execute(scripts.slot).status).toBe(0);
  expect(existsSync(directory)).toBe(true);
  expect(fixture.state().containers).toHaveLength(3);
  expect(fixture.events().filter((event) => event.command === 'systemctl' && event.args[0] === 'stop')).toEqual([]);

  const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
  utimesSync(directory, old, old);
  expect(fixture.execute(scripts.slot).status).toBe(0);
  expect(existsSync(directory)).toBe(false);
  expect(fixture.state().containers).toEqual([{ id: 'unrelated', run: 'other-run' }]);
});

test('an empty leftover run slice is removed by the next run that starts on the host', async () => {
  const scripts = await generatedRun();
  const fixture = runFixture();
  fixture.update({ slices: { 'rezics-check-empty.slice': 0, 'rezics-check-busy.slice': 2 } });
  expect(fixture.execute(scripts.slot).status).toBe(0);
  expect(fixture.state().slices).toEqual({ 'rezics-check-busy.slice': 2 });
  expect(fixture.events().filter((event) => event.command === 'systemctl' && event.args[0] === 'stop')).toEqual([
    expect.objectContaining({ args: ['stop', 'rezics-check-empty.slice'] }),
  ]);
});

test("a run that passes its deadline is stopped and the client exits with the deadline exit code, distinct from the command's own failure and from transport failures", async () => {
  const { env, events } = scenario({ a: { available: 8e9, hang: true } });
  const result = await remote(env, workspace(), ['true'], ['--max-ms', '100']);
  expect(result.code).toBe(124);
  expect(result.stderr).toContain('remote-check: deadline reached after 100 ms');
  const run = String(events().find((event) => event.kind === 'run')!.script);
  const slice = run.match(/REZICS_CHECK_SLICE=([^\s]+)/)![1]!;
  const stopAt = events().findIndex((event) => String(event.script).startsWith(`systemctl stop ${slice} `));
  const releaseAt = events().findIndex((event) => event.kind === 'release');
  expect(stopAt).toBeGreaterThanOrEqual(0);
  expect(releaseAt).toBeGreaterThan(stopAt);
  const failure = scenario({ a: { available: 8e9, exit: 7 } });
  expect((await remote(failure.env, workspace(), ['true'])).code).toBe(7);
  const transport = scenario({
    a: { available: 8e9, transportFailures: 1, statusAlwaysFails: true },
  });
  expect((await remote(transport.env, workspace(), ['true'], ['--max-ms', '25'])).code).toBe(75);
});

test('every container a check host run starts is in its run slice', () => {
  const { env, events } = scenario({ a: { available: 4.5e9 } });
  const wrapper = join(checkHost, 'docker');
  const docker = (...args: string[]) =>
    spawnSync(wrapper, args, {
      env: {
        ...env,
        PATH: `${checkHost}:${env.PATH}`,
        REZICS_CHECK_SLICE: 'rezics-check-test_run.slice',
        REZICS_CHECK_RUN: 'test-run',
      },
      encoding: 'utf8',
    });

  for (const args of [
    ['run', '-d', '--name', 'database', 'postgres:18'],
    ['create', '--name', 'database', 'postgres:18'],
    ['container', 'run', '--rm', 'postgres:18', 'run', 'create'],
    ['container', 'create', 'postgres:18'],
  ]) {
    // The fake behind it exits 99, which passes through along with its arguments.
    expect(docker(...args).status).toBe(99);
  }
  for (const args of [
    ['ps', '-aq'],
    ['rm', '-f', 'run'],
    ['port', 'create', '5432/tcp'],
    ['volume', 'create', 'run'],
  ])
    docker(...args);

  const calls = events()
    .filter((event) => event.kind === 'docker')
    .map((event) => event.args as string[]);
  expect(calls).toEqual([
    [
      'run',
      '--cgroup-parent=rezics-check-test_run.slice',
      '--label',
      'rezics.check.run=test-run',
      '-d',
      '--name',
      'database',
      'postgres:18',
    ],
    [
      'create',
      '--cgroup-parent=rezics-check-test_run.slice',
      '--label',
      'rezics.check.run=test-run',
      '--name',
      'database',
      'postgres:18',
    ],
    [
      'container',
      'run',
      '--cgroup-parent=rezics-check-test_run.slice',
      '--label',
      'rezics.check.run=test-run',
      '--rm',
      'postgres:18',
      'run',
      'create',
    ],
    [
      'container',
      'create',
      '--cgroup-parent=rezics-check-test_run.slice',
      '--label',
      'rezics.check.run=test-run',
      'postgres:18',
    ],
    ['ps', '-aq'],
    ['rm', '-f', 'run'],
    ['port', 'create', '5432/tcp'],
    ['volume', 'create', 'run'],
  ]);
});

test('slow upload and slow returns run without a slot while the remote command owns it', async () => {
  const cases = [
    { name: 'upload', config: { slowUploadMs: 130 }, options: [] },
    {
      name: 'returns',
      config: { slowReturnsMs: 130, present: ['.temp/output'] },
      options: ['--returns', '.temp/output'],
    },
  ];
  for (const item of cases) {
    const { env, events } = scenario({ a: { available: 8e9, ...item.config } });
    env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '50';
    const result = await remote(env, workspace(), ['true'], item.options);
    expect(result.code, item.name).toBe(0);

    const seen = events();
    const transfers = seen.filter((event) => event.kind === 'rsync');
    expect(transfers.length, item.name).toBe(item.name === 'upload' ? 1 : 2);
    expect(
      transfers.every((event) => event.slotHeld === false),
      item.name,
    ).toBe(true);
    const runAt = seen.findIndex((event) => event.kind === 'run');
    const releaseAt = seen.findIndex((event) => event.kind === 'release');
    const transferAt = seen.findIndex((event) => event.kind === 'rsync');
    const takeAt = seen.findIndex((event) => event.kind === 'slot' && event.granted === true);
    expect(runAt, item.name).toBeGreaterThanOrEqual(0);
    expect(seen[runAt]!.slotHeld, item.name).toBe(true);
    expect(takeAt, item.name).toBeGreaterThan(transferAt);
    expect(releaseAt, item.name).toBeGreaterThan(runAt);
    if (item.name === 'returns') {
      const returnProbeAt = seen.findIndex((event) => event.kind === 'returns');
      expect(seen[returnProbeAt]!.slotHeld).toBe(false);
      expect(releaseAt).toBeLessThan(returnProbeAt);
    }
    expect(slotMarkers(env, 'a'), item.name).toEqual([]);
  }
});

test('transfer progress from rsync stdout keeps uploads and returns alive beyond the no-progress deadline', async () => {
  const fixture = scenario({
    a: {
      available: 8e9,
      slowUploadMs: 450,
      slowReturnsMs: 450,
      uploadProgressMode: 'fragmented',
      returnsProgressMode: 'fragmented',
      present: ['.temp/output'],
    },
  });
  fixture.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '150';
  const directory = workspace();
  const result = await remote(fixture.env, directory, ['true'], ['--returns', '.temp/output']);

  expect(result.code, result.stderr).toBe(0);
  expect(result.stdout).toContain('70,668,257B  14%    451KB/s    0:15:59');
  expect(result.stderr).toContain('1234 bytes sent');
  expect(result.stderr).not.toContain('retrying transport failure');
  expect(readFileSync(join(directory, '.temp/output'), 'utf8')).toBe('fake returned artifact\n');

  const seen = fixture.events();
  const transfers = seen.filter((event) => event.kind === 'rsync');
  expect(transfers.filter((event) => event.step === 'workspace upload')).toHaveLength(1);
  expect(transfers.filter((event) => event.step === 'returns copy')).toHaveLength(1);
  expect(transfers.every((event) => event.slotHeld === false)).toBe(true);
  expect(seen.filter((event) => event.kind === 'rsync-stopped')).toHaveLength(0);
  expect(seen.filter((event) => event.kind === 'rsync-progress').length).toBeGreaterThan(20);
  expect(seen.filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(seen.filter((event) => event.kind === 'slot' && event.granted === true)).toHaveLength(1);
  expect(slotMarkers(fixture.env, 'a')).toEqual([]);
});

test('repeated, decreasing, malformed and diagnostic-only rsync output cannot extend transfer progress deadlines', async () => {
  for (const [mode, lastBytes] of [
    ['repeated', '1024'],
    ['decreasing', '1024'],
    ['malformed', 'none'],
    ['diagnostic-only', 'none'],
  ] as const) {
    const fixture = scenario({
      a: { available: 8e9, slowUploadMs: 240, uploadProgressMode: mode },
    });
    fixture.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '50';
    fixture.env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
    const result = await remote(fixture.env, workspace(), ['true']);

    expect(result.code, mode).toBe(75);
    expect(result.stderr, mode).toContain('no-progress watchdog stopped and reaped the original local rsync child');
    expect(result.stderr, mode).toContain(`last observed byte count: ${lastBytes}`);
    const seen = fixture.events();
    const transfers = seen.filter((event) => event.kind === 'rsync');
    const stopped = seen.filter((event) => event.kind === 'rsync-stopped');
    expect(transfers).toHaveLength(3);
    expect(stopped).toHaveLength(3);
    expect(stopped.map((event) => event.pid)).toEqual(transfers.map((event) => event.pid));
    expect(transfers.every((event) => event.slotHeld === false)).toBe(true);
    expect(seen.filter((event) => event.kind === 'run')).toHaveLength(0);
    expect(seen.filter((event) => event.kind === 'slot' && event.granted === true)).toHaveLength(0);
    expect(slotMarkers(fixture.env, 'a')).toEqual([]);
  }
});

test('transfer progress that stalls after real progress reports its byte count and reaps the original rsync', async () => {
  const upload = scenario({ a: { available: 8e9, uploadProgressMode: 'progress-then-stall' } });
  upload.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '50';
  upload.env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const uploadResult = await remote(upload.env, workspace(), ['true']);
  expect(uploadResult.code).toBe(75);
  expect(uploadResult.stderr).toContain('last observed byte count: 1024');
  expect(
    upload
      .events()
      .filter((event) => event.kind === 'rsync-stopped')
      .map((event) => event.pid),
  ).toEqual(
    upload
      .events()
      .filter((event) => event.kind === 'rsync')
      .map((event) => event.pid),
  );
  expect(upload.events().filter((event) => event.kind === 'run')).toHaveLength(0);
  expect(slotMarkers(upload.env, 'a')).toEqual([]);

  const returns = scenario({
    a: { available: 8e9, present: ['.temp/output'], returnsProgressMode: 'progress-then-stall' },
  });
  returns.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '50';
  const returnsResult = await remote(returns.env, workspace(), ['true'], ['--returns', '.temp/output']);
  expect(returnsResult.code).toBe(75);
  expect(returnsResult.stderr).toContain('last observed byte count: 1024');
  const seen = returns.events();
  const returnTransfer = seen.find((event) => event.kind === 'rsync' && event.step === 'returns copy')!;
  const returnStop = seen.find((event) => event.kind === 'rsync-stopped' && event.step === 'returns copy')!;
  const returnTransfers = seen.filter((event) => event.kind === 'rsync' && event.step === 'returns copy');
  const stoppedTransfers = seen.filter((event) => event.kind === 'rsync-stopped' && event.step === 'returns copy');
  expect(returnStop.pid).toBe(returnTransfer.pid);
  expect(stoppedTransfers.map((event) => event.pid)).toEqual(returnTransfers.map((event) => event.pid));
  expect(returnTransfers).toHaveLength(2);
  expect(stoppedTransfers).toHaveLength(2);
  expect(seen.filter((event) => event.kind === 'run')).toHaveLength(1);
  const releaseAt = seen.findIndex((event) => event.kind === 'release');
  const returnsAt = seen.findIndex((event) => event.kind === 'returns');
  expect(releaseAt).toBeGreaterThan(seen.findIndex((event) => event.kind === 'run'));
  expect(releaseAt).toBeLessThan(returnsAt);
  expect(seen.find((event) => event.kind === 'cleanup')?.slotHeld).toBe(false);
  expect(slotMarkers(returns.env, 'a')).toEqual([]);
});

test('transfer progress cancellation racing active output and the deadline reaps only that child', async () => {
  for (const phase of ['upload', 'returns'] as const) {
    const fixture = scenario({
      a: {
        available: 8e9,
        present: ['.temp/output'],
        ...(phase === 'upload'
          ? { uploadProgressMode: 'progress-then-stall' as const }
          : { returnsProgressMode: 'progress-then-stall' as const }),
      },
    });
    fixture.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '2000';
    const cancellation = { file: join(fixture.env.FAKE_DIR!, `cancel-${phase}.json`), id: `cancel-${phase}` };
    fixture.env.REMOTE_CHECK_CANCELLATION_FILE = cancellation.file;
    fixture.env.REMOTE_CHECK_CANCELLATION_ID = cancellation.id;
    const run = startRemote(
      fixture.env,
      workspace(),
      ['true'],
      phase === 'returns' ? ['--returns', '.temp/output'] : [],
    );
    await waitFor(() =>
      fixture
        .events()
        .some(
          (event) =>
            event.kind === 'rsync-progress' &&
            event.step === (phase === 'upload' ? 'workspace upload' : 'returns copy'),
        ),
    );
    await Bun.sleep(40);
    requestExecutionCancellation(cancellation);
    expect(await run.child.exited, await run.stderr).toBe(143);
    await run.stdout;

    const seen = fixture.events();
    const transfer = seen.find(
      (event) => event.kind === 'rsync' && event.step === (phase === 'upload' ? 'workspace upload' : 'returns copy'),
    )!;
    const stopped = seen.find(
      (event) =>
        event.kind === 'rsync-stopped' && event.step === (phase === 'upload' ? 'workspace upload' : 'returns copy'),
    )!;
    expect(stopped.pid, phase).toBe(transfer.pid);
    expect(seen.filter((event) => event.kind === 'rsync' && event.step === transfer.step)).toHaveLength(1);
    expect(seen.filter((event) => event.kind === 'rsync-stopped' && event.step === transfer.step)).toHaveLength(1);
    expect(slotMarkers(fixture.env, 'a')).toEqual([]);
    if (phase === 'upload') {
      expect(seen.filter((event) => event.kind === 'run')).toHaveLength(0);
      expect(seen.filter((event) => event.kind === 'slot' && event.granted === true)).toHaveLength(0);
    } else {
      expect(seen.filter((event) => event.kind === 'run')).toHaveLength(1);
      const releaseAt = seen.findIndex((event) => event.kind === 'release');
      const returnsAt = seen.findIndex((event) => event.kind === 'returns');
      expect(releaseAt).toBeGreaterThan(seen.findIndex((event) => event.kind === 'run'));
      expect(releaseAt).toBeLessThan(returnsAt);
      expect(seen.find((event) => event.kind === 'cleanup')?.slotHeld).toBe(false);
    }
  }
});

test('success, command failure, reconnect and abort release the remote slot in terminal order', async () => {
  for (const [label, config, expectedCode] of [
    ['success', { available: 8e9, present: ['.temp/output'] }, 0],
    ['command failure', { available: 8e9, exit: 7, present: ['.temp/output'] }, 7],
    ['connection resumes', { available: 8e9, transportFailures: 1, statusCompleteAfter: 2 }, 0],
  ] as const) {
    const { env, events } = scenario({ a: config });
    const result = await remote(env, workspace(), ['true'], ['--returns', '.temp/output']);
    expect(result.code, label).toBe(expectedCode);

    const seen = events();
    const runAt = seen.findIndex((event) => event.kind === 'run');
    const releaseAt = seen.findIndex((event) => event.kind === 'release');
    expect(seen[runAt]!.slotHeld, label).toBe(true);
    expect(releaseAt, label).toBeGreaterThan(runAt);
    expect(seen[releaseAt]!.slotHeld, label).toBe(false);
    const returnAt = seen.findIndex((event) => event.kind === 'returns');
    expect(returnAt, label).toBeGreaterThan(releaseAt);
    expect(seen[returnAt]!.slotHeld, label).toBe(false);
    expect(seen.find((event) => event.kind === 'cleanup')!.slotHeld, label).toBe(false);
    expect(slotMarkers(env, 'a'), label).toEqual([]);
  }

  const aborted = scenario({ a: { available: 8e9, hang: true, silentHang: true } });
  const run = startRemote(aborted.env, workspace(), ['true'], ['--returns', '.temp/output']);
  try {
    await waitFor(() => aborted.events().some((event) => event.kind === 'run'));
    expect(slotMarkers(aborted.env, 'a')).toHaveLength(1);
    run.child.kill('SIGTERM');
    expect(await run.child.exited).toBe(143);
    await Promise.all([run.stdout, run.stderr]);
    const seen = aborted.events();
    const runAt = seen.findIndex((event) => event.kind === 'run');
    const releaseAt = seen.findIndex((event) => event.kind === 'release');
    expect(seen[runAt]!.slotHeld).toBe(true);
    expect(releaseAt).toBeGreaterThan(runAt);
    expect(seen[releaseAt]!.slotHeld).toBe(false);
    expect(seen.some((event) => event.kind === 'returns')).toBe(false);
    expect(slotMarkers(aborted.env, 'a')).toEqual([]);
  } finally {
    if (run.child.exitCode === null) run.child.kill('SIGTERM');
  }
});

test('stalled upload and return transfers fail as transport, reap rsync and leave no execution slot', async () => {
  const upload = scenario({ a: { available: 8e9, stallUpload: true } });
  upload.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '250';
  upload.env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const uploadResult = await remote(upload.env, workspace(), ['true']);
  expect(uploadResult.code).toBe(75);
  expect(uploadResult.stderr).toContain('connection to a failed during workspace upload');
  expect(upload.events().filter((event) => event.kind === 'rsync')).toHaveLength(3);
  expect(upload.events().filter((event) => event.kind === 'rsync-stopped')).toHaveLength(3);
  expect(
    upload
      .events()
      .filter((event) => event.kind === 'rsync')
      .every((event) => event.slotHeld === false),
  ).toBe(true);
  expect(
    upload
      .events()
      .filter((event) => event.kind === 'rsync')
      .every((event) =>
        upload
          .events()
          .filter((probe) => probe.kind === 'control-probe')
          .some((probe) => String(event.rsh).includes(String(probe.controlPath))),
      ),
  ).toBe(true);
  expect(upload.events().some((event) => event.kind === 'run')).toBe(false);
  expect(slotMarkers(upload.env, 'a')).toEqual([]);

  const returns = scenario({ a: { available: 8e9, present: ['.temp/output'], stallReturnsCopy: true } });
  returns.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '250';
  const returnsResult = await remote(returns.env, workspace(), ['true'], ['--returns', '.temp/output']);
  expect(returnsResult.code).toBe(75);
  expect(returnsResult.stderr).toContain('connection to a failed during returns copy');
  const returnedEvents = returns.events();
  expect(returnedEvents.filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(returnedEvents.filter((event) => event.kind === 'rsync')).toHaveLength(3);
  expect(returnedEvents.filter((event) => event.kind === 'rsync-stopped')).toHaveLength(2);
  expect(returnedEvents.filter((event) => event.kind === 'rsync' && event.step === 'returns copy')).toHaveLength(2);
  const releaseAt = returnedEvents.findIndex((event) => event.kind === 'release');
  const returnAt = returnedEvents.findIndex((event) => event.kind === 'returns');
  expect(releaseAt).toBeGreaterThan(returnedEvents.findIndex((event) => event.kind === 'run'));
  expect(releaseAt).toBeLessThan(returnAt);
  expect(returnedEvents.find((event) => event.kind === 'rsync' && event.step === 'returns copy')!.slotHeld).toBe(false);
  expect(
    String(returnedEvents.find((event) => event.kind === 'rsync' && event.step === 'returns copy')!.rsh),
  ).toContain(String(returnedEvents.find((event) => event.kind === 'control-probe')!.controlPath));
  expect(returnedEvents.filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(slotMarkers(returns.env, 'a')).toEqual([]);

  const returnsProbe = scenario({ a: { available: 8e9, present: ['.temp/output'], stallReturnsProbe: true } });
  returnsProbe.env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '250';
  const probeResult = await remote(returnsProbe.env, workspace(), ['true'], ['--returns', '.temp/output']);
  expect(probeResult.code).toBe(75);
  expect(probeResult.stderr).toContain('connection to a failed during returns probe');
  expect(returnsProbe.events().filter((event) => event.kind === 'returns-probe-stopped')).toHaveLength(1);
  expect(returnsProbe.events().filter((event) => event.kind === 'rsync')).toHaveLength(1);
  expect(slotMarkers(returnsProbe.env, 'a')).toEqual([]);
});

test('slot take is stopped and reaped when its control session makes no progress', async () => {
  const { env, events } = scenario({ a: { available: 8e9, stallSlotTakes: 3 } });
  env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '250';
  env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const result = await remote(env, workspace(), ['true']);
  expect(result.code, result.stderr).toBe(75);
  expect(result.stderr).toContain('connection to a failed during slot take');
  expect(result.stderr).toContain('\"kind\":\"progress-timeout\"');
  expect(result.stderr).toContain('\"exitCode\":143');
  expect(result.stderr).toContain('\"timeoutMs\":250');
  expect(events().filter((event) => event.kind === 'slot-take-stalled')).toHaveLength(3);
  expect(events().filter((event) => event.kind === 'slot-take-stopped')).toHaveLength(3);
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(0);
  expect(slotMarkers(env, 'a')).toEqual([]);
});

test('a silent live remote command remains governed by its command deadline, not transfer progress limits', async () => {
  const { env, events } = scenario({ a: { available: 8e9, hang: true, silentHang: true } });
  env.REMOTE_CHECK_TRANSFER_TIMEOUT_MS = '250';
  const result = await remote(env, workspace(), ['true'], ['--max-ms', '250']);
  expect(result.code).toBe(124);
  expect(result.stderr).toContain('deadline reached after 250 ms');
  expect(result.stderr).not.toContain('connection to a failed during');
  const seen = events();
  const runAt = seen.findIndex((event) => event.kind === 'run');
  const stopAt = seen.findIndex((event) => event.kind === 'stop');
  const releaseAt = seen.findIndex((event) => event.kind === 'release');
  expect(runAt).toBeGreaterThanOrEqual(0);
  expect(stopAt).toBeGreaterThan(runAt);
  expect(releaseAt).toBeGreaterThan(stopAt);
  expect(seen[stopAt]!.slotHeld).toBe(true);
  expect(seen[releaseAt]!.slotHeld).toBe(false);
  expect(slotMarkers(env, 'a')).toEqual([]);
});

test('a stalled heartbeat is reaped before result collection and never accumulates SSH children', async () => {
  const fixture = scenario({ a: { available: 8e9, hang: true, silentHang: true, stallHeartbeats: true } });
  const directory = workspace();
  const child = Bun.spawn(
    [
      process.execPath,
      '--eval',
      `
    import { remoteCheck, readHosts } from ${JSON.stringify(remoteCheck)};
    process.exitCode = await remoteCheck({ hosts: readHosts(process.env.KERNEL_CHECK_REMOTE),
      workspace: ${JSON.stringify(directory)}, command: ['true'], maxMs: 250, livenessIntervalMs: 10,
    }, new AbortController().signal);
  `,
    ],
    { env: fixture.env, stdout: 'pipe', stderr: 'pipe' },
  );
  try {
    const [code, , stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(code, stderr).toBe(124);
    const seen = fixture.events();
    expect(seen.filter((event) => event.kind === 'heartbeat-start')).toHaveLength(1);
    expect(seen.filter((event) => event.kind === 'heartbeat-stop')).toHaveLength(1);
    expect(seen.findIndex((event) => event.kind === 'heartbeat-stop')).toBeLessThan(
      seen.findIndex((event) => event.kind === 'release'),
    );
    expect(slotMarkers(fixture.env, 'a')).toEqual([]);
  } finally {
    await stopSpawned(child);
  }
});

test('a stalled control probe retries on the same master before upload and command startup', async () => {
  const { env, events } = scenario({ a: { available: 8e9, stalledControlProbes: 1 } });
  env.REMOTE_CHECK_CONTROL_PROBE_TIMEOUT_MS = '2000';
  const result = await remote(env, workspace(), ['true']);
  expect(result.code).toBe(0);

  const seen = events();
  const probes = seen.filter((event) => event.kind === 'control-probe');
  expect(probes).toHaveLength(2);
  const controlPath = (event: Event): string | undefined =>
    (event.controlPath as string | undefined) ??
    (event.options as string[] | undefined)?.find((option) => option.startsWith('ControlPath='));
  const firstPath = controlPath(probes[0]!);
  const secondPath = controlPath(probes[1]!);
  expect(firstPath).toBeDefined();
  expect(secondPath).toBe(firstPath);
  // A stalled probe is a busy-or-slow master, not a dead one: closing it would cut every run multiplexed through it.
  expect(seen.some((event) => event.kind === 'control-close')).toBe(false);
  const secondAt = seen.indexOf(probes[1]!);
  const uploadAt = seen.findIndex((event) => event.kind === 'rsync');
  const runAt = seen.findIndex((event) => event.kind === 'run');
  expect(secondAt).toBeLessThan(uploadAt);
  expect(uploadAt).toBeLessThan(runAt);
  for (const event of seen.filter((entry) => ['base', 'slot', 'run'].includes(entry.kind))) {
    expect(controlPath(event)).toBe(secondPath);
  }
  expect(slotMarkers(env, 'a')).toEqual([]);
});

test('a failed replacement control probe is a host-scoped transport failure before slot admission', async () => {
  const { env, events } = scenario({ a: { available: 8e9, failedControlProbes: 2 } });
  const result = await remote(env, workspace(), ['true']);
  expect(result.code).toBe(75);
  expect(result.stderr).toContain('connection to a failed during control probe');
  const seen = events();
  expect(seen.filter((event) => event.kind === 'control-probe')).toHaveLength(2);
  expect(seen.filter((event) => event.kind === 'control-close')).toHaveLength(0);
  expect(seen.filter((event) => event.kind === 'rsync')).toHaveLength(0);
  expect(seen.filter((event) => event.kind === 'slot' && event.granted)).toHaveLength(0);
  expect(seen.filter((event) => event.kind === 'run')).toHaveLength(0);
  expect(slotMarkers(env, 'a')).toEqual([]);
});

test('an admission wait re-reads slot capacity and stays on its uploaded host until that host is removed', async () => {
  const raised = scenario({ a: { available: 8e9, slots: 2, ordinaryBusySlots: [0] } });
  raised.env.REMOTE_CHECK_WAIT_REPEAT_MS = '5';
  const raisedRun = startRemote(raised.env, workspace(), ['true']);
  try {
    await waitFor(
      () => raised.events().filter((event) => event.kind === 'probe' && event.address === 'ops@a.test').length >= 2,
    );
    const additionalSlot = join(raised.env.FAKE_DIR!, `${hostKey('a')}.slot.1`);
    mkdirSync(additionalSlot);
    writeFileSync(additionalSlot + '.memory', String(2.5 * 2 ** 30));
    rewriteHosts(raised.env, [{ name: 'a', slots: 3 }]);
    rewriteHostConfig(raised.env, 'a', { slots: 3 });
    await waitFor(
      () => raised.events().filter((event) => event.kind === 'probe' && event.address === 'ops@a.test').length >= 4,
    );
    await Bun.sleep(20);
    rmSync(additionalSlot, { recursive: true, force: true });
    rmSync(additionalSlot + '.memory', { force: true });
    const [code, stderr] = await Promise.all([raisedRun.child.exited, raisedRun.stderr]);
    await raisedRun.stdout;
    expect(code, stderr).toBe(0);
    expect(stderr).toContain('configured a 3 slots');
    expect(raised.events().filter((event) => event.kind === 'rsync')).toHaveLength(1);
    expect(raised.events().find((event) => event.kind === 'run')!.address).toBe('ops@a.test');
    expect(slotMarkers(raised.env, 'a')).toEqual([`${hostKey('a')}.slot.0`]);
  } finally {
    if (raisedRun.child.exitCode === null) raisedRun.child.kill('SIGTERM');
  }

  const moved = scenario({ a: { available: 8e9, slots: 2, ordinaryBusySlots: [0] } });
  const movedRun = startRemote(moved.env, workspace(), ['true']);
  try {
    await waitFor(() => moved.events().some((event) => event.kind === 'rsync'));
    await waitFor(
      () => moved.events().filter((event) => event.kind === 'probe' && event.address === 'ops@a.test').length >= 2,
    );
    rewriteHostConfig(moved.env, 'b', { slots: 2 });
    rewriteHosts(moved.env, [{ name: 'b', slots: 2 }]);
    const [code, stderr] = await Promise.all([movedRun.child.exited, movedRun.stderr]);
    await movedRun.stdout;
    expect(code, stderr).toBe(0);
    const seen = moved.events();
    const uploads = seen.filter((event) => event.kind === 'rsync');
    expect(uploads.map((event) => String(event.destination).slice(0, String(event.destination).indexOf(':')))).toEqual([
      'ops@a.test',
      'ops@b.test',
    ]);
    const run = seen.find((event) => event.kind === 'run')!;
    expect(run.address).toBe('ops@b.test');
    expect(seen.some((event) => event.kind === 'slot' && event.address === 'ops@a.test')).toBe(false);
    expect(slotMarkers(moved.env, 'a')).toEqual([`${hostKey('a')}.slot.0`]);
    expect(slotMarkers(moved.env, 'b')).toEqual([]);
  } finally {
    if (movedRun.child.exitCode === null) movedRun.child.kill('SIGTERM');
  }
});

test('a malformed host-file rewrite keeps the last valid host list through the admission wait', async () => {
  const { env, events } = scenario({ a: { available: 8e9, ordinaryBusySlots: [0] } });
  env.REMOTE_CHECK_WAIT_REPEAT_MS = '5';
  const run = startRemote(env, workspace(), ['true']);
  try {
    await waitFor(() => events().some((event) => event.kind === 'rsync'));
    await waitFor(
      () => events().filter((event) => event.kind === 'probe' && event.address === 'ops@a.test').length >= 2,
    );
    writeFileSync(env.KERNEL_CHECK_REMOTE!, '{ "hosts": [');
    await waitFor(
      () => events().filter((event) => event.kind === 'probe' && event.address === 'ops@a.test').length >= 4,
    );
    const busySlot = join(env.FAKE_DIR!, `${hostKey('a')}.slot.0`);
    rmSync(busySlot, { recursive: true, force: true });
    rmSync(busySlot + '.memory', { force: true });
    const [code, stderr] = await Promise.all([run.child.exited, run.stderr]);
    await run.stdout;
    expect(code, stderr).toBe(0);
    expect(stderr.match(/could not reload hosts file .* retaining last valid list/g)).toHaveLength(1);
    expect(events().find((event) => event.kind === 'run')!.address).toBe('ops@a.test');
    expect(events().filter((event) => event.kind === 'rsync')).toHaveLength(1);
    expect(slotMarkers(env, 'a')).toEqual([]);
  } finally {
    if (run.child.exitCode === null) run.child.kill('SIGTERM');
  }
});

test('a remote run copies the declared output paths back after it ends, also when it fails', async () => {
  const failed = scenario({ a: { available: 8e9, exit: 7, present: ['.temp/screenshots'] } });
  const failedWorkspace = workspace();
  const failure = await remote(
    failed.env,
    failedWorkspace,
    ['bun', 'test'],
    ['--returns', '.temp/screenshots', '--returns', '.temp/missing'],
  );

  expect(failure.code).toBe(7);
  expect(failure.stderr.split('\n').filter((line) => line.includes(', skipping'))).toEqual([
    'remote-check: .temp/missing is not on a, skipping',
  ]);
  const failedEvents = failed.events();
  const syncs = failedEvents.filter((event) => event.kind === 'rsync');
  expect(syncs).toHaveLength(2);
  expect(String(syncs[0]!.destination)).toStartWith('ops@a.test:/srv/rezics-check/runs/');
  expect(String(syncs[1]!.destination)).toBe(`${failedWorkspace}/`);
  expect(syncs[1]!.files).toEqual(['.temp/screenshots']);
  const kinds = failedEvents.map((event) => event.kind);
  const runAt = kinds.indexOf('run');
  const releaseAt = kinds.indexOf('release');
  const returnsAt = kinds.indexOf('returns');
  expect(runAt).toBeGreaterThanOrEqual(0);
  expect(failedEvents[runAt]!.slotHeld).toBe(true);
  expect(failedEvents[releaseAt]!.slotHeld).toBe(false);
  expect(releaseAt).toBeGreaterThan(runAt);
  expect(returnsAt).toBeGreaterThan(releaseAt);
  expect(failedEvents[returnsAt]!.slotHeld).toBe(false);
  expect(kinds.lastIndexOf('rsync')).toBeGreaterThan(kinds.indexOf('returns'));
  expect(kinds.indexOf('cleanup')).toBeGreaterThan(kinds.lastIndexOf('rsync'));

  const succeeded = scenario({
    a: { available: 8e9, present: ['.temp/screenshots', 'apps/web/src/kernel/recorded'] },
  });
  const success = await remote(
    succeeded.env,
    workspace(),
    ['true'],
    ['--returns', '.temp/screenshots', '--returns', 'apps/web/src/kernel/recorded'],
  );
  expect(success.code).toBe(0);
  expect(success.stderr).not.toContain('skipping');
  const copied = succeeded.events().filter((event) => event.kind === 'rsync');
  expect(copied).toHaveLength(2);
  expect(copied[1]!.files).toEqual(['.temp/screenshots', 'apps/web/src/kernel/recorded']);
});

test('copying outputs back accepts vanished files and reports their count', async () => {
  const { env, events } = scenario({
    a: {
      available: 8e9,
      present: ['.temp/screenshots'],
      rsyncBackExit: 24,
      vanishedFiles: ['.temp/screenshots/old.png'],
    },
  });
  const result = await remote(env, workspace(), ['true'], ['--returns', '.temp/screenshots']);

  expect(result.code).toBe(0);
  expect(result.stderr).toContain('remote-check: rsync from a: 1 files vanished during transfer');
  expect(events().filter((event) => event.kind === 'rsync')).toHaveLength(2);
});

test('the returns probe runs under bash with nothing on stderr and lists present and absent outputs', () => {
  const temporaryDirectory = join(root, '.temp');
  mkdirSync(temporaryDirectory, { recursive: true });
  const directory = mkdtempSync(join(temporaryDirectory, 'returns-probe-'));
  try {
    writeFileSync(join(directory, 'present.txt'), 'present');
    const result = spawnSync('bash', ['-c', returnsProbe(directory, ['present.txt', 'absent.txt'])], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe('PRESENT present.txt\nABSENT absent.txt\n');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the returns probe rejects symlinked or oversized bounded output trees before rsync', () => {
  const temporaryDirectory = join(root, '.temp');
  mkdirSync(temporaryDirectory, { recursive: true });
  const directory = mkdtempSync(join(temporaryDirectory, 'bounded-returns-probe-'));
  const physicalRunId = randomUUID();
  const path = `.temp/goal/checks/artifact-returns/${physicalRunId}`;
  const stage = join(directory, path);
  mkdirSync(join(stage, 'files'), { recursive: true });
  writeFileSync(join(stage, 'manifest.json'), '{"version":1}\n');
  const file = join(stage, 'files/000.bin');
  writeFileSync(file, 'fixture');
  try {
    const present = spawnSync('bash', ['-c', returnsProbe(directory, [path])], { encoding: 'utf8' });
    expect(present.status).toBe(0);
    expect(present.stderr).toBe('');
    expect(present.stdout).toBe(`PRESENT ${path}\n`);

    rmSync(file);
    const outside = join(directory, 'outside.bin');
    writeFileSync(outside, 'outside');
    symlinkSync(outside, file);
    const symlinked = spawnSync('bash', ['-c', returnsProbe(directory, [path])], { encoding: 'utf8' });
    expect(symlinked.stdout).toContain(`UNSAFE ${path}\n`);
    rmSync(file);
    writeFileSync(file, 'fixture');
    truncateSync(file, CHECK_ARTIFACTS_MAX_BYTES + 1);
    const oversized = spawnSync('bash', ['-c', returnsProbe(directory, [path])], { encoding: 'utf8' });
    expect(oversized.status).toBe(0);
    expect(oversized.stdout).toContain(`OVERSIZE ${path} `);
    expect(oversized.stdout).toContain('OVERSIZE_RETURN_SET');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('return inventory hashes empty directory leaves as directory NUL so the transferred tree compares', () => {
  const temporaryDirectory = join(root, '.temp');
  mkdirSync(temporaryDirectory, { recursive: true });
  const directory = mkdtempSync(join(temporaryDirectory, 'empty-return-'));
  mkdirSync(join(directory, 'schema-empty'));
  try {
    const inventory = spawnSync('bash', ['-c', returnsProbe(directory, ['schema-empty'], true)], {
      encoding: 'utf8',
      cwd: directory,
    });
    expect(inventory.status).toBe(0);
    expect(inventory.stderr).toBe('');
    expect(inventory.stdout).toContain('PRESENT schema-empty');
    const encoded = inventory.stdout
      .trimEnd()
      .split('\n')
      .find((line) => line.startsWith('MANIFEST '))!;
    expect(JSON.parse(Buffer.from(encoded.slice('MANIFEST '.length), 'base64').toString())).toEqual([
      { path: 'schema-empty', size: 0, sha256: EMPTY_DIRECTORY_DIGEST, kind: 'directory' },
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('bounded return inventory retains output, status and receipts at the unchanged aggregate limits', () => {
  const temporaryDirectory = join(root, '.temp');
  mkdirSync(temporaryDirectory, { recursive: true });
  const directory = mkdtempSync(join(temporaryDirectory, 'return-inventory-'));
  const path = "output's $(touch injected)";
  const stage = join(directory, path);
  mkdirSync(stage);
  writeFileSync(join(stage, 'output.log'), 'genuine command output\n');
  writeFileSync(join(stage, 'exit-status'), '7\n');
  writeFileSync(join(stage, 'receipt.json'), '{"exitCode":7}\n');
  try {
    const inventory = spawnSync('bash', ['-c', returnsProbe(directory, [path], true)], {
      encoding: 'utf8',
      cwd: directory,
    });
    expect(inventory.status).toBe(0);
    expect(inventory.stderr).toBe('');
    expect(
      inventory.stdout
        .trimEnd()
        .split('\n')
        .filter((line) => !line.startsWith('MANIFEST ') && !/^ZSTD [01]$/.test(line))
        .sort(),
    ).toEqual(['exit-status', 'output.log', 'receipt.json'].map((file) => `PRESENT ${path}/${file}`).sort());
    const encoded = inventory.stdout
      .trimEnd()
      .split('\n')
      .find((line) => line.startsWith('MANIFEST '))!;
    const entries = JSON.parse(Buffer.from(encoded.slice('MANIFEST '.length), 'base64').toString());
    expect(entries.map((entry: { path: string }) => entry.path)).toEqual(
      ['exit-status', 'output.log', 'receipt.json'].map((file) => `${path}/${file}`),
    );
    expect(
      entries.every(
        (entry: { sha256: string; kind: string }) => /^[a-f0-9]{64}$/.test(entry.sha256) && entry.kind === 'file',
      ),
    ).toBe(true);
    expect(existsSync(join(directory, 'injected'))).toBe(false);

    for (let index = 3; index < CHECK_ARTIFACTS_MAX_FILES; index++) {
      writeFileSync(join(stage, `file-${index}`), '');
    }
    // Include all metadata in the existing file/byte limits, including overlapping declarations only once.
    const atLimit = spawnSync('bash', ['-c', returnsProbe(directory, [path, `${path}/exit-status`], true)], {
      encoding: 'utf8',
    });
    expect(atLimit.status).toBe(0);
    expect(atLimit.stderr).toBe('');
    expect(
      new Set(
        atLimit.stdout
          .trimEnd()
          .split('\n')
          .filter((line) => !line.startsWith('MANIFEST ') && !/^ZSTD [01]$/.test(line)),
      ).size,
    ).toBe(CHECK_ARTIFACTS_MAX_FILES);
    expect(atLimit.stdout).not.toContain('OVERSIZE');

    const overflow = join(stage, 'one-too-many');
    writeFileSync(overflow, '');
    const tooMany = spawnSync('bash', ['-c', returnsProbe(directory, [path], true)], { encoding: 'utf8' });
    expect(tooMany.status).toBe(0);
    expect(tooMany.stderr).toBe('');
    expect(tooMany.stdout).toContain(`OVERSIZE ${path} ${CHECK_ARTIFACTS_MAX_FILES + 1} `);
    expect(tooMany.stdout).toContain('OVERSIZE_RETURN_SET');
    expect(tooMany.stdout).not.toContain('PRESENT ');
    rmSync(overflow);

    const bytes = CHECK_ARTIFACTS_MAX_BYTES - statSync(join(stage, 'exit-status')).size;
    truncateSync(join(stage, 'output.log'), bytes);
    truncateSync(join(stage, 'receipt.json'), 0);
    const atByteLimit = spawnSync('bash', ['-c', returnsProbe(directory, [path], true)], { encoding: 'utf8' });
    expect(atByteLimit.status).toBe(0);
    expect(atByteLimit.stdout).not.toContain('OVERSIZE');
    truncateSync(join(stage, 'receipt.json'), 1);
    const tooLarge = spawnSync('bash', ['-c', returnsProbe(directory, [path], true)], { encoding: 'utf8' });
    expect(tooLarge.status).toBe(0);
    expect(tooLarge.stdout).toContain('OVERSIZE_RETURN_SET');
    expect(tooLarge.stdout).not.toContain('PRESENT ');

    symlinkSync(stage, join(directory, 'linked'));
    const parentLink = spawnSync('bash', ['-c', returnsProbe(directory, ['linked/exit-status'], true)], {
      encoding: 'utf8',
    });
    expect(parentLink.status).toBe(0);
    expect(parentLink.stdout).toBe('UNSAFE linked/exit-status\n');
    expect(() => returnsProbe(directory, ['../outside'], true)).toThrow('return path must stay inside');
    expect(() => returnsProbe(directory, ['bad\npath'], true)).toThrow('return path must stay inside');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the docker wrapper calls the docker behind it, not a shim that called the wrapper', () => {
  const { env, events } = scenario({ a: { available: 4.5e9 } });
  const shims = join(root, 'shims');
  mkdirSync(shims, { recursive: true });
  const shim = join(shims, 'docker');
  writeFileSync(shim, `#!/bin/sh\necho shim >> "$FAKE_DIR/shim.log"\nexec ${join(checkHost, 'docker')} "$@"\n`);
  chmodSync(shim, 0o755);
  const result = spawnSync(shim, ['run', 'image'], {
    env: { ...env, PATH: `${shims}:${checkHost}:${env.PATH}` },
    encoding: 'utf8',
    timeout: 20_000,
  });
  expect(result.status).toBe(99);
  expect(readFileSync(join(env.FAKE_DIR!, 'shim.log'), 'utf8')).toBe('shim\n');
  expect(events().filter((event) => event.kind === 'docker')).toEqual([
    { kind: 'docker', args: ['run', '--cgroup-parent=rezics-check.slice', 'image'] },
  ]);
});

test('a remote run puts the docker wrapper first on the path', async () => {
  const { env, events } = scenario({ a: { available: 4.5e9 } });
  await remote(env, workspace());
  const script = events().find((event) => event.kind === 'run')!.script as string;
  const path = script.match(/export PATH=(\S+)/)![1];
  expect(path).toMatch(/^\/srv\/rezics-check\/runs\/[a-z0-9-]+\/\.temp\/check-host:/);
  expect(script).toContain(readFileSync(join(checkHost, 'docker'), 'utf8'));
});

test('missing or unreadable remote configuration never starts a local kernel check', async () => {
  const { env, events } = scenario({ a: { available: 4.5e9 } });
  const local = { ...env };
  delete local.KERNEL_CHECK_REMOTE;
  const isolated = workspace();
  const child = Bun.spawn(
    [
      process.execPath,
      '--eval',
      `
    const { placeKernelCheck } = await import(${JSON.stringify(join(kernel, 'scripts/check.ts'))});
    process.exit(await placeKernelCheck({ files: ${JSON.stringify(kernelFiles)} }, process.env,
      { root: ${JSON.stringify(isolated)}, cwd: ${JSON.stringify(isolated)}, moduleDirectory: ${JSON.stringify(isolated)} }) ?? 2);
  `,
    ],
    { env: local, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
  );
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  const result = { code, stderr };
  if (onCheckHost(kernel)) {
    expect(result.stderr).toContain('stack-run: kernel check already on an approved remote-check run');
  } else {
    expect(result.stderr).toContain('no check host is configured');
  }
  expect(result.code).not.toBe(0);
  const seen = events();
  expect(seen.some((event) => event.kind === 'docker')).toBe(false);
  expect(seen).toEqual([]);

  // An unreadable hosts file does not fall back and does not hand off. Already on an approved
  // check-host run, placement returns before the hosts file is read and the in-process check may
  // start Docker, matching KERNEL_CHECK_ON_REMOTE below.
  const missing = scenario({ a: { available: 4.5e9 } });
  const unavailable = await kernelCheck({ ...missing.env, KERNEL_CHECK_REMOTE: join(root, 'no-such-hosts.json') });
  expect(unavailable.code).not.toBe(0);
  if (onCheckHost(kernel)) {
    expect(unavailable.stderr).toContain('stack-run: kernel check already on an approved remote-check run');
  } else {
    expect(missing.events().some((event) => event.kind === 'docker')).toBe(false);
    expect(missing.events().filter((event) => event.kind !== 'docker')).toEqual([]);
  }

  // The flag does not itself force local placement; actual check-host location still takes precedence.
  const onRemote = scenario({ a: { available: 4.5e9 } });
  const placed = await kernelCheck({ ...onRemote.env, KERNEL_CHECK_ON_REMOTE: '1' });
  if (onCheckHost(kernel)) {
    expect(placed.code).not.toBe(0);
    expect(placed.stderr).toContain('stack-run: kernel check already on an approved remote-check run');
    expect(onRemote.events().some((event) => event.kind === 'docker')).toBe(true);
    expect(onRemote.events().some((event) => event.kind === 'run')).toBe(false);
    return;
  }
  expect(placed.code, placed.stderr).toBe(0);
  expect(placed.stderr).toContain('stack-run: kernel check on a');
  expect(onRemote.events().some((event) => event.kind === 'docker')).toBe(false);
  expect(onRemote.events().some((event) => event.kind === 'run')).toBe(true);
});

test('landing priority: a waiting landing run reserves its slots while ordinary and multi-slot work backfill surplus', async () => {
  const { env, events } = scenario({
    b: { available: 20e9, slots: 6, cpuQuotaPercent: 1200, ordinaryBusySlots: [0, 1, 2, 3, 4] },
  });
  const directory = workspace();
  const busySlots = [0, 1, 2, 3, 4].map((slot) => join(env.FAKE_DIR!, 'ops_b_test.slot.' + slot));
  let landing: ReturnType<typeof startRemote> | undefined;
  let ordinary: ReturnType<typeof startRemote> | undefined;
  let multi: ReturnType<typeof startRemote> | undefined;
  try {
    ordinary = startRemote(env, directory, ['sh', '-c', 'echo ordinary'], ['--estimate-ms', '999999']);
    multi = startRemote(env, directory, ['sh', '-c', 'echo multi'], ['--slots', '2']);
    await waitFor(() => events().some((event) => event.kind === 'multi-marker'));
    landing = startRemote(
      { ...env, REMOTE_CHECK_PRIORITY: 'landing' },
      directory,
      ['sh', '-c', 'echo landing'],
      ['--slots', '3'],
    );
    await waitFor(() => events().some((event) => event.kind === 'landing-marker'));
    for (const slot of busySlots) rmSync(slot, { recursive: true, force: true });
    const landingDeadline = Date.now() + 5_000;
    while (
      !events().some((event) => event.kind === 'run' && String(event.script).includes('echo landing')) &&
      Date.now() < landingDeadline
    ) {
      await Bun.sleep(10);
    }
    expect(
      events().some((event) => event.kind === 'run' && String(event.script).includes('echo landing')),
      JSON.stringify(
        events().map(
          ({ kind, requested, granted, reason, landingWaitingSlots, landingMarkerFiles, landingMarkers }) => ({
            kind,
            requested,
            granted,
            reason,
            landingWaitingSlots,
            landingMarkerFiles,
            landingMarkers,
          }),
        ),
      ),
    ).toBe(true);
    await waitFor(
      () =>
        events().some(
          (event) =>
            event.kind === 'slot' &&
            event.granted &&
            String(event.script).includes('# REMOTE_CHECK_PRIORITY ordinary') &&
            String(event.script).includes('# REMOTE_CHECK_SLOT_COUNT 1'),
        ),
      10_000,
    );
    await waitFor(() =>
      events().some(
        (event) =>
          event.kind === 'slot' && event.granted && String(event.script).includes('# REMOTE_CHECK_SLOT_COUNT 2'),
      ),
    );
    const grants = events().filter((event) => event.kind === 'slot' && event.granted);
    const landingGrant = grants.findIndex((event) => String(event.script).includes('# REMOTE_CHECK_PRIORITY landing'));
    const ordinaryGrant = grants.findIndex(
      (event) =>
        String(event.script).includes('# REMOTE_CHECK_PRIORITY ordinary') &&
        String(event.script).includes('# REMOTE_CHECK_SLOT_COUNT 1'),
    );
    const multiGrant = grants.findIndex((event) => String(event.script).includes('# REMOTE_CHECK_SLOT_COUNT 2'));
    expect(landingGrant).toBeGreaterThanOrEqual(0);
    expect(ordinaryGrant).toBeGreaterThanOrEqual(0);
    expect(multiGrant).toBeGreaterThanOrEqual(0);
    const landingMarkerId = String(events().find((event) => event.kind === 'landing-marker')?.id);
    for (const index of [ordinaryGrant, multiGrant]) {
      if (index < landingGrant) {
        // A live marker cannot retain an exclusive reservation after its first poll.
        const opportunityExpired =
          Number(grants[index]!.observedAt) -
            Number(events().find((event) => event.kind === 'landing-marker')!.arrivalOrder) >=
          Number(env.REMOTE_CHECK_POLL_MS);
        expect(grants[index]!.actualAdmissionLimit).toBe(opportunityExpired ? 5 : 2);
        expect(grants[index]!.landingMarkerIds).toContain(landingMarkerId);
      }
    }
    await waitFor(
      () => events().some((event) => event.kind === 'run' && String(event.script).includes('echo ordinary')),
      10_000,
    );
    await Promise.all([ordinary.child.exited, multi.child.exited]);
    expect(ordinary.child.exitCode).toBe(0);
    expect(multi.child.exitCode).toBe(0);
  } finally {
    for (const run of [multi, ordinary, landing]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
}, 30_000);

test('landing priority: ordinary and multi-slot runs leave its slots free while short runs may use express', async () => {
  const { env, events } = scenario({ b: { available: 20e9, slots: 4, hang: true, hangRuns: 2 } });
  const directory = workspace();
  const holders = [startRemote(env, directory, ['true'], ['--slots', '2']), startRemote(env, directory, ['true'])];
  let landing: ReturnType<typeof startRemote> | undefined;
  let ordinary: ReturnType<typeof startRemote> | undefined;
  let multi: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => events().filter((event) => event.kind === 'run').length === 2);
    landing = startRemote({ ...env, REMOTE_CHECK_PRIORITY: 'landing' }, directory, ['true']);
    await waitFor(() => events().some((event) => event.kind === 'landing-marker'));
    ordinary = startRemote(env, directory, ['true']);
    multi = startRemote(env, directory, ['true'], ['--slots', '2']);
    await waitFor(() => events().some((event) => event.kind === 'multi-marker'));
    const short = await remote(env, directory, ['true'], ['--estimate-ms', '120000']);
    expect(short.code).toBe(0);
    expect(events().some((event) => event.kind === 'slot' && event.granted && event.slot === 'express')).toBe(true);
    expect(events().filter((event) => event.kind === 'run')).toHaveLength(3);
    const grants = events().filter((event) => event.kind === 'slot' && event.granted);
    expect(grants).toHaveLength(4);
    expect(grants.at(-1)?.slot).toBe('express');
    expect(grants.some((event) => String(event.script).includes('# REMOTE_CHECK_PRIORITY landing'))).toBe(false);
  } finally {
    for (const run of [multi, ordinary, landing, ...holders]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
}, 30_000);

test('landing priority: a waiting gate starts first and landing runs on one host keep arrival order', async () => {
  const { env, events } = scenario({ b: { available: 20e9, slots: 4, ordinaryBusySlots: [0, 1, 2] } });
  const directory = workspace();
  const busySlots = [0, 1, 2].map((slot) => join(env.FAKE_DIR!, 'ops_b_test.slot.' + slot));
  let gate: ReturnType<typeof startRemote> | undefined;
  let first: ReturnType<typeof startRemote> | undefined;
  let second: ReturnType<typeof startRemote> | undefined;
  try {
    first = startRemote({ ...env, REMOTE_CHECK_PRIORITY: 'landing' }, directory, ['sh', '-c', 'echo landing-one']);
    await waitFor(() => events().some((event) => event.kind === 'landing-marker'));
    second = startRemote({ ...env, REMOTE_CHECK_PRIORITY: 'landing' }, directory, ['sh', '-c', 'echo landing-two']);
    await waitFor(() => events().filter((event) => event.kind === 'landing-marker').length === 2);
    gate = startRemote(env, directory, ['sh', '-c', 'echo gate'], ['--gate']);
    await waitFor(() => events().some((event) => event.kind === 'gate-marker'));
    for (const slot of busySlots) rmSync(slot, { recursive: true, force: true });
    await waitFor(() => events().some((event) => event.kind === 'run' && String(event.script).includes('echo gate')));
    await waitFor(
      () =>
        events().filter(
          (event) =>
            event.kind === 'slot' && event.granted && String(event.script).includes('# REMOTE_CHECK_PRIORITY landing'),
        ).length === 2,
    );
    const grants = events().filter((event) => event.kind === 'slot' && event.granted);
    const gateGrant = grants.findIndex((event) => String(event.script).includes('# REMOTE_CHECK_GATE_REQUEST 1'));
    const landingGrantIds = grants
      .filter((event) => String(event.script).includes('# REMOTE_CHECK_PRIORITY landing'))
      .map((event) => String(event.script).match(/# REMOTE_CHECK_LANDING_WAITER_ID ([a-zA-Z0-9-]+)/)?.[1]);
    const arrivalIds = events()
      .filter((event) => event.kind === 'landing-marker')
      .sort((left, right) => Number(left.sequence) - Number(right.sequence))
      .map((event) => String(event.id))
      .filter((id, index, ids) => ids.indexOf(id) === index);
    expect(gateGrant).toBeGreaterThanOrEqual(0);
    expect(
      landingGrantIds,
      JSON.stringify(
        events().map(({ kind, id, sequence, arrivalOrder, requested }) => ({
          kind,
          id,
          sequence,
          arrivalOrder,
          requested,
        })),
      ),
    ).toEqual(arrivalIds);
    expect(grants.findIndex((event) => String(event.script).includes(landingGrantIds[0]!))).toBeGreaterThan(gateGrant);
    expect(grants.findIndex((event) => String(event.script).includes(landingGrantIds[1]!))).toBeGreaterThan(
      grants.findIndex((event) => String(event.script).includes(landingGrantIds[0]!)),
    );
  } finally {
    for (const run of [gate, second, first]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
  }
}, 30_000);

test('landing priority: invalid values are usage errors and direct CLI admission carries the class', async () => {
  const bad = scenario({ a: { available: 8e9 } });
  const invalid = await remote({ ...bad.env, REMOTE_CHECK_PRIORITY: 'urgent' }, workspace());
  expect(invalid.code).toBe(1);
  expect(invalid.stderr).toContain('REMOTE_CHECK_PRIORITY must be landing');
  expect(bad.events()).toEqual([]);

  const valid = scenario({ a: { available: 8e9 } });
  const result = await remote({ ...valid.env, REMOTE_CHECK_PRIORITY: 'landing' }, workspace());
  expect(result.code).toBe(0);
  expect(valid.events().find((event) => event.kind === 'slot' && event.granted)?.script).toContain(
    '# REMOTE_CHECK_PRIORITY landing',
  );
  const runScript = String(valid.events().find((event) => event.kind === 'run')?.script);
  expect(runScript).toContain('remote-check: run priority %s on %s');
  expect(runScript).toContain('landing a');
});

test('critical priority: critical direct runs carry their class through admission and records', async () => {
  const valid = scenario({ a: { available: 8e9 } });
  const result = await remote({ ...valid.env, REMOTE_CHECK_PRIORITY: 'critical' }, workspace());
  expect(result.code).toBe(0);
  expect(valid.events().find((event) => event.kind === 'slot' && event.granted)?.script).toContain(
    '# REMOTE_CHECK_PRIORITY critical',
  );
  expect(String(valid.events().find((event) => event.kind === 'run')?.script)).toContain('critical a');
  const invalid = scenario({ a: { available: 8e9 } });
  const refused = await remote({ ...invalid.env, REMOTE_CHECK_PRIORITY: 'urgent' }, workspace());
  expect(refused.code).toBe(1);
  expect(refused.stderr).toContain('REMOTE_CHECK_PRIORITY must be landing or critical');
});

test('admission backfill: ordinary execution starts in capacity the priority head cannot use this poll, with ranking and actual slot locks agreeing', async () => {
  const { env, events } = scenario({
    b: { available: 20e9, slots: 4, ordinaryBusySlots: [0, 1], holdLandingGrant: true },
  });
  env.REMOTE_CHECK_POLL_MS = '20';
  const directory = workspace();
  const landing = startRemote(
    { ...env, REMOTE_CHECK_PRIORITY: 'landing' },
    directory,
    ['sh', '-c', 'echo stalled-two-slot-head'],
    ['--slots', '2', '--estimate-ms', '60000'],
  );
  let ordinary: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => events().some((event) => event.kind === 'landing-marker'));
    ordinary = startRemote(env, directory, ['sh', '-c', 'echo backfill-one-slot'], ['--estimate-ms', '120001']);
    await waitFor(() =>
      events().some((event) => event.kind === 'run' && String(event.script).includes('echo backfill-one-slot')),
    );

    const grant = events().find(
      (event) =>
        event.kind === 'slot' && event.granted && String(event.script).includes('# REMOTE_CHECK_ESTIMATE_MS 120001'),
    )!;
    const generatedLimit = Number(String(grant.script).match(/# REMOTE_CHECK_ORDINARY_ADMISSION_LIMIT (\d+)/)?.[1]);
    expect(generatedLimit).toBe(3);
    expect(grant.actualAdmissionLimit).toBe(generatedLimit);
    expect(grant.slot).toBe(2);
    expect(events().some((event) => event.kind === 'slot' && event.reason === 'held-priority-grant')).toBe(false);
    expect(await ordinary.child.exited).toBe(0);
  } finally {
    for (const run of [ordinary, landing]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    rmSync(directory, { recursive: true, force: true });
  }

  const memoryCase = scenario({
    b: {
      available: 20e9,
      slots: 4,
      memoryMax: 4 * 2 ** 30,
      memoryMaxGiB: 4,
      memoryHeadroom: 4 * 2 ** 30,
      holdLandingGrant: true,
    },
  });
  memoryCase.env.REMOTE_CHECK_POLL_MS = '20';
  const memoryDirectory = workspace();
  const memoryHead = startRemote(
    { ...memoryCase.env, REMOTE_CHECK_PRIORITY: 'landing' },
    memoryDirectory,
    ['sh', '-c', 'echo impossible-memory-head'],
    ['--slots', '2', '--memory-gib', '6'],
  );
  let memoryBackfill: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => memoryCase.events().some((event) => event.kind === 'landing-marker'));
    memoryBackfill = startRemote(
      memoryCase.env,
      memoryDirectory,
      ['sh', '-c', 'echo smaller-memory-backfill'],
      ['--memory-gib', '4', '--estimate-ms', '120001'],
    );
    await waitFor(() =>
      memoryCase
        .events()
        .some((event) => event.kind === 'run' && String(event.script).includes('echo smaller-memory-backfill')),
    );
    const grant = memoryCase
      .events()
      .find(
        (event) =>
          event.kind === 'slot' &&
          event.granted &&
          String(event.script).includes('# REMOTE_CHECK_MEMORY_RESERVATION_BYTES 4294967296'),
      )!;
    expect(grant.actualAdmissionLimit).toBe(3);
    expect(grant.slot).toBe(0);
    expect(await memoryBackfill.child.exited).toBe(0);
  } finally {
    for (const run of [memoryBackfill, memoryHead]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    rmSync(memoryDirectory, { recursive: true, force: true });
  }

  const totalReservation = scenario({
    b: {
      available: 20e9,
      slots: 4,
      memoryMax: 10 * 2 ** 30,
      memoryMaxGiB: 10,
      memoryHeadroom: 10 * 2 ** 30,
      holdLandingGrant: true,
    },
  });
  totalReservation.env.REMOTE_CHECK_POLL_MS = '20';
  const totalReservationDirectory = workspace();
  const oversizedHead = startRemote(
    { ...totalReservation.env, REMOTE_CHECK_PRIORITY: 'landing' },
    totalReservationDirectory,
    ['sh', '-c', 'echo two-slot-head-needs-twelve-gib'],
    ['--slots', '2', '--memory-gib', '6'],
  );
  let fittingOrdinary: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => totalReservation.events().some((event) => event.kind === 'landing-marker'));
    fittingOrdinary = startRemote(
      totalReservation.env,
      totalReservationDirectory,
      ['sh', '-c', 'echo two-slot-work-fits-eight-gib'],
      ['--slots', '2', '--memory-gib', '4', '--estimate-ms', '120001'],
    );
    await waitFor(() =>
      totalReservation
        .events()
        .some((event) => event.kind === 'run' && String(event.script).includes('echo two-slot-work-fits-eight-gib')),
    );
    const grant = totalReservation
      .events()
      .find(
        (event) =>
          event.kind === 'slot' &&
          event.granted &&
          String(event.script).includes('# REMOTE_CHECK_MEMORY_RESERVATION_BYTES 4294967296'),
      )!;
    expect(grant.actualAdmissionLimit).toBe(3); // Ordinary admission capacity, separate from the per-request cap.
    expect(grant.script).toContain('memory_reserved + landing_waiting_slots * landing_waiting_memory_bytes');
    expect(
      totalReservation.events().some((event) => event.kind === 'slot' && event.reason === 'held-priority-grant'),
    ).toBe(false);
    expect(await fittingOrdinary.child.exited).toBe(0);
  } finally {
    for (const run of [fittingOrdinary, oversizedHead]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    rmSync(totalReservationDirectory, { recursive: true, force: true });
  }
});

test('admission backfill: a fitting priority head gets the first opportunity without indefinite exclusion by a stalled head', async () => {
  const { env, events } = scenario({ b: { available: 20e9, slots: 2, holdLandingGrant: true } });
  env.REMOTE_CHECK_POLL_MS = '1000';
  const directory = workspace();
  const landing = startRemote(
    { ...env, REMOTE_CHECK_PRIORITY: 'landing' },
    directory,
    ['sh', '-c', 'echo stalled-one-slot-head'],
    ['--estimate-ms', '600'],
  );
  let ordinary: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => events().some((event) => event.kind === 'landing-marker'));
    const firstAttempt = events().find((event) => event.kind === 'slot' && event.reason === 'held-priority-grant')!;
    ordinary = startRemote(
      env,
      directory,
      ['sh', '-c', 'echo after-priority-opportunity'],
      ['--estimate-ms', '120001'],
    );
    await Bun.sleep(100);
    expect(
      events().some(
        (event) => event.kind === 'run' && String(event.script).includes('echo after-priority-opportunity'),
      ),
    ).toBe(false);
    await waitFor(() =>
      events().some(
        (event) => event.kind === 'run' && String(event.script).includes('echo after-priority-opportunity'),
      ),
    );

    const landingMarker = events().find((event) => event.kind === 'landing-marker')!;
    const ordinaryGrant = events().find(
      (event) =>
        event.kind === 'slot' && event.granted && String(event.script).includes('# REMOTE_CHECK_ESTIMATE_MS 120001'),
    )!;
    expect(firstAttempt).toBeDefined();
    expect(Number(firstAttempt.call)).toBeLessThan(Number(ordinaryGrant.call));
    expect(landingMarker.estimateMs).toBe(600);
    expect(ordinaryGrant.actualAdmissionLimit).toBe(1);
    expect(events().some((event) => event.kind === 'landing-marker-release')).toBe(false);
    expect(await ordinary.child.exited).toBe(0);
  } finally {
    for (const run of [ordinary, landing]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    rmSync(directory, { recursive: true, force: true });
  }

  const missingEstimate = scenario({ b: { available: 20e9, slots: 2, holdLandingGrant: true } });
  missingEstimate.env.REMOTE_CHECK_POLL_MS = '100';
  const missingDirectory = workspace();
  const unestimatedHead = startRemote({ ...missingEstimate.env, REMOTE_CHECK_PRIORITY: 'critical' }, missingDirectory, [
    'sh',
    '-c',
    'echo unestimated-head',
  ]);
  let missingEstimateBackfill: ReturnType<typeof startRemote> | undefined;
  try {
    await waitFor(() => missingEstimate.events().some((event) => event.kind === 'landing-marker'));
    missingEstimateBackfill = startRemote(
      missingEstimate.env,
      missingDirectory,
      ['sh', '-c', 'echo finite-default-backfill'],
      ['--estimate-ms', '120001'],
    );
    await waitFor(() =>
      missingEstimate
        .events()
        .some((event) => event.kind === 'run' && String(event.script).includes('echo finite-default-backfill')),
    );
    const marker = missingEstimate.events().find((event) => event.kind === 'landing-marker')!;
    const grant = missingEstimate
      .events()
      .find(
        (event) =>
          event.kind === 'slot' && event.granted && String(event.script).includes('# REMOTE_CHECK_ESTIMATE_MS 120001'),
      )!;
    expect(marker.estimateMs).toBeNull();
    expect(grant.actualAdmissionLimit).toBe(1);
    expect(await missingEstimateBackfill.child.exited).toBe(0);
  } finally {
    for (const run of [missingEstimateBackfill, unestimatedHead]) {
      if (!run) continue;
      try {
        run.child.kill('SIGTERM');
      } catch {}
      await run.child.exited;
      await Promise.all([run.stdout, run.stderr]);
    }
    rmSync(missingDirectory, { recursive: true, force: true });
  }
});

test('admission backfill: every host is freshly probed each poll and a previously overloaded host becomes eligible', async () => {
  const { env, events } = scenario({
    a: { available: 20e9, load: 13, sliceProcessors: 8, grantOnly: 0 },
    b: { available: 20e9, load: 13, sliceProcessors: 8, grantOnly: 0 },
  });
  env.REMOTE_CHECK_POLL_MS = '20';
  env.REMOTE_CHECK_WAIT_REPEAT_MS = '20';
  const waitFile = join(env.FAKE_DIR!, 'admission-backfill-wait-ms');
  env.GOAL_CHECK_WAIT_FILE = waitFile;
  const directory = workspace();
  const pending = startRemote(env, directory, ['sh', '-c', 'echo recovered-host']);
  try {
    await waitFor(() =>
      events().some((event) => event.kind === 'probe' && event.address === 'ops@a.test' && event.load === 13),
    );
    const configFile = join(env.FAKE_DIR!, 'config.json');
    const config = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, HostConfig>;
    config['ops@a.test']!.load = 0;
    writeFileSync(configFile, JSON.stringify(config));
    await waitFor(
      () =>
        events().filter((event) => event.kind === 'probe' && event.address === 'ops@a.test' && event.load === 0)
          .length >= 3 &&
        events().filter((event) => event.kind === 'probe' && event.address === 'ops@b.test').length >= 3,
    );
    config['ops@a.test']!.grantOnly = 1;
    writeFileSync(configFile, JSON.stringify(config));
    await waitFor(() =>
      events().some((event) => event.kind === 'run' && String(event.script).includes('echo recovered-host')),
    );
    const [, , stderr] = await Promise.all([pending.child.exited, pending.stdout, pending.stderr]);
    expect(pending.child.exitCode).toBe(0);
    expect(events().find((event) => event.kind === 'run')?.address).toBe('ops@a.test');
    const waits = stderr.split('\n').filter((line) => line.includes('remote-check: every check slot is busy; waiting'));
    expect(waits.length).toBeGreaterThanOrEqual(2);
    expect(waits.at(-1)).not.toContain('skipped a: load 13');
  } finally {
    try {
      pending.child.kill('SIGTERM');
    } catch {}
    await pending.child.exited;
    await Promise.all([pending.stdout, pending.stderr]);
    rmSync(directory, { recursive: true, force: true });
  }
});

test('admission backfill: abandoned marker holders are ignored without releasing a replacement live holder', async () => {
  const testRoot = mkdtempSync(join(root, 'marker-replacement-'));
  const hostRoot = join(testRoot, 'host');
  const marker = join(hostRoot, 'slots', 'landing-wait-stale.lock');
  const bin = join(testRoot, 'bin');
  mkdirSync(join(hostRoot, 'slots'), { recursive: true });
  mkdirSync(bin);
  writeFileSync(marker, '');
  const ready = join(testRoot, 'replacement-window');
  const resume = join(testRoot, 'resume-cleanup');
  writeFileSync(
    join(bin, 'flock'),
    `#!/bin/sh
if [ "$1" = -n ] && [ "$2" = 7 ]; then
  /usr/bin/flock "$@"
  code=$?
  if [ "$code" -eq 0 ] && [ ! -e "${resume}" ]; then
    : > "${ready}"
    while [ ! -e "${resume}" ]; do sleep 0.005; done
  fi
  exit "$code"
fi
exec /usr/bin/flock "$@"
`,
  );
  chmodSync(join(bin, 'flock'), 0o755);
  const environment = slotScriptEnvironment(testRoot);
  environment.PATH = `${bin}:${environment.PATH}`;
  environment.MARKER = marker;
  const script = nativeSlotScript(hostRoot);
  const take = Bun.spawn(['bash', '-c', script], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: environment,
  });
  take.stdin.write('replacement-race\n');
  await take.stdin.flush();
  let replacement: Bun.Subprocess<'pipe', 'pipe', 'pipe'> | undefined;
  try {
    await waitFor(() => existsSync(ready));
    rmSync(marker);
    replacement = Bun.spawn(
      [
        'bash',
        '-c',
        'exec 8>>"$MARKER"; flock -n 8; printf "1 0 -1 2684354560 1\\n" >&8; echo REPLACEMENT; cat >/dev/null',
      ],
      { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: environment },
    );
    await waitForOutput(replacement, 'REPLACEMENT\n');
    writeFileSync(resume, '1');
    await waitForSlotToken(take, 1);
    expect(existsSync(marker)).toBe(true);
    expect(spawnSync('/usr/bin/flock', ['-n', marker, '-c', 'true']).status).not.toBe(0);
  } finally {
    writeFileSync(resume, '1');
    try {
      await take.stdin.end();
    } catch {}
    await take.exited;
    if (replacement) {
      try {
        await replacement.stdin.end();
      } catch {}
      await replacement.exited;
    }
  }
  expect(existsSync(marker)).toBe(true);
  expect(spawnSync('/usr/bin/flock', ['-n', marker, '-c', 'true']).status).toBe(0);
});

test('admission backfill: capacity, memory, gate and express reservations remain enforced under concurrent takes', async () => {
  const testRoot = mkdtempSync(join(root, 'admission-concurrency-'));
  const hostRoot = join(testRoot, 'host');
  const environment = slotScriptEnvironment(testRoot);
  const sentinel = join(hostRoot, 'slots', 'unrelated-held-marker.lock');
  mkdirSync(join(hostRoot, 'slots'), { recursive: true });
  const sentinelHolder = Bun.spawn(['flock', '-n', sentinel, 'cat'], {
    stdin: 'pipe',
    stdout: 'ignore',
    stderr: 'pipe',
  });
  await Bun.sleep(25);

  const concurrent = [0, 1].map(() =>
    Bun.spawn(['bash', '-c', nativeSlotScript(hostRoot, { count: 2 })], {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
      env: environment,
    }),
  );
  for (const holder of concurrent) {
    holder.stdin.write(`concurrent-${concurrent.indexOf(holder)}\n`);
    await holder.stdin.flush();
  }
  let winner: (typeof concurrent)[number] | undefined;
  try {
    await waitFor(
      () =>
        concurrent.some((holder) => holder.exitCode === 75) && concurrent.some((holder) => holder.exitCode === null),
    );
    winner = concurrent.find((holder) => holder.exitCode === null)!;
    await waitForSlotToken(winner, 2);
    const held = [0, 1, 2].filter(
      (slot) => spawnSync('/usr/bin/flock', ['-n', join(hostRoot, 'slots', `${slot}.lock`), '-c', 'true']).status !== 0,
    );
    expect(held).toHaveLength(2);
    expect(existsSync(sentinel)).toBe(true);
    expect(spawnSync('/usr/bin/flock', ['-n', sentinel, '-c', 'true']).status).not.toBe(0);
  } finally {
    for (const holder of concurrent) {
      try {
        await holder.stdin.end();
      } catch {}
      await holder.exited;
    }
    const sentinelLockStatus = spawnSync('/usr/bin/flock', ['-n', sentinel, '-c', 'true']).status;
    await sentinelHolder.stdin.end();
    await sentinelHolder.exited;
    expect(sentinelLockStatus).not.toBe(0);
  }

  const landingRoot = join(testRoot, 'landing-host');
  const landingId = 'native-priority-head';
  const landingStartedMs = Date.now();
  const landingMarker = Bun.spawn(
    [
      'bash',
      '-c',
      landingMarkerScript(landingId, 1, String(landingStartedMs), 1000, CHECK_SLOT_MEMORY_BYTES).replaceAll(
        '/srv/rezics-check',
        landingRoot,
      ),
    ],
    { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: environment },
  );
  let priorityTake: Bun.Subprocess<'pipe', 'pipe', 'pipe'> | undefined;
  let backfillTake: Bun.Subprocess<'pipe', 'pipe', 'pipe'> | undefined;
  try {
    await waitForOutput(landingMarker, 'LANDING_MARKER\n');
    const beforeOpportunity = spawnSync(
      'bash',
      [
        '-c',
        nativeSlotScript(landingRoot, {
          slots: 2,
          slotLimit: 2,
          ordinaryCapacity: 1,
          ordinaryAdmissionLimit: 1,
          pollMs: 1000,
        }),
      ],
      { input: 'ordinary-before-opportunity\n', encoding: 'utf8', env: environment, timeout: 5000 },
    );
    expect(beforeOpportunity.status).toBe(75);
    expect(Date.now() - landingStartedMs).toBeLessThan(1000);

    priorityTake = Bun.spawn(
      [
        'bash',
        '-c',
        nativeSlotScript(landingRoot, {
          slots: 2,
          slotLimit: 2,
          ordinaryCapacity: 1,
          ordinaryAdmissionLimit: 1,
          priority: 'landing',
          landingWaiterId: landingId,
          pollMs: 1000,
        }),
      ],
      { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: environment },
    );
    priorityTake.stdin.write('native-priority-head-run\n');
    await priorityTake.stdin.flush();
    await waitForSlotToken(priorityTake, 1);
    const ordinarySlot = join(landingRoot, 'slots', '0.lock');
    const landingLock = join(landingRoot, 'slots', `landing-wait-${landingId}.lock`);
    expect(spawnSync('/usr/bin/flock', ['-n', ordinarySlot, '-c', 'true']).status).not.toBe(0);
    await priorityTake.stdin.end();
    expect(await priorityTake.exited).toBe(0);

    const remainingOpportunity = landingStartedMs + 1020 - Date.now();
    if (remainingOpportunity > 0) await Bun.sleep(remainingOpportunity);
    backfillTake = Bun.spawn(
      [
        'bash',
        '-c',
        nativeSlotScript(landingRoot, {
          slots: 2,
          slotLimit: 2,
          ordinaryCapacity: 1,
          ordinaryAdmissionLimit: 1,
          pollMs: 1000,
        }),
      ],
      { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: environment },
    );
    backfillTake.stdin.write('ordinary-after-opportunity\n');
    await backfillTake.stdin.flush();
    await waitForSlotToken(backfillTake, 1);
    expect(spawnSync('/usr/bin/flock', ['-n', ordinarySlot, '-c', 'true']).status).not.toBe(0);
    expect(spawnSync('/usr/bin/flock', ['-n', landingLock, '-c', 'true']).status).not.toBe(0);
    await backfillTake.stdin.end();
    expect(await backfillTake.exited).toBe(0);
  } finally {
    for (const take of [backfillTake, priorityTake]) {
      if (!take) continue;
      try {
        await take.stdin.end();
      } catch {}
      await take.exited;
    }
    try {
      await landingMarker.stdin.end();
    } catch {}
    await landingMarker.exited;
  }

  const legacyRoot = join(testRoot, 'legacy-landing-host');
  const legacyId = 'native-legacy-priority-head';
  const legacyArrivalMicros = (Date.now() - 3000) * 1000;
  const legacyMarker = Bun.spawn(
    [
      'bash',
      '-c',
      landingMarkerScript(legacyId, 1, String(legacyArrivalMicros), 1500, CHECK_SLOT_MEMORY_BYTES).replaceAll(
        '/srv/rezics-check',
        legacyRoot,
      ),
    ],
    { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: environment },
  );
  let legacyTake: Bun.Subprocess<'pipe', 'pipe', 'pipe'> | undefined;
  try {
    await waitForOutput(legacyMarker, 'LANDING_MARKER\n');
    legacyTake = Bun.spawn(
      [
        'bash',
        '-c',
        nativeSlotScript(legacyRoot, {
          slots: 2,
          slotLimit: 2,
          ordinaryCapacity: 1,
          ordinaryAdmissionLimit: 1,
          pollMs: 500,
        }),
      ],
      { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: environment },
    );
    legacyTake.stdin.write('ordinary-after-legacy-marker-age\n');
    await legacyTake.stdin.flush();
    await waitForSlotToken(legacyTake, 1);
    expect(
      spawnSync('/usr/bin/flock', ['-n', join(legacyRoot, 'slots', `landing-wait-${legacyId}.lock`), '-c', 'true'])
        .status,
    ).not.toBe(0);
    await legacyTake.stdin.end();
    expect(await legacyTake.exited).toBe(0);
  } finally {
    if (legacyTake) {
      try {
        await legacyTake.stdin.end();
      } catch {}
      await legacyTake.exited;
    }
    try {
      await legacyMarker.stdin.end();
    } catch {}
    await legacyMarker.exited;
  }

  const memoryRoot = join(testRoot, 'memory-host');
  const memoryHolder = Bun.spawn(
    [
      'bash',
      '-c',
      nativeSlotScript(memoryRoot, { slots: 3, slotLimit: 3, memoryMaxGiB: 8, memoryReservationBytes: 6 * 2 ** 30 }),
    ],
    { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: environment },
  );
  memoryHolder.stdin.write('memory-holder\n');
  await memoryHolder.stdin.flush();
  try {
    await waitForSlotToken(memoryHolder, 1);
    const memoryContender = spawnSync(
      'bash',
      [
        '-c',
        nativeSlotScript(memoryRoot, { slots: 3, slotLimit: 3, memoryMaxGiB: 8, memoryReservationBytes: 4 * 2 ** 30 }),
      ],
      { input: 'memory-contender\n', encoding: 'utf8', env: environment, timeout: 5000 },
    );
    expect(memoryContender.status).toBe(75);
  } finally {
    await memoryHolder.stdin.end();
    expect(await memoryHolder.exited).toBe(0);
  }

  const gateRoot = join(testRoot, 'gate-host');
  const gateMarker = join(gateRoot, 'slots', 'gate-wait.lock');
  mkdirSync(join(gateRoot, 'slots'), { recursive: true });
  const gateHolder = Bun.spawn(['bash', '-c', 'exec 8>>"$GATE_MARKER"; flock -n 8; echo GATE; cat >/dev/null'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...environment, GATE_MARKER: gateMarker },
  });
  try {
    await waitForOutput(gateHolder, 'GATE\n');
    const ordinary = Bun.spawn(['bash', '-c', nativeSlotScript(gateRoot)], {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
      env: environment,
    });
    ordinary.stdin.write('gate-remainder\n');
    await ordinary.stdin.flush();
    await waitForSlotToken(ordinary, 1);
    expect(spawnSync('/usr/bin/flock', ['-n', join(gateRoot, 'slots', '1.lock'), '-c', 'true']).status).toBe(0);
    await ordinary.stdin.end();
    expect(await ordinary.exited).toBe(0);
  } finally {
    await gateHolder.stdin.end();
    expect(await gateHolder.exited).toBe(0);
  }

  const expressRoot = join(testRoot, 'express-host');
  mkdirSync(join(expressRoot, 'slots'), { recursive: true });
  const blockers: ReturnType<typeof spawn>[] = [];
  for (let slot = 0; slot < 3; slot += 1) {
    const blocker = spawn('flock', ['-n', join(expressRoot, 'slots', `${slot}.lock`), 'sh', '-c', 'sleep 30']);
    blockers.push(blocker);
    await Bun.sleep(20);
  }
  const express = Bun.spawn(['bash', '-c', nativeSlotScript(expressRoot, { shortRun: true, estimateMs: 40 })], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: environment,
  });
  express.stdin.write('express-run\n');
  await express.stdin.flush();
  try {
    await waitForSlotToken(express, 1);
    expect(
      spawnSync('/usr/bin/flock', ['-n', join(expressRoot, 'slots', 'express.lock'), '-c', 'true']).status,
    ).not.toBe(0);
    expect(spawnSync('/usr/bin/flock', ['-n', join(expressRoot, 'slots', '0.lock'), '-c', 'true']).status).not.toBe(0);
  } finally {
    await express.stdin.end();
    expect(await express.exited).toBe(0);
    for (const blocker of blockers) blocker.kill();
  }
});

/** Native production entry, with only systemd/runtime/download endpoints replaced; Python owns real child processes. */
function preparationFixture() {
  const directory = mkdtempSync(join(root, 'preparation-'));
  const bin = join(directory, 'bin');
  const events = join(directory, 'installer-events');
  mkdirSync(bin);
  writeFileSync(events, '');
  writeFileSync(
    join(bin, 'systemd-run'),
    `#!/bin/sh
if [ "$1" = --help ]; then echo --expand-environment --slice-property; exit 0; fi
if [ "$1" = --unit=rezics-check-cache-maintenance ]; then
  test ! -f exit-status || exit 97
  printf '%s\\n' "$@" > maintenance-request
  exit 0
fi
group="${directory}/cgroups/rezics-check.slice/$REZICS_CHECK_SLICE"
mkdir -p "$group"
echo 6442450944 > "$group/memory.max"
echo 0 > "$group/memory.swap.max"
while [ "$#" -gt 0 ] && [ "$1" != python3 ]; do shift; done
exec "$@"
`,
  );
  writeFileSync(
    join(bin, 'systemctl'),
    '#!/bin/sh\ncase "$2" in --property=ControlGroup) echo "/rezics-check.slice/$REZICS_CHECK_SLICE";; --property=MemoryMax) echo 6442450944;; --property=MemorySwapMax) echo 0;; esac\n',
  );
  writeFileSync(join(bin, 'docker'), '#!/bin/sh\nexit 0\n');
  for (const name of ['systemd-run', 'systemctl', 'docker']) chmodSync(join(bin, name), 0o755);
  const bun = join(bin, 'pinned-bun');
  writeFileSync(
    bun,
    `#!/usr/bin/env python3
import json, os, pathlib, subprocess, sys, time
if sys.argv[1] == '--eval':
    if os.environ.get('PREPARATION_MODE') == 'runtime-stall':
        time.sleep(60)
    sys.exit(0)
assert sys.argv[1:] == ['install', '--frozen-lockfile'], sys.argv
root = pathlib.Path.cwd()
version = json.loads((root / 'package.json').read_text())['nativeVersion']
package = root / 'node_modules/native-installer'
package.mkdir(parents=True, exist_ok=True)
(package / 'package.json').write_text(json.dumps({'name': 'workerd' if os.environ.get('PREPARATION_MODE') in ['native', 'invalid-native'] else '@go-task/cli' if os.environ.get('PREPARATION_MODE') in ['task', 'invalid-task', 'missing-task'] else '@fixture/native-installer', 'version': version}))
with open(os.environ['PREPARATION_EVENTS'], 'a') as events:
    events.write('install:' + version + '\\n')
if os.environ.get('PREPARATION_MODE') == 'native' and (package / 'bin/workerd').exists():
    subprocess.run([str(package / 'bin/workerd'), '--version'], check=True, stdout=subprocess.DEVNULL)
    (root / 'generated').mkdir(exist_ok=True)
    (root / 'generated/lifecycle.txt').write_text(version)
    (root / 'generated/source.txt').write_text((root / 'source.txt').read_text())
    (root / 'node_modules/.bin').mkdir(exist_ok=True)
    if not (root / 'node_modules/.bin/native').exists():
        (root / 'node_modules/.bin/native').symlink_to('../native-installer/bin/native')
    sys.exit(0)
child = subprocess.Popen([sys.executable, '-c', r"""
import json, os, pathlib, signal, subprocess, sys, time
package = pathlib.Path.cwd()
version = json.loads((package / 'package.json').read_text())['version']
with open(os.environ['PREPARATION_EVENTS'], 'a') as events:
    events.write('postinstall:' + version + '\\n')
mode = os.environ.get('PREPARATION_MODE', 'normal')
if mode in ['spinner', 'signal']:
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    # Detached grandchildren must be adopted/reaped too; killing just a process group is insufficient.
    child = subprocess.Popen([sys.executable, '-c', 'import signal,time; signal.signal(signal.SIGTERM, signal.SIG_IGN); time.sleep(60)'], start_new_session=True)
    with open(os.environ['PREPARATION_PIDS'], 'w') as pids:
        pids.write(str(os.getpid()) + '\\n' + str(child.pid) + '\\n')
    pathlib.Path(os.environ['PREPARATION_READY']).touch()
    while True:
        print('installer still producing output ' + '*' * 512, flush=True)
        time.sleep(0.01)
if mode == 'failure':
    sys.exit(19)
time.sleep(float(os.environ.get('PREPARATION_INSTALL_DELAY', '0')))
with open(os.environ['PREPARATION_EVENTS'], 'a') as events:
    events.write('download:' + version + '\\n')
(package / 'bin').mkdir()
binary = package / 'bin/native'
binary.write_text('#!/bin/sh\\nprintf %s ' + version + '\\n')
binary.chmod(0o755)
if mode in ['task', 'invalid-task']:
    task = package / 'bin/task'
    task.write_text('#!/bin/sh\\necho Task version: ' + ('0.0.0' if mode == 'invalid-task' else version) + '\\n')
    task.chmod(0o755)
if mode == 'invalid-native':
    stale = package / 'bin/workerd'
    stale.write_text('#!/bin/sh\\necho workerd 1999-01-01\\n')
    stale.chmod(0o755)
if mode == 'native':
    date = version.split('.')[1]
    workerd = package / 'bin/workerd'
    workerd.write_text('#!/bin/sh\\necho workerd ' + date[:4] + '-' + date[4:6] + '-' + date[6:] + '\\n')
    workerd.chmod(0o755)
    bun = package.parent / 'bun'
    (bun / 'bin').mkdir(parents=True)
    bun_version = os.environ['REMOTE_CHECK_PREPARATION_VERSION'] + '+fixture'
    (bun / 'package.json').write_text(json.dumps({'name': 'bun', 'version': bun_version, 'bin': {'bun': 'bin/bun'}}))
    (bun / 'bin/bun').write_text('#!/usr/bin/env python3\\nimport sys\\nsys.exit(0 if sys.argv[1] == "--eval" and sys.argv[3] == ' + repr(os.environ['REMOTE_CHECK_PREPARATION_REVISION']) + ' else 1)\\n')
    (bun / 'bin/bun').chmod(0o755)
    with open(os.environ['PREPARATION_EVENTS'], 'a') as events:
        events.write('download:bun@' + bun_version + '\\n')
root = package.parent.parent
if mode == 'task':
    store = root / 'node_modules/.bun/@go-task+cli@' + version + '/node_modules/@go-task/cli'
    (store / 'bin').mkdir(parents=True)
    (store / 'package.json').write_text(json.dumps({'name': '@go-task/cli', 'version': '0.0.0'}))
    stale = store / 'bin/task'
    stale.write_text('#!/bin/sh\\necho Task version: 0.0.0\\n')
    stale.chmod(0o755)
(root / 'generated').mkdir()
(root / 'generated/lifecycle.txt').write_text(version)
(root / 'generated/source.txt').write_text((root / 'source.txt').read_text())
(root / 'node_modules/.bin').mkdir()
(root / 'node_modules/.bin/native').symlink_to('../native-installer/bin/native')
"""], cwd=package)
sys.exit(child.wait())
`,
  );
  chmodSync(bun, 0o755);
  let count = 0;
  const create = (
    settings: {
      mode?: string;
      source?: string;
      bound?: number;
      lifetime?: number;
      priority?: string;
      prepare?: { cwd: string; command: string[] }[];
      version?: string;
      lock?: string;
      delay?: string;
      program?: string;
      revision?: string;
      command?: string[];
      timeout?: number;
    } = {},
  ) => {
    const id = `preparation-${count++}`;
    const run = join(directory, 'runs', id);
    mkdirSync(run, { recursive: true });
    writeFileSync(
      join(run, 'package.json'),
      JSON.stringify({ name: 'fixture', nativeVersion: settings.version ?? '1.2.3' }),
    );
    writeFileSync(join(run, 'bun.lock'), settings.lock ?? 'frozen-native-1');
    writeFileSync(join(run, 'source.txt'), settings.source ?? 'original source');
    const pids = join(directory, id + '-pids');
    const ready = join(directory, id + '-ready');
    const command = settings.command ?? [
      'sh',
      '-c',
      'test "$(node_modules/.bin/native)" = "$(cat generated/lifecycle.txt)" && touch command-invoked',
    ];
    let script = runScript(
      id,
      `/srv/rezics-check/runs/${id}`,
      '.',
      command,
      'a',
      hostRuntime(),
      60_000,
      settings.priority ?? 'ordinary',
      settings.bound ?? 5_000,
      undefined,
      settings.lifetime,
      undefined,
      undefined,
      settings.prepare,
    )
      // Preserve paths to this fixture's checkout when the outer suite itself runs on a check host.
      .replaceAll(repository, '__FIXTURE_OUTER_CHECKOUT__')
      .replaceAll('/srv/rezics-check', directory)
      .replaceAll('/sys/fs/cgroup', join(directory, 'cgroups'))
      .replaceAll('__FIXTURE_OUTER_CHECKOUT__', repository)
      .replaceAll(':/usr/local/bin:', ':');
    // Sample healthy PSI unless the fixture supplies its own pressure observations.
    const program = (settings.program ?? dependencyPreparationProgram).replace(
      "Path('/proc/pressure/' + resource).read_text()",
      "'full avg10=0.00'",
    );
    script = script.replaceAll(
      Buffer.from(dependencyPreparationProgram).toString('base64'),
      Buffer.from(program).toString('base64'),
    );
    if (settings.revision)
      script = script.replace(/expected_revision=[a-f0-9]+/, `expected_revision=${settings.revision}`);
    const environment = {
      ...cleanTestEnvironment(process.env),
      PATH: `${bin}:${process.env.PATH}`,
      REMOTE_CHECK_PINNED_BUN_PATH: bun,
      PREPARATION_MODE: settings.mode ?? 'normal',
      PREPARATION_EVENTS: events,
      PREPARATION_PIDS: pids,
      PREPARATION_READY: ready,
      PREPARATION_INSTALL_DELAY: settings.delay ?? '0',
    };
    const entry = join(directory, id + '-entry.sh');
    writeFileSync(entry, script);
    return {
      run,
      ready,
      pids,
      script,
      environment,
      execute: () =>
        spawnSync('sh', [entry], {
          env: environment,
          cwd: repository,
          encoding: 'utf8',
          timeout: settings.timeout ?? 10_000,
        }),
      start: () => {
        const child = Bun.spawn(['sh', entry], {
          env: environment,
          cwd: repository,
          stdout: 'pipe',
          stderr: 'pipe',
        });
        return { child, stdout: new Response(child.stdout).text(), stderr: new Response(child.stderr).text() };
      },
      receipt: () => JSON.parse(readFileSync(join(run, 'preparation-status.json'), 'utf8')),
      artifacts: () => JSON.parse(readFileSync(join(run, 'preparation-install.json'), 'utf8')),
      reaped: () => {
        const owned = readFileSync(pids, 'utf8').trim().split('\n').map(Number);
        expect(owned).toHaveLength(2);
        expect(owned.every((pid) => !existsSync(`/proc/${pid}`))).toBe(true);
      },
    };
  };
  return {
    directory,
    create,
    events: () => readFileSync(events, 'utf8').trim().split('\n').filter(Boolean),
  };
}

test('remote dependency preparation has an absolute fifteen-minute default and reaps an active named installer without starting the command', () => {
  expect(DEFAULT_PREPARATION_TIMEOUT_MS).toBe(900_000);
  expect(generatedHostRun()).toContain('supervise 900000 check-a cache-test');
  const fixture = preparationFixture();
  const run = fixture.create({ mode: 'spinner', bound: 4_000, timeout: 15_000 });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(70);
  const receipt = run.receipt();
  expect(receipt).toMatchObject({
    status: 'infrastructure-failure',
    host: 'a',
    phase: 'install/preparation',
    reason: 'absolute preparation deadline exceeded',
    activePackages: [{ name: '@fixture/native-installer', version: '1.2.3' }],
    packageClassification: 'active',
  });
  expect(receipt.elapsedMs).toBeGreaterThanOrEqual(4_000);
  expect(receipt.elapsedMs).toBeLessThan(12_000);
  expect(Buffer.byteLength(receipt.logTail)).toBeLessThanOrEqual(8_192);
  expect(result.stderr).toContain('installer still producing output');
  expect(result.stderr).toContain('infrastructure failure');
  expect(existsSync(join(run.run, '.bun-install-complete'))).toBe(false);
  expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
  expect(readFileSync(join(run.run, 'exit-status'), 'utf8')).toBe('70\n');
  run.reaped();
  console.info(
    'preparation timeout evidence',
    JSON.stringify({
      boundMs: 4_000,
      elapsedMs: receipt.elapsedMs,
      phase: receipt.phase,
      activePackages: receipt.activePackages,
      descendantsReaped: true,
      commandStarted: false,
    }),
  );
});

test('a retained preparation timeout distinguishes a completed postinstall from active packages', () => {
  const fixture = preparationFixture();
  const program = dependencyPreparationProgram.replace(
    'PREPARATION_PRESSURE_SECONDS = {}',
    `PREPARATION_PRESSURE_SECONDS = {}
def update_host_pressure(directory, ordinary=False):
    paused = PREPARATION_IO_PHASE in ('postinstall-inventory', 'host-pressure-wait')
    return 'paused' if paused else 'clear', False, {'memoryFull': 0, 'ioFull': 10}`,
  );
  const run = fixture.create({ program, delay: '0.5', bound: 4_000, timeout: 15_000 });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(70);
  const retained = join(fixture.directory, 'receipts', run.run.split('/').at(-1)!, 'preparation-status.json');
  expect(JSON.parse(readFileSync(retained, 'utf8'))).toMatchObject({
    phase: 'install/preparation',
    limitMs: 4_000,
    stalledPhase: 'host-pressure-wait',
    activePackages: [],
    lastObservedPackages: [{ name: '@fixture/native-installer', version: '1.2.3' }],
    packageClassification: 'unknown',
  });
  expect(existsSync(join(run.run, 'generated/lifecycle.txt'))).toBe(true);
  expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
});

test('the preparation bound includes runtime verification and honestly reports unknown before any package starts', () => {
  const fixture = preparationFixture();
  const run = fixture.create({ mode: 'runtime-stall', bound: 8_000, timeout: 15_000 });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(70);
  const receipt = run.receipt();
  expect(receipt).toMatchObject({
    phase: 'install/preparation',
    activePackages: [],
    packageClassification: 'unknown',
    stalledPhase: 'runtime-verification',
    logTail: '',
  });
  expect(
    receipt.ownedProcesses.some(
      (item: { state: string; wait: string }) => (item.state === 'S' || item.state === 'D') && item.wait,
    ),
    JSON.stringify(receipt.ownedProcesses),
  ).toBe(true);
  expect(receipt.phaseElapsedMs).toBeGreaterThanOrEqual(0);
  expect(fixture.events()).toEqual([]);
  expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
});

test('a refused preparation I/O lock reports contention before the installer or command starts', async () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  mkdirSync(cache);
  const holder = Bun.spawn(['flock', join(cache, '.preparation-io.lock'), 'sh', '-c', 'echo LOCKED; cat'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  try {
    await waitForOutput(holder, 'LOCKED\n');
    const run = fixture.create({ bound: 4_000, timeout: 15_000 });
    const result = run.execute();
    expect(result.status, result.stderr).toBe(70);
    const receipt = run.receipt();
    expect(receipt).toMatchObject({ stalledPhase: 'preparation-io-wait', activePackages: [] });
    expect(fixture.events()).toEqual([]);
    expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
  } finally {
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
  }
});

test('failed installation is infrastructure, never command failure or a successful dependency cache publication', () => {
  const fixture = preparationFixture();
  const run = fixture.create({ mode: 'failure' });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(70);
  expect(run.receipt()).toMatchObject({ status: 'infrastructure-failure', phase: 'install/preparation' });
  expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
  expect(existsSync(join(run.run, '.bun-install-complete'))).toBe(false);
  const cache = join(fixture.directory, 'dependency-artifacts');
  expect(
    readdirSync(cache)
      .filter((name) => name !== 'native')
      .every((name) => name.endsWith('.lock')),
  ).toBe(true);
  const native = join(cache, 'native');
  if (existsSync(native)) expect(readdirSync(native).every((name) => name.endsWith('.lock'))).toBe(true);
});

for (const signal of ['SIGTERM', 'SIGHUP'] as const) {
  test(`preparation ${signal} teardown reaps owned detached descendants and preserves an unrelated installer`, async () => {
    const fixture = preparationFixture();
    const run = fixture.create({ mode: 'signal' });
    const unrelated = Bun.spawn(['/bin/sleep', '30'], { stdout: 'ignore', stderr: 'ignore' });
    const running = run.start();
    try {
      for (let attempt = 0; attempt < 250 && !existsSync(run.ready) && running.child.exitCode === null; attempt += 1)
        await Bun.sleep(10);
      expect(
        existsSync(run.ready),
        await (running.child.exitCode === null ? Promise.resolve('installer startup') : running.stderr),
      ).toBe(true);
      // Both shell entries exec, so this is the production supervisor's PID.
      running.child.kill(signal);
      expect(await running.child.exited, await running.stderr).toBe(signal === 'SIGTERM' ? 143 : 129);
      run.reaped();
      expect(existsSync(`/proc/${unrelated.pid}`)).toBe(true);
      expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
    } finally {
      unrelated.kill('SIGTERM');
      await unrelated.exited;
      if (running.child.exitCode === null) running.child.kill('SIGTERM');
      await running.child.exited;
      await Promise.all([running.stdout, running.stderr]);
    }
  });
}

test('cold then warm native preparation reuses verified exact-platform lifecycle outputs with private writable copies', () => {
  const fixture = preparationFixture();
  const cold = fixture.create();
  expect(cold.execute().status).toBe(0);
  expect(cold.artifacts().cache).toBe('miss');
  const entry = join(fixture.directory, 'dependency-artifacts', cold.artifacts().key);
  utimesSync(entry, 1, 1);
  const program = dependencyPreparationProgram.replace(
    'attempt_started = time.monotonic()',
    `payload = ${JSON.stringify(join(entry, 'payload'))} + '/'
def count_payload_reads(event, args):
    if event == 'open' and isinstance(args[0], str) and args[2] & os.O_ACCMODE == os.O_RDONLY:
        if args[0].startswith(payload):
            print('payload-read ' + args[0][len(payload):], file=sys.stderr, flush=True)
        elif '/.temp/check-host/restore-' in args[0] and os.path.isfile(args[0]):
            print('staging-read ' + args[0], file=sys.stderr, flush=True)
sys.addaudithook(count_payload_reads)
attempt_started = time.monotonic()`,
  );
  const warm = fixture.create({ program });
  const result = warm.execute();
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toContain('remote-check: dependency phases on a (cache hit)');
  expect(warm.artifacts()).toMatchObject({
    cache: 'hit',
    key: cold.artifacts().key,
    packages: [{ name: '@fixture/native-installer', version: '1.2.3' }],
  });
  expect(statSync(entry).mtimeMs).toBeGreaterThan(1000);
  expect(fixture.events()).toEqual(['install:1.2.3', 'postinstall:1.2.3', 'download:1.2.3']);
  expect(existsSync(join(warm.run, 'command-invoked'))).toBe(true);
  const binary = 'node_modules/native-installer/bin/native';
  const payloadReads = Array.from(result.stderr.matchAll(/^payload-read (.+)$/gm), (match) => match[1]);
  const manifest = JSON.parse(readFileSync(join(entry, 'manifest.json'), 'utf8'));
  const payloadFiles = Object.keys(manifest.entries).filter((file) => manifest.entries[file][0] === 'file');
  expect(payloadReads.sort()).toEqual(payloadFiles.sort());
  expect(result.stderr).not.toContain('staging-read ');
  expect(statSync(join(warm.run, binary)).ino).not.toBe(statSync(join(cold.run, binary)).ino);
  expect(statSync(join(warm.run, binary)).ino).not.toBe(statSync(join(entry, 'payload', binary)).ino);
  writeFileSync(join(warm.run, binary), 'mutated by command');
  const third = fixture.create();
  expect(third.execute().status).toBe(0);
  expect(third.artifacts().cache).toBe('hit');
  expect(fixture.events()).toHaveLength(3);
  console.info(
    'preparation cache evidence',
    JSON.stringify({
      packages: warm.artifacts().packages,
      runs: 3,
      installs: 1,
      postinstalls: 1,
      downloads: 1,
      privateCopies: true,
      payloadReads: payloadReads.length,
      payloadBytes: payloadReads.reduce((bytes, file) => bytes + statSync(join(entry, 'payload', file)).size, 0),
    }),
  );
});

test.skipIf(process.platform !== 'linux')(
  'reconnect recovers a bounded command tail without an observed BrokenPipe',
  () => {
    const root = mkdtempSync(join(tmpdir(), 'rezics-disconnected-output-'));
    try {
      mkdirSync(join(root, '.temp/check-host'), { recursive: true });
      const harness = String.raw`
import json, pathlib, subprocess, sys
root = pathlib.Path(sys.argv[1])
identity = {'schema': 1, 'host': 'a', 'run': 'disconnected'}
(root / '.remote-check-supervisor').write_text(json.dumps(identity))
program = root / 'supervisor.py'
program.write_text(sys.stdin.read())
command = 'touch "$1/.bun-install-complete"; touch "$1/command-started"; python3 -c \'import sys; sys.stdout.write("x"*100000+"fixture-stdout"); sys.stderr.write("fixture-stderr")\'; exit 7'
child = subprocess.Popen([sys.executable, str(program), 'supervise', '5000', 'a', 'disconnected',
                          str(root), 'sh', '-c', command, 'fixture', str(root)],
                         stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
child.stdin.close()
print(child.wait(timeout=10))
`;
      const result = spawnSync('python3', ['-c', harness, root], {
        input: dependencyPreparationProgram,
        encoding: 'utf8',
        timeout: 12_000,
      });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout.trim()).toBe('7');
      expect(existsSync(join(root, 'preparation-status.json'))).toBe(false);
      const retained = readFileSync(join(root, '.temp/check-host/disconnected-output'));
      expect(retained.byteLength).toBe(65_536);
      expect(retained.toString()).toContain('fixture-stdout');
      expect(retained.toString()).toContain('fixture-stderr');
      expect(existsSync(join(root, '.temp/check-host/disconnected-output.pending'))).toBe(false);
      writeFileSync(join(root, 'exit-status'), '7\n');
      const recovered = spawnSync('sh', ['-c', statusScript(root, 'a', 'disconnected')], { encoding: 'utf8' });
      expect(recovered.stdout).toBe('7\n');
      expect(recovered.stderr).toContain('remote-check: recovered command output after disconnect run=disconnected');
      expect(recovered.stderr).toContain('fixture-stdout');
      expect(recovered.stderr).toContain('fixture-stderr');
      expect(recovered.stderr.match(/fixture-stdout/g)).toHaveLength(1);
      expect(recovered.stderr.match(/fixture-stderr/g)).toHaveLength(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

function sweepArtifacts(directory: string, program = dependencyPreparationProgram) {
  const result = spawnSync('python3', ['-c', program, 'sweep', join(directory, 'dependency-artifacts')], {
    encoding: 'utf8',
    timeout: 10_000,
  });
  expect(result.status, result.stderr).toBe(0);
  return result;
}

const smallCacheDisk = "shutil.disk_usage = lambda _: type('Disk', (), {'total': 3000000, 'free': 3000000})()";

function writeBudgetEntry(cache: string, name: string, bytes: number, mtime: number) {
  const entry = join(cache, name);
  mkdirSync(entry, { recursive: true });
  writeFileSync(join(entry, 'payload'), 'x');
  writeFileSync(join(entry, '.cache-bytes'), String(bytes));
  utimesSync(entry, mtime, mtime);
}

test('unlocked least-recently-used artifacts are evicted until a new artifact fits the byte budget', () => {
  const cache = join(mkdtempSync(join(root, 'artifact-budget-')), 'dependency-artifacts');
  mkdirSync(join(cache, 'native'), { recursive: true });
  writeBudgetEntry(cache, 'a'.repeat(64), 1000, 1);
  writeBudgetEntry(join(cache, 'native'), 'b'.repeat(64), 1000, 2);
  writeBudgetEntry(cache, 'c'.repeat(64), 1000, 3);
  const result = spawnSync('python3', ['-c', dependencyPreparationProgram, 'admit', cache, '2500', '1000'], {
    encoding: 'utf8',
    timeout: 10_000,
  });
  expect(result.status, result.stderr).toBe(0);
  expect(existsSync(join(cache, 'a'.repeat(64)))).toBe(false);
  expect(existsSync(join(cache, 'native', 'b'.repeat(64)))).toBe(false);
  expect(existsSync(join(cache, 'c'.repeat(64)))).toBe(true);
});

test('an artifact held by a running check is never evicted', async () => {
  const cache = join(mkdtempSync(join(root, 'artifact-lock-')), 'dependency-artifacts');
  mkdirSync(cache);
  writeBudgetEntry(cache, 'a'.repeat(64), 1000, 1);
  writeBudgetEntry(cache, 'b'.repeat(64), 1000, 2);
  writeBudgetEntry(cache, 'c'.repeat(64), 1000, 3);
  const holder = Bun.spawn(['flock', join(cache, `${'a'.repeat(64)}.lock`), 'sh', '-c', 'echo LOCKED; cat'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  try {
    await waitForOutput(holder, 'LOCKED\n');
    const result = spawnSync('python3', ['-c', dependencyPreparationProgram, 'admit', cache, '2500', '1000'], {
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(existsSync(join(cache, 'a'.repeat(64)))).toBe(true);
    expect(existsSync(join(cache, 'b'.repeat(64)))).toBe(false);
    expect(existsSync(join(cache, 'c'.repeat(64)))).toBe(false);
  } finally {
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
  }
});

test('legacy cache backlog and its global lock cannot delay source/native publication or change the command result', async () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  for (let index = 0; index < 388; index++) {
    const entry = join(cache, ...(index % 2 ? ['native'] : []), index.toString(16).padStart(64, '0'));
    mkdirSync(entry, { recursive: true });
    writeFileSync(join(entry, 'legacy'), 'unmeasured');
    if (index === 0) writeFileSync(join(entry, '.cache-bytes'), 'malformed');
  }
  const holder = Bun.spawn(['flock', cache, 'sh', '-c', 'echo LOCKED; cat'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  try {
    await waitForOutput(holder, 'LOCKED\n');
    const program = dependencyPreparationProgram.replace(
      'def install():',
      `
def forbidden(*args, **kwargs):
    raise RuntimeError('publication attempted global eviction')
evict_artifacts = forbidden
original_walk = os.walk
def guarded_walk(path, **kwargs):
    if str(path).startswith(${JSON.stringify(cache)}):
        raise RuntimeError('publication traversed a legacy artifact')
    return original_walk(path, **kwargs)
os.walk = guarded_walk
def install():`,
    );
    const run = fixture.create({ program, bound: 2000, command: ['sh', '-c', 'touch command-invoked; exit 23'] });
    const result = run.execute();
    expect(result.status, result.stderr).toBe(23);
    expect(readFileSync(join(run.run, 'exit-status'), 'utf8')).toBe('23\n');
    expect(existsSync(join(run.run, 'command-invoked'))).toBe(true);
    const request = readFileSync(join(run.run, 'maintenance-request'), 'utf8');
    for (const option of ['--no-block', 'Restart=no', 'IOSchedulingClass=idle', 'KillMode=control-group'])
      expect(request).toContain(option);
    expect(request).not.toContain('RuntimeMaxSec');
    expect(Number(readFileSync(join(cache, run.artifacts().key, '.cache-bytes'), 'utf8'))).toBeGreaterThan(0);
    expect(readdirSync(cache).filter((name) => /^[a-f0-9]{64}$/.test(name))).toHaveLength(195);
  } finally {
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
  }
});

test('scheduled cache maintenance defers before scanning while host pressure is paused', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const entry = join(cache, '.garbage', 'retained');
  mkdirSync(dirname(entry), { recursive: true });
  writeFileSync(entry, 'pending cleanup');
  const program = dependencyPreparationProgram.replace(
    'def maintain(cache, service=False):',
    `
def update_host_pressure(_):
    return 'paused', False, {'memoryFull': 0, 'ioFull': 10}
def observe_garbage(_):
    raise RuntimeError('paused maintenance must not scan')
def maintain(cache, service=False):`,
  );
  const result = spawnSync('python3', ['-c', program, 'maintain', cache], { encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(readFileSync(join(cache, '.maintenance-status.json'), 'utf8'))).toMatchObject({
    state: 'deferred',
    measurementValid: false,
  });
  expect(readFileSync(entry, 'utf8')).toBe('pending cleanup');
});

test('maintenance measures legacy batches, preserves active entries and locks, and deletes outside coordination', async () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const entries = Array.from({ length: 140 }, (_, index) =>
    join(cache, ...(index % 2 ? ['native'] : []), index.toString(16).padStart(64, '0')),
  );
  for (const entry of entries) {
    mkdirSync(entry, { recursive: true });
    writeFileSync(join(entry, 'legacy'), 'unknown bytes');
    utimesSync(entry, 1, 1);
  }
  writeFileSync(join(entries[1]!, '.cache-bytes'), Buffer.from([255]));
  writeFileSync(join(entries[2]!, '.cache-bytes'), '0' + ' '.repeat(64) + 'invalid');
  const holder = Bun.spawn(['flock', entries[0] + '.lock', 'sh', '-c', 'echo LOCKED; cat'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const guarded = dependencyPreparationProgram.replace(
    'def install():',
    `
${smallCacheDisk.replace("'free': 3000000", "'free': 0")}
original_unlink = os.unlink
def guarded_unlink(path, *args, **kwargs):
    with contextlib.ExitStack() as owned:
        fd = os.open(${JSON.stringify(cache)}, os.O_RDONLY)
        owned.callback(os.close, fd)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    return original_unlink(path, *args, **kwargs)
os.unlink = guarded_unlink
def install():`,
  );
  try {
    await waitForOutput(holder, 'LOCKED\n');
    sweepArtifacts(fixture.directory, guarded);
    expect(entries.every(existsSync)).toBe(true); // A partial accounting batch cannot claim completion.
    expect(JSON.parse(readFileSync(join(cache, '.sweep-state.json'), 'utf8')).eviction.cursor).not.toBeNull();
    let last = '';
    for (let tick = 0; tick < 100 && entries.slice(1).some(existsSync); tick++) {
      last = sweepArtifacts(fixture.directory, guarded).stderr;
      expect(existsSync(entries[0]!)).toBe(true);
    }
    expect(entries.slice(1).some(existsSync)).toBe(false);
    expect(last).toContain('attachedBytes');
    expect(existsSync(entries[0] + '.lock')).toBe(true);
    expect(spawnSync('flock', ['-n', entries[0] + '.lock', 'true']).status).not.toBe(0);
  } finally {
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
  }
});

test('maintenance revalidates last use and replacement identity before detaching measured LRU entries', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const entries = ['a', 'b', 'c'].map((name, index) =>
    join(cache, ...(index === 1 ? ['native'] : []), name.repeat(64)),
  );
  for (const [index, entry] of entries.entries()) {
    mkdirSync(entry, { recursive: true });
    writeFileSync(join(entry, '.cache-bytes'), '1'); // Manifest estimates cannot fund detachment.
    writeFileSync(join(entry, 'allocated'), 'x'.repeat(200000));
    utimesSync(entry, index + 1, index + 1);
  }
  const program = dependencyPreparationProgram.replace(
    'def install():',
    `
changed = [False]
def changed_since_snapshot(_):
    if changed[0] or sys._getframe(1).f_code.co_name != 'evict_artifacts':
        return type('Disk', (), {'total': 3000000, 'free': 3000000})()
    changed[0] = True
    touch_artifacts(Path(${JSON.stringify(entries[0])}))
    entry = Path(${JSON.stringify(entries[1])})
    with (entry.parent / (entry.name + '.lock')).open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        entry.rename(Path(${JSON.stringify(fixture.directory)}) / 'replaced')
        entry.mkdir()
        (entry / 'allocated').write_bytes(b'x' * 200000)
        os.utime(entry, ns=(2000000000, 2000000000))
    return type('Disk', (), {'total': 3000000, 'free': 3000000})()
shutil.disk_usage = changed_since_snapshot
def install():`,
  );
  sweepArtifacts(fixture.directory, program);
  expect(entries.map(existsSync)).toEqual([true, true, false]);
  expect(entries.every((entry) => existsSync(entry + '.lock'))).toBe(true);
  const maintenance = dependencyPreparationProgram.replace('def install():', smallCacheDisk + '\ndef install():');
  sweepArtifacts(fixture.directory, maintenance);
  expect(entries.map(existsSync)).toEqual([true, false, false]); // Both layers reach the shared byte target.
  sweepArtifacts(fixture.directory, maintenance.replace("'free': 3000000", "'free': 0"));
  expect(entries.some(existsSync)).toBe(false); // Free-space pressure reduces the same target to zero.
});

test('unbounded background deletion recovers interruption, preserves warm reuse, and drains large deep symlink trees', async () => {
  const fixture = preparationFixture();
  const run = fixture.create({
    command: ['sh', '-c', 'touch command-invoked; printf broken > .temp/check-host/prepare.py'],
  });
  expect(run.execute().status).toBe(0);
  const request = readFileSync(join(run.run, 'maintenance-request'), 'utf8').trim().split('\n');
  rmSync(join(run.run, '.temp/check-host/prepare.py'));
  sweepArtifacts(fixture.directory, request[request.indexOf('python3') + 2]!);
  const cache = join(fixture.directory, 'dependency-artifacts');
  const garbage = join(cache, '.garbage', 'interrupted');
  mkdirSync(garbage, { recursive: true });
  for (let index = 0; index < 1200; index++) writeFileSync(join(garbage, String(index)), 'old bytes');
  const ready = join(fixture.directory, 'deleting');
  const program = dependencyPreparationProgram.replace(
    'def install():',
    `
original_unlink = os.unlink
def slow_unlink(path, *args, **kwargs):
    Path(${JSON.stringify(ready)}).touch()
    time.sleep(60)
    return original_unlink(path, *args, **kwargs)
os.unlink = slow_unlink
def install():`,
  );
  const child = Bun.spawn(['python3', '-c', program, 'sweep', cache], { stdout: 'pipe', stderr: 'pipe' });
  try {
    await waitFor(() => existsSync(ready));
    expect(spawnSync('flock', ['-n', cache, 'true']).status).toBe(0);
    sweepArtifacts(fixture.directory); // Another sweeper skips the busy deletion owner.
    const warm = fixture.create();
    expect(warm.execute().status).toBe(0);
    expect(warm.artifacts().cache).toBe('hit');
    const publisher = fixture.create({ lock: 'changed-during-slow-maintenance' });
    expect(publisher.execute().status).toBe(0);
    expect(publisher.artifacts().cache).toBe('miss');
    child.kill('SIGKILL');
    await child.exited;
    sweepArtifacts(fixture.directory);
    expect(existsSync(garbage)).toBe(false); // One invocation drains beyond the former 128-node limit.
    const deep = join(cache, '.garbage', 'deep');
    mkdirSync(join(deep, ...Array(600).fill('d')), { recursive: true });
    const outside = join(fixture.directory, 'keep');
    writeFileSync(outside, 'unrelated');
    symlinkSync(outside, join(deep, 'link'));
    writeFileSync(join(cache, '.garbage-cursor'), Buffer.from([255])); // Ignore obsolete cursors.
    sweepArtifacts(fixture.directory);
    expect(existsSync(deep)).toBe(false);
    expect(readFileSync(outside, 'utf8')).toBe('unrelated');
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
    await child.exited;
    await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  }
});

test('interrupted empty-garbage bootstrap keeps its tombstone and private preparation working until restart', async () => {
  const fixture = preparationFixture();
  const cold = fixture.create();
  expect(cold.execute().status).toBe(0);
  const cache = join(fixture.directory, 'dependency-artifacts');
  const entry = join(cache, cold.artifacts().key);
  writeFileSync(entry + '.invalid', '');
  const ready = join(fixture.directory, 'retiring');
  const program = dependencyPreparationProgram.replace(
    'def install():',
    `
original_unlink = os.unlink
def slow_unlink(path, *args, **kwargs):
    Path(${JSON.stringify(ready)}).touch()
    time.sleep(60)
    return original_unlink(path, *args, **kwargs)
os.unlink = slow_unlink
def install():`,
  );
  const child = Bun.spawn(['python3', '-c', program, 'sweep', cache], { stdout: 'ignore', stderr: 'pipe' });
  const logs = new Response(child.stderr).text();
  try {
    await waitFor(() => existsSync(ready));
    expect(existsSync(entry + '.retiring')).toBe(true);
    const privateRun = fixture.create();
    expect(privateRun.execute().status).toBe(0);
    expect(privateRun.artifacts().cache).toBe('miss');
    child.kill('SIGKILL');
    await child.exited;
    sweepArtifacts(fixture.directory);
    expect(existsSync(entry)).toBe(false);
    expect(existsSync(entry + '.retiring')).toBe(false);
    expect(existsSync(entry + '.lock')).toBe(true);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
    await child.exited;
    await logs;
  }
});

test('registration replaces a stale captured service once, reuses current code, and serializes concurrent publishers', async () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const program = join(fixture.directory, 'maintenance.py');
  const current = join(fixture.directory, 'current');
  const events = join(fixture.directory, 'registration-events');
  writeFileSync(program, dependencyPreparationProgram);
  writeFileSync(current, 'old captured timer program');
  writeFileSync(
    join(fixture.directory, 'bin/systemctl'),
    `#!/bin/sh
printf '%s\\n' "$*" >> registration-events
if [ "$1" = show ]; then cat current; fi
`,
  );
  writeFileSync(
    join(fixture.directory, 'bin/systemd-run'),
    `#!/bin/sh
printf '%s\\n' create >> registration-events
for last do :; done
printf '%s' "$last" > current
`,
  );
  const start = () =>
    Bun.spawn(['python3', program, 'register', cache], {
      cwd: fixture.directory,
      env: { ...process.env, PATH: `${join(fixture.directory, 'bin')}:${process.env.PATH}` },
      stdout: 'pipe',
      stderr: 'pipe',
    });
  const one = start(),
    two = start();
  expect(await one.exited, await new Response(one.stderr).text()).toBe(0);
  expect(await two.exited, await new Response(two.stderr).text()).toBe(0);
  const log = readFileSync(events, 'utf8').trim().split('\n');
  expect(log.filter((line) => line === 'create')).toHaveLength(1);
  expect(log).toContain('stop rezics-check-cache-maintenance.service');
  expect(log).toContain('start rezics-check-cache-maintenance.service');
  expect(log.filter((line) => line === 'stop rezics-check-cache-maintenance.timer')).toHaveLength(2);
});

test('physical deletion funds aggregate detachment, while competing owners and restarts mint no credit', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const garbage = join(cache, '.garbage');
  mkdirSync(garbage, { recursive: true });
  writeFileSync(join(garbage, 'old'), 'x'.repeat(65536));
  for (const name of ['a', 'b']) {
    const entry = join(cache, name.repeat(64));
    mkdirSync(entry);
    writeFileSync(join(entry, 'payload'), 'x'.repeat(40000));
  }
  const competitor = join(fixture.directory, 'competitor.py');
  writeFileSync(competitor, dependencyPreparationProgram);
  const probe = `
def evict_artifacts(cache):
    initial = RECLAIM_CREDIT
    assert initial > 0
    entries = [cache / ('a' * 64), cache / ('b' * 64)]
    admitted = 0
    for entry in entries:
        size = measure_tree(cache, entry)
        with (cache / (entry.name + '.lock')).open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if detach_artifacts(cache, entry, size):
                admitted += size
    assert 0 < admitted <= initial
    assert sum(entry.exists() for entry in entries) == 1
    assert RECLAIM_CREDIT == initial - admitted
    competitor = subprocess.run(['python3', ${JSON.stringify(competitor)}, 'sweep', str(cache)])
    assert competitor.returncode == 0
    assert RECLAIM_CREDIT == initial - admitted
`;
  sweepArtifacts(fixture.directory, dependencyPreparationProgram.replace('def install():', probe + '\ndef install():'));
  const restart = `
assert RECLAIM_CREDIT == 0
entry = Path(${JSON.stringify(cache)}) / ('b' * 64)
assert not detach_artifacts(entry.parent, entry, measure_tree(entry.parent, entry))
assert entry.exists()
sys.exit(0)
`;
  const result = spawnSync(
    'python3',
    ['-c', dependencyPreparationProgram.replace('attempt_started = time.monotonic()', restart), 'sweep', cache],
    { encoding: 'utf8' },
  );
  expect(result.status, result.stderr).toBe(0);
});

test('sparse logical bytes and legacy hardlinks do not create reclamation credit', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const garbage = join(cache, '.garbage');
  mkdirSync(garbage, { recursive: true });
  writeFileSync(join(garbage, 'sparse'), '');
  truncateSync(join(garbage, 'sparse'), 128 * 1024 * 1024);
  const retained = join(fixture.directory, 'retained');
  writeFileSync(retained, 'x'.repeat(8192));
  linkSync(retained, join(garbage, 'linked'));
  const probe = '\ndef evict_artifacts(cache):\n    assert RECLAIM_CREDIT == 0\n';
  sweepArtifacts(fixture.directory, dependencyPreparationProgram.replace('def install():', probe + '\ndef install():'));
  expect(readFileSync(retained, 'utf8')).toHaveLength(8192);
});

test('large artifact measurements yield at a fixed work budget and resume before retirement', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const key = 'e'.repeat(64);
  const entry = join(cache, key);
  mkdirSync(entry, { recursive: true });
  for (let index = 0; index < 256; index++) writeFileSync(join(entry, `payload-${index}`), 'legacy');
  writeFileSync(entry + '.invalid', '');
  const bounded = dependencyPreparationProgram.replace(
    'MAINTENANCE_WORK_BUDGET = 8192',
    'MAINTENANCE_WORK_BUDGET = 128',
  );

  sweepArtifacts(fixture.directory, bounded);
  const firstState = JSON.parse(readFileSync(join(cache, '.sweep-state.json'), 'utf8'));
  const firstStatus = JSON.parse(readFileSync(join(cache, '.maintenance-status.json'), 'utf8'));
  expect(firstState.tree?.root).toBe(key);
  expect(firstStatus.measurementValid).toBe(false);
  expect(firstStatus.memoryHighWaterBytes).toBeGreaterThan(0);

  for (let pass = 0; pass < 80 && existsSync(entry); pass++) sweepArtifacts(fixture.directory, bounded);
  expect(existsSync(entry)).toBe(false);
  expect(existsSync(entry + '.retiring')).toBe(false);
  expect(JSON.parse(readFileSync(join(cache, '.maintenance-status.json'), 'utf8')).measurementValid).toBe(true);
});

test('a new maintenance cycle discovers tombstones after the prior namespace scan completed', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  sweepArtifacts(fixture.directory);

  const key = 'c'.repeat(64);
  const entry = join(cache, key);
  mkdirSync(entry);
  writeFileSync(join(entry, 'payload'), 'retired');
  const marker = spawnSync(
    'python3',
    [
      '-c',
      "import json,os,sys; p=sys.argv[1]; s=os.stat(p); open(p+'.retiring','w').write(json.dumps([s.st_mtime_ns,s.st_dev,s.st_ino]))",
      entry,
    ],
    { encoding: 'utf8' },
  );
  expect(marker.status, marker.stderr).toBe(0);

  sweepArtifacts(fixture.directory);
  expect(existsSync(entry)).toBe(false);
  expect(existsSync(entry + '.retiring')).toBe(false);
});

test('oversized maintenance records and malformed retirement markers stay bounded and cannot authorize deletion', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const key = 'd'.repeat(64);
  const entry = join(cache, key);
  mkdirSync(entry, { recursive: true });
  writeFileSync(join(entry, 'payload'), 'retain');
  writeFileSync(entry + '.retiring', 'x'.repeat(1024));
  writeFileSync(join(cache, '.maintenance-status.json'), 'x'.repeat(70 * 1024));
  writeFileSync(join(cache, '.sweep-state.json'), 'x'.repeat(600 * 1024));

  const result = spawnSync('python3', ['-c', dependencyPreparationProgram, 'sweep', cache], { encoding: 'utf8' });
  expect(result.status).toBe(70);
  expect(existsSync(entry)).toBe(true);
  const status = JSON.parse(readFileSync(join(cache, '.maintenance-status.json'), 'utf8'));
  expect(status.state).toBe('error');
  expect(status.error.length).toBeLessThanOrEqual(512);
});

test('idle service reports physical garbage alarm and recovery and continues without completed checks', async () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const garbage = join(cache, '.garbage');
  mkdirSync(garbage, { recursive: true });
  writeFileSync(join(garbage, 'allocated'), 'x'.repeat(256000));
  const program = dependencyPreparationProgram
    .replace(
      'def install():',
      `
${smallCacheDisk}
original_unlink = os.unlink
def observable_unlink(path, *args, **kwargs):
    time.sleep(.02)
    return original_unlink(path, *args, **kwargs)
os.unlink = observable_unlink
def install():`,
    )
    .replace('for _ in range(30):', 'for _ in range(1):')
    .replace('time.sleep(1)', 'time.sleep(.02)');
  const child = Bun.spawn(['python3', '-c', program, 'maintain', cache], { stdout: 'ignore', stderr: 'pipe' });
  const logs = new Response(child.stderr).text();
  const status = () => JSON.parse(readFileSync(join(cache, '.maintenance-status.json'), 'utf8'));
  try {
    await waitFor(() => existsSync(join(cache, '.maintenance-status.json')) && status().alarm === true);
    expect(status()).toMatchObject({ cache, totalBytes: 3000000, thresholdBytes: 150000 });
    expect(status().garbageBytes).toBeGreaterThan(150000);
    await waitFor(() => status().measurementValid && status().alarm === false);
    mkdirSync(join(garbage, 'later'));
    writeFileSync(join(garbage, 'later', 'bytes'), 'x'.repeat(8192));
    const incoming = Array.from({ length: 6 }, (_, index) => join(cache, index.toString(16).padStart(64, '0')));
    for (const entry of incoming) {
      mkdirSync(entry);
      writeFileSync(join(entry, 'allocated'), 'x'.repeat(40000));
      writeFileSync(entry + '.invalid', '');
    }
    await waitFor(() => {
      expect(status().admittedBytes).toBeLessThanOrEqual(status().deletedBytes);
      return !incoming.some(existsSync) && !existsSync(join(garbage, 'later')) && status().measurementValid;
    });
    expect(status().deletedBytes).toBeGreaterThan(256000);
    expect(status().garbageBytes).toBe(0);
  } finally {
    child.kill('SIGTERM');
    expect(await child.exited).toBe(0);
  }
  expect(await logs).toContain('ALARM garbage exceeds 5%');
});

test('unavailable measurement after restart retains the last alarm and exposes the error', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  mkdirSync(cache);
  writeFileSync(
    join(cache, '.maintenance-status.json'),
    JSON.stringify({ cache, alarm: true, garbageBytes: 900000, totalBytes: 3000000 }),
  );
  const program = dependencyPreparationProgram.replace(
    'def install():',
    `
def unavailable(_):
    raise OSError('capacity unavailable')
shutil.disk_usage = unavailable
def install():`,
  );
  const result = spawnSync('python3', ['-c', program, 'sweep', cache], { encoding: 'utf8' });
  expect(result.status).toBe(70);
  const status = JSON.parse(readFileSync(join(cache, '.maintenance-status.json'), 'utf8'));
  expect(status).toMatchObject({
    alarm: true,
    garbageBytes: 900000,
    measurementValid: false,
    state: 'error',
    error: 'capacity unavailable',
  });
});

test('concurrent corrupt source/native replacements skip optional publication and retain command outcomes', async () => {
  const fixture = preparationFixture();
  const cold = fixture.create();
  expect(cold.execute().status).toBe(0);
  const cache = join(fixture.directory, 'dependency-artifacts');
  rmSync(join(cache, cold.artifacts().key, 'manifest.json'));
  const native = join(cache, 'native');
  for (const name of readdirSync(native).filter((name) => /^[a-f0-9]{64}$/.test(name)))
    rmSync(join(native, name, 'manifest.json'));
  const one = fixture.create({ command: ['sh', '-c', 'touch command-invoked; exit 23'] });
  const two = fixture.create();
  const first = one.start(),
    second = two.start();
  expect(await first.child.exited, await first.stderr).toBe(23);
  expect(await second.child.exited, await second.stderr).toBe(0);
  await Promise.all([first.stdout, second.stdout]);
  expect(existsSync(join(cache, '.garbage'))).toBe(false);
  expect(existsSync(join(one.run, 'command-invoked'))).toBe(true);
  sweepArtifacts(fixture.directory); // Invalid replacements retire even below the capacity target.
  expect(existsSync(join(cache, cold.artifacts().key))).toBe(false);
  expect(fixture.create().execute().status).toBe(0);
});

test('full-disk source/native publication skips optional caching without eviction, retry or command failure', () => {
  const fixture = preparationFixture();
  const cache = join(fixture.directory, 'dependency-artifacts');
  const old = join(cache, 'd'.repeat(64));
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, 'old-artifact'), 'old bytes');
  const program = dependencyPreparationProgram.replace(
    "        copy_entries(root, stage / 'payload', manifest['entries'])",
    `        (stage / 'partial').write_text('partial publication')
        raise OSError(errno.ENOSPC, 'No space left on device')`,
  );
  const run = fixture.create({ program });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(0);
  expect(existsSync(join(run.run, 'command-invoked'))).toBe(true);
  expect(existsSync(old)).toBe(true);
  expect(existsSync(join(cache, run.artifacts().key))).toBe(false);
  expect(result.stderr.match(/publication skipped after ENOSPC/g)).toHaveLength(2);
  const partials = readdirSync(join(run.run, '.temp/check-host')).filter((name) => name.startsWith('artifacts-'));
  expect(partials).toHaveLength(2); // Private run staging is disposed by normal owned-run cleanup.
  expect(partials.every((name) => existsSync(join(run.run, '.temp/check-host', name, 'partial')))).toBe(true);
});

test('pressure control failures abort warm verification without invalidating source or native artifacts', () => {
  const fixture = preparationFixture();
  const settings = { mode: 'native', version: '1.20261019.1' };
  const cold = fixture.create(settings);
  expect(cold.execute().status).toBe(0);
  const cache = join(fixture.directory, 'dependency-artifacts');
  const key = cold.artifacts().key;
  const events = fixture.events();
  for (const layer of ['source', 'native']) {
    // Expose the warm native seed only after checking the complete entry.
    if (layer === 'native') rmSync(join(cache, key), { recursive: true });
    const entry = layer === 'source' ? join(cache, key) : join(cache, 'native', key);
    const phase = `${layer}-cache-verification`;
    const program = dependencyPreparationProgram
      .replace(
        'PREPARATION_PRESSURE_SECONDS = {}',
        `PREPARATION_PRESSURE_SECONDS = {}
def update_host_pressure(directory, ordinary=False):
    if PREPARATION_IO_PHASE != '${phase}': return 'clear', False, None
    if PREPARATION_IO_PHASE == 'native-cache-verification': raise OSError(errno.EIO, 'pressure state')
    return 'paused', False, {'memoryFull': 0, 'ioFull': 10}`,
      )
      .replace(
        '    PREPARATION_IO_PHASE = phase',
        `    global PREPARATION_IO_NEXT
    PREPARATION_IO_PHASE = phase
    if phase == '${phase}': PREPARATION_IO_NEXT = 0
    if phase == 'host-pressure-wait': raise OSError(errno.EIO, 'pressure marker')`,
      );
    const warm = fixture.create({ ...settings, program });
    const result = warm.execute();
    expect(result.status, result.stderr).toBe(70);
    expect(warm.receipt()).toMatchObject({
      phase: 'install/preparation',
      status: 'infrastructure-failure',
      logTail: expect.stringContaining(`host pressure control failed during ${phase}`),
    });
    expect(fixture.events()).toEqual(events);
    expect(existsSync(join(warm.run, 'command-invoked'))).toBe(false);
    expect(existsSync(join(warm.run, '.bun-install-complete'))).toBe(false);
    expect(readdirSync(join(warm.run, '.temp/check-host')).some((name) => name.startsWith('restore-'))).toBe(false);
    expect(existsSync(join(entry, 'manifest.json'))).toBe(true);
    expect(existsSync(`${entry}.invalid`)).toBe(false);
  }
});

test('native preparation invalidates changed package version, lock, platform, runtime revision and corrupt or partial artifacts', () => {
  const fixture = preparationFixture();
  const first = fixture.create();
  expect(first.execute().status).toBe(0);
  const originalKey = first.artifacts().key;
  for (const settings of [
    { version: '2.0.0' },
    { lock: 'changed-frozen-lock' },
    { program: dependencyPreparationProgram.replace('platform.machine()', "'other-platform'") },
    { revision: 'abcdef1234' },
  ]) {
    const changed = fixture.create(settings);
    const result = changed.execute();
    expect(result.status, result.stderr).toBe(0);
    expect(changed.artifacts().cache).toBe('miss');
    expect(changed.artifacts().key).not.toBe(originalKey);
  }
  const entry = join(fixture.directory, 'dependency-artifacts', originalKey);
  const binary = join(entry, 'payload/node_modules/native-installer/bin/native');
  writeFileSync(binary, Buffer.alloc(statSync(binary).size, 'x'));
  const manifestPath = join(entry, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  writeFileSync(manifestPath, JSON.stringify({ ...manifest, removed: ['source.txt'] }));
  const corrupt = fixture.create();
  const result = corrupt.execute();
  expect(result.status, result.stderr).toBe(0);
  expect(corrupt.artifacts().cache).toBe('miss');
  expect(readFileSync(join(corrupt.run, 'generated/source.txt'), 'utf8')).toBe('original source');
  expect(readdirSync(join(corrupt.run, '.temp/check-host')).filter((name) => name.startsWith('restore-'))).toEqual([]);
  rmSync(manifestPath);
  const partial = fixture.create();
  expect(partial.execute().status).toBe(0);
  expect(partial.artifacts().cache).toBe('miss');
  expect(fixture.events().filter((event) => event.startsWith('download:'))).toHaveLength(7);
});

test('concurrent native preparation publishes once atomically and a bounded cache waiter cannot remove the publisher', async () => {
  const fixture = preparationFixture();
  const first = fixture.create({ delay: '1.0' });
  const running = first.start();
  for (
    let attempt = 0;
    attempt < 250 && !fixture.events().includes('postinstall:1.2.3') && running.child.exitCode === null;
    attempt += 1
  )
    await Bun.sleep(10);
  expect(fixture.events()).toContain('postinstall:1.2.3');
  const waiter = fixture.create({ bound: 400 });
  const waiting = waiter.start();
  const second = fixture.create();
  const concurrent = second.start();
  expect(await waiting.child.exited, await waiting.stderr).toBe(70);
  expect(existsSync(join(waiter.run, 'command-invoked'))).toBe(false);
  expect(await running.child.exited, await running.stderr).toBe(0);
  expect(await concurrent.child.exited, await concurrent.stderr).toBe(0);
  await Promise.all([running.stdout, waiting.stdout, concurrent.stdout]);
  expect(first.artifacts().cache).toBe('miss');
  expect(second.artifacts()).toMatchObject({ cache: 'hit', key: first.artifacts().key });
  expect(fixture.events()).toEqual(['install:1.2.3', 'postinstall:1.2.3', 'download:1.2.3']);
  const final = fixture.create();
  expect(final.execute().status).toBe(0);
  expect(final.artifacts().cache).toBe('hit');
});

test('admission probes refresh only the uploaded placement so queued work cannot be swept before execution', async () => {
  const fixture = scenario({ a: { available: 20e9 } });
  const result = await remote(fixture.env, workspace(), ['true']);
  expect(result.code).toBe(0);
  const upload = fixture.events().find((event) => event.kind === 'rsync')!;
  const directory = String(upload.destination)
    .slice(String(upload.destination).indexOf(':') + 1)
    .replace(/\/$/, '');
  const probes = fixture.events().filter((event) => event.kind === 'probe');
  expect(probes.some((event) => String((event.argv as string[]).at(-1)).includes(`touch ${directory}/.alive`))).toBe(
    true,
  );
});

test('successful preparation leaves a quiet live command outside the preparation bound and preserves native failure status', () => {
  const fixture = preparationFixture();
  const quiet = fixture.create({ bound: 4000, command: ['/bin/sleep', '6'], timeout: 25_000 });
  const result = quiet.execute();
  expect(result.status, result.stderr).toBe(0);
  expect(existsSync(join(quiet.run, 'preparation-status.json'))).toBe(false);
  expect(existsSync(join(quiet.run, 'command-started'))).toBe(true);
  expect(readFileSync(join(quiet.run, 'exit-status'), 'utf8')).toBe('0\n');
  const failed = fixture.create({ command: ['sh', '-c', 'exit 70'] });
  expect(failed.execute().status).toBe(70);
  expect(failed.artifacts().cache).toBe('hit');
  expect(existsSync(join(failed.run, 'preparation-status.json'))).toBe(false);
  expect(existsSync(join(failed.run, 'command-started'))).toBe(true);
  expect(fixture.events().filter((event) => event.startsWith('download:'))).toHaveLength(1);
});

test('native command failure remains native after reaping detached command descendants', () => {
  const fixture = preparationFixture();
  const run = fixture.create({
    command: [
      'python3',
      '-c',
      `
import os,pathlib,subprocess,sys,time
child = subprocess.Popen([sys.executable, '-c', 'import os,pathlib,signal,time; signal.signal(signal.SIGTERM, signal.SIG_IGN); pathlib.Path(os.environ["PREPARATION_READY"]).touch(); time.sleep(60)'], start_new_session=True)
pathlib.Path(os.environ['PREPARATION_PIDS']).write_text(str(child.pid))
while not pathlib.Path(os.environ['PREPARATION_READY']).exists(): time.sleep(.005)
sys.exit(7)
`,
    ],
  });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(7);
  expect(readFileSync(join(run.run, 'exit-status'), 'utf8')).toBe('7\n');
  expect(existsSync(join(run.run, 'preparation-status.json'))).toBe(false);
  const pid = readFileSync(run.pids, 'utf8').trim();
  expect(existsSync(`/proc/${pid}`)).toBe(false);
});

test.each(['task', 'invalid-task', 'missing-task'])(
  'native preparation verifies the project Task binary before command startup: %s',
  (mode) => {
    const fixture = preparationFixture();
    const run = fixture.create({ mode, version: '3.54.0' });
    const result = run.execute();
    expect(result.status, result.stderr).toBe(mode === 'task' ? 0 : 70);
    expect(existsSync(join(run.run, 'command-invoked'))).toBe(mode === 'task');
    if (mode !== 'task') {
      expect(run.receipt()).toMatchObject({ status: 'infrastructure-failure', phase: 'install/preparation' });
      expect(result.stderr).toContain(mode === 'invalid-task' ? 'binary version mismatch' : 'bin/task');
    }
  },
);

test('native preparation rejects a stale workerd binary even when its installer returned success', () => {
  const fixture = preparationFixture();
  const run = fixture.create({ mode: 'invalid-native', version: '1.20261019.1' });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(70);
  expect(run.receipt()).toMatchObject({ status: 'infrastructure-failure', phase: 'install/preparation' });
  expect(result.stderr).toContain('workerd@1.20261019.1 binary version mismatch');
  expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
  expect(existsSync(join(run.run, '.bun-install-complete'))).toBe(false);
});

test('native preparation certifies both workerd versions and pinned Bun revision before warm reuse', () => {
  const fixture = preparationFixture();
  const bunVersion =
    JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8')).packageManager.slice(4) + '+fixture';
  const evidence = [];
  for (const version of ['1.20261019.1', '1.20261023.1']) {
    const cold = fixture.create({ mode: 'native', version });
    const installed = cold.execute();
    expect(installed.status, installed.stderr).toBe(0);
    expect(cold.artifacts().cache).toBe('miss');
    const warm = fixture.create({ mode: 'native', version });
    const reused = warm.execute();
    expect(reused.status, reused.stderr).toBe(0);
    expect(warm.artifacts()).toMatchObject({ cache: 'hit', key: cold.artifacts().key });
    expect(warm.artifacts().nativeChecks).toContainEqual({
      name: 'workerd',
      version,
      binaryVersion: `workerd ${version.slice(2, 6)}-${version.slice(6, 8)}-${version.slice(8, 10)}`,
    });
    expect(warm.artifacts().nativeChecks).toContainEqual({
      name: 'bun',
      version: bunVersion,
      revision: expect.any(String),
    });
    expect(fixture.events().filter((event) => event === `download:${version}`)).toHaveLength(1);
    evidence.push(warm.artifacts().nativeChecks);
  }
  expect(fixture.events().filter((event) => event.startsWith('download:bun@'))).toHaveLength(2);
  console.info(
    'native version cache evidence',
    JSON.stringify({ runs: 4, workerdDownloads: 2, bunDownloads: 2, verifiedPackages: evidence }),
  );
});

test('two runs with the same dependency inputs reuse one artifact; a lockfile change does not', () => {
  const fixture = preparationFixture();
  const cold = fixture.create({ source: 'first source' });
  expect(cold.execute().status).toBe(0);
  const edited = fixture.create({ source: 'unrelated prose edit' });
  const reused = edited.execute();
  expect(reused.status, reused.stderr).toBe(0);
  expect(edited.artifacts()).toMatchObject({ cache: 'hit', key: cold.artifacts().key });
  expect(fixture.events().filter((event) => event.startsWith('install:'))).toHaveLength(1);
  const changed = fixture.create({ lock: 'changed-frozen-lock' });
  const missed = changed.execute();
  expect(missed.status, missed.stderr).toBe(0);
  expect(changed.artifacts().cache).toBe('miss');
  expect(changed.artifacts().key).not.toBe(cold.artifacts().key);
});

test('owned physical resource samples cover preparation and command with native counters and bounded identity', () => {
  const fixture = preparationFixture();
  const group = join(fixture.directory, 'owned-cgroup');
  mkdirSync(group);
  writeFileSync(join(group, 'invocation'), 'fixture-owned-generation');
  writeFileSync(join(group, 'cpu.stat'), 'usage_usec 1000\n');
  writeFileSync(join(group, 'memory.peak'), '4096\n');
  const program = dependencyPreparationProgram.replace(
    'RESOURCE_CGROUP_OVERRIDE = None',
    `RESOURCE_CGROUP_OVERRIDE = ${JSON.stringify(group)}`,
  );
  const run = fixture.create({
    program,
    delay: '.08',
    command: [
      'python3',
      '-c',
      `import pathlib,time
time.sleep(.08)
p=pathlib.Path(${JSON.stringify(group)})
(p/'cpu.stat').write_text('usage_usec 201000\\n')
(p/'memory.peak').write_text('8192\\n')
time.sleep(.04)
print('exact native output')`,
    ],
  });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('exact native output');
  const resources = JSON.parse(readFileSync(join(run.run, 'physical-resources.json'), 'utf8'));
  const physical = {
    schema: 1 as const,
    host: 'a',
    run: resources.run,
    exitCode: 0,
    lifetimeFailure: null,
    resources,
  };
  expect(parseRemotePhysicalRunReceipt(physical)).toEqual(physical);
  expect(resources.boot).toBe(readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim());
  expect(resources.supervisor.pid).toBeGreaterThan(0);
  expect(existsSync(`/proc/${resources.supervisor.pid}`)).toBe(false);
  expect(resources.cgroup).toMatchObject({
    path: group,
    invocation: 'fixture-owned-generation',
    inode: statSync(group).ino,
    device: statSync(group).dev,
  });
  expect(resources.samples.map((s: { phase: string }) => s.phase)).toContain('preparation');
  expect(resources.samples.map((s: { phase: string }) => s.phase)).toContain('command');
  const terminal = resources.samples.filter(
    (s: { phase: string; usageUsec: number | null }) => s.phase === 'terminal' && s.usageUsec !== null,
  );
  expect(terminal.at(-1)).toMatchObject({ usageUsec: 201000, memoryPeakBytes: 8192 });
  expect(resources.sampledMaxCores).toBeGreaterThan(0);
  const intervals = resources.samples.filter((s: { cores: number | null }) => s.cores !== null);
  expect(resources.sampledMaxCores).toBe(Math.max(...intervals.map((s: { cores: number }) => s.cores)));
  expect(resources.samples.length).toBeLessThanOrEqual(1444);
  expect(Buffer.byteLength(JSON.stringify(resources))).toBeLessThan(500000);
  expect(resources.commandStartedMonoMs).toBeGreaterThanOrEqual(resources.startedMonoMs);
  expect(parseRemotePhysicalRunReceipt({ ...physical, run: 'stale-incarnation' })).toBeNull();
  expect(parseRemotePhysicalRunReceipt({ ...physical, resources: { ...resources, host: 'other-host' } })).toBeNull();
});

for (const mode of ['missing', 'regression', 'generation', 'boot', 'invocation'] as const) {
  test(`physical resource ${mode} is unavailable and cannot replace the native failure or restart work`, () => {
    const fixture = preparationFixture();
    const group = join(fixture.directory, 'owned-cgroup');
    mkdirSync(group);
    writeFileSync(join(group, 'invocation'), 'native-counter-fixture');
    writeFileSync(join(group, 'boot'), 'native-host-boot');
    writeFileSync(join(group, 'cpu.stat'), 'usage_usec 500000\n');
    writeFileSync(join(group, 'memory.peak'), '4096\n');
    const program = dependencyPreparationProgram
      .replace('RESOURCE_CGROUP_OVERRIDE = None', `RESOURCE_CGROUP_OVERRIDE = ${JSON.stringify(group)}`)
      .replace(
        "RESOURCE_BOOT_FILE = '/proc/sys/kernel/random/boot_id'",
        `RESOURCE_BOOT_FILE = ${JSON.stringify(join(group, 'boot'))}`,
      );
    const change =
      mode === 'missing'
        ? `(p/'cpu.stat').unlink()`
        : mode === 'boot'
          ? `(p/'boot').write_text('different-host-boot')`
          : mode === 'invocation'
            ? `(p/'invocation').write_text('different-generation')`
            : mode === 'regression'
              ? `(p/'cpu.stat').write_text('usage_usec 1\\n')`
              : `p.rename(str(p)+'-old'); p.mkdir(); (p/'cpu.stat').write_text('usage_usec 800000\\n'); (p/'memory.peak').write_text('8192\\n')`;
    const run = fixture.create({
      program,
      command: [
        'python3',
        '-c',
        `import pathlib,time,sys
time.sleep(.05)
p=pathlib.Path(${JSON.stringify(group)})
${change}
print('remote-check: infrastructure failure: remote run timed out {}')
sys.exit(7)`,
      ],
    });
    const result = run.execute();
    expect(result.status, result.stderr).toBe(7);
    const resource = JSON.parse(readFileSync(join(run.run, 'physical-resources.json'), 'utf8'));
    expect(
      resource.samples.some(
        (s: { phase: string; unavailable: unknown; usageUsec: unknown }) =>
          s.phase === 'terminal' && s.unavailable !== null && s.usageUsec === null,
      ),
    ).toBe(true);
    expect(readFileSync(join(run.run, 'exit-status'), 'utf8')).toBe('7\n');
    expect(existsSync(join(run.run, 'run-lifetime-status.json'))).toBe(false);
    expect(fixture.events().filter((e) => e.startsWith('install:'))).toHaveLength(1);
  });
}

test('durable cancellation at probe, upload, slot admission and command completion never retries or starts a fallback command', async () => {
  for (const phase of ['probe', 'rsync', 'slot', 'run', 'returns'] as const) {
    const config =
      phase === 'returns'
        ? { present: ['.temp/output'], slowReturnsMs: 200 }
        : phase === 'rsync'
          ? { slowUploadMs: 200 }
          : phase === 'slot'
            ? { busy: 100 }
            : phase === 'run'
              ? { hang: true, silentHang: true }
              : {};
    const fixture = scenario({ a: { available: 8e9, ...config } });
    const cancellation = { file: join(fixture.env.FAKE_DIR!, 'cancel.json'), id: `cancel-${phase}` };
    fixture.env.REMOTE_CHECK_CANCELLATION_FILE = cancellation.file;
    fixture.env.REMOTE_CHECK_CANCELLATION_ID = cancellation.id;
    if (phase === 'probe') requestExecutionCancellation(cancellation);
    const run = startRemote(
      fixture.env,
      workspace(),
      ['true'],
      phase === 'returns' ? ['--returns', '.temp/output'] : [],
    );
    if (phase !== 'probe') {
      await waitFor(() => fixture.events().some((e) => e.kind === phase));
      requestExecutionCancellation(cancellation);
    }
    expect(await run.child.exited, await run.stderr).toBe(143);
    await run.stdout;
    expect(fixture.events().filter((e) => e.kind === 'run')).toHaveLength(
      phase === 'run' || phase === 'returns' ? 1 : 0,
    );
    expect(slotMarkers(fixture.env, 'a')).toEqual([]);
    expect(fixture.events().filter((e) => e.kind === 'rsync').length).toBeLessThanOrEqual(phase === 'returns' ? 2 : 1);
  }
});

test('physical run lifetime uses safe estimate arithmetic, a finite fallback and an unraisable two-hour cap', () => {
  for (const [estimate, maximum, expected] of [
    [undefined, undefined, 7_200_000],
    [0, undefined, 7_200_000],
    [1, undefined, 1_000],
    [400, undefined, 1_200],
    [120_000, undefined, 360_000],
    [3_000_000, undefined, 7_200_000],
    [Number.MAX_SAFE_INTEGER, undefined, 7_200_000],
    [120_000, 123, 123],
    [120_000, 9_000_000, 360_000],
    [undefined, Number.MAX_SAFE_INTEGER, 7_200_000],
  ] as const)
    expect(effectiveRunLifetimeMs(estimate, maximum)).toBe(expected);
  for (const invalid of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => effectiveRunLifetimeMs(invalid)).toThrow('estimate-ms');
    expect(() => effectiveRunLifetimeMs(1, invalid)).toThrow('max-ms');
  }
  expect(() => effectiveRunLifetimeMs(1, 0)).toThrow('max-ms');
  expect(generatedHostRun()).toContain('# REMOTE_CHECK_RUN_LIFETIME_MS 7200000');
});

test('host lifetime docker rm waits Auth run timeout; a probe timeout cannot abort labelled cleanup', () => {
  expect(dependencyPreparationProgram).toContain('DOCKER_RM_TIMEOUT = 120');
  expect(dependencyPreparationProgram).toContain('DOCKER_PROBE_TIMEOUT = 5');
  expect(dependencyPreparationProgram).toContain('DOCKER_SETTLEMENT_ATTEMPTS = 3');
  expect(dependencyPreparationProgram).toContain("settle('container')");
  expect(dependencyPreparationProgram).toContain("settle('volume')");
  expect(dependencyPreparationProgram).toContain('if result.returncode:');
  expect(dependencyPreparationProgram).toContain('settlement observed after Docker request failures');
  expect(dependencyPreparationProgram).toContain('try_clean_run_resources(run)');
  expect(dependencyPreparationProgram).not.toMatch(/timeout=3, text=True/);
});

test('ordinary, multi-slot, gate and try-once callers pass the same lifetime policy to the actual host entry', async () => {
  for (const flags of [[], ['--slots', '2'], ['--gate']]) {
    const fixture = scenario({ a: { available: 40e9, slots: 4 } });
    expect(
      (await remote(fixture.env, workspace(), ['true'], [...flags, '--estimate-ms', '3000', '--max-ms', '8000'])).code,
    ).toBe(0);
    expect(fixture.events().find((event) => event.kind === 'run')?.script).toContain(
      '# REMOTE_CHECK_RUN_LIFETIME_MS 8000',
    );
  }
  const fixture = scenario({ a: { available: 40e9, slots: 4 } });
  const { result } = await tryOnce(fixture.env, workspace(), { estimateMs: 3000 });
  expect(result).toMatchObject({ status: 'ran', code: 0 });
  expect(fixture.events().find((event) => event.kind === 'run')?.script).toContain(
    '# REMOTE_CHECK_RUN_LIFETIME_MS 9000',
  );
});

test('run-lifetime classification requires the named schema, never a native exit 124 or test-own timeout', () => {
  const receipt = {
    schema: 1 as const,
    status: 'infrastructure-failure' as const,
    phase: 'run-lifetime' as const,
    host: 'a',
    run: 'native-run',
    limitMs: 900,
    elapsedMs: 1100,
    command: 'bun test [2 arguments]',
  };
  expect(parseRunLifetimeFailure(RUN_LIFETIME_FAILURE_MARKER + JSON.stringify(receipt))).toEqual(receipt);
  const physical = {
    schema: 1 as const,
    host: receipt.host,
    run: receipt.run,
    exitCode: 124,
    lifetimeFailure: parseRunLifetimeFailure(RUN_LIFETIME_FAILURE_MARKER + JSON.stringify(receipt)),
    resources: null,
  };
  expect(remoteLifetimeInfrastructureCause(RUN_LIFETIME_FAILURE_MARKER + JSON.stringify(receipt))).toBeUndefined();
  expect(remoteLifetimeInfrastructureCause(RUN_LIFETIME_FAILURE_MARKER + JSON.stringify(receipt), physical)).toBe(
    RUN_LIFETIME_FAILURE_MARKER + JSON.stringify(receipt),
  );
  expect(
    remoteLifetimeInfrastructureCause(
      RUN_LIFETIME_FAILURE_MARKER + JSON.stringify({ ...receipt, run: 'nested-run' }),
      physical,
    ),
  ).toBeUndefined();
  expect(remoteLifetimeInfrastructureCause('test timed out; native exit 124')).toBeUndefined();
  expect(parseRunLifetimeFailure('test timed out after 5000 ms; exit 124')).toBeNull();
  expect(parseRunLifetimeFailure(RUN_LIFETIME_FAILURE_MARKER + '{"phase":"install/preparation"}')).toBeNull();
  expect(parseRunLifetimeFailure(RUN_LIFETIME_FAILURE_MARKER + JSON.stringify({ ...receipt, schema: 2 }))).toBeNull();
});

for (const noisy of [false, true]) {
  test(`host lifetime survives caller loss and ${noisy ? 'unread saturated output' : 'a quiet command'} while reaping a TERM-resistant fork/setsid CPU tree`, async () => {
    const fixture = preparationFixture();
    const command = `import os,pathlib,signal,subprocess,sys,time
root=pathlib.Path.cwd()
with open(root/'command-count','a') as f: f.write('run\\n')
signal.signal(signal.SIGTERM,signal.SIG_IGN)
child=os.fork()
if child == 0:
 os.setsid()
 grandchild=os.fork()
 with open(root/'command-pids','a') as f: f.write(str(os.getpid())+'\\n')
 while True: pass
with open(root/'command-pids','a') as f: f.write(str(os.getpid())+'\\n')
(root/'command-ready').touch()
while True:
 ${noisy ? "os.write(1,b'x'*65536); os.write(2,b'y'*65536)" : 'time.sleep(.02)'}
`;
    const run = fixture.create({
      lifetime: 1_500,
      command: ['python3', '-c', command, '--token=never-record-this-secret'],
    });
    const script = join(fixture.directory, 'host-entry.sh');
    writeFileSync(script, run.script);
    // This native caller disappears immediately. Its detached host supervisor is adopted by a fixture subreaper;
    // nobody reads either output pipe. A real lock stays held until that physical supervisor has exited.
    const driver = `import ctypes,fcntl,json,os,pathlib,subprocess,sys,time
ctypes.CDLL(None).prctl(36,1,0,0,0)
root=pathlib.Path(sys.argv[2]); lock=open(root/'capacity.lock','w'); fcntl.flock(lock,fcntl.LOCK_EX)
out=os.pipe(); err=os.pipe(); launcher=os.fork()
if launcher == 0:
 subprocess.Popen(['sh',sys.argv[1]],start_new_session=True,stdout=out[1],stderr=err[1])
 os._exit(0)
os.close(out[1]); os.close(err[1]); os.waitpid(launcher,0)
(root/'caller-lost').touch()
end=time.monotonic()+8
while True:
 try:
  pid,status=os.waitpid(-1,os.WNOHANG)
  if pid: continue
 except ChildProcessError: break
 if time.monotonic()>end: raise RuntimeError('host supervisor survived its bound')
 time.sleep(.01)
(root/'physical-finished').touch()
fcntl.flock(lock,fcntl.LOCK_UN)
`;
    const sentinel = Bun.spawn(['/bin/sleep', '30'], { stdout: 'ignore', stderr: 'ignore' });
    const caller = Bun.spawn(['python3', '-c', driver, script, run.run], {
      env: run.environment,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const output = Promise.all([new Response(caller.stdout).text(), new Response(caller.stderr).text()]);
    try {
      for (
        let attempt = 0;
        attempt < 250 && !existsSync(join(run.run, 'command-ready')) && caller.exitCode === null;
        attempt++
      )
        await Bun.sleep(10);
      expect(existsSync(join(run.run, 'command-ready'))).toBe(true);
      expect(existsSync(join(run.run, 'caller-lost'))).toBe(true);
      expect(existsSync(join(run.run, 'exit-status'))).toBe(false);
      expect(spawnSync('flock', ['-n', join(run.run, 'capacity.lock'), 'true']).status).toBe(1);
      expect(await caller.exited, (await output).join('')).toBe(0);
      const receipt = JSON.parse(readFileSync(join(run.run, 'run-lifetime-status.json'), 'utf8'));
      expect(receipt).toMatchObject({
        schema: 1,
        status: 'infrastructure-failure',
        phase: 'run-lifetime',
        host: 'a',
        limitMs: 1_500,
      });
      expect(receipt.elapsedMs).toBeGreaterThanOrEqual(1_500);
      expect(receipt.elapsedMs).toBeLessThan(12_000);
      expect(receipt.command).toContain('python3');
      expect(JSON.stringify(receipt)).not.toContain('never-record-this-secret');
      expect(readFileSync(join(run.run, 'exit-status'), 'utf8')).toBe('124\n');
      expect(
        JSON.parse(readFileSync(join(fixture.directory, 'receipts', receipt.run, 'physical-run-status.json'), 'utf8')),
      ).toEqual({ schema: 1, host: 'a', run: receipt.run, exitCode: 124 });
      const owned = readFileSync(join(run.run, 'command-pids'), 'utf8').trim().split('\n').map(Number);
      expect(owned).toHaveLength(3);
      expect(owned.every((pid) => !existsSync(`/proc/${pid}`))).toBe(true);
      expect(readFileSync(join(run.run, 'command-count'), 'utf8')).toBe('run\n');
      expect(existsSync(`/proc/${sentinel.pid}`)).toBe(true);
      expect(spawnSync('flock', ['-n', join(run.run, 'capacity.lock'), 'true']).status).toBe(0);
      expect(readFileSync(join(fixture.directory, 'receipts', receipt.run, 'run-lifetime-status.json'), 'utf8')).toBe(
        readFileSync(join(run.run, 'run-lifetime-status.json'), 'utf8'),
      );
      console.info(
        'host lifetime evidence',
        JSON.stringify({
          noisy,
          limitMs: receipt.limitMs,
          elapsedMs: receipt.elapsedMs,
          command: receipt.command,
          ownedReaped: owned.length,
          callerLost: true,
          commands: 1,
        }),
      );
    } finally {
      sentinel.kill('SIGTERM');
      await sentinel.exited;
      if (caller.exitCode === null) caller.kill('SIGTERM');
      await caller.exited;
      await output;
    }
  });
}

test('host lifetime preserves successful output and a native command exit 124 without a lifetime infrastructure receipt', () => {
  const fixture = preparationFixture();
  const success = fixture.create({
    lifetime: 2_000,
    command: ['sh', '-c', 'printf exact-output; printf returned > returned-artifact'],
  });
  const completed = success.execute();
  expect(completed.status, completed.stderr).toBe(0);
  expect(completed.stdout).toBe('exact-output');
  expect(readFileSync(join(success.run, 'returned-artifact'), 'utf8')).toBe('returned');
  expect(existsSync(join(success.run, 'run-lifetime-status.json'))).toBe(false);
  const native = fixture.create({ lifetime: 2_000, command: ['sh', '-c', 'echo test-own-timeout >&2; exit 124'] });
  const failed = native.execute();
  expect(failed.status).toBe(124);
  expect(failed.stderr).toContain('test-own-timeout');
  expect(existsSync(join(native.run, 'run-lifetime-status.json'))).toBe(false);
});

test('host lifetime retains the root command exit while bounding detached descendant cleanup', async () => {
  const fixture = preparationFixture();
  const pidFile = join(fixture.directory, 'detached-descendant.pid');
  const command = `import pathlib,signal,subprocess,sys,time
child=subprocess.Popen([sys.executable,'-c',"import signal,time; signal.signal(signal.SIGTERM, signal.SIG_IGN); time.sleep(60)"],start_new_session=True)
pathlib.Path(${JSON.stringify(pidFile)}).write_text(str(child.pid))
pathlib.Path('command-completed').write_text('once')
sys.exit(7)`;
  const run = fixture.create({ lifetime: 5_000, command: ['python3', '-c', command] });
  const running = run.start();
  try {
    await waitFor(() => existsSync(join(run.run, '.command-result')));
    const reconnect = spawnSync('sh', ['-c', statusScript(run.run, 'a', run.run.split('/').at(-1)!)], {
      encoding: 'utf8',
    });
    expect(reconnect.status).toBe(0);
    expect(reconnect.stdout.trim()).toBe('CLEANING');
    expect(readFileSync(join(run.run, '.command-result'), 'utf8')).toBe('7\n');
    expect(existsSync(join(run.run, 'exit-status'))).toBe(false);
    expect(await running.child.exited, await running.stderr).toBe(7);
    await running.stdout;
    await running.stderr;
    expect(readFileSync(join(run.run, 'exit-status'), 'utf8')).toBe('7\n');
    expect(readFileSync(join(run.run, 'command-completed'), 'utf8')).toBe('once');
    expect(existsSync(join(run.run, 'run-lifetime-status.json'))).toBe(false);
    expect(existsSync(join(run.run, 'preparation-status.json'))).toBe(false);
    const descendantPid = Number(readFileSync(pidFile, 'utf8'));
    expect(existsSync(`/proc/${descendantPid}`)).toBe(false);
  } finally {
    if (running.child.exitCode === null) running.child.kill('SIGTERM');
    await running.child.exited;
    await running.stdout;
    await running.stderr;
  }
});

test('return-copy retries one interrupted transfer on the same physical run and retains its output', async () => {
  const fixture = scenario({
    a: {
      available: 20e9,
      present: ['artifact'],
      returnedContent: 'returned after one interrupted transfer\n',
      rsyncBackFailures: 1,
      rsyncBackFailureCode: 20,
    },
  });
  const directory = workspace();
  const completed = await remote(fixture.env, directory, ['true'], ['--returns', 'artifact']);
  const transfers = fixture.events().filter((event) => event.kind === 'rsync' && event.step === 'returns copy');
  expect(completed.code, completed.stderr).toBe(0);
  expect(readFileSync(join(directory, 'artifact'), 'utf8')).toBe('returned after one interrupted transfer\n');
  expect(transfers).toHaveLength(2);
  expect(transfers.map((event) => event.code)).toEqual([20, 0]);
  expect(transfers.every((event) => String(event.destination) === directory + '/')).toBe(true);
  expect(fixture.events().filter((event) => event.kind === 'run')).toHaveLength(1);
  expect(fixture.events().filter((event) => event.kind === 'release')).toHaveLength(1);
});

test.each([7, 124])(
  'a failed returns transfer cannot erase native exit %i or its named lifetime cause or repeat its command locally',
  async (exit) => {
    const fixture = scenario({
      a: {
        available: 20e9,
        exit,
        lifetimeFailure: exit === 124,
        present: ['artifact'],
        rsyncBackFailures: 2,
        rsyncBackFailureCode: 20,
      },
    });
    const directory = workspace();
    const completed = await remote(
      fixture.env,
      directory,
      ['bun', 'test', 'named.test.ts'],
      ['--estimate-ms', '3000', '--returns', 'artifact'],
    );
    expect(completed.code, completed.stderr).toBe(exit);
    if (exit === 124) {
      expect(completed.stderr).toContain(RUN_LIFETIME_FAILURE_MARKER);
      expect(completed.stderr).toContain('returns failed after recorded remote lifecycle infrastructure interruption');
      const receipt = parseRunLifetimeFailure(completed.stderr)!;
      expect(receipt).toMatchObject({ phase: 'run-lifetime', limitMs: 9000 });
      expect(
        JSON.parse(
          readFileSync(join(directory, '.temp/remote-check/receipts', receipt.run, 'run-lifetime-status.json'), 'utf8'),
        ),
      ).toEqual(receipt);
    } else {
      expect(completed.stderr).toContain('returns failed after native command exit 7');
      expect(completed.stderr).not.toContain(RUN_LIFETIME_FAILURE_MARKER);
    }
    expect(fixture.events().filter((event) => event.kind === 'run')).toHaveLength(1);
    expect(fixture.events().filter((event) => event.kind === 'release')).toHaveLength(1);
    expect(completed.stderr).toContain('first attempt: rsync exit 20');
    expect(completed.stderr).toContain('retry: rsync exit 20');
    if (exit === 124) expect(fixture.events().find((event) => event.kind === 'lifetime-status')?.slotHeld).toBe(false);
  },
);

test.each(['complete', 'wrong-source', 'wrong-run', 'corrupt', 'missing', 'failed', 'consumer-failed'] as const)(
  'the real remote return pipeline receives the named 282-member profile with physical source custody: %s',
  async (mode) => {
    const caller = workspace(true);
    mkdirSync(join(caller, PROFILE.root), { recursive: true });
    writeFileSync(join(caller, PROFILE.root, 'obsolete.d.ts'), 'old');
    writeFileSync(join(caller, 'packages/client/src/sibling.ts'), 'untouched');
    const source = await currentCheckSourceManifest(caller, [PROFILE.transport]);
    const producer = mkdtempSync('/dev/shm/rezics-remote-tree-');
    try {
      for (let i = 0; i < 282; i++) {
        const file = join(producer, PROFILE.root, `nested/query${String(i).padStart(3, '0')}.sql.d.ts`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `export declare const query${i}: ${i};\n`);
      }
      const expected = collectOutputTree(producer).members;
      const bytes = encodeOutputTree(
        producer,
        {
          host: 'a',
          run: 'template-run',
          sourceSha256: mode === 'wrong-source' ? 'f'.repeat(64) : source.sourceSha256,
        },
        mode === 'consumer-failed' ? 0 : undefined,
      );
      const physical = scenario({
        a: {
          treeBundle: bytes.toString('base64'),
          preparedSource: source.sourceSha256,
          treeWrongRun: mode === 'wrong-run',
          treeCorrupt: mode === 'corrupt',
          exit: mode === 'failed' || mode === 'consumer-failed' ? 23 : 0,
          ...(mode === 'consumer-failed' ? { receiptWarning: 'ControlPath stale; disabling multiplexing' } : {}),
          present: mode === 'missing' ? [] : [PROFILE.transport],
        },
      });
      const result = await remote(
        physical.env,
        caller,
        ['bun', 'run', '--cwd', 'services/kernel', 'typecheck', '--emit-client'],
        ['--output-tree', PROFILE.profile],
      );
      const launches = physical.events().filter((event) => event.kind === 'run');
      expect(launches).toHaveLength(1);
      expect(Buffer.byteLength(String(launches[0]!.launchCommand))).toBeLessThan(4096);
      expect(String(launches[0]!.script)).toContain(source.sourceSha256);
      expect(physical.events().filter((event) => event.kind === 'docker')).toHaveLength(0);
      if (mode === 'complete' || mode === 'consumer-failed') {
        expect(result.code, result.stderr).toBe(mode === 'consumer-failed' ? 23 : 0);
        expect(collectOutputTree(caller).members).toEqual(expected);
        expect(existsSync(join(caller, PROFILE.root, 'obsolete.d.ts'))).toBe(false);
        for (let i = 0; i < 282; i++) {
          const name = `nested/query${String(i).padStart(3, '0')}.sql.d.ts`;
          expect(readFileSync(join(caller, PROFILE.root, name))).toEqual(
            readFileSync(join(producer, PROFILE.root, name)),
          );
        }
        const returned = readFileSync(join(caller, PROFILE.transport));
        expect(outputTreeDigest(returned)).toHaveLength(64);
        const header = JSON.parse(returned.toString('utf8').split('\n')[1]!);
        expect(header.sourceSha256).toBe(source.sourceSha256);
        expect(header.run).not.toBe('template-run');
      } else {
        if (mode === 'failed') expect(result.code).toBe(23);
        else expect(result.code).not.toBe(0);
        expect(readFileSync(join(caller, PROFILE.root, 'obsolete.d.ts'), 'utf8')).toBe('old');
        expect(readdirSync(join(caller, PROFILE.root))).toEqual(['obsolete.d.ts']);
      }
      expect(readFileSync(join(caller, 'packages/client/src/sibling.ts'), 'utf8')).toBe('untouched');
    } finally {
      rmSync(producer, { recursive: true, force: true });
    }
  },
);

test.each(['direct', 'shell'] as const)(
  'nested official %s placement admits the named profile and physically receives its artifact envelope before legacy replay',
  async (mode) => {
    const { artifactRunRelativePath, restoreArtifactReturns } = await import('./check-artifacts.ts');
    const caller = workspace(true);
    const producer = mkdtempSync('/dev/shm/rezics-remote-nested-');
    try {
      mkdirSync(join(caller, PROFILE.root), { recursive: true });
      writeFileSync(join(caller, PROFILE.root, 'obsolete.d.ts'), 'old');
      writeFileSync(join(caller, 'packages/client/src/sibling.ts'), 'untouched');
      for (let i = 0; i < 282; i++) {
        const file = join(producer, PROFILE.root, `nested/row${i}.d.ts`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `export type Row${i} = ${i};\n`);
      }
      const physicalId = randomUUID();
      const stage = artifactRunRelativePath(physicalId);
      const source = await currentCheckSourceManifest(caller, [stage, PROFILE.transport]);
      const bytes = encodeOutputTree(producer, { host: 'a', run: 'template-run', sourceSha256: source.sourceSha256 });
      const physical = scenario({
        a: { treeArtifact: physicalId, treeBundle: bytes.toString('base64'), preparedSource: source.sourceSha256 },
      });
      const result = await remote(
        physical.env,
        caller,
        [
          'env',
          `REZICS_CHECK_ARTIFACTS_DIR=${stage}`,
          `REZICS_CHECK_ARTIFACTS_PHYSICAL_RUN_ID=${physicalId}`,
          ...(mode === 'direct'
            ? ['bun', 'run', '--cwd', 'services/kernel', 'typecheck', '--emit-client']
            : ['sh', '-c', 'bun run --cwd services/kernel typecheck --emit-client; result=$?; exit $result']),
        ],
        ['--returns', stage],
      );
      expect(result.code, result.stderr).toBe(0);
      expect(physical.events().filter((event) => event.kind === 'run')).toHaveLength(1);
      expect(collectOutputTree(caller).members).toEqual(collectOutputTree(producer).members);
      const restored = restoreArtifactReturns(caller, stage, physicalId);
      expect(restored.rejected).toEqual([]);
      expect(restored.restored).toHaveLength(1);
      expect(existsSync(join(caller, PROFILE.root, 'obsolete.d.ts'))).toBe(false);
      expect(readFileSync(join(caller, 'packages/client/src/sibling.ts'), 'utf8')).toBe('untouched');
    } finally {
      rmSync(producer, { recursive: true, force: true });
    }
  },
);

test('publication cleanup cannot replace a result or a primary failure when its manifest is lost', async () => {
  const directory = workspace();
  const stage = () => {
    const path = mkdtempSync(join(directory, '.temp/publication-'));
    return { directory: path, manifest: join(path, 'missing.json') };
  };
  expect(
    await withCheckGitTransfer({ workspace: directory }, async (transfer) => {
      transfer.stage = stage();
      return 19;
    }),
  ).toBe(19);
  await expect(
    withCheckGitTransfer({ workspace: directory }, async (transfer) => {
      transfer.stage = stage();
      throw new Error('primary transport failure');
    }),
  ).rejects.toThrow('primary transport failure');
});

test('loopback c admission respects configured slots, memory and slice CPU capacity', async () => {
  for (const limits of [
    { sliceProcessors: 48, expected: 10 },
    { sliceProcessors: 4, expected: 4 },
    { sliceProcessors: 48, cpuQuotaPercent: 200, expected: 2 },
  ]) {
    const { expected, ...slice } = limits;
    const { env, events } = scenario({
      c: {
        available: 33 * 2 ** 30,
        memoryMax: 24 * 2 ** 30,
        slots: 10,
        memoryMaxGiB: 20,
        cpuQuotaPercent: 3200,
        processorsPerSlot: 1,
        processors: 64,
        load: 0,
        ...slice,
      },
    });
    const result = await remote(env, workspace(), ['true'], ['--estimate-ms', '1000']);
    expect(result.code, result.stderr).toBe(0);
    const granted = events().find((event) => event.kind === 'slot' && event.granted)!;
    expect(granted.address).toBe('ops@c.test');
    expect(granted.script).toContain('# REMOTE_CHECK_SLOT_LIMIT ' + expected);
  }
  const { env, events } = scenario({
    c: {
      available: 33 * 2 ** 30,
      memoryMax: 24 * 2 ** 30,
      slots: 10,
      memoryMaxGiB: 20,
      cpuQuotaPercent: 3200,
      processorsPerSlot: 1,
    },
  });
  const { result } = await tryOnce(env, workspace(), { memoryGiB: 21 });
  expect(result.status).toBe('no-slot');
  expect(events().some((event) => event.kind === 'slot' && event.granted)).toBe(false);
});

test.each([5, 0])(
  'slot SSH terminal evidence preserves exit %s and bounded scrubbed stderr without a native result',
  async (exit) => {
    const { env, events } = scenario({
      b: {
        available: 16e9,
        slotExit: exit,
        slotStdoutBytes: 128 * 1024,
        slotStderrBytes: 1024 * 1024,
        slotStderr:
          'terminal marker: ops@b.test 10.20.30.40 fd12:abcd::7 Identity file /keys/b /home/private/.ssh/key refused',
      },
    });
    env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
    const result = await remote(env, workspace(), ['true']);
    expect(result.code).toBe(75);
    expect(result.stderr).toContain(`"kind":"${exit === 0 ? 'unexpected-eof' : 'exit'}"`);
    expect(result.stderr).toContain(`"exitCode":${exit}`);
    expect(result.stderr).toContain('"signal":null');
    expect(result.stderr).toContain('"stderrTruncated":true');
    expect(result.stderr).toContain(
      'terminal marker: [private] [address] [address] Identity file [private] [private-path] refused',
    );
    expect(result.stderr).not.toContain('ops@b.test');
    expect(result.stderr).not.toContain('/keys/b');
    expect(result.stderr).not.toContain('10.20.30.40');
    expect(result.stderr).not.toContain('/home/private');
    expect(result.stderr.length).toBeLessThan(20_000);
    expect(result.stderr).toMatch(/"run":"[a-z0-9]+-[a-f0-9]+","connection":"b","pid":\d+/);
    expect(events().filter((event) => event.kind === 'slot-transport-exit')).toHaveLength(3);
    expect(events().filter((event) => event.kind === 'run')).toHaveLength(0);
    expect(slotMarkers(env, 'b')).toEqual([]);
  },
  15_000,
);

test('slot SSH signal is observed independently of progress timeout and native status', async () => {
  const { env, events } = scenario({
    b: { available: 16e9, slotSignal: 'SIGTERM', slotStderr: 'peer ended slot transport' },
  });
  env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
  const result = await remote(env, workspace(), ['true']);
  expect(result.code).toBe(75);
  expect(result.stderr).toContain('"kind":"signal"');
  expect(result.stderr).toContain('"exitCode":null');
  expect(result.stderr).toContain('"signal":"SIGTERM"');
  expect(result.stderr).not.toContain('"kind":"progress-timeout"');
  expect(events().filter((event) => event.kind === 'run')).toHaveLength(0);
}, 15_000);

test.each([
  ['a', 0],
  ['c', 5],
] as const)(
  'slot transport failure on b retains diagnostics and continues on healthy %s using existing fallback',
  async (healthy, exit) => {
    const { env, events } = scenario({
      b: { available: 16e9, slotExit: exit, slotStderr: 'mux peer closed before admission' },
      [healthy]: { available: 8e9, fallback: true },
    });
    env.REMOTE_CHECK_RETRY_BACKOFF_MS = '1';
    const result = await remote(env, workspace(), ['true']);
    expect(result.code).toBe(0);
    expect(result.stderr).toContain('connection to b failed during slot take');
    expect(result.stderr).toContain(`"exitCode":${exit}`);
    expect(result.stderr).toContain('mux peer closed before admission');
    expect(result.stderr).toContain(`retrying transport failure on b with code ${exit}`);
    expect(events().filter((event) => event.kind === 'slot-transport-exit')).toHaveLength(1);
    expect(
      events()
        .filter((event) => event.kind === 'run')
        .map((event) => event.address),
    ).toEqual([`ops@${healthy}.test`]);
    expect(slotMarkers(env, 'b')).toEqual([]);
    expect(slotMarkers(env, healthy)).toEqual([]);
  },
  15_000,
);

test('explicit slot capacity-busy remains a wait on its selected host instead of a transport retry', async () => {
  const { env, events } = scenario({
    b: { available: 16e9, busy: 2, slotStderr: 'capacity busy' },
    a: { available: 8e9, fallback: true },
  });
  const result = await remote(env, workspace(), ['true']);
  expect(result.code).toBe(0);
  expect(result.stderr).not.toContain('failed during slot take');
  expect(result.stderr).not.toContain('retrying transport failure');
  const busy = events().filter((event) => event.kind === 'slot' && event.granted === false);
  expect(busy).toHaveLength(2);
  expect(
    events()
      .filter((event) => event.kind === 'run')
      .map((event) => event.address),
  ).toEqual(['ops@b.test']);
}, 15_000);

function staleSlotFixture(label: string) {
  const directory = mkdtempSync(join(root, label));
  const host = join(directory, 'host');
  const run = join(host, 'runs', 'closed-stale-run');
  mkdirSync(run, { recursive: true });
  writeFileSync(join(run, '.alive'), '');
  utimesSync(join(run, '.alive'), new Date(Date.now() - 700_000), new Date(Date.now() - 700_000));
  writeFileSync(join(run, 'command-started'), '');
  writeFileSync(
    join(run, '.remote-check-supervisor'),
    JSON.stringify({ pid: 2147483647, started: '1', group: 2147483647 }),
  );
  writeFileSync(join(run, 'exit-status'), '0');
  const environment = slotScriptEnvironment(directory);
  return { directory, host, run, environment };
}

test('actual slot shell admits after a stale completed run whose missing scope returns systemctl exit5', async () => {
  const { directory, host, run, environment } = staleSlotFixture('slot-missing-scope-');
  const original = spawnSync(
    '/bin/sh',
    ['-c', 'set -e; systemctl stop rezics-check-closed-stale-run.scope >/dev/null 2>&1'],
    { env: environment, encoding: 'utf8' },
  );
  expect(original.status).toBe(5);
  expect(original.stderr).toBe('');
  const stopLog = join(directory, 'stop.log');
  environment.STOP_LOG = stopLog;
  const holder = Bun.spawn(['/bin/sh', '-c', slotScriptFor(host, 2)], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: environment,
  });
  const stderr = new Response(holder.stderr).text();
  try {
    await waitForSlotToken(holder, 1);
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
    expect(await stderr).not.toContain('unit observation failed');
    expect(existsSync(stopLog)).toBe(false);
    expect(readFileSync(join(run, 'exit-status'), 'utf8')).toBe('0');
  } finally {
    holder.kill();
    await holder.exited;
  }
});

test.each(['query', 'stop', 'unknown'] as const)(
  'actual stale-run %s failure remains diagnostic and never supplies slot admission or cleanup proof',
  async (failure) => {
    const { host, run, environment } = staleSlotFixture('slot-real-cleanup-failure-');
    if (failure === 'query') environment.CLEANUP_QUERY_FAIL = '1';
    else if (failure === 'unknown') {
      environment.CLEANUP_LOAD_STATE = 'bad-setting';
      environment.CLEANUP_ACTIVE_STATE = 'inactive';
    } else {
      environment.CLEANUP_LOAD_STATE = 'loaded';
      environment.CLEANUP_ACTIVE_STATE = 'active';
      environment.CLEANUP_STOP_FAIL = '5';
    }
    const result = Bun.spawnSync(['/bin/sh', '-c', slotScriptFor(host, 2)], {
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      env: environment,
      timeout: 5000,
    });
    expect(result.exitCode).toBe(failure === 'stop' ? 5 : 1);
    expect(result.stdout.toString()).not.toContain('SLOTS');
    expect(result.stderr.toString()).toContain(
      failure === 'query'
        ? 'injected system bus unavailable'
        : failure === 'unknown'
          ? 'unknown owned unit state'
          : 'injected owned unit stop failure',
    );
    expect(existsSync(run)).toBe(true);
    expect(readFileSync(join(run, 'exit-status'), 'utf8')).toBe('0');
  },
);

test('real marker descriptor inspection restores stderr instead of silencing the remainder of slot admission', async () => {
  const { host, environment } = staleSlotFixture('slot-stderr-restoration-');
  mkdirSync(join(host, 'slots'), { recursive: true });
  writeFileSync(join(host, 'slots', 'gate-wait.lock'), 'stale marker');
  const script = slotScriptFor(host, 2).replace(
    'echo "SLOTS 1"',
    'printf "SLOT_STDERR_STILL_LIVE\\n" >&2; echo "SLOTS 1"',
  );
  const holder = Bun.spawn(['/bin/sh', '-c', script], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: environment,
  });
  const stderr = new Response(holder.stderr).text();
  try {
    await waitForSlotToken(holder, 1);
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
    expect(await stderr).toContain('SLOT_STDERR_STILL_LIVE');
  } finally {
    holder.kill();
    await holder.exited;
  }
});

test('missing unit alone never retires a started stale run with unavailable supervisor custody', async () => {
  const { directory, host, run, environment } = staleSlotFixture('slot-unknown-supervisor-');
  rmSync(join(run, '.remote-check-supervisor'));
  const stopLog = join(directory, 'stop.log');
  environment.STOP_LOG = stopLog;
  const holder = Bun.spawn(['/bin/sh', '-c', slotScriptFor(host, 2)], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: environment,
  });
  const stderr = new Response(holder.stderr).text();
  try {
    await waitForSlotToken(holder, 1);
    await holder.stdin.end();
    expect(await holder.exited).toBe(0);
    expect(await stderr).toContain('supervisor custody unavailable');
    expect(readFileSync(join(run, 'exit-status'), 'utf8')).toBe('0');
    expect(existsSync(run)).toBe(true);
    expect(existsSync(stopLog)).toBe(false);
  } finally {
    holder.kill();
    await holder.exited;
  }
});

test('host pressure sheds only an owned ordinary run and keeps completed or protected command results', async () => {
  const fixture = preparationFixture();
  const program = dependencyPreparationProgram.replace(
    "_, shed, pressure_evidence = update_host_pressure(root.parent.parent / 'slots', ordinary_pressure)",
    "_, shed, pressure_evidence = False, ordinary_pressure and (root / 'command-ready').exists(), {'memoryFull': 5, 'ioFull': 0, 'sustainedMs': 15000}",
  );
  for (const priority of ['ordinary', 'multi-slot', 'gate']) {
    const run = fixture.create({
      program,
      priority,
      lifetime: 60_000,
      bound: 30_000,
      command: [
        'python3',
        '-c',
        `import os,pathlib,time
root=pathlib.Path.cwd()
(root/'command-ready').touch()
(root/'owned-pid').write_text(str(os.getpid()))
time.sleep(${priority !== 'gate' ? 60 : 2.2})`,
      ],
      timeout: 10_000,
    });
    const sentinel = Bun.spawn(['/bin/sleep', '30'], { stdout: 'ignore', stderr: 'ignore' });
    let result;
    try {
      result = run.execute();
      expect(existsSync(`/proc/${sentinel.pid}`)).toBe(true);
    } finally {
      sentinel.kill('SIGTERM');
      await sentinel.exited;
    }
    expect(result.status, String(result.error ?? result.stderr)).toBe(priority !== 'gate' ? 124 : 0);
    const pid = Number(readFileSync(join(run.run, 'owned-pid'), 'utf8'));
    expect(existsSync(`/proc/${pid}`)).toBe(false);
    if (priority !== 'gate') {
      const receipt = JSON.parse(readFileSync(join(run.run, 'run-lifetime-status.json'), 'utf8'));
      expect(receipt).toMatchObject({ phase: 'host-pressure', limitMs: 15000, status: 'infrastructure-failure' });
      expect(parseRunLifetimeFailure(result.stderr)).toEqual(receipt);
      expect(result.stderr).toContain('host pressure interrupted owned run');
    } else {
      expect(existsSync(join(run.run, 'run-lifetime-status.json'))).toBe(false);
    }
  }
  const completedProgram = program.replace(
    "terminal_status(root).write_text(str(code) + '\\n')",
    "terminal_status(root).write_text(str(code) + '\\n'); time.sleep(2.2)",
  );
  expect(completedProgram).not.toBe(program);
  const completed = fixture.create({ program: completedProgram, bound: 30_000, command: ['touch', 'command-ready'] });
  expect(completed.execute().status).toBe(0);
  expect(existsSync(join(completed.run, 'run-lifetime-status.json'))).toBe(false);
}, 20_000);

test('rsync compression selects zstd only when both endpoints advertise it', () => {
  expect(rsyncCompressionArguments(true, true)).toEqual(['--compress', '--compress-choice=zstd', '--compress-level=3']);
  for (const [remote, local] of [
    [true, false],
    [false, true],
    [false, false],
  ])
    expect(rsyncCompressionArguments(remote!, local!)).toEqual(['--compress']);
});
for (const zstd of [true, false])
  test(`returned outputs use negotiated compression (remote zstd=${zstd}) without changing content`, async () => {
    const content = 'lossless returned declarations\n'.repeat(512);
    const { env, events } = scenario({ a: { available: 8e9, zstd, present: ['artifact'], returnedContent: content } });
    const directory = workspace();
    const result = await remote(env, directory, ['true'], ['--returns', 'artifact']);
    expect(result.code, result.stderr).toBe(0);
    expect(readFileSync(join(directory, 'artifact'), 'utf8')).toBe(content);
    const transfer = events().find((event) => event.kind === 'rsync' && event.step === 'returns copy')!;
    const args = transfer.args as string[];
    expect(args).toContain('--compress');
    expect(args.includes('--compress-choice=zstd')).toBe(zstd);
    expect(args).toContain('--no-links');
    expect(transfer.files).toEqual(['artifact']);
    expect(events().filter((event) => event.kind === 'run')).toHaveLength(1);
    expect(events().filter((event) => event.kind === 'returns')).toHaveLength(1);
  });


test('retained preparation abort requires exact terminal dead ownership and never completes active or foreign evidence', () => {
  const root = mkdtempSync(join(tmpdir(), 'retained-preparation-abort-'));
  const run = 'retained-abort-fixture';
  const directory = join(root, 'runs', run);
  const receipts = join(root, 'receipts', run);
  mkdirSync(receipts, { recursive: true });
  const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  const owner = { pid: 2147483647, start: '1', group: 2147483647 };
  const resources = { schema: 1, host: 'a', run, boot, supervisor: owner,
    commandStartedMonoMs: null, terminalMonoMs: 300, samples: [{ phase: 'terminal' }],
    cgroup: { path: '/rezics.slice/rezics-check.slice/rezics-check-'+run.replaceAll('-', '_')+'.slice' } };
  const probe = () => spawnSync('sh', ['-c', retainedPreparationAbortScript(directory, 'a', run)], { encoding: 'utf8' });
  const writeResources = (value: unknown) => writeFileSync(join(receipts, 'physical-resources.json'), JSON.stringify(value));
  try {
    expect(probe().status).not.toBe(0);
    writeFileSync(join(receipts, 'preparation-status.json'), JSON.stringify({ schema: 1, host: 'a', run,
      status: 'infrastructure-failure', phase: 'abort' }));
    writeResources(resources);
    expect(probe().stdout.trim()).toBe('PREPARATION_ABORTED');
    writeResources({ ...resources, run: 'foreign' });
    expect(probe().status).not.toBe(0);
    writeResources({ ...resources, commandStartedMonoMs: 200 });
    expect(probe().status).not.toBe(0);
    const ownFields = readFileSync('/proc/self/stat', 'utf8').split(')').at(-1)!.trim().split(/\s+/);
    writeResources({ ...resources, supervisor: { pid: process.pid, start: ownFields[19], group: process.pid } });
    expect(probe().status).not.toBe(0);
    writeResources({ ...resources, cgroup: { path: '/foreign' } });
    expect(probe().status).not.toBe(0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('retained terminal preparation abort settles a hanging transport without a test exit or remote stop', async () => {
  const fixture = scenario({ a: { available: 8e9, hang: true, silentHang: true, retainedPreparationAbort: true } });
  const directory = workspace();
  const child = Bun.spawn([process.execPath, '--eval', `
    import { remoteCheck, readHosts } from ${JSON.stringify(remoteCheck)};
    try {
      await remoteCheck({ hosts: readHosts(process.env.KERNEL_CHECK_REMOTE),
        workspace: ${JSON.stringify(directory)}, command: ['true'], maxMs: 5000, livenessIntervalMs: 10,
        settled: async value => console.log('SETTLED '+JSON.stringify(value)),
      }, new AbortController().signal);
    } catch (error) { console.error(String(error)); process.exitCode=1; }
  `], { env: fixture.env, stdout: 'pipe', stderr: 'pipe' });
  const [code, stdout, stderr] = await Promise.all([child.exited,
    new Response(child.stdout).text(), new Response(child.stderr).text()]);
  expect(code, stderr).toBe(1);
  expect(stderr).toContain('infrastructure preparation aborted before command start');
  expect(stderr).not.toContain('deadline reached');
  const settlement = JSON.parse(stdout.split('SETTLED ')[1]!.trim());
  expect(settlement).toMatchObject({ native: null, preparationAbort: { phase: 'abort' },
    cleanup: { status: 'verified' }, transportChildReaped: true });
  expect(fixture.events().some(event => event.kind === 'stop')).toBe(false);
  expect(fixture.events().filter(event => event.kind === 'run')).toHaveLength(1);
  expect(slotMarkers(fixture.env, 'a')).toEqual([]);
});


test('pre-command status proves live preparation and never treats missing or ambiguous evidence as no-start', () => {
  const root = mkdtempSync(join(tmpdir(), 'preparing-status-'));
  const directory = join(root, 'runs', 'owned-preparation');
  const cgroups = join(root, 'cgroups');
  const group = join(cgroups, 'rezics.slice/rezics-check.slice/rezics-check-owned_preparation.slice');
  mkdirSync(directory, { recursive: true }); mkdirSync(group, { recursive: true });
  const fields = readFileSync('/proc/self/stat', 'utf8').split(')').at(-1)!.trim().split(/\s+/);
  const owner = { pid: process.pid, start: fields[19], group: Number(fields[2]) };
  const marker = { schema: 1, host: 'a', run: 'owned-preparation', pid: owner.pid, started: owner.start,
    group: owner.group, uid: process.getuid?.() ?? 0 };
  const info = statSync(group);
  const resource = { schema: 1, host: 'a', run: marker.run,
    boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(), supervisor: owner,
    commandStartedMonoMs: null,
    cgroup: { path: '/rezics.slice/rezics-check.slice/rezics-check-owned_preparation.slice',
      device: info.dev, inode: info.ino, invocation: 'fixture' } };
  const probe = () => spawnSync('sh', ['-c', preparationStatusScript(directory, 'a', marker.run)
    .replaceAll('/sys/fs/cgroup', cgroups)], { encoding: 'utf8' }).stdout.trim();
  const write = (name: string, value: unknown) => {
    const target = name === 'physical-resources.json' ? join(root, 'receipts', marker.run) : directory;
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, name), JSON.stringify(value));
  };
  try {
    expect(probe()).toBe('UNKNOWN');
    write('.remote-check-supervisor', marker); write('physical-resources.json', resource);
    writeFileSync(join(group, 'cgroup.events'), 'populated 1\n');
    expect(probe()).toBe('PREPARING');
    write('physical-resources.json', { ...resource, boot: 'foreign-boot' });
    expect(probe()).toBe('UNKNOWN');
    write('physical-resources.json', resource);
    write('.remote-check-supervisor', { ...marker, pid: 2147483647 });
    expect(probe()).toBe('UNKNOWN');
    const dead = { pid: 2147483647, start: '1', group: 2147483647 };
    write('.remote-check-supervisor', { ...marker, pid: dead.pid, started: dead.start, group: dead.group });
    write('physical-resources.json', { ...resource, supervisor: dead });
    expect(probe()).toBe('UNKNOWN');
    writeFileSync(join(group, 'cgroup.events'), 'populated 0\n');
    expect(probe()).toBe('NOT_STARTED');
    write('.preparation-started', {});
    expect(probe()).toBe('UNKNOWN');
    rmSync(join(directory, '.preparation-started'));
    write('.command-result', 7);
    expect(probe()).toBe('UNKNOWN');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('transient SSH255 preserves live or unknown preparation until the same run reaches its native result', async () => {
  const fixture = scenario({ a: { available: 8e9, transportFailures: 1, statusPreparingProbes: [1, 2],
    statusUnknownProbes: [3], statusCompleteAfter: 4, exit: 7 } });
  const result = await remote(fixture.env, workspace(), ['true']);
  expect(result.code, result.stderr).toBe(7);
  const events = fixture.events();
  expect(events.filter(event => event.kind === 'run')).toHaveLength(1);
  expect(events.filter(event => event.kind === 'status')).toHaveLength(4);
  expect(events.filter(event => event.kind === 'stop')).toHaveLength(0);
  expect(result.stderr).not.toContain('retrying transport failure');
  expect(slotMarkers(fixture.env, 'a')).toEqual([]);
});

test('generation before native start retains its bounded output and original supervisor signal diagnostics', () => {
  const fixture = preparationFixture();
  const run = fixture.create({ bound: 10_000, timeout: 15_000, prepare: [{ cwd: '.', command: ['python3', '-c',
    `import json,os,pathlib,signal,time
root=pathlib.Path.cwd()
print('GENERATION_CAUSE_MARKER',flush=True)
end=time.monotonic()+3
while time.monotonic()<end:
    p=root/'.temp/check-host/preparation-output'
    if p.exists() and 'GENERATION_CAUSE_MARKER' in p.read_text(errors='replace'): break
    time.sleep(.01)
owner=json.loads((root/'.remote-check-supervisor').read_text())
os.kill(owner['pid'],signal.SIGHUP)
time.sleep(10)`] }] });
  const result = run.execute();
  expect(result.status, result.stderr).toBe(129);
  const receipt = run.receipt();
  expect(receipt).toMatchObject({ schema: 1, phase: 'abort',
    diagnostics: { signal: 1, stalledPhase: 'generation' } });
  expect(receipt.diagnostics.logTail).toContain('GENERATION_CAUSE_MARKER');
  expect(Buffer.byteLength(receipt.diagnostics.logTail)).toBeLessThanOrEqual(8192);
  expect(receipt.diagnostics.ownedProcesses.length).toBeLessThanOrEqual(16);
  expect(existsSync(join(run.run, 'command-started'))).toBe(false);
  expect(existsSync(join(run.run, 'command-invoked'))).toBe(false);
  const retained = join(fixture.directory, 'receipts', run.run.split('/').at(-1)!, 'preparation-status.json');
  expect(JSON.parse(readFileSync(retained, 'utf8')).diagnostics).toEqual(receipt.diagnostics);
  const resource = JSON.parse(readFileSync(join(run.run, 'physical-resources.json'), 'utf8'));
  const evidence = { schema: 1, host: 'a', run: run.run.split('/').at(-1)!, status: 'infrastructure-failure',
    phase: 'abort', diagnostics: receipt.diagnostics,
    preparationReceiptSha256: 'a'.repeat(64), resourcesReceiptSha256: 'b'.repeat(64),
    resources: { schema: 1, host: 'a', run: run.run.split('/').at(-1)!, boot: resource.boot,
      supervisor: resource.supervisor, startedMonoMs: resource.startedMonoMs, commandStartedMonoMs: null,
      terminalMonoMs: resource.terminalMonoMs, terminalSampleMonoMs: resource.samples.at(-1).monoMs,
      sampleCount: resource.samples.length, commandSampleCount: 0 } };
  const identity = { host: 'a', run: evidence.run };
  expect(parseRemotePreparationAbortEvidence(evidence, identity)).toEqual(evidence);
  expect(parseRemotePreparationAbortEvidence({ ...evidence,
    diagnostics: { ...receipt.diagnostics, signal: 9 } }, identity)).toBeNull();
  expect(parseRemotePreparationAbortEvidence({ ...evidence,
    diagnostics: { ...receipt.diagnostics, logTail: 'x'.repeat(8193) } }, identity)).toBeNull();
  expect(parseRemotePreparationAbortEvidence({ ...evidence,
    diagnostics: { ...receipt.diagnostics, phaseElapsedMs: -1 } }, identity)).toBeNull();
});


test('real caller cancellation uses exact remote stop before releasing its lease', async () => {
  const fixture = scenario({ a: { available: 8e9, hang: true, silentHang: true } });
  const directory = workspace();
  const child = Bun.spawn([process.execPath, '--eval', `
    import { remoteCheck, readHosts } from ${JSON.stringify(remoteCheck)};
    const cancellation = new AbortController();
    try {
      await remoteCheck({ hosts: readHosts(process.env.KERNEL_CHECK_REMOTE), workspace: ${JSON.stringify(directory)},
        command: ['true'], maxMs: 5000, started: () => setTimeout(() => cancellation.abort(), 100),
      }, cancellation.signal);
    } catch { process.exitCode = cancellation.signal.aborted ? 0 : 1; }
  `], { env: fixture.env, stdout: 'pipe', stderr: 'pipe' });
  const [code, , stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  expect(code, stderr).toBe(0);
  const events = fixture.events();
  const stopped = events.findIndex(event => event.kind === 'stop');
  const released = events.findIndex(event => event.kind === 'release');
  expect(stopped).toBeGreaterThanOrEqual(0);
  expect(released).toBeGreaterThan(stopped);
  expect(events[stopped]!.slotHeld).toBe(true);
  expect(slotMarkers(fixture.env, 'a')).toEqual([]);
});

for (const [fault, name] of [
  [{ firstResourceReply: 'timeout' }, 'bound resource recovery after a reaped timeout'],
  [{ firstResourceReply: 'malformed' }, 'bound resource recovery rejects a malformed first reply'],
  [{ firstPreparedReply: 'timeout' }, 'bound prepared input recovery after a silent reaped timeout'],
  [{ firstPreparedReply: 'partial-timeout' }, 'bound prepared input recovery rejects partial output before timeout'],
  [{ firstPreparedReply: 'invalid-manifest' }, 'bound prepared input recovery rejects a non-string manifest digest'],
] as const) {
  test(name, async () => {
    const directory = workspace();
    const source = await currentCheckSourceManifest(directory);
    const resources = {
      ...resourceClock(),
      cgroup: { path: '/fixture', device: 1, inode: 2, invocation: 'fixture' },
    };
    const host: HostConfig = { available: 8e9, preparedSource: source.sourceSha256, resources, ...fault };
    const fixture = scenario({ a: host });
    const child = Bun.spawn(
      [
        process.execPath,
        '--eval',
        `
    import { remoteCheck, readHosts } from ${JSON.stringify(remoteCheck)};
    const source = ${JSON.stringify(source)};
    process.exitCode = await remoteCheck({
      hosts: readHosts(process.env.KERNEL_CHECK_REMOTE), workspace: ${JSON.stringify(directory)},
      command: ['true'], expectedSourceManifest: source, expectedSourceSha256: source.sourceSha256,
      completed: value => console.log('COMPLETED ' + JSON.stringify(value)),
      settled: value => console.log('SETTLED ' + JSON.stringify(value)),
    }, new AbortController().signal).catch(error => { console.error(String(error)); return 1; });
  `,
      ],
      { env: fixture.env, stdout: 'pipe', stderr: 'pipe' },
    );
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    const rejected = host.firstPreparedReply === 'partial-timeout' || host.firstPreparedReply === 'invalid-manifest';
    expect(code, stderr).toBe(rejected ? 1 : 0);
    if (rejected) expect(stderr).toContain('prepared source/generated input evidence is unavailable');
    const callbacks = stdout.split('\n').filter((line) => /^(COMPLETED|SETTLED) /.test(line));
    expect(callbacks.map((line) => line.split(' ', 1)[0])).toEqual(['COMPLETED', 'SETTLED']);
    const [completed, settlement] = callbacks.map((line) => JSON.parse(line.slice(line.indexOf(' ') + 1)));
    const inputs = {
      schema: 1,
      sourceSha256: source.sourceSha256,
      manifestSha256: 'a'.repeat(64),
      fileCount: 1,
      totalBytes: 12,
    };
    expect(settlement.preparedInputs).toEqual(rejected ? null : inputs);
    expect(settlement.cleanup.status).toBe('verified');
    expect(settlement.transportChildReaped).toBe(true);
    expect(completed).toEqual(settlement.native);
    expect(completed.exitCode).toBe(0);
    expect(completed.resources).toEqual(
      host.firstResourceReply === 'malformed' ? null : { ...resources, host: 'a', run: settlement.run },
    );
    const events = fixture.events();
    for (const event of events)
      if (event.kind === 'resource-read' || event.kind === 'prepared-read') expect(event.slotHeld).toBe(false);
    const steps = events
      .map(({ kind }) => kind)
      .filter((kind) => ['run', 'release', 'resource-read', 'prepared-read', 'cleanup'].includes(kind));
    expect(steps).toEqual([
      'run',
      'release',
      'resource-read',
      'prepared-read',
      ...(host.firstResourceReply === 'timeout' ? ['resource-read'] : []),
      ...(host.firstPreparedReply === 'timeout' ? ['prepared-read'] : []),
      'cleanup',
    ]);
  });
}

test.each([false, true])(
  'lifetime settlement with lost lease acknowledgement and exact cleanup proof %s',
  async (verified) => {
    const fixture = scenario({
      a: {
        available: 8e9,
        exit: 124,
        lifetimeFailure: true,
        receiptWarning: 'transport warning',
        resources: resourceClock(),
        slotReleaseExit: 255,
        slotStderr: 'mux peer closed',
        verifyUnacknowledgedLease: verified,
      },
    });
    const directory = workspace();
    const child = Bun.spawn(
      [
        process.execPath,
        '--eval',
        `
    import { remoteCheck, readHosts } from ${JSON.stringify(remoteCheck)};
    try {
      process.exitCode = await remoteCheck({ hosts: readHosts(process.env.KERNEL_CHECK_REMOTE), workspace: ${JSON.stringify(directory)},
        command: ['true'], returns: ['artifact'], settled: async value => console.log('SETTLED '+JSON.stringify(value)),
      }, new AbortController().signal);
    } catch (error) { console.error(String(error)); process.exitCode=1; }
  `,
      ],
      { env: fixture.env, stdout: 'pipe', stderr: 'pipe' },
    );
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(code, stderr).toBe(verified ? 124 : 1);
    const settlement = JSON.parse(stdout.split('SETTLED ')[1]!.trim());
    expect(settlement.native).toMatchObject({ exitCode: 124, lifetimeFailure: { phase: 'run-lifetime' } });
    expect(settlement.native.resources).toEqual({ ...resourceClock(), host: 'a', run: settlement.run });
    expect(settlement.returns).toMatchObject({ status: 'missing', missing: ['artifact'] });
    expect(settlement.transportChildReaped).toBe(true);
    expect(settlement.cleanup.status).toBe(verified ? 'verified' : 'unknown');
    if (verified) {
      expect(settlement.cleanup.failures).toEqual([]);
      expect(stderr).toContain('exit 255, diagnostic "mux peer closed"');
      expect(stderr).toContain(`independently verified cleanup on a run=${settlement.run}`);
    } else {
      const failures = settlement.cleanup.failures.join(' ');
      expect(failures).toContain('slot lease release failed');
      expect(failures).toContain('exit 255, diagnostic "mux peer closed"');
      expect(failures).toContain('run cleanup verification before a result; exit 75, diagnostic "lease still held"');
    }
    expect(fixture.events().filter(({ kind }) => kind === 'run')).toHaveLength(1);
  },
);
