import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from 'bun:test';
import {
  preparedInputEvidenceProgram,
  preparationStatusScript,
  dependencyPreparationProgram,
  REMOTE_CHECK_PRODUCER_CONTROL_FILES,
  REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES,
  runScript,
  sourceInputVerificationProgram,
  validateCandidateUploadPaths,
  validateExpectedSourceManifest,
  EMPTY_DIRECTORY_DIGEST,
  withOutputTreeSource,
  type RemoteCheck,
} from './remote-check.ts';
import { KERNEL_CLIENT_OUTPUT } from './check-output-tree.ts';
import { PREPARED_INPUT_MAX_FILES } from './check-prepared-input-bounds.ts';

type SourceEntry = {
  path: string;
  mode: number;
  kind: 'file' | 'link' | 'directory';
  sha256: string;
  target: string | null;
};

type SourceManifest = {
  sourceSha256: string;
  head: string;
  indexTree: string;
  entries: SourceEntry[];
  deleted: string[];
};

type Fixture = {
  root: string;
  run: string;
  host: string;
  manifest: SourceManifest;
  controls: { alive: string; supervisor: string; slotCount: string };
};

const repository = resolve(import.meta.dir, '..');
const host = 'check-a';
const run = 'run-123';
const head = 'a'.repeat(40);
const indexTree = 'b'.repeat(40);
const uid = process.getuid?.() ?? 0;

function fileEntry(root: string, path: string, contents: string, mode = 0o644): SourceEntry {
  const absolute = join(root, path);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, contents);
  chmodSync(absolute, mode);
  return {
    path,
    mode,
    kind: 'file',
    sha256: createHash('sha256').update(contents).digest('hex'),
    target: null,
  };
}

function linkEntry(root: string, path: string, target: string): SourceEntry {
  const absolute = join(root, path);
  mkdirSync(dirname(absolute), { recursive: true });
  symlinkSync(target, absolute);
  return {
    path,
    mode: lstatSync(absolute).mode & 0o7777,
    kind: 'link',
    sha256: createHash('sha256').update(target).digest('hex'),
    target,
  };
}

function sourceFingerprint(entries: SourceEntry[], deleted: string[], sourceHead: string, tree: string): string {
  const digest = createHash('sha256');
  const byUtf8 = (left: string, right: string) => Buffer.compare(Buffer.from(left), Buffer.from(right));
  for (const entry of [...entries].sort((left, right) => byUtf8(left.path, right.path))) {
    digest.update(entry.path + '\0' + entry.mode + '\0');
    digest.update(entry.kind + '\0' + (entry.kind === 'link' ? entry.target : entry.sha256) + '\0');
  }
  for (const path of [...deleted].sort(byUtf8)) digest.update('deleted\0' + path + '\0');
  digest.update('HEAD\0' + sourceHead + '\0index\0' + tree + '\0');
  return digest.digest('hex');
}

function manifestFor(entries: SourceEntry[], deleted = ['obsolete/removed.ts'], tree = indexTree): SourceManifest {
  return {
    sourceSha256: sourceFingerprint(entries, deleted, head, tree),
    head,
    indexTree: tree,
    entries,
    deleted,
  };
}

function writeOwned(root: string, path: string, value: string): void {
  const absolute = join(root, path);
  writeFileSync(absolute, value);
  chmodSync(absolute, 0o644);
}

function writeSourceManifest(fixture: Fixture, manifest = fixture.manifest): void {
  const directory = join(fixture.root, '.temp', 'check-host');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, 'source-manifest-' + fixture.run + '.json');
  writeFileSync(path, JSON.stringify(manifest) + '\n', { mode: 0o600 });
  chmodSync(path, 0o600);
}

