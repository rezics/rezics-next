import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { releaseCheckGit, stageCheckGit } from './check-git.ts';
import {
  checkRunPreparationJournalFile,
  withCheckRunPreparationFence,
  writePreparationJournal,
} from './check-run-preparation.ts';
import {
  discardRegisteredCheckRunFailedSnapshot,
  prepareCandidateSnapshot,
  maintainCheckRunSnapshots,
  reapRetainedTransportChild,
  reconcileCheckRunPreparationIntent,
  reconcileRegisteredCheckRun,
  reconcileCheckRunPhysicalCleanup,
  retireRegisteredHistoricalCheckRunSnapshot,
  retireReviewedSnapshot,
  verifyRegisteredHistoricalCheckRunSnapshot,
} from './check-run.ts';
import { KERNEL_CLIENT_OUTPUT } from './check-output-tree.ts';
import {
  acceptCheckRunFinalSettlement,
  acceptCheckRunPhysicalCleanup,
  allocateCheckRunPhysical,
  beginCheckRunAllocation,
  cancelCheckRunInvocation,
  claimCheckRunPreparedInvocation,
  checkRunPreparationIntentFile,
  createCheckRunFinalSettlement,
  createCheckRunNativeTerminalMessage,
  decodeCheckRunMessage,
  discardCheckRunFailedSnapshot,
  checkRunBindingHash,
  checkRunNativeReceiptDigest,
  checkRunSnapshotReleaseKind,
  discardCheckRunPreparationIntent,
  encodeCheckRunFinalSettlement,
  getCheckRunStatus,
  markCheckRunFinalSettlementDelivery,
  markCheckRunNativeTerminal,
  markCheckRunQueued,
  persistCheckRunPreparedInvocation,
  reconcileCheckRunInvocation,
  registerCheckRunInvocation,
  retireLocalCheckCopy,
  stageCheckRunFinalSettlement,
  setCheckRunUnknown,
  withCheckRunSpawnPermit,
  writeCheckRunPreparationIntent,
  type CheckRunFinalSettlement,
  type CheckRunHistoricalSnapshotRetirement,
  type CheckRunInvocationBinding,
  type CheckRunRegistration,
  type CheckRunTransportChildIdentity,
  type CheckRunTransportIdentityState,
} from './check-run-settlement.ts';
import { parseRemotePhysicalRunReceipt, type RemoteCheckSettlement } from './remote-check.ts';

const fixtures: string[] = [];
const settlementCli = resolve(import.meta.dir, 'check-run-settlement.ts');

function privateDirectory(parent: string, name: string): string {
  const path = join(parent, name);
  mkdirSync(path, { recursive: true, mode: 0o700 });
  return path;
}

function fixtureRoot(): string {
  const root = mkdtempSync(join(tmpdir(), `check-run-lifetime-${randomUUID()}-`));
  fixtures.push(root);
  return root;
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function binding(): CheckRunInvocationBinding {
  return {
    sourceRevision: 'a'.repeat(40),
    indexTree: 'b'.repeat(40),
    sourceSha256: 'c'.repeat(64),
    argvSha256: 'd'.repeat(64),
    cwd: 'apps/web',
    semanticEnvironmentSha256: 'e'.repeat(64),
    relocatedEnvironmentSha256: 'f'.repeat(64),
    producerClosureSha256: '1'.repeat(64),
    hostsSha256: '2'.repeat(64),
    preparationCommandsSha256: '3'.repeat(64),
    returnsSha256: digest('[]'),
  };
}

type InvocationFixture = {
  root: string;
  candidate: string;
  state: string;
  descriptorDirectory: string;
  descriptor: string;
  scratch: string;
  workspace: string;
  registration: CheckRunRegistration;
  transportChild: CheckRunTransportChildIdentity;
  returns: string[];
};

async function preparedInvocation(
  persist = true,
  bindingOverrides: Partial<CheckRunInvocationBinding> = {},
  returns: string[] = [],
): Promise<InvocationFixture> {
  const root = fixtureRoot();
  const candidate = privateDirectory(root, 'candidate');
  const state = privateDirectory(root, 'state');
  const descriptorDirectory = privateDirectory(root, 'descriptor');
  const invocationId = randomUUID();
  const descriptor = join(descriptorDirectory, `${invocationId}.json`);
  const snapshots = privateDirectory(root, 'snapshots');
  const scratch = join(snapshots, `check-run-${invocationId}`);
  mkdirSync(scratch, { mode: 0o700 });
  const workspace = join(scratch, 'workspace');
  const snapshot = { workspace, scratch, sourceSha256: binding().sourceSha256, inputFiles: [] as string[] };
  const intent = {
    schema: 1 as const,
    type: 'check-run-preparation-intent' as const,
    invocationId,
    descriptor,
    candidateWorkspace: candidate,
    snapshot: { ...snapshot, sourceSha256: snapshot.sourceSha256 },
  };
  const preparationIntent = writeCheckRunPreparationIntent(checkRunPreparationIntentFile(descriptor), intent);
  const registration = await registerCheckRunInvocation(
    { ...binding(), returnsSha256: digest(JSON.stringify(returns)), ...bindingOverrides },
    {
      stateDirectory: state,
      invocationId,
      candidateWorkspace: candidate,
      snapshot,
      returns,
      preparationIntent,
      descriptorFile: descriptor,
    },
  );
  if (persist) {
    const preparedDescriptor = await persistCheckRunPreparedInvocation(registration, {
      stateDirectory: state,
      candidateWorkspace: candidate,
      snapshot,
      returns,
      descriptorFile: descriptor,
      execution: { schema: 1, originalEnvironment: { SECRET_FIXTURE: 'never-in-status' } },
    });
    expect(preparedDescriptor.invocationId).toBe(registration.invocationId);
  }
  return {
    root,
    candidate,
    state,
    descriptorDirectory,
    descriptor,
    scratch,
    workspace,
    registration,
    transportChild: { pid: 4242, bootId: randomUUID(), start: '987654' },
    returns,
  };
}

async function queueAndStart(fixture: InvocationFixture, native = true, transport = true): Promise<void> {
  const { registration, state, candidate, workspace, scratch, transportChild } = fixture;
  await claimCheckRunPreparedInvocation(fixture.descriptor, { stateDirectory: state });
  await markCheckRunQueued(registration.invocationId, registration.nonce, {
    stateDirectory: state,
    candidateWorkspace: candidate,
    returns: fixture.returns,
    snapshot: { workspace, scratch, sourceSha256: registration.binding.sourceSha256, inputFiles: [] },
  });
  await beginCheckRunAllocation(registration.invocationId, registration.nonce, { stateDirectory: state });
  await allocateCheckRunPhysical(registration.invocationId, registration.nonce, 'a', 'original-run-1', {
    stateDirectory: state,
  });
  if (transport)
    await withCheckRunSpawnPermit(
      registration.invocationId,
      registration.nonce,
      'a',
      'original-run-1',
      () => ({ pid: transportChild.pid }),
      { stateDirectory: state },
      () => transportChild,
    );
  if (native)
    await markCheckRunNativeTerminal(
      registration.invocationId,
      registration.nonce,
      { host: 'a', run: 'original-run-1', exitCode: 0, lifetimeFailure: false, receiptSha256: '6'.repeat(64) },
      { stateDirectory: state },
    );
}

function finalFor(
  fixture: InvocationFixture,
  cleanup: 'unknown' | 'settled',
  changes: Partial<Pick<CheckRunFinalSettlement, 'binding' | 'physical' | 'native'>> = {},
): CheckRunFinalSettlement {
  const { registration } = fixture;
  return createCheckRunFinalSettlement({
    invocationId: registration.invocationId,
    nonce: registration.nonce,
    binding: changes.binding ?? registration.binding,
    physical: changes.physical ?? { host: 'a', run: 'original-run-1' },
    native: changes.native ?? { exitCode: 0, lifetimeFailure: false, receiptSha256: '6'.repeat(64) },
    preparedInputs: {
      status: 'verified',
      sourceSha256: registration.binding.sourceSha256,
      manifestSha256: '5'.repeat(64),
      fileCount: 1,
      totalBytes: 128,
    },
    returns: {
      status: 'empty',
      declarationsSha256: registration.binding.returnsSha256,
      entries: [],
      missing: [],
      failures: [],
    },
    cleanup:
      cleanup === 'settled'
        ? {
            disposition: 'settled',
            remote: 'verified',
            transportChild: 'reaped',
            source: 'verified',
            localWorktree: 'removed',
            failures: [],
          }
        : {
            disposition: 'unknown',
            remote: 'unknown',
            transportChild: 'unknown',
            source: 'unknown',
            localWorktree: 'retained',
            failures: ['mocked cleanup evidence is not yet complete'],
          },
    failures: { primary: [], cleanup: cleanup === 'settled' ? [] : ['mocked cleanup evidence is not yet complete'] },
  });
}

async function acceptFinal(
  fixture: InvocationFixture,
  final: CheckRunFinalSettlement,
  options: Parameters<typeof acceptCheckRunFinalSettlement>[1] = { stateDirectory: fixture.state },
) {
  return acceptCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(final)}\n`, options);
}

function procStat(pid: number, start: string): string {
  const fields = ['S', ...Array.from({ length: 18 }, () => '0'), start];
  return `${pid} (inert mocked child) ${fields.join(' ')}\n`;
}

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', cwd, ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || `git ${args[0]} failed`);
  return result.stdout.trim();
}

function gitCandidate(root: string): { candidate: string; sourceRevision: string } {
  const candidate = privateDirectory(root, 'candidate-repo');
  git(candidate, ['init', '-b', 'main']);
  git(candidate, ['config', 'user.name', 'Check Run Fixture']);
  git(candidate, ['config', 'user.email', 'check-run-fixture@example.invalid']);
  writeFileSync(join(candidate, 'source.txt'), 'retained source fixture\n');
  git(candidate, ['add', 'source.txt']);
  git(candidate, ['commit', '-m', 'fixture source']);
  return { candidate, sourceRevision: git(candidate, ['rev-parse', 'HEAD']) };
}

function gitSnapshot(candidate: string, sourceRevision: string, invocationId: string) {
  const temp = privateDirectory(candidate, '.temp');
  const scratch = join(temp, `check-run-${invocationId}`);
  mkdirSync(scratch, { mode: 0o700 });
  const workspace = join(scratch, 'workspace');
  git(candidate, ['worktree', 'add', '--detach', workspace, sourceRevision]);
  return { workspace, scratch, sourceSha256: binding().sourceSha256, inputFiles: [] as string[] };
}

async function registerMaintenanceSnapshot(
  state: string,
  candidate: string,
  sourceRevision: string,
  invocationId: string,
) {
  const selectedBinding = { ...binding(), sourceRevision };
  const snapshot = gitSnapshot(candidate, sourceRevision, invocationId);
  const registration = await registerCheckRunInvocation(selectedBinding, {
    stateDirectory: state,
    invocationId,
    candidateWorkspace: candidate,
    snapshot,
    returns: [],
  });
  return { registration, snapshot, selectedBinding };
}

function maintenanceFinal(
  registration: CheckRunRegistration,
  returns: CheckRunFinalSettlement['returns'] = {
    status: 'empty',
    declarationsSha256: registration.binding.returnsSha256,
    entries: [],
    missing: [],
    failures: [],
  },
): CheckRunFinalSettlement {
  return createCheckRunFinalSettlement({
    invocationId: registration.invocationId,
    nonce: registration.nonce,
    binding: registration.binding,
    physical: { host: 'a', run: 'maintenance-run-123' },
    native: { exitCode: 0, lifetimeFailure: false, receiptSha256: '6'.repeat(64) },
    preparedInputs: {
      status: 'verified',
      sourceSha256: registration.binding.sourceSha256,
      manifestSha256: '5'.repeat(64),
      fileCount: 1,
      totalBytes: 12,
    },
    returns,
    cleanup: {
      disposition: 'unknown',
      remote: 'verified',
      transportChild: 'reaped',
      source: 'verified',
      localWorktree: 'retained',
      failures: ['local Git cleanup will be retried by maintenance'],
    },
    failures: { primary: [], cleanup: ['local Git cleanup will be retried by maintenance'] },
  });
}

async function finishMaintenanceInvocation(
  registration: CheckRunRegistration,
  state: string,
  final: CheckRunFinalSettlement,
): Promise<void> {
  const options = { stateDirectory: state };
  await markCheckRunQueued(registration.invocationId, registration.nonce, options);
  await beginCheckRunAllocation(registration.invocationId, registration.nonce, options);
  await allocateCheckRunPhysical(registration.invocationId, registration.nonce, 'a', 'maintenance-run-123', options);
  await withCheckRunSpawnPermit(
    registration.invocationId,
    registration.nonce,
    'a',
    'maintenance-run-123',
    () => undefined,
    options,
  );
  await markCheckRunNativeTerminal(
    registration.invocationId,
    registration.nonce,
    { host: 'a', run: 'maintenance-run-123', exitCode: 0, receiptSha256: '6'.repeat(64) },
    options,
  );
  await acceptCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(final)}\n`, options);
}

afterAll(() => {
  for (const fixture of fixtures) rmSync(fixture, { recursive: true, force: true });
});

test('bounded maintenance keeps a successful snapshot until its retained Git publication is released', async () => {
  const root = fixtureRoot();
  const state = privateDirectory(root, 'state');
  const { candidate, sourceRevision } = gitCandidate(root);
  const invocationId = '00000000-0000-4000-8000-000000000003';
  const { registration, snapshot } = await registerMaintenanceSnapshot(state, candidate, sourceRevision, invocationId);
  await finishMaintenanceInvocation(registration, state, maintenanceFinal(registration));
  const origin = join(root, 'origin.git');
  git(candidate, ['init', '--bare', origin]);
  git(candidate, ['remote', 'add', 'origin', origin]);
  git(candidate, ['push', 'origin', 'HEAD:refs/heads/dev']);
  const ref = 'refs/checks/maintenance';
  const manifest = await stageCheckGit(snapshot.workspace, join(root, 'git-stage'), { ref, retain: true });
  const publication = git(origin, ['rev-parse', ref]);
  const settled = await getCheckRunStatus(invocationId, { stateDirectory: state });
  const maintain = () =>
    maintainCheckRunSnapshots({
      stateDirectory: state,
      limit: 1,
      apply: true,
      maxRemovals: 1,
      readIoPressure: () => 0,
    });
  const held = await maintain();
  expect(held.items[0]).toMatchObject({
    disposition: 'retained',
    reason: expect.stringContaining('publication journals'),
  });
  expect(git(origin, ['rev-parse', ref])).toBe(publication);
  expect(await getCheckRunStatus(invocationId, { stateDirectory: state })).toEqual(settled);

  await releaseCheckGit(snapshot.workspace, manifest, { settled: true });
  const report = await maintain();
  expect(report.accounting).toMatchObject({ recordsChecked: 1, ready: 0, removed: 1 });
  expect(report.items[0]).toMatchObject({
    invocationId,
    disposition: 'removed',
    releaseKind: 'successful-delivered-no-artifacts',
  });
  expect(existsSync(snapshot.workspace)).toBe(false);
  expect(existsSync(snapshot.scratch)).toBe(false);
  expect(await getCheckRunStatus(invocationId, { stateDirectory: state })).toMatchObject({
    snapshotCustody: 'removed',
    final: settled.final,
  });
});

test('bounded maintenance resumes by checked UUID and releases only completed prelaunch fences', async () => {
  const root = fixtureRoot();
  const state = privateDirectory(root, 'state');
  const { candidate, sourceRevision } = gitCandidate(root);
  const ids = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
  const snapshots: Array<{ workspace: string; scratch: string; sourceSha256: string; inputFiles: string[] }> = [];
  for (const invocationId of ids) {
    const { registration, snapshot } = await registerMaintenanceSnapshot(
      state,
      candidate,
      sourceRevision,
      invocationId,
    );
    snapshots.push(snapshot);
    const options = { stateDirectory: state };
    await cancelCheckRunInvocation(registration.invocationId, registration.nonce, 15, options);
    const cancelled = await reconcileCheckRunInvocation(registration.invocationId, { ...options, force: true });
    expect(cancelled.phase).toBe('cancelled');
    expect(cancelled.physical).toBeNull();
  }

  const pressure = await maintainCheckRunSnapshots({
    stateDirectory: state,
    limit: 1,
    apply: true,
    readIoPressure: () => 21,
  });
  expect(pressure.ioPressure.paused).toBe(true);
  expect(pressure.accounting.recordsChecked).toBe(0);
  expect(pressure.cursor.output).toBeNull();

  const first = await maintainCheckRunSnapshots({
    stateDirectory: state,
    limit: 2,
    apply: true,
    maxRemovals: 1,
    readIoPressure: () => 0,
  });
  expect(first.cursor).toMatchObject({ output: ids[0], hasMore: true });
  expect(first.accounting.removed).toBe(1);
  expect(first.items).toMatchObject([
    { disposition: 'removed', releaseKind: 'cancelled-before-start' },
    { disposition: 'ready', reason: 'per-pass removal bound reached' },
  ]);
  const second = await maintainCheckRunSnapshots({
    stateDirectory: state,
    cursor: first.cursor.output,
    limit: 1,
    apply: true,
    maxRemovals: 1,
    readIoPressure: () => 0,
  });
  expect(second.cursor).toMatchObject({ output: ids[1], hasMore: false });
  expect(second.accounting.removed).toBe(1);
  expect(snapshots.every(({ workspace, scratch }) => !existsSync(workspace) && !existsSync(scratch))).toBe(true);
});