function createFixture(suppliedRoot?: string): Fixture {
  mkdirSync(join(repository, '.temp'), { recursive: true });
  const root = suppliedRoot ?? mkdtempSync(join(repository, '.temp', 'remote-check-input-custody-'));
  mkdirSync(root, { recursive: true });
  const entries = [
    fileEntry(root, 'package.json', '{"name":"fixture","private":true}\n'),
    fileEntry(root, 'src/main.ts', 'export const value = 1;\n'),
    linkEntry(root, 'src/current.ts', 'main.ts'),
  ];
  const manifest = manifestFor(entries);
  const alive = join(root, '.alive');
  const supervisor = join(root, '.remote-check-supervisor');
  const slotCount = join(root, '.remote-check-slot-count');
  writeOwned(root, '.alive', '');
  writeOwned(root, '.remote-check-slot-count', '2\n');
  writeOwned(
    root,
    '.remote-check-supervisor',
    JSON.stringify({
      schema: 1,
      host,
      run,
      pid: process.pid,
      started: '123456789',
      group: process.pid,
      uid,
    }) + '\n',
  );
  const fixture = { root, run, host, manifest, controls: { alive, supervisor, slotCount } };
  writeSourceManifest(fixture);
  return fixture;
}

function visibleSourcePaths(root: string, prefix = ''): string[] {
  const skip = new Set([
    'build',
    'dist',
    'out',
    'coverage',
    '.next',
    '.turbo',
    'playwright-report',
    'test-results',
    'node_modules',
    '.git',
    '.temp',
  ]);
  const result: string[] = [];
  for (const name of readdirSync(join(root, prefix))) {
    if (prefix === '' && skip.has(name)) continue;
    const relative = prefix ? prefix + '/' + name : name;
    const absolute = join(root, relative);
    const info = lstatSync(absolute);
    if (info.isSymbolicLink()) result.push(relative);
    else if (info.isDirectory()) result.push(...visibleSourcePaths(root, relative));
    else if (info.isFile()) result.push(relative);
  }
  return result.sort();
}

function runSource(fixture: Fixture, manifest = fixture.manifest, program = sourceInputVerificationProgram) {
  writeSourceManifest(fixture, manifest);
  return spawnSync('python3', ['-c', program, fixture.root, manifest.sourceSha256, fixture.run, fixture.host], {
    encoding: 'utf8',
    timeout: 5_000,
  });
}

function generatedScript(fixture: Fixture): string {
  return runScript(
    fixture.run,
    fixture.root,
    '.',
    ['true'],
    fixture.host,
    { version: '1.2.3', revision: 'a'.repeat(40) },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    [{ cwd: '.', command: ['prepare-marker'] }],
    fixture.manifest.sourceSha256,
  );
}

test('direct Kernel client emission is source-pinned before producer launch', async () => {
  const fixture = createFixture();
  try {
    const command = ['bun', 'services/kernel/scripts/typecheck.ts', '--emit-client'];
    const options: RemoteCheck = { hosts: [], workspace: fixture.root, command, returns: [] };
    const pinned = await withOutputTreeSource(options, async (workspace, returns) => {
      expect(workspace).toBe(fixture.root);
      expect(returns).toEqual([KERNEL_CLIENT_OUTPUT.transport]);
      return fixture.manifest;
    });
    expect(pinned.returns).toContain(KERNEL_CLIENT_OUTPUT.transport);
    expect(pinned.expectedSourceSha256).toBe(fixture.manifest.sourceSha256);
    expect(pinned.expectedSourceManifest).toEqual(fixture.manifest);

    expect(() =>
      runScript(fixture.run, fixture.root, '.', command, fixture.host, {
        version: '1.2.3',
        revision: 'a'.repeat(40),
      }),
    ).toThrow('client output requires source-fingerprinted prepared inputs');
    const generated = runScript(
      fixture.run,
      fixture.root,
      '.',
      command,
      fixture.host,
      { version: '1.2.3', revision: 'a'.repeat(40) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      [],
      pinned.expectedSourceSha256,
    );
    const assignmentStart = generated.indexOf('systemd_script=');
    const assignmentEnd = generated.indexOf('\n# systemd 259 ', assignmentStart);
    expect(assignmentStart).toBeGreaterThanOrEqual(0);
    expect(assignmentEnd).toBeGreaterThan(assignmentStart);
    const decoded = spawnSync(
      'sh',
      ['-c', generated.slice(assignmentStart, assignmentEnd) + '\nprintf "%s" "$systemd_script"'],
      { encoding: 'utf8' },
    );
    expect(decoded.status, decoded.stderr).toBe(0);
    const receipt = decoded.stdout.indexOf('prepared input evidence unavailable');
    const commandStart = decoded.stdout
      .split('\n')
      .find((line) => line.trimStart().startsWith('touch ') && line.includes('/command-started'));
    expect(receipt).toBeGreaterThanOrEqual(0);
    expect(commandStart).toBeDefined();
    expect(receipt).toBeLessThan(decoded.stdout.indexOf(commandStart!));
  } finally {
    cleanup(fixture);
  }
});

function addPreparedControls(fixture: Fixture, cacheState: 'hit' | 'miss' = 'miss'): void {
  writeOwned(fixture.root, '.bun-install-complete', '');
  writeOwned(
    fixture.root,
    '.preparation-started',
    JSON.stringify({
      schema: 1,
      host: fixture.host,
      run: fixture.run,
      deadline: 123.456,
      limitMs: 900_000,
    }) + '\n',
  );
  writeOwned(
    fixture.root,
    'preparation-install.json',
    JSON.stringify({
      schema: 1,
      host: fixture.host,
      run: fixture.run,
      cache: cacheState,
      nativeCache: cacheState,
      key: 'c'.repeat(64),
      packages: [],
      nativeChecks: [],
      installerSeconds: cacheState === 'hit' ? null : 1.113,
      phaseSeconds: { 'host-pressure-wait-io': 260.388 },
    }) + '\n',
  );
  const cache = join(fixture.root, 'bun-runtime-transpiler-cache');
  mkdirSync(cache, { mode: 0o755 });
  writeFileSync(join(cache, 'runtime.bin'), 'producer cache state\n');
  chmodSync(join(cache, 'runtime.bin'), 0o644);
}

function runPrepared(fixture: Fixture, receiptRoot: string, timeout = 5_000) {
  return spawnSync(
    'python3',
    [
      '-c',
      preparedInputEvidenceProgram,
      fixture.root,
      fixture.run,
      fixture.host,
      fixture.manifest.sourceSha256,
      receiptRoot,
    ],
    { encoding: 'utf8', timeout },
  );
}

function receiptAt(root: string, fixture: Fixture) {
  return JSON.parse(readFileSync(join(root, fixture.run, 'prepared-inputs.json'), 'utf8')) as {
    manifestSha256: string;
    fileCount: number;
    totalBytes: number;
  };
}

function cleanup(fixture: Fixture): void {
  rmSync(fixture.root, { recursive: true, force: true });
}

test('current install producer receipts roundtrip through prepared input verification for cache hit and miss', () => {
  for (const state of ['hit', 'miss'] as const) {
    const fixture = createFixture();
    try {
      addPreparedControls(fixture, state);
      const producer = spawnSync(
        'python3',
        [
          '-c',
          String.raw`
import json,sys
namespace={}
exec(sys.stdin.read().split('attempt_started = time.monotonic()',1)[0],namespace)
host,run,state=sys.argv[1:4]
print(json.dumps(namespace['make_install_receipt'](host,run,state,None if state=='hit' else 'miss',
    'c'*64,[],[],None if state=='hit' else 1.113,{'cache-io-pressure-wait':260.388,'artifact-restore':6.432})))
`,
          fixture.host,
          fixture.run,
          state,
        ],
        { input: dependencyPreparationProgram, encoding: 'utf8' },
      );
      expect(producer.status, producer.stderr).toBe(0);
      const produced = JSON.parse(producer.stdout);
      expect(produced.installerSeconds).toBe(state === 'hit' ? null : 1.113);
      expect(produced.phaseSeconds['cache-io-pressure-wait']).toBe(260.388);
      writeOwned(fixture.root, 'preparation-install.json', producer.stdout);
      const receiptRoot = join(fixture.root, '.temp', 'producer-roundtrip');
      const accepted = runPrepared(fixture, receiptRoot);
      expect(accepted.status, accepted.stderr).toBe(0);
      expect(receiptAt(receiptRoot, fixture).fileCount).toBe(fixture.manifest.entries.length);
      produced.phaseSeconds['cache-io-pressure-wait'] = -1;
      writeOwned(fixture.root, 'preparation-install.json', JSON.stringify(produced));
      const malformed = runPrepared(fixture, join(fixture.root, '.temp', 'malformed-timing'));
      expect(malformed.status).not.toBe(0);
      expect(malformed.stderr).toContain('producer install receipt timing is malformed');
    } finally {
      cleanup(fixture);
    }
  }
});

test('prepared input evidence counts generated leaves above the uploaded source limit and refuses overflow', () => {
  const fixture = createFixture();
  try {
    addPreparedControls(fixture);
    const generated = join(fixture.root, 'apps/web/src/paraglide');
    mkdirSync(generated, { recursive: true });
    const generatedCount = PREPARED_INPUT_MAX_FILES - fixture.manifest.entries.length;
    for (let index = 0; index < generatedCount; index++) {
      writeFileSync(join(generated, `${index}.js`), '');
    }
    const receiptRoot = join(fixture.root, '.temp', 'prepared-large');
    const accepted = runPrepared(fixture, receiptRoot, 25_000);
    expect(accepted.status, accepted.stderr).toBe(0);
    const receipt = receiptAt(receiptRoot, fixture);
    expect(receipt.fileCount).toBe(PREPARED_INPUT_MAX_FILES);
    expect(receipt.fileCount).toBeGreaterThan(50_000);

    writeFileSync(join(generated, 'overflow.js'), '');
    const overflowRoot = join(fixture.root, '.temp', 'prepared-overflow');
    const refused = runPrepared(fixture, overflowRoot, 25_000);
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toContain('prepared input file count exceeds its bound');
    expect(existsSync(join(overflowRoot, fixture.run, 'prepared-inputs.json'))).toBe(false);
  } finally {
    cleanup(fixture);
  }
}, 45_000);

test('the generated source verifier accepts producer controls after the frozen source set mismatch is demonstrated', () => {
  const fixture = createFixture();
  try {
    const frozenPaths = fixture.manifest.entries.map((entry) => entry.path).sort();
    const preRepairPaths = visibleSourcePaths(fixture.root);
    const producerPaths = ['.alive', '.remote-check-slot-count', '.remote-check-supervisor'].sort();
    expect(preRepairPaths).not.toEqual(frozenPaths);
    expect(preRepairPaths.filter((path) => !frozenPaths.includes(path))).toEqual(producerPaths);
    const preRepairProgram = sourceInputVerificationProgram
      .replace("validate_producer_controls(root,run,host,'source')\n", '')
      .replace(
        '        if relative_path in CONTROL_ROOT_DIRECTORIES:\n            dirs.remove(name)\n            continue\n',
        '',
      )
      .replace('        if rel in CONTROL_ROOT_FILES: continue\n', '');
    expect(preRepairProgram).not.toBe(sourceInputVerificationProgram);
    const preRepair = runSource(fixture, fixture.manifest, preRepairProgram);
    expect(preRepair.status).not.toBe(0);
    expect(preRepair.stderr).toContain('uploaded source file set does not match the frozen candidate');

    const verified = runSource(fixture);
    expect(verified.status, verified.stderr).toBe(0);

    const script = generatedScript(fixture);
    const sourceCheck = script.indexOf('frozen source upload verification failed');
    const install = script.indexOf('\"$bun\" install --frozen-lockfile');
    const preparation = script.indexOf('prepare-marker');
    const preparedEvidence = script.indexOf('prepared input evidence unavailable');
    const commandStart = script.indexOf('command_started=$(date +%s%N)');
    expect(sourceCheck).toBeGreaterThan(-1);
    expect(sourceCheck).toBeLessThan(install);
    expect(install).toBeLessThan(preparation);
    expect(preparation).toBeLessThan(preparedEvidence);
    expect(preparedEvidence).toBeLessThan(commandStart);
  } finally {
    cleanup(fixture);
  }
});

test('source verification validates the preparation supervisor marker before installation', () => {
  const fixture = createFixture();
  try {
    const marker = { schema: 1, host, run, deadline: Date.now() + 1000, limitMs: 1000 };
    writeOwned(fixture.root, '.preparation-started', JSON.stringify(marker));
    const verified = runSource(fixture);
    expect(verified.status, verified.stderr).toBe(0);
    writeOwned(fixture.root, '.preparation-started', JSON.stringify({ ...marker, run: 'foreign-run' }));
    const rejected = runSource(fixture);
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toContain('producer preparation identity is foreign or malformed');
  } finally {
    cleanup(fixture);
  }
});

test('the generated source verifier rejects frozen candidate content, mode, link, and path changes', () => {
  const content = createFixture();
  try {
    writeFileSync(join(content.root, 'src/main.ts'), 'export const value = 2;\n');
    const result = runSource(content);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('source bytes mismatch: src/main.ts');
  } finally {
    cleanup(content);
  }

  const mode = createFixture();
  try {
    chmodSync(join(mode.root, 'src/main.ts'), 0o600);
    const result = runSource(mode);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('source mode mismatch: src/main.ts');
  } finally {
    cleanup(mode);
  }

  const link = createFixture();
  try {
    rmSync(join(link.root, 'src/current.ts'));
    symlinkSync('missing.ts', join(link.root, 'src/current.ts'));
    const result = runSource(link);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('source link mismatch: src/current.ts');
  } finally {
    cleanup(link);
  }

  const injection = createFixture();
  try {
    const injected: SourceManifest = {
      ...injection.manifest,
      entries: injection.manifest.entries.map((entry, index) =>
        index === 0 ? { ...entry, path: '../outside.json' } : entry,
      ),
    };
    expect(() => validateExpectedSourceManifest(injected, injected.sourceSha256)).toThrow(
      'expected source manifest contains an invalid or reserved entry',
    );
    const result = runSource(injection, injected);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('source manifest contains an unsafe path');
  } finally {
    cleanup(injection);
  }

  const extraPath = createFixture();
  try {
    fileEntry(extraPath.root, 'src/injected.ts', 'export {}\n');
    const result = runSource(extraPath);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('uploaded source file set does not match the frozen candidate');
  } finally {
    cleanup(extraPath);
  }
});

test('the generated source verifier binds deleted paths, HEAD, and the frozen index tree into the source fingerprint', () => {
  const deleted = createFixture();
  try {
    const tampered: SourceManifest = { ...deleted.manifest, deleted: ['another/removed.ts'] };
    const result = runSource(deleted, tampered);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('source manifest fingerprint does not match the frozen candidate');
  } finally {
    cleanup(deleted);
  }

  const index = createFixture();
  try {
    const tampered: SourceManifest = { ...index.manifest, indexTree: 'd'.repeat(40) };
    const result = runSource(index, tampered);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('source manifest fingerprint does not match the frozen candidate');
  } finally {
    cleanup(index);
  }

  const headMismatch = createFixture();
  try {
    const tampered: SourceManifest = { ...headMismatch.manifest, head: 'e'.repeat(40) };
    const result = runSource(headMismatch, tampered);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('source manifest fingerprint does not match the frozen candidate');
  } finally {
    cleanup(headMismatch);
  }
});

test('reserved producer control names fail before staging and cannot masquerade as candidate source', () => {
  const fixture = createFixture();
  try {
    const marker = lstatSync(fixture.controls.supervisor);
    const markerBytes = readFileSync(fixture.controls.supervisor);
    const collision = manifestFor(
      [
        ...fixture.manifest.entries,
        {
          path: '.remote-check-supervisor',
          mode: marker.mode & 0o7777,
          kind: 'file',
          sha256: createHash('sha256').update(markerBytes).digest('hex'),
          target: null,
        },
      ],
      fixture.manifest.deleted,
    );
    expect(() => validateExpectedSourceManifest(collision, collision.sourceSha256)).toThrow('reserved entry');
    const result = runSource(fixture, collision);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      'source manifest collides with a reserved producer control: .remote-check-supervisor',
    );

    for (const control of REMOTE_CHECK_PRODUCER_CONTROL_FILES) {
      const candidate = manifestFor([{ ...fixture.manifest.entries[0]!, path: control }]);
      expect(() => validateExpectedSourceManifest(candidate, candidate.sourceSha256)).toThrow('reserved entry');
    }
    const reservedNames = [
      ...REMOTE_CHECK_PRODUCER_CONTROL_FILES,
      ...REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES,
      'bun-runtime-transpiler-cache/nested/cache.bin',
      '.temp/check-host/source-manifest-run.json',
      '.temp/node-compile-cache/cache.bin',
    ];
    for (const path of reservedNames)
      expect(() => validateCandidateUploadPaths([path])).toThrow('candidate upload path is invalid or reserved');
    expect(() => validateExpectedSourceManifest(manifestFor([], ['.remote-check-supervisor']))).toThrow(
      'reserved deleted path',
    );
    mkdirSync(join(fixture.root, 'schema-empty'));
    const emptyDirectory = manifestFor([
      ...fixture.manifest.entries,
      {
        path: 'schema-empty',
        mode: lstatSync(join(fixture.root, 'schema-empty')).mode & 0o777,
        kind: 'directory',
        sha256: EMPTY_DIRECTORY_DIGEST,
        target: null,
      },
    ]);
    expect(() => validateExpectedSourceManifest(emptyDirectory, emptyDirectory.sourceSha256)).not.toThrow();
    const emptyResult = runSource(fixture, emptyDirectory);
    expect(emptyResult.status, emptyResult.stderr).toBe(0);
  } finally {
    cleanup(fixture);
  }
});