test('local copy retirement preserves rejected output and working inputs across interrupted Git removal', async () => {
  const root = fixtureRoot();
  const stateDirectory = privateDirectory(root, 'state');
  const { candidate: repository } = gitCandidate(root);
  writeFileSync(join(repository, '.gitignore'), '.temp/\n');
  git(repository, ['add', '.gitignore']);
  git(repository, ['commit', '-m', 'exclude run output']);
  const head = git(repository, ['rev-parse', 'HEAD']);
  git(repository, ['update-ref', 'refs/remotes/origin/dev', head]);
  const caller = join(root, 'caller');
  git(repository, ['worktree', 'add', '--detach', caller, head]);
  const id = randomUUID();
  const scratch = join(privateDirectory(repository, '.temp'), `check-run-${id}`);
  const workspace = join(scratch, 'workspace');
  const returns = ['.temp/observation'];
  const path = '.temp/observation/frame';
  const input = 'uncommitted diagnostic';
  writeFileSync(join(caller, 'case.txt'), input);
  const frozen = await prepareCandidateSnapshot(caller, head, dirname(scratch), returns, { scratch, workspace });
  // Copying a tracked file again invalidates the index stat without changing its content.
  writeFileSync(join(workspace, 'source.txt'), readFileSync(join(caller, 'source.txt')));
  const registration = await registerCheckRunInvocation(
    {
      ...binding(),
      indexTree: frozen.indexTree,
      sourceRevision: head,
      sourceSha256: frozen.sourceHash,
      returnsSha256: digest(JSON.stringify(returns)),
    },
    {
      invocationId: id,
      stateDirectory,
      candidateWorkspace: caller,
      snapshot: { ...frozen, sourceSha256: frozen.sourceHash },
      returns,
    },
  );
  const output = 'original frame';
  const final = maintenanceFinal(registration, {
    status: 'failed',
    declarationsSha256: registration.binding.returnsSha256,
    entries: [{ path, sha256: digest(output), size: output.length }],
    missing: [],
    failures: ['publication withheld'],
  });
  await finishMaintenanceInvocation(registration, stateDirectory, final);
  const original = await getCheckRunStatus(id, { stateDirectory });
  const stage = join(scratch, 'returns', path);
  for (const file of [join(workspace, path), stage]) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, output);
  }
  const review = () => retireLocalCheckCopy(id, repository, { stateDirectory });
  await expect(review()).rejects.toThrow('retired caller');
  git(repository, ['worktree', 'remove', '--force', caller]);
  writeFileSync(stage, 'other frame');
  await expect(review()).rejects.toThrow('staged output');
  writeFileSync(stage, output);
  const { digest: apply, manifestPath } = await review();
  expect(existsSync(manifestPath)).toBe(false);
  const retire = () => retireLocalCheckCopy(id, repository, { stateDirectory, ownerEnded: true, apply });
  await expect(
    retireLocalCheckCopy(id, repository, { stateDirectory, ownerEnded: true, apply: '0'.repeat(64) }),
  ).rejects.toThrow('review changed');
  git(repository, ['worktree', 'lock', workspace]);
  await expect(retire()).rejects.toThrow('worktree cleanup failed');
  expect(readFileSync(join(dirname(manifestPath), digest(output)), 'utf8')).toBe(output);
  expect(readFileSync(join(dirname(manifestPath), digest(input)), 'utf8')).toBe(input);
  git(repository, ['worktree', 'unlock', workspace]);
  // Simulate process loss after Git returned and before replicas or invocation state were retired.
  git(repository, ['worktree', 'remove', '--force', workspace]);
  writeFileSync(stage, 'stale');
  await expect(retire()).rejects.toThrow('staged output');
  expect(existsSync(stage)).toBe(true);
  writeFileSync(stage, output);
  expect((await retire()).disposition).toBe('removed');
  expect(existsSync(scratch)).toBe(false);
  expect((await retire()).disposition).toBe('removed');
  const result = await reconcileRegisteredCheckRun(id, undefined, { stateDirectory });
  expect(result).toEqual({
    ...original,
    updatedAt: result.updatedAt,
    snapshotCustody: 'removed',
    localRetirementSha256: apply,
  });
});

test('local copy retirement distinguishes an interrupted copy from a completed or modified checkout', async () => {
  const root = fixtureRoot();
  const stateDirectory = privateDirectory(root, 'state');
  const { candidate: repository, sourceRevision } = gitCandidate(root);
  git(repository, ['update-ref', 'refs/remotes/origin/dev', sourceRevision]);
  const id = randomUUID();
  const { workspace, scratch } = gitSnapshot(repository, sourceRevision, id);
  const review = () => retireLocalCheckCopy(id, repository, { stateDirectory });
  await expect(review()).rejects.toThrow('maximum run lifetime');
  setSystemTime(new Date(Date.now() + 3 * 60 * 60 * 1000));
  try {
    const receipt = join(scratch, 'caller-return-state.json');
    writeFileSync(receipt, '{}');
    await expect(review()).rejects.toThrow('scratch entry');
    unlinkSync(receipt);
    const { digest: apply } = await review();
    const retire = () => retireLocalCheckCopy(id, repository, { stateDirectory, ownerEnded: true, apply });
    writeFileSync(join(workspace, 'new.txt'), 'owner work');
    await expect(retire()).rejects.toThrow('working inputs');
    unlinkSync(join(workspace, 'new.txt'));
    expect((await retire()).disposition).toBe('removed');
    expect(existsSync(scratch)).toBe(false);
    expect(existsSync(join(stateDirectory, `${id}.json`))).toBe(false);
  } finally {
    setSystemTime();
  }
});

test('a cleaned run without a terminal receipt can release its copy without claiming a transport or native result', async () => {
  const root = fixtureRoot();
  const stateDirectory = privateDirectory(root, 'state');
  const { candidate: repository, sourceRevision } = gitCandidate(root);
  git(repository, ['update-ref', 'refs/remotes/origin/dev', sourceRevision]);
  const caller = join(root, 'caller');
  git(repository, ['worktree', 'add', '--detach', caller, sourceRevision]);
  const id = randomUUID();
  const scratch = join(privateDirectory(repository, '.temp'), `check-run-${id}`);
  const workspace = join(scratch, 'workspace');
  const snapshot = await prepareCandidateSnapshot(caller, sourceRevision, dirname(scratch), [], { scratch, workspace });
  const registration = await registerCheckRunInvocation(
    { ...binding(), indexTree: snapshot.indexTree, sourceRevision, sourceSha256: snapshot.sourceHash },
    {
      stateDirectory,
      invocationId: id,
      candidateWorkspace: caller,
      snapshot: { ...snapshot, sourceSha256: snapshot.sourceHash },
    },
  );
  const { nonce } = registration;
  const options = { stateDirectory };
  const physical = { host: 'a', run: 'original-run-1' };
  await markCheckRunQueued(id, nonce, options);
  await allocateCheckRunPhysical(id, nonce, physical.host, physical.run, options);
  await setCheckRunUnknown(id, nonce, 'original transport outcome unknown', options);
  git(repository, ['worktree', 'remove', caller]);
  await expect(retireLocalCheckCopy(id, repository, options)).rejects.toThrow('verified cleanup');
  const original = await acceptCheckRunPhysicalCleanup(
    id,
    {
      schema: 1,
      invocationId: id,
      nonce,
      binding: registration.binding,
      physical,
      remote: precommandCleanup().cleanup,
      reconciliationTransportChildReaped: true,
      transportIdentity: 'unknown',
      transportChildReaped: false,
    },
    options,
  );
  setSystemTime(new Date(Date.now() + 3 * 60 * 60 * 1000));
  try {
    const { digest: apply } = await retireLocalCheckCopy(id, repository, options);
    await retireLocalCheckCopy(id, repository, { ...options, ownerEnded: true, apply });
    const after = await cancelCheckRunInvocation(id, nonce, 15, options);
    expect(after).toEqual({
      ...original,
      updatedAt: after.updatedAt,
      snapshotCustody: 'removed',
      localRetirementSha256: apply,
    });
    expect(existsSync(workspace)).toBe(false);
  } finally {
    setSystemTime();
  }
});

test('maintenance retains unknown custody and snapshots that still contain returned artifact evidence', async () => {
  const root = fixtureRoot();
  const state = privateDirectory(root, 'state');
  const { candidate, sourceRevision } = gitCandidate(root);
  const unknownId = '00000000-0000-4000-8000-000000000004';
  const artifactId = '00000000-0000-4000-8000-000000000005';
  const unknown = await registerMaintenanceSnapshot(state, candidate, sourceRevision, unknownId);
  const artifact = await registerMaintenanceSnapshot(state, candidate, sourceRevision, artifactId);
  await setCheckRunUnknown(unknownId, unknown.registration.nonce, 'original invocation identity is unresolved', {
    stateDirectory: state,
  });
  await finishMaintenanceInvocation(
    artifact.registration,
    state,
    maintenanceFinal(artifact.registration, {
      status: 'restored',
      declarationsSha256: artifact.registration.binding.returnsSha256,
      entries: [{ path: 'artifacts/report.bin', size: 4, sha256: digest('data') }],
      missing: [],
      failures: [],
    }),
  );

  const report = await maintainCheckRunSnapshots({ stateDirectory: state, limit: 2, readIoPressure: () => 0 });
  expect(report.items).toMatchObject([
    { invocationId: unknownId, disposition: 'retained', reason: 'invocation custody is unknown' },
    {
      invocationId: artifactId,
      disposition: 'retained',
      reason: 'the final settlement still references returned artifacts',
    },
  ]);
  expect(existsSync(unknown.snapshot.workspace)).toBe(true);
  expect(existsSync(artifact.snapshot.workspace)).toBe(true);
});

test('Original prepared invocation retains durable input and cleanup custody across cancellation process loss unreadable child identity and unknown final reconciliation without replay replacement allocation lost cleanup reference or false settlement', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'unknown');
  const originalRecord = await acceptFinal(fixture, original);
  expect(originalRecord.final).toEqual(original);
  expect(originalRecord.finalCustody?.reconciliation).toBe('unknown');

  let observedPhysical: { host: string; run: string } | undefined;
  const later = finalFor(fixture, 'settled');
  const reconciled = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
    reconcilePhysical: async (physical, record) => {
      observedPhysical = physical;
      expect(record.invocationId).toBe(fixture.registration.invocationId);
      return { disposition: 'settled', final: later, transportIdentity: 'gone-or-replaced' };
    },
  });

  expect(observedPhysical).toEqual({ host: 'a', run: 'original-run-1' });
  expect(reconciled.final).toEqual(original);
  expect(reconciled.phase).toBe('settled');
  expect(reconciled.finalCustody?.observations.at(-1)?.final).toEqual(later);
  expect(reconciled.finalCustody?.observations.at(-1)?.transportIdentity).toBe('gone-or-replaced');
  const throughProducer = await reconcileRegisteredCheckRun(fixture.registration.invocationId, undefined, {
    stateDirectory: fixture.state,
  });
  expect(throughProducer.final).toEqual(original);
  expect(throughProducer.finalCustody?.reconciliation).toBe('settled');
  const throughCli = spawnSync(
    process.execPath,
    [settlementCli, 'reconcile', '--descriptor', fixture.descriptor, '--state-dir', fixture.state],
    { encoding: 'utf8', timeout: 10_000 },
  );
  expect(throughCli.status).toBe(0);
  expect(JSON.parse(throughCli.stdout).final).toEqual(original);
  await expect(acceptFinal(fixture, later)).rejects.toThrow(/duplicate|replay/i);
});

test('reconciliation rejects changed native, eleven-field binding, and physical host evidence', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'unknown');
  await acceptFinal(fixture, original);
  const candidates = [
    finalFor(fixture, 'settled', {
      native: { exitCode: 0, lifetimeFailure: false, receiptSha256: '7'.repeat(64) },
    }),
    finalFor(fixture, 'settled', { binding: { ...fixture.registration.binding, argvSha256: '8'.repeat(64) } }),
    finalFor(fixture, 'settled', { physical: { host: 'b', run: 'original-run-1' } }),
  ];
  for (const candidate of candidates) {
    const record = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
      stateDirectory: fixture.state,
      reconcilePhysical: async () => ({
        disposition: 'settled',
        final: candidate,
        transportIdentity: 'gone-or-replaced',
      }),
    });
    expect(record.phase).toBe('unknown');
    expect(record.final).toEqual(original);
    expect(record.finalCustody?.observations.at(-1)?.disposition).toBe('rejected');
    expect(record.finalCustody?.observations.at(-1)?.reason).toBeTruthy();
  }
  const retained = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(retained.physical).toEqual({ host: 'a', run: 'original-run-1' });
  expect(retained.final).toEqual(original);
});

test('native final admission, cancellation, and reconciliation races preserve immutable authority', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'unknown');
  const raw = `${encodeCheckRunFinalSettlement(original)}\n`;
  const concurrent = await Promise.allSettled([
    cancelCheckRunInvocation(fixture.registration.invocationId, fixture.registration.nonce, 15, {
      stateDirectory: fixture.state,
    }),
    acceptCheckRunFinalSettlement(raw, { stateDirectory: fixture.state }),
  ]);
  expect(concurrent.every((result) => result.status === 'fulfilled')).toBe(true);
  expect((await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state })).final).toEqual(
    original,
  );

  let releaseReconcile!: () => void;
  let reconciliationEntered!: () => void;
  const blocked = new Promise<void>((resolve) => (releaseReconcile = resolve));
  const entered = new Promise<void>((resolve) => (reconciliationEntered = resolve));
  const later = finalFor(fixture, 'settled');
  const reconciliation = reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
    reconcilePhysical: async () => {
      reconciliationEntered();
      await blocked;
      return { disposition: 'settled', final: later, transportIdentity: 'gone-or-replaced' };
    },
  });
  await entered;
  const cancellation = cancelCheckRunInvocation(fixture.registration.invocationId, fixture.registration.nonce, 2, {
    stateDirectory: fixture.state,
  });
  const duplicate = acceptCheckRunFinalSettlement(raw, { stateDirectory: fixture.state });
  releaseReconcile();
  await cancellation;
  await expect(duplicate).rejects.toThrow(/duplicate|replay/i);
  const reconciled = await reconciliation;
  expect(reconciled.final).toEqual(original);
  expect(reconciled.finalCustody?.reconciliation).toBe('settled');
});

test('a failed private execution unlink keeps its exact reference for process-loss cleanup', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const executionReference = (
    await getCheckRunStatus(fixture.registration.invocationId, {
      stateDirectory: fixture.state,
    })
  ).preparedExecution;
  expect(executionReference).not.toBeNull();
  const final = finalFor(fixture, 'settled');
  const failedCleanup = await acceptFinal(fixture, final, {
    stateDirectory: fixture.state,
    removePrivateFile: () => {
      throw new Error('inert unlink fault');
    },
  });
  expect(failedCleanup.final).toEqual(final);
  expect(failedCleanup.finalCustody?.privateFiles).toBe('unknown');
  expect(failedCleanup.preparedExecution).toEqual(executionReference);
  expect(existsSync(executionReference!.file)).toBe(true);

  const recovered = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
  });
  expect(recovered.phase).toBe('settled');
  expect(recovered.preparedExecution).toBeNull();
  expect(recovered.preparationIntent).toBeNull();
  expect(recovered.descriptor?.file).toBe(fixture.descriptor);
  expect(existsSync(fixture.descriptor)).toBe(true);
  expect(existsSync(executionReference!.file)).toBe(false);
});

test('successful preparation-intent unlink with a lost durable reference clear is recovered by discard', async () => {
  const fixture = await preparedInvocation();
  const before = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  const reference = before.preparationIntent;
  expect(reference).not.toBeNull();
  await expect(
    discardCheckRunPreparationIntent(fixture.registration.invocationId, fixture.registration.nonce, {
      stateDirectory: fixture.state,
      removePrivateFile: (path) => {
        unlinkSync(path);
        throw new Error('durable intent reference clear was interrupted');
      },
    }),
  ).rejects.toThrow(/interrupted/);
  expect(existsSync(reference!.file)).toBe(false);
  expect(
    (await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state })).preparationIntent,
  ).toEqual(reference);

  const recovered = await discardCheckRunPreparationIntent(
    fixture.registration.invocationId,
    fixture.registration.nonce,
    { stateDirectory: fixture.state },
  );
  expect(recovered.preparationIntent).toBeNull();
  expect(recovered.descriptor?.file).toBe(fixture.descriptor);
  expect(existsSync(fixture.descriptor)).toBe(true);
});

test('prepared registration rejects snapshot custody rebinding before persisting execution', async () => {
  const fixture = await preparedInvocation(false);
  await expect(
    persistCheckRunPreparedInvocation(fixture.registration, {
      stateDirectory: fixture.state,
      candidateWorkspace: fixture.candidate,
      snapshot: {
        workspace: `${fixture.workspace}-forged`,
        scratch: fixture.scratch,
        sourceSha256: fixture.registration.binding.sourceSha256,
        inputFiles: [],
      },
      returns: [],
      descriptorFile: fixture.descriptor,
      execution: { schema: 1, originalEnvironment: { SECRET_FIXTURE: 'never-in-status' } },
    }),
  ).rejects.toThrow(/cannot be rebound/);

  const retained = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(retained.phase).toBe('registered');
  expect(retained.snapshot).toEqual({
    workspace: fixture.workspace,
    scratch: fixture.scratch,
    sourceSha256: fixture.registration.binding.sourceSha256,
    inputFiles: [],
  });
  expect(retained.preparedExecution).toBeNull();
  expect(retained.preparationIntent).not.toBeNull();
  expect(existsSync(fixture.descriptor)).toBe(false);

  const preparedDescriptor = await persistCheckRunPreparedInvocation(fixture.registration, {
    stateDirectory: fixture.state,
    candidateWorkspace: fixture.candidate,
    snapshot: {
      workspace: fixture.workspace,
      scratch: fixture.scratch,
      sourceSha256: fixture.registration.binding.sourceSha256,
      inputFiles: [],
    },
    returns: [],
    descriptorFile: fixture.descriptor,
    execution: { schema: 1, originalEnvironment: { SECRET_FIXTURE: 'never-in-status' } },
  });
  expect(preparedDescriptor.invocationId).toBe(fixture.registration.invocationId);
  expect(existsSync(fixture.descriptor)).toBe(true);
});

test('successful preparation-intent unlink with a lost durable clear recovers final private-file custody', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const before = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  const intentReference = before.preparationIntent;
  expect(intentReference).not.toBeNull();
  const final = finalFor(fixture, 'settled');
  const interrupted = await acceptFinal(fixture, final, {
    stateDirectory: fixture.state,
    removePrivateFile: (path) => {
      unlinkSync(path);
      if (path === intentReference!.file) throw new Error('durable intent reference clear was interrupted');
    },
  });
  expect(interrupted.final).toEqual(final);
  expect(interrupted.preparationIntent).toEqual(intentReference);
  expect(interrupted.finalCustody?.privateFiles).toBe('unknown');
  expect(interrupted.finalCustody?.aggregate).toBe('unknown');
  expect(existsSync(intentReference!.file)).toBe(false);

  const recovered = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
  });
  expect(recovered.final).toEqual(final);
  expect(recovered.finalCustody?.privateFiles).toBe('settled');
  expect(recovered.finalCustody?.aggregate).toBe('settled');
  expect(recovered.phase).toBe('settled');
  expect(recovered.preparationIntent).toBeNull();
  expect(recovered.descriptor?.file).toBe(fixture.descriptor);
  expect(existsSync(fixture.descriptor)).toBe(true);
});

test('rejected reconciliation evidence cannot mutate snapshot custody before exact original-run recovery', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'unknown');
  await acceptFinal(fixture, original);
  const forged = finalFor(fixture, 'settled', {
    binding: { ...fixture.registration.binding, argvSha256: '8'.repeat(64) },
  });
  const rejected = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
    reconcilePhysical: async () => ({
      disposition: 'settled',
      final: forged,
      transportIdentity: 'gone-or-replaced',
    }),
  });
  expect(rejected.final).toEqual(original);
  expect(rejected.finalCustody?.observations.at(-1)?.final).toEqual(forged);
  expect(rejected.finalCustody?.observations.at(-1)?.disposition).toBe('rejected');
  expect(rejected.snapshotCustody).toBe('owned');

  const recovered = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
    reconcilePhysical: async () => ({
      disposition: 'settled',
      final: finalFor(fixture, 'settled'),
      transportIdentity: 'gone-or-replaced',
    }),
  });
  expect(recovered.final).toEqual(original);
  expect(recovered.snapshotCustody).toBe('removed');
  expect(recovered.finalCustody?.aggregate).toBe('settled');
});