test('malformed and foreign supervisor control identities are rejected at source verification', () => {
  const malformed = createFixture();
  try {
    writeOwned(malformed.root, '.remote-check-supervisor', '{not-json\n');
    const result = runSource(malformed);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('producer control is malformed: .remote-check-supervisor');
  } finally {
    cleanup(malformed);
  }

  const foreign = createFixture();
  try {
    writeOwned(
      foreign.root,
      '.remote-check-supervisor',
      JSON.stringify({
        schema: 1,
        host: foreign.host,
        run: 'foreign-run',
        pid: process.pid,
        started: '123456789',
        group: process.pid,
        uid,
      }) + '\n',
    );
    const result = runSource(foreign);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('producer supervisor identity is foreign or malformed');
  } finally {
    cleanup(foreign);
  }
});

test('source verification rejects control file type and slot-value tampering', () => {
  const symlink = createFixture();
  try {
    rmSync(symlink.controls.alive);
    symlinkSync('missing-target', symlink.controls.alive);
    const result = runSource(symlink);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('producer control has an invalid file identity: .alive');
  } finally {
    cleanup(symlink);
  }

  const slot = createFixture();
  try {
    writeOwned(slot.root, '.remote-check-slot-count', '0x\n');
    const result = runSource(slot);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('producer slot identity is malformed');
  } finally {
    cleanup(slot);
  }
});