test('bounded observation continuation keeps old evidence and admits later exact original-run recovery', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'unknown');
  const admitted = await acceptFinal(fixture, original);
  const originalObservations = admitted.finalCustody!.observations;
  const rejected = finalFor(fixture, 'settled', {
    binding: { ...fixture.registration.binding, argvSha256: '8'.repeat(64) },
  });
  let retainedPrefix: NonNullable<Awaited<ReturnType<typeof getCheckRunStatus>>['finalCustody']>['observations'] = [];

  for (let attempt = 0; attempt < 24; attempt += 1) {
    await reconcileCheckRunInvocation(fixture.registration.invocationId, {
      stateDirectory: fixture.state,
      reconcilePhysical: async () => ({
        disposition: 'settled',
        final: rejected,
        transportIdentity: 'gone-or-replaced',
      }),
    });
    if (attempt === 14) {
      retainedPrefix = (await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state }))
        .finalCustody!.observations;
    }
  }
  const saturated = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(retainedPrefix).toHaveLength(16);
  expect(retainedPrefix[0]).toEqual(originalObservations[0]);
  expect(saturated.finalCustody?.observations).toEqual(retainedPrefix);
  expect(saturated.finalCustody?.continuation?.count).toBeGreaterThan(0);
  expect(saturated.finalCustody?.continuation?.latest.final).toEqual(rejected);
  expect(saturated.final).toEqual(original);

  const exact = finalFor(fixture, 'settled');
  const recovered = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
    reconcilePhysical: async () => ({
      disposition: 'settled',
      final: exact,
      transportIdentity: 'gone-or-replaced',
    }),
  });
  expect(recovered.final).toEqual(original);
  expect(recovered.finalCustody?.continuation?.latest.final).toEqual(exact);
  expect(recovered.finalCustody?.aggregate).toBe('settled');
  expect(recovered.phase).toBe('settled');
  await expect(acceptFinal(fixture, exact)).rejects.toThrow(/duplicate|replay/i);
});

test('Original lifetime custody survives lost reference clear rejected evidence bounded observation saturation and interrupted final delivery without replay or false release', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'unknown');
  const intentReference = (
    await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state })
  ).preparationIntent;
  expect(intentReference).not.toBeNull();

  const staged = await stageCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(original)}\n`, {
    stateDirectory: fixture.state,
    removePrivateFile: (path) => {
      unlinkSync(path);
      if (path === intentReference!.file) throw new Error('simulated lost durable intent reference clear');
    },
  });
  expect(staged.final).toEqual(original);
  expect(staged.finalCustody?.delivery).toBe('pending');
  expect(staged.finalCustody?.privateFiles).toBe('unknown');
  expect(staged.finalCustody?.aggregate).toBe('unknown');
  expect(existsSync(intentReference!.file)).toBe(false);

  const rejected = finalFor(fixture, 'settled', {
    binding: { ...fixture.registration.binding, argvSha256: '8'.repeat(64) },
  });
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const result = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
      stateDirectory: fixture.state,
      reconcilePhysical: async () => ({
        disposition: 'settled',
        final: rejected,
        transportIdentity: 'gone-or-replaced',
      }),
    });
    expect(result.final).toEqual(original);
    expect(result.snapshotCustody).toBe('owned');
  }

  const saturated = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(saturated.preparationIntent).toBeNull();
  expect(saturated.finalCustody?.privateFiles).toBe('settled');
  expect(saturated.finalCustody?.delivery).toBe('pending');
  expect(saturated.finalCustody?.aggregate).toBe('unknown');
  expect(saturated.finalCustody?.observations).toHaveLength(16);
  expect(saturated.finalCustody?.continuation?.count).toBeGreaterThan(0);
  expect(saturated.finalCustody?.continuation?.latest.disposition).toBe('rejected');
  expect(saturated.phase).toBe('unknown');

  const recovered = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
    stateDirectory: fixture.state,
    reconcilePhysical: async () => ({
      disposition: 'settled',
      final: finalFor(fixture, 'settled'),
      transportIdentity: 'gone-or-replaced',
    }),
  });
  expect(recovered.final).toEqual(original);
  expect(recovered.finalCustody?.reconciliation).toBe('settled');
  expect(recovered.finalCustody?.privateFiles).toBe('settled');
  expect(recovered.finalCustody?.delivery).toBe('pending');
  expect(recovered.finalCustody?.aggregate).toBe('pending');
  expect(recovered.snapshotCustody).toBe('removed');
  expect(recovered.phase).toBe('unknown');

  const interrupted = await markCheckRunFinalSettlementDelivery(
    fixture.registration.invocationId,
    recovered.finalCustody!.deliverySha256,
    'unknown',
    { stateDirectory: fixture.state },
  );
  expect(interrupted.final).toEqual(original);
  expect(interrupted.finalCustody?.delivery).toBe('unknown');
  expect(interrupted.finalCustody?.aggregate).toBe('unknown');
  expect(interrupted.phase).toBe('unknown');
  const observations = interrupted.finalCustody?.observations;
  const continuation = interrupted.finalCustody?.continuation;
  await expect(acceptFinal(fixture, finalFor(fixture, 'settled'))).rejects.toThrow(/duplicate|replay/i);
  const afterReplay = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(afterReplay.final).toEqual(original);
  expect(afterReplay.finalCustody?.delivery).toBe('unknown');
  expect(afterReplay.finalCustody?.aggregate).toBe('unknown');
  expect(afterReplay.finalCustody?.observations).toEqual(observations);
  expect(afterReplay.finalCustody?.continuation).toEqual(continuation);
});

test('pending or unknown FD 3 delivery stays unreleasable after cleanup through all reconciliation entrypoints', async () => {
  for (const delivery of ['pending', 'unknown'] as const) {
    for (const entrypoint of ['invocation-api', 'producer-api', 'descriptor-cli'] as const) {
      const fixture = await preparedInvocation();
      await queueAndStart(fixture);
      const original = finalFor(fixture, 'settled');
      const staged = await stageCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(original)}\n`, {
        stateDirectory: fixture.state,
      });
      expect(staged.finalCustody?.delivery).toBe('pending');
      if (delivery === 'unknown') {
        await markCheckRunFinalSettlementDelivery(
          fixture.registration.invocationId,
          staged.finalCustody!.deliverySha256,
          'unknown',
          { stateDirectory: fixture.state },
        );
      }

      let reconciled: Awaited<ReturnType<typeof getCheckRunStatus>>;
      if (entrypoint === 'invocation-api') {
        reconciled = await reconcileCheckRunInvocation(fixture.registration.invocationId, {
          stateDirectory: fixture.state,
        });
      } else if (entrypoint === 'producer-api') {
        reconciled = await reconcileRegisteredCheckRun(fixture.registration.invocationId, undefined, {
          stateDirectory: fixture.state,
        });
      } else {
        const child = spawnSync(
          process.execPath,
          [settlementCli, 'reconcile', '--descriptor', fixture.descriptor, '--state-dir', fixture.state],
          { encoding: 'utf8', timeout: 10_000 },
        );
        expect(child.status).toBe(0);
        reconciled = JSON.parse(child.stdout) as Awaited<ReturnType<typeof getCheckRunStatus>>;
      }

      expect(reconciled.final).toEqual(original);
      expect(reconciled.final?.cleanup.disposition).toBe('settled');
      expect(reconciled.finalCustody?.privateFiles).toBe('settled');
      expect(reconciled.finalCustody?.reconciliation).toBe('settled');
      expect(reconciled.finalCustody?.delivery).toBe(delivery);
      expect(reconciled.finalCustody?.aggregate).toBe(delivery === 'pending' ? 'pending' : 'unknown');
      expect(reconciled.phase).toBe('unknown');
    }
  }
});

test('aggregate custody settles only after successful FD 3 delivery and verified private cleanup', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'settled');
  const staged = await stageCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(original)}\n`, {
    stateDirectory: fixture.state,
  });
  expect(staged.finalCustody?.delivery).toBe('pending');
  expect(staged.finalCustody?.privateFiles).toBe('settled');
  expect(staged.finalCustody?.aggregate).toBe('pending');
  expect(staged.phase).toBe('unknown');

  const delivered = await markCheckRunFinalSettlementDelivery(
    fixture.registration.invocationId,
    staged.finalCustody!.deliverySha256,
    'delivered',
    { stateDirectory: fixture.state },
  );
  expect(delivered.final).toEqual(original);
  expect(delivered.finalCustody?.delivery).toBe('delivered');
  expect(delivered.finalCustody?.aggregate).toBe('settled');
  expect(delivered.phase).toBe('settled');
});

test('cancellation racing a staged final cannot make pending FD 3 custody releasable', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'settled');
  const raw = `${encodeCheckRunFinalSettlement(original)}\n`;
  const concurrent = await Promise.allSettled([
    cancelCheckRunInvocation(fixture.registration.invocationId, fixture.registration.nonce, 15, {
      stateDirectory: fixture.state,
    }),
    stageCheckRunFinalSettlement(raw, { stateDirectory: fixture.state }),
  ]);
  expect(concurrent.every((result) => result.status === 'fulfilled')).toBe(true);
  const status = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(status.final).toEqual(original);
  expect(status.finalCustody?.delivery).toBe('pending');
  expect(status.finalCustody?.aggregate).toBe('pending');
  expect(status.phase).toBe('unknown');
  await expect(acceptFinal(fixture, finalFor(fixture, 'unknown'))).rejects.toThrow(/duplicate|replay/i);
});

test('immutable final replay rejection preserves the original unknown FD 3 custody decision', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'settled');
  const staged = await stageCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(original)}\n`, {
    stateDirectory: fixture.state,
  });
  await markCheckRunFinalSettlementDelivery(
    fixture.registration.invocationId,
    staged.finalCustody!.deliverySha256,
    'unknown',
    { stateDirectory: fixture.state },
  );
  const before = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  await expect(acceptFinal(fixture, finalFor(fixture, 'unknown'))).rejects.toThrow(/duplicate|replay/i);
  const after = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(after.final).toEqual(original);
  expect(after.finalCustody?.delivery).toBe('unknown');
  expect(after.finalCustody?.aggregate).toBe('unknown');
  expect(after.finalCustody?.observations).toEqual(before.finalCustody?.observations);
  expect(after.phase).toBe('unknown');
});

test('FD 3 delivery failure is recorded after pinning and cannot admit a contradictory final', async () => {
  const fixture = await preparedInvocation();
  await queueAndStart(fixture);
  const original = finalFor(fixture, 'unknown');
  const staged = await stageCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(original)}\n`, {
    stateDirectory: fixture.state,
  });
  expect(staged.final).toEqual(original);
  expect(staged.finalCustody?.delivery).toBe('pending');
  const deliveryUnknown = await markCheckRunFinalSettlementDelivery(
    fixture.registration.invocationId,
    staged.finalCustody!.deliverySha256,
    'unknown',
    { stateDirectory: fixture.state },
  );
  expect(deliveryUnknown.finalCustody?.delivery).toBe('unknown');
  await expect(
    stageCheckRunFinalSettlement(`${encodeCheckRunFinalSettlement(finalFor(fixture, 'settled'))}\n`, {
      stateDirectory: fixture.state,
    }),
  ).rejects.toThrow(/duplicate|replay/i);
  expect((await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state })).final).toEqual(
    original,
  );
});

test('queued cancellation wins before allocation and prevents a late spawn or second claim', async () => {
  const fixture = await preparedInvocation();
  const beforeClaim = await cancelCheckRunInvocation(
    fixture.registration.invocationId,
    fixture.registration.nonce,
    15,
    { stateDirectory: fixture.state },
  );
  expect(beforeClaim.phase).toBe('cancel-requested');
  await expect(claimCheckRunPreparedInvocation(fixture.descriptor, { stateDirectory: fixture.state })).rejects.toThrow(
    /cannot be claimed|cancel/i,
  );

  const queued = await preparedInvocation();
  await claimCheckRunPreparedInvocation(queued.descriptor, { stateDirectory: queued.state });
  await markCheckRunQueued(queued.registration.invocationId, queued.registration.nonce, {
    stateDirectory: queued.state,
    candidateWorkspace: queued.candidate,
    returns: [],
    snapshot: {
      workspace: queued.workspace,
      scratch: queued.scratch,
      sourceSha256: queued.registration.binding.sourceSha256,
      inputFiles: [],
    },
  });
  await cancelCheckRunInvocation(queued.registration.invocationId, queued.registration.nonce, 2, {
    stateDirectory: queued.state,
  });
  await expect(
    beginCheckRunAllocation(queued.registration.invocationId, queued.registration.nonce, {
      stateDirectory: queued.state,
    }),
  ).rejects.toThrow(/cancel/i);
  let spawns = 0;
  await expect(
    withCheckRunSpawnPermit(
      queued.registration.invocationId,
      queued.registration.nonce,
      'a',
      'never-allocated-run',
      () => {
        spawns += 1;
      },
      { stateDirectory: queued.state },
    ),
  ).rejects.toThrow(/cancel|physical/i);
  expect(spawns).toBe(0);
  expect(
    (await getCheckRunStatus(queued.registration.invocationId, { stateDirectory: queued.state })).physical,
  ).toBeNull();
});

test('transport identity uncertainty, absence, malformed identity, and PID reuse stay distinct', async () => {
  const identity = { pid: 4242, bootId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', start: '987654' };
  const noSignals: string[] = [];
  const unreadable = await reapRetainedTransportChild(identity, {
    platform: 'linux',
    readBootId: () => {
      throw new Error('inert boot read permission failure');
    },
    readProcStat: () => procStat(identity.pid, identity.start),
    sendSignal: (_pid, signal) => noSignals.push(signal),
  });
  expect(unreadable).toBe('unknown');
  expect(noSignals).toEqual([]);

  const absent = await reapRetainedTransportChild(identity, {
    platform: 'linux',
    readBootId: () => {
      throw new Error('boot ID unavailable');
    },
    readProcStat: () => {
      throw Object.assign(new Error('no such process'), { code: 'ENOENT' });
    },
    sendSignal: (_pid, signal) => noSignals.push(signal),
  });
  expect(absent).toBe('gone-or-replaced');
  expect(noSignals).toEqual([]);

  const malformed = await reapRetainedTransportChild(identity, {
    platform: 'linux',
    readBootId: () => identity.bootId,
    readProcStat: () => 'this is not a proc stat record',
    sendSignal: (_pid, signal) => noSignals.push(signal),
  });
  expect(malformed).toBe('unknown');

  const reused = await reapRetainedTransportChild(identity, {
    platform: 'linux',
    readBootId: () => identity.bootId,
    readProcStat: () => procStat(identity.pid, '111111'),
    sendSignal: (_pid, signal) => noSignals.push(signal),
  });
  expect(reused).toBe('gone-or-replaced');
  expect(noSignals).toEqual([]);

  let procReads = 0;
  const signals: string[] = [];
  const live = await reapRetainedTransportChild(identity, {
    platform: 'linux',
    readBootId: () => identity.bootId,
    readProcStat: () => {
      procReads += 1;
      return procStat(identity.pid, identity.start);
    },
    sendSignal: (_pid, signal) => signals.push(signal),
    now: () => 0,
    sleep: async () => undefined,
    termTimeoutMs: 0,
    killTimeoutMs: 0,
  });
  expect(live).toBe('live-same');
  expect(signals).toEqual(['SIGTERM', 'SIGKILL']);
  expect(procReads).toBe(4);

  let unsupportedReads = 0;
  const unsupported = await reapRetainedTransportChild(identity, {
    platform: 'darwin',
    readBootId: () => {
      unsupportedReads += 1;
      return identity.bootId;
    },
    sendSignal: (_pid, signal) => noSignals.push(signal),
  });
  expect(unsupported).toBe('unknown');
  expect(unsupportedReads).toBe(0);
  expect(noSignals).toEqual([]);
});

test('separate-process reconciliation removes only an unregistered original snapshot intent', async () => {
  const root = fixtureRoot();
  const candidate = privateDirectory(root, 'candidate');
  const state = privateDirectory(root, 'state');
  const descriptorDirectory = privateDirectory(root, 'descriptor');
  const snapshots = privateDirectory(root, 'snapshots');
  const invocationId = randomUUID();
  const descriptor = join(descriptorDirectory, `${invocationId}.json`);
  const scratch = join(snapshots, `check-run-${invocationId}`);
  const decoyScratch = join(snapshots, `check-run-${randomUUID()}`);
  const workspace = join(scratch, 'workspace');
  mkdirSync(scratch, { mode: 0o700 });
  mkdirSync(decoyScratch, { mode: 0o700 });
  const intent = {
    schema: 1 as const,
    type: 'check-run-preparation-intent' as const,
    invocationId,
    descriptor,
    candidateWorkspace: candidate,
    snapshot: { workspace, scratch, sourceSha256: null, inputFiles: [] },
  };
  writeCheckRunPreparationIntent(checkRunPreparationIntentFile(descriptor), intent);
  const child = spawnSync(
    process.execPath,
    [settlementCli, 'reconcile', '--descriptor', descriptor, '--state-dir', state],
    { encoding: 'utf8', timeout: 10_000 },
  );
  expect(child.status).toBe(0);
  expect(JSON.parse(child.stdout)).toMatchObject({
    invocationId,
    snapshotCustody: 'removed',
    preparationIntent: 'removed',
  });
  expect(existsSync(scratch)).toBe(false);
  expect(existsSync(decoyScratch)).toBe(true);
  expect(existsSync(checkRunPreparationIntentFile(descriptor))).toBe(false);
});

test('an interrupted copy can be released by ID after losing its caller and descriptor directory', async () => {
  const root = fixtureRoot();
  const { candidate: repository, sourceRevision } = gitCandidate(root);
  const candidate = join(root, 'borrowed');
  git(repository, ['worktree', 'add', '--detach', candidate, sourceRevision]);
  const state = privateDirectory(root, 'state');
  const temporary = privateDirectory(root, 'descriptor');
  const invocationId = randomUUID();
  const scratch = resolve(import.meta.dir, '..', '.temp', `check-run-${invocationId}`);
  const journal = checkRunPreparationJournalFile(invocationId);
  const workspace = join(scratch, 'workspace');
  const intent = {
    schema: 1 as const,
    type: 'check-run-preparation-intent' as const,
    invocationId,
    descriptor: join(temporary, 'prepare.json'),
    candidateWorkspace: candidate,
    snapshot: { workspace, scratch, sourceSha256: null, inputFiles: [] },
  };
  fixtures.push(scratch, journal);
  await withCheckRunPreparationFence(invocationId, () => {
    writeCheckRunPreparationIntent(checkRunPreparationIntentFile(intent.descriptor), intent);
    writePreparationJournal(intent, state, sourceRevision);
    mkdirSync(scratch, { mode: 0o700 });
    git(candidate, ['worktree', 'add', '--detach', workspace, sourceRevision]);
    writeFileSync(join(workspace, 'source.txt'), 'partially copied input');
  });
  rmSync(temporary, { recursive: true });
  git(repository, ['worktree', 'remove', candidate]);
  const recover = (directory: string) =>
    spawnSync(process.execPath, [settlementCli, 'reconcile', '--preparing', invocationId, '--state-dir', directory], {
      encoding: 'utf8',
      timeout: 10_000,
    });
  expect(recover(privateDirectory(root, 'other-state')).status).not.toBe(0);
  expect(existsSync(workspace)).toBe(true);
  const result = recover(state);
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ invocationId, snapshotCustody: 'removed' });
  expect(existsSync(scratch)).toBe(false);
  expect(existsSync(journal)).toBe(false);
  expect(git(repository, ['worktree', 'list', '--porcelain'])).not.toContain(workspace);
});

test('a separate process reads the exposed descriptor record without replacing its allocation', async () => {
  const fixture = await preparedInvocation();
  const child = spawnSync(
    process.execPath,
    [settlementCli, 'status', fixture.registration.invocationId, '--state-dir', fixture.state],
    { encoding: 'utf8', timeout: 10_000 },
  );
  expect(child.status).toBe(0);
  const observed = JSON.parse(child.stdout) as Awaited<ReturnType<typeof getCheckRunStatus>>;
  expect(observed.phase).toBe('prepared');
  expect(observed.descriptor?.file).toBe(fixture.descriptor);
  expect(observed.final).toBeNull();
  expect(child.stdout).not.toContain('never-in-status');
  expect(existsSync(fixture.descriptor)).toBe(true);
  expect(statSync(fixture.state).mode & 0o077).toBe(0);
  await claimCheckRunPreparedInvocation(fixture.descriptor, { stateDirectory: fixture.state });
  await expect(claimCheckRunPreparedInvocation(fixture.descriptor, { stateDirectory: fixture.state })).rejects.toThrow(
    /cannot be claimed/i,
  );
  const stillOriginal = await getCheckRunStatus(fixture.registration.invocationId, { stateDirectory: fixture.state });
  expect(stillOriginal.physical).toBeNull();
  expect(stillOriginal.descriptor?.file).toBe(fixture.descriptor);
});

test('reconciliation requires the exact exposed descriptor bytes recorded before exposure', async () => {
  const fixture = await preparedInvocation();
  const original = readFileSync(fixture.descriptor);
  writeFileSync(fixture.descriptor, `${original.toString('utf8').trim()} \n`, { mode: 0o600 });
  await expect(
    reconcileCheckRunPreparationIntent(fixture.descriptor, undefined, { stateDirectory: fixture.state }),
  ).rejects.toThrow(/differs from the retained invocation/i);
});

function precommandCleanup(): RemoteCheckSettlement {
  return {
    schema: 1,
    host: 'a',
    run: 'original-run-1',
    native: null,
    preparedInputs: null,
    returns: { schema: 1, status: 'empty', entries: [], missing: [], failures: [] },
    cleanup: {
      schema: 1,
      host: 'a',
      run: 'original-run-1',
      status: 'verified',
      supervisorStopped: true,
      commandGroupTerminal: true,
      containersRemoved: true,
      runDirectoryRemoved: true,
      failures: [],
    },
    transportChildReaped: true,
  };
}

test('maintenance releases an observed pre-command cancellation only after exact source publication', async () => {
  const root = mkdtempSync(join(tmpdir(), 'check-run-cancelled-'));
  fixtures.push(root);
  const { candidate, sourceRevision } = gitCandidate(root);
  const stateDirectory = privateDirectory(root, 'state');
  const options = { stateDirectory, readIoPressure: () => 0 };
  const frozen = await prepareCandidateSnapshot(candidate, sourceRevision);
  const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };
  const registered = await registerCheckRunInvocation(
    { ...binding(), sourceRevision, indexTree: frozen.indexTree, sourceSha256: frozen.sourceHash },
    { ...options, candidateWorkspace: candidate, snapshot, returns: [] },
  );
  const { invocationId, nonce } = registered;
  const physical = { host: 'a', run: 'original-run-1' };
  const failure = 'cancelled while waiting for the allocated command slot';
  await markCheckRunQueued(invocationId, nonce, options);
  await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
  await cancelCheckRunInvocation(invocationId, nonce, 15, options);
  const original = await setCheckRunUnknown(invocationId, nonce, failure, { ...options, preCommandPhysical: physical });
  const maintain = () => maintainCheckRunSnapshots({ ...options, apply: true });
  expect((await maintain()).items[0]).toMatchObject({ disposition: 'retained' });
  const observed = reconcileCheckRunPhysicalCleanup(physical, original, precommandCleanup(), 'unknown');
  if (observed.disposition !== 'physical-cleanup') throw new Error('expected the bound cleanup of the fixture');
  const settled = await acceptCheckRunPhysicalCleanup(invocationId, observed.observation, options);
  const legacy = { ...settled };
  delete legacy.cancelledBeforeCommand;
  expect(checkRunSnapshotReleaseKind(legacy)).toBeNull();
  expect(await cancelCheckRunInvocation(invocationId, nonce, 2, options)).toEqual(settled);
  expect((await maintain()).items[0]).toMatchObject({
    disposition: 'retained',
    releaseKind: 'cancelled-before-command',
  });
  git(candidate, ['update-ref', 'refs/remotes/origin/dev', sourceRevision]);
  writeFileSync(join(snapshot.workspace, 'source.txt'), 'unpublished work\n');
  expect((await maintain()).items[0]).toMatchObject({ disposition: 'retained' });
  git(snapshot.workspace, ['restore', 'source.txt']);
  expect((await maintain()).items[0]).toMatchObject({
    disposition: 'removed',
    releaseKind: 'cancelled-before-command',
  });
  expect(existsSync(snapshot.workspace)).toBe(false);
  expect(await getCheckRunStatus(invocationId, options)).toMatchObject({
    phase: 'unknown',
    snapshotCustody: 'removed',
    cancellation: { requested: true, signal: 15 },
    failure,
    native: null,
    final: null,
    physicalCleanup: observed.observation,
  });
});

test('maintenance releases cancelled checks only after exact published replay and frozen overlay proof', async () => {
  const root = fixtureRoot();
  const { candidate, sourceRevision: base } = gitCandidate(root);
  const stateDirectory = privateDirectory(root, 'state');
  const options = { stateDirectory, readIoPressure: () => 0 };
  writeFileSync(join(candidate, 'source.txt'), 'first original change\n');
  writeFileSync(join(candidate, 'remove.txt'), 'removed by the staged source\n');
  git(candidate, ['add', '--', 'source.txt', 'remove.txt']);
  git(candidate, ['commit', '-m', 'first original change']);
  const firstOriginal = git(candidate, ['rev-parse', 'HEAD']);
  writeFileSync(join(candidate, 'mode.txt'), 'second original change\n');
  git(candidate, ['add', '--', 'mode.txt']);
  git(candidate, ['commit', '-m', 'second original change']);
  const sourceRevision = git(candidate, ['rev-parse', 'HEAD']);
  const literalPath = 'staged [source].txt';
  writeFileSync(join(candidate, literalPath), 'retained staged path\n');
  git(candidate, ['add', '--', literalPath]);
  git(candidate, ['rm', '--', 'remove.txt']);
  chmodSync(join(candidate, 'mode.txt'), 0o755);
  git(candidate, ['add', '--', 'mode.txt']);
  const workingSource = 'retained working bytes\n';
  writeFileSync(join(candidate, 'source.txt'), workingSource);
  const frozen = await prepareCandidateSnapshot(candidate, sourceRevision);
  const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };

  const published = join(root, 'published');
  git(candidate, ['worktree', 'add', '-b', 'published', published, base]);
  writeFileSync(join(published, 'unrelated.txt'), 'independent dev change\n');
  git(published, ['add', '--', 'unrelated.txt']);
  git(published, ['commit', '-m', 'independent dev change']);
  git(published, ['cherry-pick', firstOriginal, sourceRevision]);
  const replay = git(published, ['rev-parse', 'HEAD']);
  expect(replay).not.toBe(sourceRevision);
  git(published, ['update-ref', 'refs/remotes/origin/dev', replay]);

  const registered = await registerCheckRunInvocation(
    { ...binding(), sourceRevision, indexTree: frozen.indexTree, sourceSha256: frozen.sourceHash },
    { ...options, candidateWorkspace: candidate, snapshot, returns: [] },
  );
  const { invocationId, nonce } = registered;
  const physical = { host: 'a', run: 'original-run-1' };
  const failure = 'original cancellation before command launch';
  const maintain = (publishedReplayBase = replay, apply = true) =>
    maintainCheckRunSnapshots({ ...options, apply, limit: 1, publishedReplayBase });
  await markCheckRunQueued(invocationId, nonce, options);
  await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
  await cancelCheckRunInvocation(invocationId, nonce, 15, options);
  const original = await setCheckRunUnknown(invocationId, nonce, failure, { ...options, preCommandPhysical: physical });
  expect((await maintain()).items[0]).toMatchObject({ disposition: 'retained' });
  const observed = reconcileCheckRunPhysicalCleanup(physical, original, precommandCleanup(), 'unknown');
  if (observed.disposition !== 'physical-cleanup') throw new Error('expected the bound cleanup of the fixture');
  await acceptCheckRunPhysicalCleanup(invocationId, observed.observation, options);

  await expect(maintainCheckRunSnapshots({ ...options, limit: 2, publishedReplayBase: replay })).rejects.toThrow(
    'requires --limit 1',
  );
  writeFileSync(join(published, literalPath), 'retained staged path\n');
  git(published, ['add', '--', literalPath]);
  git(published, ['rm', '--', 'remove.txt']);
  git(published, ['commit', '-m', 'publish the staged paths except the mode']);
  const incomplete = git(published, ['rev-parse', 'HEAD']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', incomplete]);
  expect((await maintain()).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: staged source paths differ from the published dev tree',
  });

  chmodSync(join(published, 'mode.txt'), 0o755);
  git(published, ['add', '--', 'mode.txt']);
  git(published, ['commit', '-m', 'publish the staged mode']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', git(published, ['rev-parse', 'HEAD'])]);
  expect((await maintain()).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: working source paths differ from the published dev tree',
  });

  writeFileSync(join(published, 'source.txt'), workingSource);
  git(published, ['add', '--', 'source.txt']);
  git(published, ['commit', '-m', 'publish the exact working bytes']);
  const live = git(published, ['rev-parse', 'HEAD']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', live]);
  expect((await maintain(live, false)).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: published replay does not match the exact frozen commit sequence',
  });
  writeFileSync(join(snapshot.workspace, 'source.txt'), 'changed after the original capture\n');
  expect((await maintain(replay, false)).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: frozen source identity or published dev changed during replay proof',
  });
  writeFileSync(join(snapshot.workspace, 'source.txt'), workingSource);
  expect((await maintain(replay, false)).items[0]).toMatchObject({ disposition: 'ready' });
  expect(existsSync(snapshot.workspace)).toBe(true);
  expect((await maintain()).items[0]).toMatchObject({
    disposition: 'removed',
    releaseKind: 'cancelled-before-command',
  });
  expect(existsSync(snapshot.scratch)).toBe(false);
  expect(await getCheckRunStatus(invocationId, options)).toMatchObject({
    phase: 'unknown',
    snapshotCustody: 'removed',
    cancellation: { requested: true, signal: 15 },
    failure,
    native: null,
    final: null,
    physicalCleanup: observed.observation,
  });
});

test('maintenance verifies an exact nonempty overlay on an already published base', async () => {
  const root = fixtureRoot();
  const { candidate, sourceRevision } = gitCandidate(root);
  const physical = { host: 'a', run: 'original-run-1' };
  const sourcePath = join(candidate, 'source.txt');
  const publish = (revision: string) => git(candidate, ['update-ref', 'refs/remotes/origin/dev', revision]);
  publish(sourceRevision);

  async function cancelSnapshot(directory: string) {
    const options = { stateDirectory: privateDirectory(root, directory), readIoPressure: () => 0 };
    const frozen = await prepareCandidateSnapshot(candidate, sourceRevision);
    const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };
    const { invocationId, nonce } = await registerCheckRunInvocation(
      { ...binding(), sourceRevision, indexTree: frozen.indexTree, sourceSha256: frozen.sourceHash },
      { ...options, candidateWorkspace: candidate, snapshot, returns: [] },
    );
    await markCheckRunQueued(invocationId, nonce, options);
    await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
    await cancelCheckRunInvocation(invocationId, nonce, 2, options);
    const original = await setCheckRunUnknown(invocationId, nonce, '', { ...options, preCommandPhysical: physical });
    const observed = reconcileCheckRunPhysicalCleanup(physical, original, precommandCleanup(), 'unknown');
    if (observed.disposition !== 'physical-cleanup') throw new Error('expected bound cleanup');
    await acceptCheckRunPhysicalCleanup(invocationId, observed.observation, options);
    return (publishedReplayBase: string) => maintainCheckRunSnapshots({ ...options, limit: 1, publishedReplayBase });
  }

  const clean = await cancelSnapshot('clean');
  expect((await clean(sourceRevision)).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: frozen source path count is outside the published replay bound',
  });

  writeFileSync(sourcePath, 'exact overlay\n');
  chmodSync(sourcePath, 0o755);
  const overlay = await cancelSnapshot('overlay');
  expect((await overlay(sourceRevision)).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: working source paths differ from the published dev tree',
  });
  chmodSync(sourcePath, 0o644);
  git(candidate, ['commit', '-am', 'publish the exact text without its mode']);
  publish(git(candidate, ['rev-parse', 'HEAD']));
  expect((await overlay(sourceRevision)).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: working source paths differ from the published dev tree',
  });

  chmodSync(sourcePath, 0o755);
  git(candidate, ['commit', '-am', 'publish the exact mode']);
  const live = git(candidate, ['rev-parse', 'HEAD']);
  publish(live);
  expect((await overlay(live)).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: published replay does not match the exact frozen commit sequence',
  });
  expect((await overlay(sourceRevision)).items[0]).toMatchObject({
    disposition: 'ready',
    releaseKind: 'cancelled-before-command',
  });
});

test.each(['verified cancellation', 'legacy slot take'] as const)(
  'read-only historical proof binds all reviewed equivalents after %s',
  testReviewedEquivalentProof,
);

async function testReviewedEquivalentProof(step: 'verified cancellation' | 'legacy slot take') {
  const legacy = step === 'legacy slot take';
  const root = fixtureRoot();
  const { candidate, sourceRevision: base } = gitCandidate(root);
  const options = { stateDirectory: privateDirectory(root, 'state') };
  writeFileSync(join(candidate, 'source.txt'), 'literal stored text\n');
  writeFileSync(join(candidate, 'legacy-panel.txt'), 'legacy panel\n');
  git(candidate, ['add', '--all']);
  git(candidate, ['commit', '-m', 'original authored stage']);
  const sourceRevision = git(candidate, ['rev-parse', 'HEAD']);
  const frozen = await prepareCandidateSnapshot(candidate, sourceRevision);
  const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };

  const published = join(root, 'published');
  git(candidate, ['worktree', 'add', '-b', 'published', published, base]);
  writeFileSync(join(published, 'selector.txt'), 'validated selector\n');
  writeFileSync(join(published, 'current-panel.txt'), 'resolved panel\n');
  git(published, ['add', '--all']);
  git(published, ['commit', '-m', 'land replacement owner paths']);
  const replacement = git(published, ['rev-parse', 'HEAD']);
  writeFileSync(join(published, 'selector.txt'), 'validated selector and digest\n');
  git(published, ['commit', '-am', 'qualify and amend the replacement']);
  const covering = git(published, ['rev-parse', 'HEAD']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', covering]);

  const registration = await registerCheckRunInvocation(
    { ...binding(), sourceRevision, indexTree: frozen.indexTree, sourceSha256: frozen.sourceHash },
    { ...options, candidateWorkspace: candidate, snapshot, returns: [] },
  );
  const { invocationId, nonce } = registration;
  const physical = { host: 'a', run: 'original-run-1' };
  await markCheckRunQueued(invocationId, nonce, options);
  await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
  if (!legacy) await cancelCheckRunInvocation(invocationId, nonce, 2, options);
  const diagnostic = JSON.stringify({
    kind: 'progress-timeout',
    invocation: null,
    physicalRun: null,
    run: physical.run,
    connection: physical.host,
    pid: 42,
    exitCode: 255,
    signal: null,
    timeoutMs: 120_000,
    stderrBytes: 0,
    stderrTruncated: false,
    stderrTail: '',
  });
  const failure = legacy ? `remote-check: connection to a failed during slot take before a result; ${diagnostic}` : '';
  const original = await setCheckRunUnknown(invocationId, nonce, failure, {
    ...options,
    ...(!legacy && { preCommandPhysical: physical }),
  });
  const invocationFile = join(options.stateDirectory, `${invocationId}.json`);
  if (legacy) writeFileSync(invocationFile, JSON.stringify({ ...original, snapshotCustody: null }));
  const observation = reconcileCheckRunPhysicalCleanup(physical, original, precommandCleanup(), 'unknown');
  if (observation.disposition !== 'physical-cleanup') throw new Error('expected bound cleanup');
  const coverage = {
    kind: 'reviewed-equivalent',
    commit: covering,
    evidence: 'The published selector and panel retain the exact selected range.',
    paths: [
      {
        original: 'source.txt',
        replacements: [{ commit: replacement, path: 'selector.txt' }],
        rationale: 'Exact range.',
      },
      {
        original: 'legacy-panel.txt',
        replacements: [{ commit: replacement, path: 'current-panel.txt' }],
        rationale: 'Same controls.',
      },
    ],
  } as const;
  const originalTranscript = `check-run: physical terminality or cleanup is unknown; retaining frozen workspace=${frozen.workspace} source-sha256=${frozen.sourceHash}\n${failure}\n`;
  const verify = (paths = coverage.paths.slice(), transcript = originalTranscript) =>
    verifyRegisteredHistoricalCheckRunSnapshot(
      {
        schema: 1,
        invocationId,
        nonce,
        physical,
        bindingSha256: checkRunBindingHash(registration.binding),
        sourceSha256: frozen.sourceHash,
        executor: {
          threadId: randomUUID(),
          turnId: randomUUID(),
          itemId: `exec-${randomUUID()}`,
          exitCode: 75,
        },
        sourceCoverage: { ...coverage, paths: paths.map((row) => ({ ...row, replacements: [...row.replacements] })) },
        ...(legacy && { uploadTranscriptSha256: digest(transcript) }),
      },
      { ...options, ...(legacy && { uploadTranscript: Buffer.from(transcript) }) },
    );

  if (legacy) await expect(verify()).rejects.toThrow('verified cleanup');
  const settled = await acceptCheckRunPhysicalCleanup(invocationId, observation.observation, options);
  if (legacy) {
    const commandStarted = `remote-check: running on a\n${originalTranscript}`;
    await expect(verify(coverage.paths.slice(), commandStarted)).rejects.toThrow(
      'original pre-command transport transcript',
    );
    const identifiedFailure = failure.replace('"invocation":null', `"invocation":"${invocationId}"`);
    writeFileSync(invocationFile, JSON.stringify({ ...settled, failure: identifiedFailure }));
    await expect(
      verify(coverage.paths.slice(), originalTranscript.replace(failure, identifiedFailure)),
    ).rejects.toThrow('original pre-command transport transcript');
    writeFileSync(invocationFile, JSON.stringify(settled));
    const callerFile = join(frozen.scratch, 'caller-return-state.json');
    const caller = readFileSync(callerFile);
    writeFileSync(callerFile, '{}');
    await expect(verify()).rejects.toThrow('original artifact-free caller state differs');
    writeFileSync(callerFile, caller);
  }
  await expect(verify(coverage.paths.slice(1))).rejects.toThrow('clean authored stage and every path');
  await expect(verify()).resolves.toBeUndefined();
  chmodSync(join(published, 'selector.txt'), 0o755);
  git(published, ['commit', '-am', 'change a covered path mode after review']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', git(published, ['rev-parse', 'HEAD'])]);
  await expect(verify()).rejects.toThrow('replacement paths differ from the pinned published tree');
  expect(await getCheckRunStatus(invocationId, options)).toEqual(settled);
  expect(existsSync(snapshot.workspace)).toBe(true);
}

test('maintenance verifies clean replay with exact Web locale transitions', async () => {
  const root = fixtureRoot();
  const { candidate } = gitCandidate(root);
  const options = { stateDirectory: privateDirectory(root, 'state'), readIoPressure: () => 0 };
  const localePath = 'apps/web/messages/en.json';
  const writeCatalogue = (workspace: string, messages: Record<string, string>) =>
    writeFileSync(join(workspace, localePath), `${JSON.stringify(messages)}\n`);
  mkdirSync(join(candidate, 'apps/web/messages'), { recursive: true });
  writeCatalogue(candidate, { changed: 'old', removed: 'retired', independent: 'old context' });
  for (let index = 0; index < 129; index++) writeFileSync(join(candidate, `stable-${index}.txt`), 'unchanged\n');
  git(candidate, ['add', '--all']);
  git(candidate, ['commit', '-m', 'register the catalogue and clean fixture files']);
  const base = git(candidate, ['rev-parse', 'HEAD']);
  writeCatalogue(candidate, { changed: 'new', added: 'added', independent: 'old context' });
  writeFileSync(join(candidate, 'source.txt'), 'authored non-locale bytes\n');
  git(candidate, ['commit', '-am', 'author the exact source and locale changes']);
  const sourceRevision = git(candidate, ['rev-parse', 'HEAD']);
  const frozen = await prepareCandidateSnapshot(candidate, sourceRevision);
  git(frozen.workspace, ['read-tree', '--empty']);
  git(frozen.workspace, ['read-tree', frozen.indexTree]);
  expect(git(frozen.workspace, ['diff-files', '--name-only']).split('\n').length).toBeGreaterThan(128);

  const published = join(root, 'published');
  git(candidate, ['worktree', 'add', '-b', 'published', published, base]);
  writeCatalogue(published, { changed: 'old', removed: 'retired', independent: 'published context' });
  git(published, ['commit', '-am', 'publish the unrelated locale key']);
  writeCatalogue(published, { changed: 'wrong', added: 'added', independent: 'published context' });
  writeFileSync(join(published, 'source.txt'), 'authored non-locale bytes\n');
  git(published, ['commit', '-am', 'attempt the replay with a wrong translation']);
  const wrong = git(published, ['rev-parse', 'HEAD']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', wrong]);

  const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };
  const { invocationId, nonce } = await registerCheckRunInvocation(
    { ...binding(), sourceRevision, indexTree: frozen.indexTree, sourceSha256: frozen.sourceHash },
    { ...options, candidateWorkspace: candidate, snapshot, returns: [] },
  );
  const physical = { host: 'a', run: 'original-run-1' };
  await markCheckRunQueued(invocationId, nonce, options);
  await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
  await cancelCheckRunInvocation(invocationId, nonce, 15, options);
  const original = await setCheckRunUnknown(invocationId, nonce, 'original cancellation', {
    ...options,
    preCommandPhysical: physical,
  });
  const observed = reconcileCheckRunPhysicalCleanup(physical, original, precommandCleanup(), 'unknown');
  if (observed.disposition !== 'physical-cleanup') throw new Error('expected the bound cleanup of the fixture');
  await acceptCheckRunPhysicalCleanup(invocationId, observed.observation, options);

  const report = (publishedReplayBase: string) =>
    maintainCheckRunSnapshots({ ...options, limit: 1, publishedReplayBase });
  expect((await report(wrong)).items[0]).toMatchObject({
    disposition: 'retained',
    reason: 'check-run: published replay does not match the exact frozen commit sequence',
  });
  writeCatalogue(published, { changed: 'new', added: 'added', independent: 'published context' });
  git(published, ['commit', '--amend', '-am', 'replay the exact locale transition']);
  const replay = git(published, ['rev-parse', 'HEAD']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', replay]);
  expect((await report(replay)).items[0]).toMatchObject({
    disposition: 'ready',
    releaseKind: 'cancelled-before-command',
  });
  expect(existsSync(snapshot.workspace)).toBe(true);
});

test.each(['exact-history', 'reviewed-staged'] as const)(
  'historical retirement applies only an exact independently reviewed cancellation (%s)',
  async (kind) => {
    const root = mkdtempSync(join(tmpdir(), 'check-run-retired-'));
    fixtures.push(root);
    const { candidate, sourceRevision } = gitCandidate(root);
    const stateDirectory = privateDirectory(root, 'state');
    const options = { stateDirectory };
    if (kind === 'reviewed-staged') {
      writeFileSync(join(candidate, 'source.txt'), 'reviewed additional source\n');
      git(candidate, ['add', 'source.txt']);
    }
    const frozen = await prepareCandidateSnapshot(candidate, sourceRevision);
    const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };
    if (kind === 'reviewed-staged') git(candidate, ['commit', '-m', 'publish reviewed additional source']);
    const commit = git(candidate, ['rev-parse', 'HEAD']);
    const registration = await registerCheckRunInvocation(
      { ...binding(), sourceRevision, indexTree: frozen.indexTree, sourceSha256: frozen.sourceHash },
      { ...options, candidateWorkspace: candidate, snapshot, returns: [] },
    );
    const { invocationId, nonce } = registration;
    const physical = { host: 'a', run: 'original-run-1' };
    const failure = 'original cancellation during host transfer';
    await markCheckRunQueued(invocationId, nonce, options);
    await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
    await cancelCheckRunInvocation(invocationId, nonce, 15, options);
    const before = await setCheckRunUnknown(invocationId, nonce, failure, options);
    const observed = reconcileCheckRunPhysicalCleanup(physical, before, precommandCleanup(), 'unknown');
    if (observed.disposition !== 'physical-cleanup') throw new Error('expected the bound cleanup of the fixture');
    const cleaned = await acceptCheckRunPhysicalCleanup(invocationId, observed.observation, options);
    const decision: CheckRunHistoricalSnapshotRetirement = {
      schema: 1,
      invocationId,
      nonce,
      physical,
      bindingSha256: checkRunBindingHash(cleaned.binding),
      sourceSha256: frozen.sourceHash,
      executor: { threadId: randomUUID(), turnId: randomUUID(), itemId: `exec-${randomUUID()}`, exitCode: 143 },
      sourceCoverage: { kind, commit, evidence: 'The fixture covering commit retains the original source.' },
    };
    const decisionFile = join(stateDirectory, 'reviewed-retirement.json');
    const retire = (value: CheckRunHistoricalSnapshotRetirement) => {
      writeFileSync(decisionFile, JSON.stringify(value), { mode: 0o600 });
      return spawnSync(
        process.execPath,
        [settlementCli, 'retire-cancelled-snapshot', '--decision', decisionFile, '--state-dir', stateDirectory],
        { encoding: 'utf8' },
      );
    };
    expect(retire(decision).status).not.toBe(0);
    git(candidate, ['update-ref', 'refs/remotes/origin/dev', commit]);
    expect(retire({ ...decision, executor: { ...decision.executor, exitCode: 130 } }).status).not.toBe(0);
    expect(retire({ ...decision, sourceSha256: '1'.repeat(64) }).status).not.toBe(0);
    if (kind === 'exact-history') {
      const origin = join(root, 'origin.git');
      git(candidate, ['init', '--bare', origin]);
      git(candidate, ['remote', 'add', 'origin', origin]);
      git(candidate, ['push', 'origin', 'HEAD:refs/heads/dev']);
      writeFileSync(join(candidate, '.git/info/exclude'), '/.temp/\n');
      const ref = `refs/checks/${randomUUID()}`;
      await stageCheckGit(snapshot.workspace, join(root, 'git-stage'), { ref, retain: true });
      const publication = git(origin, ['rev-parse', ref]);
      decision.unpublishedGit = { ref, commit: publication };
      expect(retire(decision).stderr).toContain('historical publication is still advertised by origin');
      expect(git(origin, ['rev-parse', ref])).toBe(publication);
      expect((await getCheckRunStatus(invocationId, options)).historicalSnapshotRetirement).toBeUndefined();
      git(origin, ['update-ref', '-d', ref, publication]);
    }
    expect(existsSync(snapshot.workspace)).toBe(true);
    const result = retire(decision);
    if (result.status !== 0) throw new Error(result.stderr);
    expect(existsSync(snapshot.scratch)).toBe(false);
    expect(await getCheckRunStatus(invocationId, options)).toMatchObject({
      snapshotCustody: 'removed',
      historicalSnapshotRetirement: decision,
      phase: cleaned.phase,
      failure: cleaned.failure,
      cancellation: cleaned.cancellation,
      native: null,
      final: null,
      physicalCleanup: cleaned.physicalCleanup,
    });
    expect(retire(decision).status).toBe(0);
  },
);

const historicalTransportScenarios = [
  'watchdog',
  'retained owner history',
  'earlier replay',
  'base lookup',
  'socket upload',
  'interrupted run',
  'interrupted SIGINT',
  'reviewed working',
  'packing timeout',
  'slot take',
  'slot take with mismatched run',
] as const;

test.each(historicalTransportScenarios)(
  'historical transport retirement requires the exact %s transcript and source coverage',
  testHistoricalUploadRetirement,
);

async function testHistoricalUploadRetirement(step: (typeof historicalTransportScenarios)[number]) {
  const earlierReplay = step === 'earlier replay';
  const retainedOwnerHistory = step === 'retained owner history';
  const socketUpload = step === 'socket upload';
  const packingTimeout = step === 'packing timeout';
  const reviewedWorking = step === 'reviewed working' || packingTimeout;
  const interruptedSigint = step === 'interrupted SIGINT';
  const cancellationSignal = interruptedSigint ? 2 : 15;
  const cancelledRun = step === 'interrupted run' || interruptedSigint || step === 'reviewed working';
  const slotTake = step === 'slot take' || step === 'slot take with mismatched run';
  const root = fixtureRoot();
  const { candidate, sourceRevision: base } = gitCandidate(root);
  const stateDirectory = privateDirectory(root, 'state');
  const options = { stateDirectory };
  if (earlierReplay) {
    writeFileSync(join(candidate, 'original-base.txt'), 'independent original base content\n');
    git(candidate, ['add', '--', 'original-base.txt']);
    git(candidate, ['commit', '-m', 'keep independent original base']);
  }
  const originalBase = git(candidate, ['rev-parse', 'HEAD']);
  writeFileSync(join(candidate, 'source.txt'), 'verified source delta\n');
  git(candidate, ['commit', '-am', 'recover original source']);
  const sourceRevision = git(candidate, ['rev-parse', 'HEAD']);
  const workingSource = 'original working text\n';
  const addedFile = 'reviewed [draft].txt';
  if (reviewedWorking) {
    writeFileSync(join(candidate, 'source.txt'), workingSource);
    writeFileSync(join(candidate, addedFile), 'original untracked text\n');
  }
  const frozen = await prepareCandidateSnapshot(candidate, sourceRevision);
  const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };
  if (reviewedWorking) git(candidate, ['restore', '--', 'source.txt']);
  git(candidate, ['checkout', '-b', 'published', base]);
  writeFileSync(join(candidate, 'unrelated.txt'), 'independent published content\n');
  git(candidate, ['add', 'unrelated.txt']);
  git(candidate, ['commit', '-m', 'unrelated published change']);
  const unrelated = git(candidate, ['rev-parse', 'HEAD']);
  if ((cancelledRun && !reviewedWorking) || slotTake || packingTimeout)
    git(candidate, ['merge', '--no-ff', '-m', 'retain the exact frozen source', sourceRevision]);
  else git(candidate, ['cherry-pick', sourceRevision]);
  const commit = git(candidate, ['rev-parse', 'HEAD']);
  expect(commit).not.toBe(sourceRevision);
  if (earlierReplay)
    git(candidate, ['merge', '--no-ff', '-m', 'publish original base after exact replay', originalBase]);
  let wrongAuthoredCommit: string | undefined;
  if (reviewedWorking) {
    writeFileSync(join(candidate, 'source.txt'), 'independent change in the authored file\n');
    git(candidate, ['commit', '-am', 'publish different patch on same authored path']);
    wrongAuthoredCommit = git(candidate, ['rev-parse', 'HEAD']);
    writeFileSync(join(candidate, 'source.txt'), 'reviewed working text with current formatting\n');
    writeFileSync(join(candidate, addedFile), 'original untracked text\n');
    git(candidate, ['add', '--', 'source.txt', addedFile]);
    git(candidate, ['commit', '-m', 'publish reviewed working source']);
  }
  const published = git(candidate, ['rev-parse', 'HEAD']);
  git(candidate, ['update-ref', 'refs/remotes/origin/dev', published]);
  const ownerBranch = 'codex/retained-owner';
  if (retainedOwnerHistory) git(candidate, ['checkout', '-b', ownerBranch, sourceRevision]);
  const { invocationId, nonce } = await registerCheckRunInvocation(
    { ...binding(), sourceRevision, indexTree: frozen.indexTree, sourceSha256: frozen.sourceHash },
    { ...options, candidateWorkspace: candidate, snapshot, returns: [] },
  );
  const physical = { host: 'a', run: 'original-run-1' };
  const slotDiagnostic = {
    kind: 'progress-timeout',
    invocation: invocationId,
    physicalRun: null,
    run: step === 'slot take with mismatched run' ? 'unrelated-run-2' : physical.run,
    connection: physical.host,
    pid: 513834,
    exitCode: 255,
    signal: null,
    timeoutMs: 120_000,
    stderrBytes: 0,
    stderrTruncated: false,
    stderrTail: '',
  };
  const slotFailure = `remote-check: connection to a failed during slot take before a result; ${JSON.stringify(slotDiagnostic)}`;
  const watchdogFailure =
    'remote-check: connection to a failed during workspace upload before a result; no-progress watchdog stopped and reaped the original local rsync child after 120000 ms without increasing transfer bytes (last observed byte count: none)';
  const failure = {
    'base lookup': 'remote-check: connection to a failed during base lookup before a result',
    'earlier replay': watchdogFailure,
    'retained owner history': watchdogFailure,
    'interrupted run': '',
    'interrupted SIGINT': '',
    'reviewed working': '',
    'packing timeout': 'check-git: native Git snapshot packing failed',
    'slot take': slotFailure,
    'slot take with mismatched run': slotFailure,
    'socket upload': 'remote-check: connection to a failed during workspace upload before a result',
    watchdog: watchdogFailure,
  }[step];
  const prefix =
    step === 'base lookup' || packingTimeout
      ? 'remote-check: connection 0.823 s on a\n'
      : cancelledRun
        ? 'remote-check: running on a\n'
        : socketUpload
          ? 'rsync error: error in socket IO (code 10) at io.c(967) [sender=3.5.2]\n' +
            'remote-check: rsync 55.634 s on a, 21107 files, checksum copy-dest\n'
          : '\r      3,599,248B   1%\r\n';
  const wrapperExit = packingTimeout ? 'error: script "test" exited with code 143\n' : '';
  const transcript = `${prefix}check-run: physical terminality or cleanup is unknown; retaining frozen workspace=${frozen.workspace} source-sha256=${frozen.sourceHash}\n${failure}\n${wrapperExit}`;
  await markCheckRunQueued(invocationId, nonce, options);
  if (cancelledRun) await beginCheckRunAllocation(invocationId, nonce, options);
  await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
  const transportChild = { pid: 4242, bootId: randomUUID(), start: '987654' };
  if (cancelledRun) {
    await withCheckRunSpawnPermit(
      invocationId,
      nonce,
      physical.host,
      physical.run,
      () => ({ pid: transportChild.pid }),
      options,
      () => transportChild,
    );
  }
  if (cancelledRun || packingTimeout) await cancelCheckRunInvocation(invocationId, nonce, cancellationSignal, options);
  const before = await setCheckRunUnknown(invocationId, nonce, failure, {
    ...options,
    ...(packingTimeout ? { preCommandPhysical: physical } : {}),
  });
  const observed = reconcileCheckRunPhysicalCleanup(
    physical,
    before,
    precommandCleanup(),
    cancelledRun ? 'gone-or-replaced' : 'unknown',
  );
  if (observed.disposition !== 'physical-cleanup') throw new Error('expected exact physical cleanup');
  const cleaned = await acceptCheckRunPhysicalCleanup(invocationId, observed.observation, options);
  if (retainedOwnerHistory) {
    const record = join(stateDirectory, `${invocationId}.json`);
    writeFileSync(record, JSON.stringify({ ...cleaned, snapshotCustody: null }));
  }
  const decision: CheckRunHistoricalSnapshotRetirement = {
    schema: 1,
    invocationId,
    nonce,
    physical,
    bindingSha256: checkRunBindingHash(cleaned.binding),
    sourceSha256: frozen.sourceHash,
    ...(cancelledRun
      ? { cancelledRunTranscriptSha256: digest(transcript) }
      : { uploadTranscriptSha256: digest(transcript) }),
    executor: {
      threadId: randomUUID(),
      turnId: randomUUID(),
      itemId: `exec-${randomUUID()}`,
      exitCode: packingTimeout ? 124 : interruptedSigint ? 130 : reviewedWorking ? 143 : 75,
    },
    sourceCoverage: reviewedWorking
      ? {
          kind: 'reviewed-working',
          commit: packingTimeout ? sourceRevision : commit,
          evidence: 'Authored change and working paths reviewed against published source.',
          working: [{ commit: published, paths: ['source.txt', addedFile] }],
        }
      : {
          kind: cancelledRun || slotTake ? 'exact-history' : 'exact-cherry-pick',
          commit,
          evidence: 'Published raw old/new objects match the source.',
        },
  };
  if (retainedOwnerHistory)
    decision.sourceCoverage = {
      kind: 'retained-owner-history',
      ref: `refs/heads/${ownerBranch}`,
      commit: sourceRevision,
      evidence: 'The surviving owner checkout retains the exact source privately.',
    };
  const decisionFile = join(stateDirectory, 'upload-decision.json');
  const transcriptFile = join(stateDirectory, 'original-upload.log');
  const retire = (value: CheckRunHistoricalSnapshotRetirement, output = transcript) => {
    writeFileSync(decisionFile, JSON.stringify(value), { mode: 0o600 });
    writeFileSync(transcriptFile, output, { mode: 0o600 });
    return spawnSync(
      process.execPath,
      [
        settlementCli,
        cancelledRun ? 'retire-interrupted-run-snapshot' : 'retire-upload-failed-snapshot',
        '--decision',
        decisionFile,
        '--transcript',
        transcriptFile,
        '--state-dir',
        stateDirectory,
      ],
      { encoding: 'utf8' },
    );
  };
  const changedOutput = transcript.replace(frozen.sourceHash, '9'.repeat(64));
  const transcriptField = cancelledRun ? 'cancelledRunTranscriptSha256' : 'uploadTranscriptSha256';
  expect(retire({ ...decision, [transcriptField]: digest(changedOutput) }, changedOutput).status).not.toBe(0);
  if (cancelledRun) {
    const noStart = transcript.replace('remote-check: running on a\n', '');
    expect(retire({ ...decision, cancelledRunTranscriptSha256: digest(noStart) }, noStart).status).not.toBe(0);
  }
  if (step === 'interrupted run') {
    expect(retire({ ...decision, executor: { ...decision.executor, exitCode: 130 } }).stderr).toContain(
      'original artifact-free interruption and verified cleanup',
    );
  }
  expect(retire({ ...decision, sourceCoverage: { ...decision.sourceCoverage, commit: unrelated } }).status).not.toBe(0);
  if (step === 'base lookup' || slotTake || packingTimeout || socketUpload || retainedOwnerHistory) {
    const afterLaunch = `remote-check: running on a\n${transcript}`;
    expect(retire({ ...decision, uploadTranscriptSha256: digest(afterLaunch) }, afterLaunch).status).not.toBe(0);
  }
  if (decision.sourceCoverage.kind === 'retained-owner-history') {
    const missingBranch = { ...decision.sourceCoverage, ref: 'refs/heads/published' };
    expect(retire({ ...decision, sourceCoverage: missingBranch }).stderr).toContain('retained owner checkout');
  }
  if (socketUpload) {
    const wrongHost = transcript.replace('55.634 s on a', '55.634 s on b');
    const noCompletion = transcript.replace(/^remote-check: rsync .*\n/m, '');
    const noTransportExit = transcript.replace(/^rsync error: .*\n/m, '');
    for (const incomplete of [wrongHost, noCompletion, noTransportExit]) {
      expect(retire({ ...decision, uploadTranscriptSha256: digest(incomplete) }, incomplete).status).not.toBe(0);
    }
  }
  if (packingTimeout) {
    const incorrectHost = transcript.replace('connection 0.823 s on a', 'connection 0.823 s on b');
    expect(retire({ ...decision, uploadTranscriptSha256: digest(incorrectHost) }, incorrectHost).status).not.toBe(0);
    const incorrectExit = transcript.replace('exited with code 143', 'exited with code 0');
    expect(retire({ ...decision, uploadTranscriptSha256: digest(incorrectExit) }, incorrectExit).status).not.toBe(0);
  }
  if (step === 'slot take with mismatched run') {
    const rejected = retire(decision);
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toContain('needs the original pre-command transport transcript');
    expect(existsSync(frozen.workspace)).toBe(true);
    expect((await getCheckRunStatus(invocationId, options)).historicalSnapshotRetirement).toBeUndefined();
    return;
  }
  if (decision.sourceCoverage.kind === 'reviewed-working') {
    expect(
      retire({ ...decision, sourceCoverage: { ...decision.sourceCoverage, commit: wrongAuthoredCommit! } }).stderr,
    ).toContain('reviewed published commit does not match the authored patch and paths');
    const missing = [{ commit: published, paths: ['source.txt'] }];
    expect(retire({ ...decision, sourceCoverage: { ...decision.sourceCoverage, working: missing } }).stderr).toContain(
      'frozen working paths do not match the exact reviewed coverage',
    );
    if (!packingTimeout) {
      const unlinked = [{ commit: sourceRevision, paths: ['source.txt', addedFile] }];
      expect(
        retire({ ...decision, sourceCoverage: { ...decision.sourceCoverage, working: unlinked } }).stderr,
      ).toContain('outside published dev history');
    }
    const wrongPaths = [{ commit: unrelated, paths: ['source.txt', addedFile] }];
    expect(
      retire({ ...decision, sourceCoverage: { ...decision.sourceCoverage, working: wrongPaths } }).stderr,
    ).toContain('published commit does not cover its reviewed working paths');
    const workingPath = join(frozen.workspace, 'source.txt');
    writeFileSync(workingPath, 'source changed after freeze\n');
    expect(retire(decision).stderr).toContain('reviewed working source or published dev changed during proof');
    writeFileSync(workingPath, workingSource);
  }
  if (earlierReplay) {
    git(candidate, ['update-ref', 'refs/remotes/origin/dev', commit]);
    expect(retire(decision).stderr).toContain('frozen snapshot is not exact source retained in origin/dev history');
    git(candidate, ['update-ref', 'refs/remotes/origin/dev', published]);
  }
  expect(existsSync(frozen.workspace)).toBe(true);
  expect((await getCheckRunStatus(invocationId, options)).historicalSnapshotRetirement).toBeUndefined();
  const accepted = retire(decision);
  if (accepted.status !== 0) throw new Error(accepted.stderr);
  expect(JSON.parse(accepted.stdout)).toEqual({ invocationId, snapshotCustody: 'removed' });
  expect(existsSync(frozen.scratch)).toBe(false);
  expect(await getCheckRunStatus(invocationId, options)).toMatchObject({
    phase: 'unknown',
    failure,
    transportChild: cancelledRun ? transportChild : null,
    native: null,
    final: null,
    physicalCleanup: cleaned.physicalCleanup,
    cancellation:
      cancelledRun || packingTimeout
        ? { requested: true, signal: cancellationSignal }
        : { requested: false, signal: null },
    historicalSnapshotRetirement: decision,
  });
  expect(retire(decision).status).toBe(0);
}

test.each(['base lookup', 'pre-command cancellation', 'interrupted'] as const)(
  'historical transport retirement preserves declarations and the proof of unproduced returns (%s)',
  testUnproducedReturns,
);

async function testUnproducedReturns(stage: 'base lookup' | 'pre-command cancellation' | 'interrupted') {
  const interrupted = stage === 'interrupted';
  const cancelled = stage === 'pre-command cancellation';
  const root = fixtureRoot();
  const { candidate } = gitCandidate(root);
  const options = { stateDirectory: privateDirectory(root, 'state') };
  const openApi = 'contracts/openapi.json';
  const schema = 'services/kernel/db/library/schema.sql';
  const declaration = `${KERNEL_CLIENT_OUTPUT.root}/example.d.ts`;
  const returns = [KERNEL_CLIENT_OUTPUT.transport, openApi, schema];
  const baseSchema = `CREATE TABLE baseline (id integer);\n${Array.from({ length: 12 }, (_, index) => `-- existing schema line ${index}\n`).join('')}`;
  mkdirSync(join(candidate, 'contracts'), { recursive: true });
  mkdirSync(join(candidate, 'services/kernel/db/library'), { recursive: true });
  mkdirSync(join(candidate, KERNEL_CLIENT_OUTPUT.root), { recursive: true });
  writeFileSync(join(candidate, openApi), '{}\n');
  writeFileSync(join(candidate, schema), baseSchema);
  writeFileSync(join(candidate, declaration), 'export type Prior = string;\n');
  git(candidate, ['add', '--all']);
  git(candidate, ['commit', '-m', 'retain prior generated outputs']);
  const base = git(candidate, ['rev-parse', 'HEAD']);
  writeFileSync(join(candidate, 'source.txt'), 'authored native source\n');
  writeFileSync(join(candidate, schema), `CREATE TABLE exact (id integer);\n${baseSchema}`);
  git(candidate, ['commit', '-am', 'prepare authored source']);
  const sourceRevision = git(candidate, ['rev-parse', 'HEAD']);
  const frozen = await prepareCandidateSnapshot(candidate, sourceRevision, undefined, returns);
  const snapshot = { ...frozen, sourceSha256: frozen.sourceHash };
  const callerState = readFileSync(join(frozen.scratch, 'caller-return-state.json'), 'utf8');

  const published = join(root, 'published');
  git(candidate, ['worktree', 'add', '-b', 'published', published, interrupted ? sourceRevision : base]);
  if (!interrupted) {
    writeFileSync(join(published, schema), `${baseSchema}-- independently published baseline addition\n`);
    git(published, ['commit', '-am', 'inherit independent generated schema content']);
    git(published, ['cherry-pick', sourceRevision]);
  }
  const commit = git(published, ['rev-parse', 'HEAD']);
  if (interrupted)
    writeFileSync(
      join(published, schema),
      `CREATE TABLE exact (id integer);\n${baseSchema}-- later published schema\n`,
    );
  writeFileSync(join(published, openApi), '{"paths":{}}\n');
  writeFileSync(join(published, declaration), 'export type Current = string;\n');
  git(published, ['commit', '-am', 'publish authoritative generated closure']);
  const generatedCommit = git(published, ['rev-parse', 'HEAD']);
  git(published, ['update-ref', 'refs/remotes/origin/dev', generatedCommit]);

  const { invocationId, nonce } = await registerCheckRunInvocation(
    {
      ...binding(),
      sourceRevision,
      indexTree: frozen.indexTree,
      sourceSha256: frozen.sourceHash,
      returnsSha256: digest(JSON.stringify(returns)),
    },
    { ...options, candidateWorkspace: candidate, snapshot, returns },
  );
  const physical = { host: 'a', run: 'original-run-1' };
  await markCheckRunQueued(invocationId, nonce, options);
  if (interrupted) await beginCheckRunAllocation(invocationId, nonce, options);
  await allocateCheckRunPhysical(invocationId, nonce, physical.host, physical.run, options);
  if (interrupted) {
    const child = { pid: 4242, bootId: randomUUID(), start: '987654' };
    await withCheckRunSpawnPermit(
      invocationId,
      nonce,
      physical.host,
      physical.run,
      () => ({ pid: child.pid }),
      options,
      () => child,
    );
  }
  if (interrupted || cancelled) await cancelCheckRunInvocation(invocationId, nonce, 15, options);
  const failure =
    interrupted || cancelled ? '' : 'remote-check: connection to a failed during base lookup before a result';
  const record = await setCheckRunUnknown(invocationId, nonce, failure, {
    ...options,
    ...(cancelled && { preCommandPhysical: physical }),
  });
  const observed = reconcileCheckRunPhysicalCleanup(
    physical,
    record,
    precommandCleanup(),
    interrupted ? 'gone-or-replaced' : 'unknown',
  );
  if (observed.disposition !== 'physical-cleanup') throw new Error('expected exact physical cleanup');
  await acceptCheckRunPhysicalCleanup(invocationId, observed.observation, options);
  const start = interrupted ? 'remote-check: running on a\n' : '';
  const transcript = `${start}check-run: physical terminality or cleanup is unknown; retaining frozen workspace=${frozen.workspace} source-sha256=${frozen.sourceHash}\n${failure}\n`;
  const decision: CheckRunHistoricalSnapshotRetirement = {
    schema: 1,
    invocationId,
    nonce,
    physical,
    bindingSha256: checkRunBindingHash(record.binding),
    sourceSha256: frozen.sourceHash,
    executor: {
      threadId: randomUUID(),
      turnId: randomUUID(),
      itemId: `exec-${randomUUID()}`,
      exitCode: interrupted ? 143 : 75,
    },
    sourceCoverage: {
      kind: 'reviewed-return-source',
      commit,
      evidence: 'Authored paths and generated coverage reviewed.',
    },
    ...(interrupted
      ? { cancelledRunTranscriptSha256: digest(transcript) }
      : { uploadTranscriptSha256: digest(transcript) }),
    unproducedReturns: { callerStateSha256: digest(callerState), callerState, generatedCommit },
  };
  const evidence = {
    ...options,
    ...(interrupted
      ? { cancelledRunTranscript: Buffer.from(transcript) }
      : { uploadTranscript: Buffer.from(transcript) }),
  };
  const verify = () => verifyRegisteredHistoricalCheckRunSnapshot(decision, evidence);
  if (cancelled) {
    const afterLaunch = `remote-check: running on a\n${transcript}`;
    await expect(
      verifyRegisteredHistoricalCheckRunSnapshot(
        { ...decision, uploadTranscriptSha256: digest(afterLaunch) },
        { ...options, uploadTranscript: Buffer.from(afterLaunch) },
      ),
    ).rejects.toThrow('needs the original pre-command transport transcript');
  }
  writeFileSync(join(frozen.workspace, openApi), '{"unexpected":true}\n');
  await expect(verify()).rejects.toThrow('declared returns were produced');
  unlinkSync(join(frozen.workspace, openApi));
  if (interrupted) {
    const wrong = { ...decision, sourceCoverage: { ...decision.sourceCoverage, commit: generatedCommit } };
    await expect(verifyRegisteredHistoricalCheckRunSnapshot(wrong, evidence)).rejects.toThrow(
      'interrupted return source must match the original published revision',
    );
  }
  await verify();
  expect((await getCheckRunStatus(invocationId, options)).historicalSnapshotRetirement).toBeUndefined();
  const retired = await retireRegisteredHistoricalCheckRunSnapshot(decision, evidence);
  expect(existsSync(frozen.workspace)).toBe(false);
  expect(retired).toMatchObject({
    phase: 'unknown',
    snapshotCustody: 'removed',
    failure,
    returns,
    native: null,
    final: null,
    ...(cancelled && { cancelledBeforeCommand: true, cancellation: { requested: true, signal: 15 } }),
    historicalSnapshotRetirement: decision,
  });
}

test.each(['gone-or-replaced', 'unknown'] as const)(
  'pre-PID slot-take failure retains verified physical cleanup separately from native outcome (original transport: %s)',
  async (transportIdentity) => {
    const fixture = await preparedInvocation();
    const options = { stateDirectory: fixture.state, force: true };
    await queueAndStart(fixture, false, transportIdentity === 'gone-or-replaced');
    mkdirSync(fixture.workspace, { recursive: true });
    writeFileSync(join(fixture.workspace, 'frozen.ts'), 'retained completed source');
    const originalFailure = 'check-run: remote transport failed during slot-take before a result';
    await setCheckRunUnknown(fixture.registration.invocationId, fixture.registration.nonce, originalFailure, options);
    const before = await getCheckRunStatus(fixture.registration.invocationId, options);
    let observations = 0;
    const recovered = await reconcileCheckRunInvocation(before.invocationId, {
      ...options,
      reconcilePhysical: async (physical, record) => {
        observations++;
        return reconcileCheckRunPhysicalCleanup(physical, record, precommandCleanup(), transportIdentity);
      },
    });
    expect(recovered.physicalCleanup).toMatchObject({
      schema: 1,
      invocationId: before.invocationId,
      binding: before.binding,
      physical: before.physical,
      remote: {
        status: 'verified',
        supervisorStopped: true,
        commandGroupTerminal: true,
        containersRemoved: true,
        runDirectoryRemoved: true,
      },
      reconciliationTransportChildReaped: true,
      transportIdentity,
      transportChildReaped: transportIdentity === 'gone-or-replaced',
    });
    expect(recovered.native).toBeNull();
    expect(recovered.final).toBeNull();
    expect(recovered.phase).toBe('unknown');
    expect(recovered.failure).toBe(originalFailure);
    expect(recovered.snapshot).toEqual(before.snapshot);
    expect(recovered.snapshotCustody).toBe('owned');
    expect(recovered.preparedExecution).toEqual(before.preparedExecution);
    expect(readFileSync(join(fixture.workspace, 'frozen.ts'), 'utf8')).toBe('retained completed source');
    const repeated = await reconcileCheckRunInvocation(before.invocationId, {
      ...options,
      reconcilePhysical: async () => {
        observations++;
        return { disposition: 'unknown', reason: 'later unavailable observation' };
      },
    });
    expect(repeated).toEqual(recovered);
    expect(await reconcileRegisteredCheckRun(before.invocationId, undefined, options)).toEqual(recovered);
    expect(observations).toBe(1);
    await expect(claimCheckRunPreparedInvocation(fixture.descriptor, options)).rejects.toThrow();
  },
);

test('incomplete or foreign precommand cleanup cannot discharge the original invocation custody', async () => {
  const fixture = await preparedInvocation();
  const options = { stateDirectory: fixture.state, force: true };
  await queueAndStart(fixture, false);
  const before = await getCheckRunStatus(fixture.registration.invocationId, options);
  const incomplete = precommandCleanup();
  incomplete.cleanup.commandGroupTerminal = false;
  for (const remote of [incomplete, { ...precommandCleanup(), host: 'b' }]) {
    const observed = await reconcileCheckRunInvocation(before.invocationId, {
      ...options,
      reconcilePhysical: async (physical, record) =>
        reconcileCheckRunPhysicalCleanup(physical, record, remote, 'gone-or-replaced'),
    });
    expect(observed.physicalCleanup).toBeUndefined();
    expect(observed.native).toBeNull();
    expect(observed.final).toBeNull();
    expect(observed.phase).toBe('unknown');
    expect(observed.snapshotCustody).toBe('owned');
  }
  const valid = reconcileCheckRunPhysicalCleanup(before.physical!, before, precommandCleanup(), 'gone-or-replaced');
  if (valid.disposition !== 'physical-cleanup') throw new Error('expected physical-only observation');
  const rejected = await reconcileCheckRunInvocation(before.invocationId, {
    ...options,
    reconcilePhysical: async () => ({
      ...valid,
      observation: { ...valid.observation, binding: { ...valid.observation.binding, sourceSha256: '9'.repeat(64) } },
    }),
  });
  expect(rejected.physicalCleanup).toBeUndefined();
  expect(rejected.failure).toContain('original physical cleanup is incomplete or mismatched');
});

function cleanupOnlyHosts() {
  return JSON.stringify({
    hosts: [
      {
        name: 'a',
        address: 'root@cleanup.example',
        identity: '/keys/fixture',
        performance: true,
        memoryMaxGiB: 16,
        cpuQuotaPercent: 800,
        slots: 8,
      },
    ],
  });
}

test('native terminal delivery preserves only the pressure fields for a host interruption', () => {
  const physical = { host: 'a', run: 'pressure-run-1' };
  const envelope = { invocationId: randomUUID(), nonce: '0'.repeat(64), binding: binding(), physical };
  const failure = {
    schema: 1,
    status: 'infrastructure-failure',
    phase: 'host-pressure',
    ...physical,
    limitMs: 15_000,
    elapsedMs: 33_000,
    command: 'bun test',
    pressure: { memoryFull: 0, ioFull: 26, sustainedMs: 16_000 },
  } as const;
  const receipt = { schema: 1 as const, ...physical, exitCode: 124, lifetimeFailure: failure, resources: null };
  const terminal = createCheckRunNativeTerminalMessage({ ...envelope, receipt });
  const expected = { ...envelope, nativeTerminalSeen: false };
  const received = decodeCheckRunMessage(JSON.stringify(terminal) + '\n', expected);
  if (received.type !== 'native-terminal') throw new Error('Expected the native terminal result');
  expect(received.receipt).toEqual(receipt);
  for (const lifetimeFailure of [
    { ...failure, pressure: { ...failure.pressure, extra: 0 } },
    { ...failure, phase: 'run-lifetime' },
  ]) {
    const raw = JSON.stringify({ ...terminal, receipt: { ...receipt, lifetimeFailure } });
    expect(() => decodeCheckRunMessage(raw, expected)).toThrow('malformed native receipt');
  }
});

async function incompleteLifetimeReconciliation() {
  const declarations = ['.temp/diagnostic.log', '.temp/report.json'];
  const fixture = await preparedInvocation(true, {}, declarations);
  await queueAndStart(fixture, false);
  mkdirSync(fixture.workspace, { recursive: true });
  const diagnostic = 'first stage expired before the report';
  writeFileSync(join(privateDirectory(fixture.workspace, '.temp'), 'diagnostic.log'), diagnostic);
  const base = finalFor(fixture, 'unknown');
  const receipt = parseRemotePhysicalRunReceipt({
    schema: 1,
    ...base.physical,
    exitCode: 124,
    lifetimeFailure: {
      schema: 1,
      ...base.physical,
      status: 'infrastructure-failure',
      phase: 'run-lifetime',
      limitMs: 7200000,
      elapsedMs: 7200252,
      command: 'bun test [2 arguments]',
    },
    resources: null,
  });
  if (!receipt) throw new Error('invalid fixture native receipt');
  const final = createCheckRunFinalSettlement({
    ...base,
    native: { exitCode: receipt.exitCode, lifetimeFailure: true, receiptSha256: checkRunNativeReceiptDigest(receipt) },
    returns: {
      ...base.returns,
      status: 'missing',
      entries: [{ path: declarations[0]!, size: Buffer.byteLength(diagnostic), sha256: digest(diagnostic) }],
      missing: declarations.slice(1),
    },
    cleanup: { ...base.cleanup, remote: 'verified', transportChild: 'reaped', source: 'verified', failures: [] },
    failures: { primary: [], cleanup: [] },
  });
  return { fixture, final, diagnostic };
}

test.each([null, 'original transport failed before delivering a result'])(
  'fresh reconciliation retains exact native exit 124 with incomplete declared returns (prior failure: %s)',
  async (priorFailure) => {
    const { fixture, final, diagnostic } = await incompleteLifetimeReconciliation();
    const options = { stateDirectory: fixture.state, force: true };
    const { invocationId, nonce } = fixture.registration;
    if (priorFailure) await setCheckRunUnknown(invocationId, nonce, priorFailure, options);
    const recovered = await reconcileCheckRunInvocation(invocationId, {
      ...options,
      reconcilePhysical: async () => ({ disposition: 'settled', final, transportIdentity: 'gone-or-replaced' }),
    });
    expect(recovered.failure).toBe(priorFailure);
    expect(recovered.native).toEqual(final.native);
    expect(recovered.final).toEqual(final);
    expect(recovered.finalCustody?.aggregate).toBe('unknown');
    expect(recovered.phase).toBe('unknown');
    expect(recovered.snapshotCustody).toBe('owned');
    expect(checkRunSnapshotReleaseKind(recovered)).toBeNull();
    expect(readFileSync(join(fixture.workspace, '.temp/diagnostic.log'), 'utf8')).toBe(diagnostic);
    const contradictory = { ...final, native: { ...final.native!, receiptSha256: '0'.repeat(64) } };
    const repeated = await reconcileCheckRunInvocation(invocationId, {
      ...options,
      reconcilePhysical: async () => ({
        disposition: 'settled',
        final: contradictory,
        transportIdentity: 'gone-or-replaced',
      }),
    });
    expect(repeated.native).toEqual(recovered.native);
    expect(repeated.final).toEqual(recovered.final);
    expect(repeated.finalCustody?.originalFinalSha256).toBe(recovered.finalCustody?.originalFinalSha256);
    expect(repeated.finalCustody?.observations.at(-1)?.disposition).toBe('rejected');
    await expect(acceptFinal(fixture, final)).rejects.toThrow(/duplicate|replay/i);
  },
);

test('fresh reconciliation refuses incomplete success, mismatched evidence and unrelated host failures', async () => {
  const { fixture, final } = await incompleteLifetimeReconciliation();
  const options = { stateDirectory: fixture.state, force: true };
  const { invocationId, nonce } = fixture.registration;
  const raced = await reconcileCheckRunInvocation(invocationId, {
    ...options,
    reconcilePhysical: async ({ host, run }) => {
      const replacement = { ...fixture.transportChild, start: '987655' };
      await withCheckRunSpawnPermit(
        invocationId,
        nonce,
        host,
        run,
        () => ({ pid: replacement.pid }),
        options,
        () => replacement,
      );
      return { disposition: 'settled', final, transportIdentity: 'gone-or-replaced' };
    },
  });
  expect(raced.failure).toContain('original local transport child changed during reconciliation');
  expect(raced.native).toBeNull();
  expect(raced.final).toBeNull();
  const candidates: [Partial<CheckRunFinalSettlement>, CheckRunTransportIdentityState?][] = [
    [{ native: { ...final.native!, exitCode: 0, lifetimeFailure: false } }],
    [{ physical: { ...final.physical, run: 'other-run' } }],
    [{ binding: { ...final.binding, producerClosureSha256: '0'.repeat(64) } }],
    [{ preparedInputs: { ...final.preparedInputs, sourceSha256: '0'.repeat(64) } }],
    [{ returns: { ...final.returns, declarationsSha256: '0'.repeat(64) } }],
    [{ returns: { ...final.returns, missing: ['undeclared.json'] } }],
    [{ cleanup: { ...final.cleanup, remote: 'unknown' } }],
    [{ cleanup: { ...final.cleanup, transportChild: 'unknown' } }],
    [{}, 'unknown'],
    [{ cleanup: { ...final.cleanup, localWorktree: 'removed' } }],
    [{ returns: { ...final.returns, failures: ['returns transport failed'] } }],
    [{ failures: { primary: ['host observation failed'], cleanup: [] } }],
  ];
  for (const [changes, transportIdentity = 'gone-or-replaced'] of candidates) {
    const rejected = await reconcileCheckRunInvocation(invocationId, {
      ...options,
      reconcilePhysical: async () => ({ disposition: 'settled', final: { ...final, ...changes }, transportIdentity }),
    });
    expect(rejected.native).toBeNull();
    expect(rejected.final).toBeNull();
    expect(rejected.phase).toBe('unknown');
    expect(rejected.snapshotCustody).toBe('owned');
  }
});

test('cleanup-only reconciliation survives a removed candidate and changed producer without executing or restoring returns', async () => {
  const configuration = cleanupOnlyHosts();
  const fixture = await preparedInvocation(true, { hostsSha256: digest(configuration) });
  const options = { stateDirectory: fixture.state };
  const hosts = join(fixture.root, 'hosts.json');
  writeFileSync(hosts, configuration);
  await queueAndStart(fixture, false, false);
  mkdirSync(fixture.workspace, { recursive: true });
  writeFileSync(join(fixture.workspace, 'frozen.ts'), 'original frozen source');
  rmSync(fixture.candidate, { recursive: true });
  await setCheckRunUnknown(
    fixture.registration.invocationId,
    fixture.registration.nonce,
    'remote-check: failed during slot take before a result',
    options,
  );
  const before = await getCheckRunStatus(fixture.registration.invocationId, options);
  let observations = 0;
  const dependencies = {
    reconcileRemote: async (request: Parameters<typeof import('./remote-check.ts').reconcileRemoteRun>[0]) => {
      observations++;
      expect(request.physical).toEqual(before.physical);
      expect(request.expectedSourceSha256).toBe(before.binding.sourceSha256);
      expect(request.returns).toEqual([]);
      expect(request.workspace).toBe(fixture.state);
      expect(request.allowedHosts).toEqual(['a']);
      expect('command' in request).toBe(false);
      return precommandCleanup();
    },
  };
  // Normal result receiving still rejects this retained old producer, without calling a transport.
  expect(
    (await reconcileRegisteredCheckRun(before.invocationId, hosts, options, dependencies)).physicalCleanup,
  ).toBeUndefined();
  expect(observations).toBe(0);
  const recovered = await reconcileRegisteredCheckRun(
    before.invocationId,
    hosts,
    { ...options, cleanupOnly: true },
    dependencies,
  );
  expect(observations).toBe(1);
  expect(recovered.physicalCleanup?.remote.status).toBe('verified');
  expect(recovered.physicalCleanup?.transportIdentity).toBe('unknown');
  expect(recovered.physicalCleanup?.transportChildReaped).toBe(false);
  expect(recovered.native).toBeNull();
  expect(recovered.final).toBeNull();
  expect(recovered.failure).toBe(before.failure);
  expect(recovered.binding).toEqual(before.binding);
  expect(recovered.snapshot).toEqual(before.snapshot);
  expect(recovered.snapshotCustody).toBe('owned');
  expect(readFileSync(join(fixture.workspace, 'frozen.ts'), 'utf8')).toBe('original frozen source');
  expect(
    await reconcileRegisteredCheckRun(before.invocationId, undefined, { ...options, cleanupOnly: true }, dependencies),
  ).toEqual(recovered);
  expect(observations).toBe(1);
  const cli = spawnSync(
    process.execPath,
    [settlementCli, 'reconcile', before.invocationId, '--cleanup-only', '--state-dir', fixture.state],
    { encoding: 'utf8' },
  );
  expect(cli.status).toBe(0);
  expect(JSON.parse(cli.stdout).physicalCleanup).toEqual(recovered.physicalCleanup);
});

test('cleanup-only reconciliation rejects foreign hosts and binding changes and retains incomplete custody as unknown', async () => {
  const configuration = cleanupOnlyHosts();
  const fixture = await preparedInvocation(true, { hostsSha256: digest(configuration) });
  const options = { stateDirectory: fixture.state, cleanupOnly: true };
  const hosts = join(fixture.root, 'hosts.json');
  await queueAndStart(fixture, false, false);
  await setCheckRunUnknown(
    fixture.registration.invocationId,
    fixture.registration.nonce,
    'original slot-take failure',
    options,
  );
  let observations = 0;
  const observer = async () => {
    observations++;
    return precommandCleanup();
  };
  writeFileSync(hosts, configuration + '\n');
  await expect(
    reconcileRegisteredCheckRun(fixture.registration.invocationId, hosts, options, { reconcileRemote: observer }),
  ).rejects.toThrow('host configuration differs');
  expect(observations).toBe(0);
  writeFileSync(hosts, configuration);
  const incomplete = precommandCleanup();
  incomplete.cleanup.containersRemoved = false;
  for (const remote of [incomplete, { ...precommandCleanup(), run: 'replacement-run' }]) {
    const unknown = await reconcileRegisteredCheckRun(fixture.registration.invocationId, hosts, options, {
      reconcileRemote: async () => remote,
    });
    expect(unknown.physicalCleanup).toBeUndefined();
    expect(unknown.phase).toBe('unknown');
    expect(unknown.failure).toBe('original slot-take failure');
    expect(unknown.native).toBeNull();
    expect(unknown.final).toBeNull();
  }
  const record = await getCheckRunStatus(fixture.registration.invocationId, options);
  const observed = reconcileCheckRunPhysicalCleanup(record.physical!, record, precommandCleanup(), 'unknown');
  if (observed.disposition !== 'physical-cleanup') throw new Error('expected cleanup observation');
  await expect(
    acceptCheckRunPhysicalCleanup(record.invocationId, { ...observed.observation, nonce: '0'.repeat(64) }, options),
  ).rejects.toThrow('original invocation binding');
  await expect(
    acceptCheckRunPhysicalCleanup(
      record.invocationId,
      { ...observed.observation, binding: { ...record.binding, argvSha256: '9'.repeat(64) } },
      options,
    ),
  ).rejects.toThrow('original invocation binding');
  expect((await getCheckRunStatus(record.invocationId, options)).physicalCleanup).toBeUndefined();
});

test('cleanup-only receiving preserves an existing native outcome and immutable final without accepting a new result', async () => {
  const configuration = cleanupOnlyHosts();
  const fixture = await preparedInvocation(true, { hostsSha256: digest(configuration) });
  const options = { stateDirectory: fixture.state };
  const hosts = join(fixture.root, 'hosts.json');
  writeFileSync(hosts, configuration);
  await queueAndStart(fixture);
  await acceptFinal(fixture, finalFor(fixture, 'unknown'));
  const before = await getCheckRunStatus(fixture.registration.invocationId, options);
  const after = await reconcileRegisteredCheckRun(
    before.invocationId,
    hosts,
    { ...options, cleanupOnly: true },
    {
      reconcileRemote: async (request) => {
        expect(request.returns).toEqual([]);
        return precommandCleanup();
      },
      reapTransport: async () => 'gone-or-replaced',
    },
  );
  expect(after.native).toEqual(before.native);
  expect(after.final).toEqual(before.final);
  expect(after.finalCustody).toEqual(before.finalCustody);
  expect(after.snapshot).toEqual(before.snapshot);
  expect(after.physicalCleanup?.remote.status).toBe('verified');
});

async function failedSnapshotFixture(
  exitCode = 70,
  cleanup: Partial<CheckRunFinalSettlement['cleanup']> = {},
  accept = true,
  {
    allocatedScratchName,
    separateCandidate = false,
    returnPaths = ['contracts/openapi.json'],
    sourceRejectedReturns = false,
    coverageDocument,
  }: {
    allocatedScratchName?: string;
    separateCandidate?: boolean;
    returnPaths?: string[];
    sourceRejectedReturns?: boolean;
    coverageDocument?: string;
  } = {},
) {
  const root = fixtureRoot();
  const state = privateDirectory(root, 'state');
  const { candidate: repository } = gitCandidate(root);
  const candidate = separateCandidate ? join(root, 'linked-candidate') : repository;
  if (separateCandidate) git(repository, ['worktree', 'add', '--detach', candidate, 'HEAD']);
  mkdirSync(join(candidate, 'contracts'));
  const priorOutput = '{"prior":"caller source"}\n';
  writeFileSync(join(candidate, 'contracts/openapi.json'), priorOutput);
  git(candidate, ['add', 'contracts/openapi.json']);
  if (coverageDocument) {
    mkdirSync(dirname(join(candidate, coverageDocument)), { recursive: true });
    writeFileSync(join(candidate, coverageDocument), '# Page story coverage map\n');
    git(candidate, ['add', '--force', '--', coverageDocument]);
  }
  git(candidate, ['commit', '-m', 'fixture generated source']);
  const sourceRevision = git(candidate, ['rev-parse', 'HEAD']);
  const sourceRejected = exitCode === 0 && cleanup.source === 'changed';
  const returns = sourceRejected && !sourceRejectedReturns ? [] : returnPaths;
  const scratchParent = join(repository, '.temp');
  const scratch = allocatedScratchName === undefined ? undefined : join(scratchParent, allocatedScratchName);
  const allocation = scratch === undefined ? undefined : { scratch, workspace: join(scratch, 'workspace') };
  const frozen = await prepareCandidateSnapshot(candidate, sourceRevision, scratchParent, returns, allocation);
  const snapshot = {
    workspace: frozen.workspace,
    scratch: frozen.scratch,
    sourceSha256: frozen.sourceHash,
    inputFiles: frozen.inputFiles,
  };
  const selected = {
    ...binding(),
    sourceRevision,
    indexTree: frozen.indexTree,
    sourceSha256: frozen.sourceHash,
    returnsSha256: digest(JSON.stringify(returns)),
  };
  const registration = await registerCheckRunInvocation(selected, {
    stateDirectory: state,
    candidateWorkspace: candidate,
    snapshot,
    returns,
  });
  const options = { stateDirectory: state };
  const physical = { host: 'b', run: 'failed-original-run-70' };
  const native = { exitCode, lifetimeFailure: exitCode === 124, receiptSha256: '6'.repeat(64) };
  await markCheckRunQueued(registration.invocationId, registration.nonce, options);
  await beginCheckRunAllocation(registration.invocationId, registration.nonce, options);
  await allocateCheckRunPhysical(registration.invocationId, registration.nonce, physical.host, physical.run, options);
  await withCheckRunSpawnPermit(
    registration.invocationId,
    registration.nonce,
    physical.host,
    physical.run,
    () => undefined,
    options,
  );
  let final: CheckRunFinalSettlement | null = null;
  if (accept) {
    await markCheckRunNativeTerminal(
      registration.invocationId,
      registration.nonce,
      { ...physical, ...native },
      options,
    );
    final = createCheckRunFinalSettlement({
      invocationId: registration.invocationId,
      nonce: registration.nonce,
      binding: selected,
      physical,
      native,
      preparedInputs: sourceRejected
        ? {
            status: 'verified',
            sourceSha256: selected.sourceSha256,
            manifestSha256: '5'.repeat(64),
            fileCount: frozen.inputFiles.length,
            totalBytes: 1,
          }
        : { status: 'unavailable', sourceSha256: null, manifestSha256: null, fileCount: 0, totalBytes: 0 },
      returns: {
        status: returns.length ? 'missing' : 'empty',
        declarationsSha256: selected.returnsSha256,
        entries: [],
        missing: returns,
        failures: sourceRejected ? [] : ['original preparation produced no returned source'],
      },
      cleanup: {
        disposition: 'unknown',
        remote: 'verified',
        transportChild: 'reaped',
        source: 'verified',
        localWorktree: 'retained',
        failures: ['failed return recovery retains the local snapshot'],
        ...cleanup,
      },
      failures: {
        primary: sourceRejected
          ? ['candidate source changed while the command was active']
          : [`original native exit ${exitCode}`, 'prepared inputs unavailable'],
        cleanup: [],
      },
    });
    await acceptCheckRunFinalSettlement(encodeCheckRunFinalSettlement(final), options);
  }
  const record = await getCheckRunStatus(registration.invocationId, options);
  const decision = {
    abandonReturns: true,
    bindingSha256: checkRunBindingHash(record.binding),
    physical,
    native,
    finalSha256: record.finalCustody?.originalFinalSha256 ?? '7'.repeat(64),
  };
  return { candidate, repository, priorOutput, snapshot, registration, options, final, record, decision };
}

test('explicit failed snapshot discard retains native70, missing returns and immutable non-green final', async () => {
  const f = await failedSnapshotFixture();
  expect(basename(f.snapshot.scratch)).toMatch(
    /^check-run-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[A-Za-z0-9]{6}$/i,
  );
  expect(checkRunSnapshotReleaseKind(f.record)).toBeNull();
  const originalFinal = encodeCheckRunFinalSettlement(f.final!);
  const originalNative = f.record.native;
  writeFileSync(join(f.candidate, 'source.txt'), 'later caller work\n');
  git(f.candidate, ['add', 'source.txt']);
  git(f.candidate, ['commit', '-m', 'advance caller after the failed original']);
  const callerHead = git(f.candidate, ['rev-parse', 'HEAD']);
  expect(callerHead).not.toBe(f.record.binding.sourceRevision);
  const newerOutput = '{"newer":"subsequent generator output"}\n';
  writeFileSync(join(f.candidate, 'contracts/openapi.json'), newerOutput);
  const result = await discardRegisteredCheckRunFailedSnapshot(
    f.registration.invocationId,
    f.registration.nonce,
    true,
    f.options,
  );
  expect(result.snapshotCustody).toBe('removed');
  expect(existsSync(f.snapshot.workspace)).toBe(false);
  expect(existsSync(f.snapshot.scratch)).toBe(false);
  expect(readFileSync(join(f.candidate, 'contracts/openapi.json'), 'utf8')).toBe(newerOutput);
  expect(git(f.candidate, ['rev-parse', 'HEAD'])).toBe(callerHead);
  expect(result.binding).toEqual(f.record.binding);
  expect(result.returns).toEqual(f.record.returns);
  expect(result.finalCustody?.originalFinalSha256).toBe(f.record.finalCustody?.originalFinalSha256);
  expect(encodeCheckRunFinalSettlement(result.final!)).toBe(originalFinal);
  expect(result.native).toEqual(originalNative);
  expect(result.native?.exitCode).toBe(70);
  expect(result.final?.returns).toEqual(f.final!.returns);
  expect(result.phase).toBe('unknown');
  expect(result.finalCustody?.aggregate).not.toBe('settled');
  expect(checkRunSnapshotReleaseKind(result)).toBeNull();
});

test('explicit discard retires a source-rejected native success and preserves its final', async () => {
  const f = await failedSnapshotFixture(0, { source: 'changed' });
  const original = encodeCheckRunFinalSettlement(f.final!);
  writeFileSync(join(f.candidate, 'source.txt'), 'later caller work\n');
  expect(checkRunSnapshotReleaseKind(f.record)).toBeNull();

  const result = await discardRegisteredCheckRunFailedSnapshot(
    f.registration.invocationId,
    f.registration.nonce,
    true,
    f.options,
  );

  expect(result.phase).toBe('unknown');
  expect(result.snapshotCustody).toBe('removed');
  expect(existsSync(f.snapshot.workspace)).toBe(false);
  expect(encodeCheckRunFinalSettlement(result.final!)).toBe(original);
  expect(readFileSync(join(f.candidate, 'source.txt'), 'utf8')).toBe('later caller work\n');
});

test('source-rejected native success with missing workdir returns needs exact published source', async () => {
  const returns = ['apps/web/dist', 'apps/web/.wrangler'];
  const coverageDocument = 'apps/web/.storybook/coverage/README.md';
  const f = await failedSnapshotFixture(0, { source: 'changed', failures: [] }, true, {
    separateCandidate: true,
    returnPaths: returns,
    sourceRejectedReturns: true,
    coverageDocument,
  });
  const omitted = join(f.snapshot.workspace, coverageDocument);
  expect(git(f.snapshot.workspace, ['ls-files', '--', coverageDocument])).toBe(coverageDocument);
  expect(f.snapshot.inputFiles).not.toContain(coverageDocument);
  expect(existsSync(omitted)).toBe(false);
  const original = encodeCheckRunFinalSettlement(f.final!);
  const { sourceRevision } = f.record.binding;
  const discard = (publishedSource?: string) =>
    discardRegisteredCheckRunFailedSnapshot(
      f.registration.invocationId,
      f.registration.nonce,
      true,
      publishedSource === undefined ? f.options : { ...f.options, publishedSource },
    );

  await expect(discard()).rejects.toThrow('differs from the original binding or result');
  writeFileSync(join(f.repository, 'other.txt'), 'unrelated published source\n');
  git(f.repository, ['add', 'other.txt']);
  git(f.repository, ['commit', '-m', 'covering branch base']);
  const unrelated = git(f.repository, ['rev-parse', 'HEAD']);
  git(f.repository, ['update-ref', 'refs/remotes/origin/dev', unrelated]);
  await expect(discard(unrelated)).rejects.toThrow('not exact source retained in origin/dev history');
  git(f.repository, ['cherry-pick', sourceRevision]);
  const published = git(f.repository, ['rev-parse', 'HEAD']);
  await expect(discard(published)).rejects.toThrow('not exact source retained in origin/dev history');
  git(f.repository, ['worktree', 'remove', '--', f.candidate]);

  // Reviewed retirement needs the original commit in dev history. Explicit discard also accepts its exact replay.
  git(f.repository, ['update-ref', 'refs/remotes/origin/dev', sourceRevision]);
  const review = () => retireReviewedSnapshot(f.record, [sourceRevision], false);
  unlinkSync(join(f.snapshot.workspace, 'source.txt'));
  await expect(review()).rejects.toThrow('every working file needs exact published coverage');
  git(f.snapshot.workspace, ['restore', '--', 'source.txt']);
  writeFileSync(omitted, 'new local notes\n');
  await expect(review()).rejects.toThrow('every working file needs exact published coverage');
  await expect(discard(sourceRevision)).rejects.toThrow('not exact source retained in origin/dev history');
  expect(readFileSync(omitted, 'utf8')).toBe('new local notes\n');
  unlinkSync(omitted);
  await review();
  git(f.repository, ['update-ref', 'refs/remotes/origin/dev', published]);

  const returnStage = join(f.snapshot.scratch, 'returns');
  mkdirSync(returnStage);
  const recovered = join(returnStage, 'recovered.txt');
  writeFileSync(recovered, 'a subsequent recovery may own these bytes\n');
  await expect(discard(published)).rejects.toThrow('retained output custody');
  expect(existsSync(f.snapshot.workspace)).toBe(true);
  expect(existsSync(recovered)).toBe(true);
  rmSync(recovered);

  const retired = spawnSync(
    process.execPath,
    [
      join(import.meta.dir, 'check-run-settlement.ts'),
      'discard-failed-snapshot',
      f.registration.invocationId,
      '--nonce',
      f.registration.nonce,
      '--abandon-returns',
      '--published-source',
      published,
      '--state-dir',
      f.options.stateDirectory,
    ],
    { encoding: 'utf8', timeout: 30_000 },
  );
  expect(retired.status, retired.stderr).toBe(0);
  const result = await getCheckRunStatus(f.registration.invocationId, f.options);
  expect(result.snapshotCustody).toBe('removed');
  expect(result.phase).toBe('unknown');
  expect(result.native).toEqual(f.record.native);
  expect(result.returns).toEqual(returns);
  expect(encodeCheckRunFinalSettlement(result.final!)).toBe(original);
  expect(existsSync(f.snapshot.scratch)).toBe(false);
});

test('failed snapshot discard accepts an absent candidate after timing returns are abandoned', async () => {
  const returnPaths = ['apps/web/.cache/check-timings.json'];
  const f = await failedSnapshotFixture(1, {}, true, { separateCandidate: true, returnPaths });
  git(f.repository, ['worktree', 'remove', '--', f.candidate]);
  const discard = () =>
    discardRegisteredCheckRunFailedSnapshot(f.registration.invocationId, f.registration.nonce, true, f.options);

  mkdirSync(f.candidate);
  git(f.candidate, ['init', '-b', 'main']);
  await expect(discard()).rejects.toThrow('snapshot directory is outside the recorded candidate Git repository');
  expect(existsSync(f.snapshot.workspace)).toBe(true);
  rmSync(f.candidate, { recursive: true });

  const result = await discard();
  expect(result.snapshotCustody).toBe('removed');
  expect(existsSync(f.snapshot.scratch)).toBe(false);
  expect(result.returns).toEqual(returnPaths);
  expect(result.native?.exitCode).toBe(1);
  expect(result.final).toEqual(f.final);
});

test('failed snapshot discard refuses absent abandonment and changed nonce, binding, physical or native identity', async () => {
  const f = await failedSnapshotFixture();
  let removals = 0;
  const remove = () => {
    removals++;
  };
  await expect(
    discardCheckRunFailedSnapshot(f.registration.invocationId, randomUUID(), f.decision, remove, f.options),
  ).rejects.toThrow('nonce');
  for (const decision of [
    { ...f.decision, abandonReturns: false },
    { ...f.decision, bindingSha256: '8'.repeat(64) },
    { ...f.decision, physical: { ...f.decision.physical, run: 'replacement-run' } },
    { ...f.decision, native: { ...f.decision.native, exitCode: 1 } },
    { ...f.decision, native: { ...f.decision.native, receiptSha256: '9'.repeat(64) } },
    { ...f.decision, finalSha256: '0'.repeat(64) },
  ])
    await expect(
      discardCheckRunFailedSnapshot(f.registration.invocationId, f.registration.nonce, decision, remove, f.options),
    ).rejects.toThrow();
  expect(removals).toBe(0);
  expect((await getCheckRunStatus(f.registration.invocationId, f.options)).snapshotCustody).toBe('owned');
  expect(existsSync(f.snapshot.workspace)).toBe(true);
});

test('failed snapshot discard refuses success, active work and unknown remote, transport or source cleanup', async () => {
  const cases = [
    await failedSnapshotFixture(0),
    await failedSnapshotFixture(70, {}, false),
    await failedSnapshotFixture(70, { remote: 'unknown' }),
    await failedSnapshotFixture(70, { transportChild: 'unknown' }),
    await failedSnapshotFixture(70, { source: 'unknown' }),
  ];
  for (const f of cases) {
    let removals = 0;
    await expect(
      discardCheckRunFailedSnapshot(
        f.registration.invocationId,
        f.registration.nonce,
        f.decision,
        () => {
          removals++;
        },
        f.options,
      ),
    ).rejects.toThrow();
    expect(removals).toBe(0);
    expect(existsSync(f.snapshot.workspace)).toBe(true);
    expect((await getCheckRunStatus(f.registration.invocationId, f.options)).snapshotCustody).toBe('owned');
  }
});

test.each([
  ['live-same', 'verified'],
  ['unknown', 'verified'],
  ['gone-or-replaced', 'changed'],
  ['gone-or-replaced', 'verified'],
] as const)(
  'exact cleanup with transport %s and source %s gates failed lifetime snapshot discard',
  async (identity, source) => {
    const f = await failedSnapshotFixture(124, { remote: 'unknown', source });
    const physical = f.record.physical!;
    const receive = precommandCleanup();
    const remote = { ...receive, ...physical, cleanup: { ...receive.cleanup, ...physical } };
    const evidence = reconcileCheckRunPhysicalCleanup(physical, f.record, remote, identity);
    if (evidence.disposition !== 'physical-cleanup') throw new Error('expected exact remote cleanup observation');
    const observed = await acceptCheckRunPhysicalCleanup(f.record.invocationId, evidence.observation, f.options);
    expect(observed.phase).toBe('unknown');
    expect(observed.final).toEqual(f.final);
    expect(observed.snapshotCustody).toBe('owned');
    const discard = discardRegisteredCheckRunFailedSnapshot(f.record.invocationId, f.record.nonce, true, f.options);
    if (identity !== 'gone-or-replaced') {
      await expect(discard).rejects.toThrow('cleanup is unverified');
      expect(existsSync(f.snapshot.workspace)).toBe(true);
    } else {
      const discarded = await discard;
      expect(discarded.snapshotCustody).toBe('removed');
      expect(discarded.phase).toBe('unknown');
      expect(discarded.final).toEqual(f.final);
      expect(discarded.native).toEqual(observed.native);
      expect(existsSync(f.snapshot.workspace)).toBe(false);
    }
  },
);

test('failed snapshot removal failure retains exact ownership and can retry ordinary Git cleanup', async () => {
  const f = await failedSnapshotFixture();
  await expect(
    discardCheckRunFailedSnapshot(
      f.registration.invocationId,
      f.registration.nonce,
      f.decision,
      () => {
        throw new Error('owned removal unavailable');
      },
      f.options,
    ),
  ).rejects.toThrow('owned removal unavailable');
  const retained = await getCheckRunStatus(f.registration.invocationId, f.options);
  expect(retained.snapshotCustody).toBe('owned');
  expect(retained.final).toEqual(f.final);
  expect(existsSync(f.snapshot.workspace)).toBe(true);
  const retried = await discardRegisteredCheckRunFailedSnapshot(
    f.registration.invocationId,
    f.registration.nonce,
    true,
    f.options,
  );
  expect(retried.snapshotCustody).toBe('removed');
  expect(retried.final).toEqual(f.final);
});

test('failed snapshot discard refuses modified source and a replacement directory at the registered worktree path', async () => {
  const changed = await failedSnapshotFixture(70, { source: 'changed' });
  writeFileSync(join(changed.snapshot.workspace, 'source.txt'), 'new local source must survive\n');
  await expect(
    discardRegisteredCheckRunFailedSnapshot(
      changed.registration.invocationId,
      changed.registration.nonce,
      true,
      changed.options,
    ),
  ).rejects.toThrow('source identity changed');
  expect(existsSync(changed.snapshot.workspace)).toBe(true);
  expect((await getCheckRunStatus(changed.registration.invocationId, changed.options)).snapshotCustody).toBe('owned');
  const replaced = await failedSnapshotFixture();
  git(replaced.candidate, ['worktree', 'remove', '--force', replaced.snapshot.workspace]);
  mkdirSync(replaced.snapshot.workspace);
  writeFileSync(join(replaced.snapshot.workspace, 'replacement.txt'), 'not owned by the failed attempt\n');
  await expect(
    discardRegisteredCheckRunFailedSnapshot(
      replaced.registration.invocationId,
      replaced.registration.nonce,
      true,
      replaced.options,
    ),
  ).rejects.toThrow();
  expect(readFileSync(join(replaced.snapshot.workspace, 'replacement.txt'), 'utf8')).toBe(
    'not owned by the failed attempt\n',
  );
  expect((await getCheckRunStatus(replaced.registration.invocationId, replaced.options)).snapshotCustody).toBe('owned');
});

test('a second failed discard waits for the original invocation fence and cannot remove after custody changed', async () => {
  const f = await failedSnapshotFixture();
  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let removals = 0;
  const first = discardCheckRunFailedSnapshot(
    f.registration.invocationId,
    f.registration.nonce,
    f.decision,
    async () => {
      removals++;
      enter();
      await held;
      git(f.candidate, ['worktree', 'remove', '--force', f.snapshot.workspace]);
      rmSync(f.snapshot.scratch, { recursive: true, force: true });
    },
    f.options,
  );
  await Promise.race([
    entered,
    first.then(() => {
      throw new Error('first discard completed before entering the owned removal callback');
    }),
  ]);
  let secondOutcome: Promise<PromiseSettledResult<unknown>> | undefined;
  try {
    const second = discardCheckRunFailedSnapshot(
      f.registration.invocationId,
      f.registration.nonce,
      f.decision,
      () => {
        removals++;
      },
      f.options,
    );
    // Observe immediately, but consume no pending assertion while the first owner holds the fence.
    secondOutcome = second.then(
      (value) => ({ status: 'fulfilled' as const, value }),
      (reason: unknown) => ({ status: 'rejected' as const, reason }),
    );
    expect(removals).toBe(1);
    release();
    expect((await first).snapshotCustody).toBe('removed');
    const outcome = await secondOutcome;
    expect(outcome.status).toBe('rejected');
    if (outcome.status !== 'rejected') throw new Error('second discard bypassed changed snapshot custody');
    expect(outcome.reason).toBeInstanceOf(Error);
    expect(String(outcome.reason)).toContain('retained terminal custody');
    expect(removals).toBe(1);
  } finally {
    release();
    await first.catch(() => undefined);
    await secondOutcome;
  }
});

test('failed snapshot CLI requires the original nonce and explicit return abandonment and reports the failed original', async () => {
  const f = await failedSnapshotFixture();
  const maintenance = spawnSync(
    process.execPath,
    [settlementCli, 'maintain', '--limit', '1', '--state-dir', f.options.stateDirectory],
    {
      encoding: 'utf8',
      timeout: 30_000,
    },
  );
  expect(maintenance.error).toBeUndefined();
  expect(maintenance.signal).toBeNull();
  expect(maintenance.status, maintenance.stderr).toBe(0);
  expect(JSON.parse(maintenance.stdout).accounting.removed).toBe(0);
  expect((await getCheckRunStatus(f.registration.invocationId, f.options)).snapshotCustody).toBe('owned');
  const argv = [settlementCli, 'discard-failed-snapshot', f.registration.invocationId, '--nonce', f.registration.nonce];
  const rejected = spawnSync(process.execPath, [...argv, '--state-dir', f.options.stateDirectory], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  expect(rejected.error).toBeUndefined();
  expect(rejected.signal).toBeNull();
  expect(rejected.status).toBe(2);
  expect(rejected.stderr).toContain('--abandon-returns');
  expect(existsSync(f.snapshot.workspace)).toBe(true);
  const retired = spawnSync(process.execPath, [...argv, '--abandon-returns', '--state-dir', f.options.stateDirectory], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  expect(retired.error).toBeUndefined();
  expect(retired.signal).toBeNull();
  expect(retired.status, retired.stderr).toBe(0);
  const record = JSON.parse(retired.stdout);
  expect(record.snapshotCustody).toBe('removed');
  expect(record.native.exitCode).toBe(70);
  expect(record.final).toEqual(f.final);
  expect(record.final.returns.status).toBe('missing');
  expect(record.phase).toBe('unknown');
});

test('failed snapshot discard admits the exact prepared allocation path produced by prepareCandidateSnapshot', async () => {
  const name = `check-run-${randomUUID()}`;
  const f = await failedSnapshotFixture(70, {}, true, { allocatedScratchName: name });
  expect(basename(f.snapshot.scratch)).toBe(name);
  const result = await discardRegisteredCheckRunFailedSnapshot(
    f.registration.invocationId,
    f.registration.nonce,
    true,
    f.options,
  );
  expect(result.snapshotCustody).toBe('removed');
  expect(existsSync(f.snapshot.workspace)).toBe(false);
  expect(existsSync(f.snapshot.scratch)).toBe(false);
  expect(result.final).toEqual(f.final);
  expect(result.native?.exitCode).toBe(70);
  expect(result.phase).toBe('unknown');
});

test('failed snapshot discard rejects unsupported suffixes even for registered source-matching Git worktrees', async () => {
  const stem = `check-run-${randomUUID()}`;
  for (const name of [`${stem}-`, `${stem}-abc12`, `${stem}-abc1234`, `${stem}-abc_12`, `${stem}-abc123-extra`]) {
    const f = await failedSnapshotFixture(70, {}, true, { allocatedScratchName: name });
    expect(git(f.snapshot.workspace, ['rev-parse', 'HEAD'])).toBe(f.record.binding.sourceRevision);
    await expect(
      discardRegisteredCheckRunFailedSnapshot(f.registration.invocationId, f.registration.nonce, true, f.options),
    ).rejects.toThrow('retained snapshot path does not match an exact check-run worktree');
    expect(existsSync(f.snapshot.workspace)).toBe(true);
    expect(existsSync(f.snapshot.scratch)).toBe(true);
    const retained = await getCheckRunStatus(f.registration.invocationId, f.options);
    expect(retained.snapshotCustody).toBe('owned');
    expect(retained.final).toEqual(f.final);
  }
});