test('prepared-input receipt rejects foreign or writable producer controls', () => {
  const foreign = createFixture();
  try {
    addPreparedControls(foreign);
    writeOwned(
      foreign.root,
      '.preparation-started',
      JSON.stringify({ schema: 1, host: 'other-host', run: foreign.run, deadline: 123.456, limitMs: 60_000 }) + '\n',
    );
    const result = runPrepared(foreign, join(foreign.root, '.temp', 'receipt-foreign'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('producer preparation identity is foreign or malformed');
  } finally {
    cleanup(foreign);
  }

  const writable = createFixture();
  try {
    addPreparedControls(writable);
    chmodSync(join(writable.root, 'preparation-install.json'), 0o666);
    const result = runPrepared(writable, join(writable.root, '.temp', 'receipt-writable'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('producer control has an invalid file identity: preparation-install.json');
  } finally {
    cleanup(writable);
  }
});

test('prepared input evidence ignores only validated controls and keeps generated input changes visible', () => {
  const fixture = createFixture();
  try {
    fileEntry(fixture.root, 'generated/prepared.json', '{\"version\":1}\n');
    addPreparedControls(fixture);
    mkdirSync(join(fixture.root, 'node_modules', 'fixture'), { recursive: true });
    writeFileSync(join(fixture.root, 'node_modules', 'fixture', 'package.json'), '{}\n');
    mkdirSync(join(fixture.root, '.temp', 'node-compile-cache'), { recursive: true });
    writeFileSync(join(fixture.root, '.temp', 'node-compile-cache', 'cache.bin'), 'temporary\n');

    const firstRoot = join(fixture.root, '.temp', 'receipt-a');
    const first = runPrepared(fixture, firstRoot);
    expect(first.status, first.stderr).toBe(0);
    const firstReceipt = receiptAt(firstRoot, fixture);

    const aliveTime = new Date(Date.now() + 1_000);
    utimesSync(fixture.controls.alive, aliveTime, aliveTime);
    writeOwned(fixture.root, '.remote-check-slot-count', '3\n');
    writeOwned(
      fixture.root,
      '.preparation-started',
      JSON.stringify({
        schema: 1,
        host: fixture.host,
        run: fixture.run,
        deadline: 456.789,
        limitMs: 60_000,
      }) + '\n',
    );
    writeOwned(
      fixture.root,
      'preparation-install.json',
      JSON.stringify({
        schema: 1,
        host: fixture.host,
        run: fixture.run,
        cache: 'hit',
        nativeCache: 'hit',
        key: 'c'.repeat(64),
        packages: [],
        nativeChecks: [],
        installerSeconds: null,
        phaseSeconds: { 'artifact-restore': 6.432 },
      }) + '\n',
    );
    writeFileSync(join(fixture.root, 'bun-runtime-transpiler-cache', 'runtime.bin'), 'changed producer cache\n');
    const secondRoot = join(fixture.root, '.temp', 'receipt-b');
    const second = runPrepared(fixture, secondRoot);
    expect(second.status, second.stderr).toBe(0);
    const secondReceipt = receiptAt(secondRoot, fixture);
    expect(secondReceipt.manifestSha256).toBe(firstReceipt.manifestSha256);
    expect(secondReceipt.fileCount).toBe(firstReceipt.fileCount);
    expect(secondReceipt.totalBytes).toBe(firstReceipt.totalBytes);

    writeFileSync(join(fixture.root, 'generated/prepared.json'), '{\"version\":2}\n');
    const thirdRoot = join(fixture.root, '.temp', 'receipt-c');
    const third = runPrepared(fixture, thirdRoot);
    expect(third.status, third.stderr).toBe(0);
    expect(receiptAt(thirdRoot, fixture).manifestSha256).not.toBe(firstReceipt.manifestSha256);
  } finally {
    cleanup(fixture);
  }
});


test('actual live resource bind preserves source and prepared control stages while supporting PREPARING recovery', () => {
  const hostRoot = mkdtempSync(join(repository, '.temp', 'resource-bind-contract-'));
  const fixture = createFixture(join(hostRoot, 'runs', run));
  const cgroups = join(hostRoot, 'cgroups');
  const probe = preparationStatusScript(fixture.root, host, run).replaceAll('/sys/fs/cgroup', cgroups);
  const program = String.raw`import ast,json,os,subprocess,sys,time
from pathlib import Path
from types import SimpleNamespace
arguments=json.loads(sys.stdin.read())
module=ast.parse(arguments['producer'])
# Load the actual producer definitions without executing its CLI dispatch.
body=[node for node in module.body if isinstance(node,(ast.Import,ast.ImportFrom,ast.Assign,ast.AnnAssign,ast.FunctionDef,ast.ClassDef))]
ns={}
exec(compile(ast.Module(body=body,type_ignores=[]),'actual-producer-definitions','exec'),ns)
os.setsid()
root=Path(arguments['root']); run=arguments['run']; host=arguments['host']
fields=Path('/proc/self/stat').read_text().rsplit(')',1)[1].split()
start=fields[19]
relative='/rezics.slice/rezics-check.slice/rezics-check-'+run.replace('-','_')+'.slice'
group=Path(arguments['cgroups']+relative)
group.mkdir(parents=True)
(group/'cgroup.events').write_text('populated 1\n')
class FixturePath(type(Path())):
    def read_text(self,*args,**kwargs):
        if str(self)=='/proc/'+str(os.getpid())+'/cgroup':
            return '0::'+relative+'/rezics-check-'+run+'.scope\n'
        return super().read_text(*args,**kwargs)
ns['Path']=FixturePath
ns['RESOURCE_CGROUP_ROOT']=arguments['cgroups']
ns['owned_processes']=lambda:{os.getpid():start}
ns['subprocess']=SimpleNamespace(run=lambda *args,**kwargs:SimpleNamespace(stdout='fixture-invocation'),TimeoutExpired=subprocess.TimeoutExpired,
    PIPE=subprocess.PIPE,DEVNULL=subprocess.DEVNULL)
resource=ns['Resources'](host,run,root,time.monotonic())
marker={'schema':1,'host':host,'run':run,'pid':os.getpid(),'started':start,'group':os.getpgrp(),'uid':os.getuid()}
(root/'.remote-check-supervisor').write_text(json.dumps(marker))
resource.bind()
assert resource.path==group
assert not (root/'physical-resources.json').exists(), 'live binding cannot publish a terminal run-root control'
retained=root.parent.parent/'receipts'/run/'physical-resources.json'
assert json.loads(retained.read_text())['supervisor']==resource.receipt['supervisor']
status=subprocess.run(['sh','-c',arguments['probe']],text=True,capture_output=True)
assert status.returncode==0, status.stderr
assert status.stdout.strip()=='PREPARING',status.stdout
print('actual-bind-live-PREPARING')
`;
  try {
    const bound = spawnSync('python3', ['-c', program], {
      input: JSON.stringify({ producer: dependencyPreparationProgram, root: fixture.root, host, run, cgroups, probe }),
      encoding: 'utf8', timeout: 5000,
    });
    expect(bound.status, bound.stderr).toBe(0);
    expect(bound.stdout).toContain('actual-bind-live-PREPARING');
    expect(existsSync(join(fixture.root, 'physical-resources.json'))).toBe(false);
    const source = runSource(fixture);
    expect(source.status, source.stderr).toBe(0);
    addPreparedControls(fixture);
    const prepared = runPrepared(fixture, join(fixture.root, '.temp', 'bind-prepared-evidence'));
    expect(prepared.status, prepared.stderr).toBe(0);
    expect(existsSync(join(fixture.root, 'physical-resources.json'))).toBe(false);
    // The real stage validator must still reject early terminal publication; the repair changes only custody path.
    writeOwned(fixture.root, 'physical-resources.json', '{}');
    const rejected = runPrepared(fixture, join(fixture.root, '.temp', 'bind-wrong-stage'));
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toContain('producer control appeared at the wrong lifecycle stage: physical-resources.json');
  } finally { rmSync(hostRoot, { recursive: true, force: true }); }
});
