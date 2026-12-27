import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, realpathSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isCheckId } from './check-custody.ts';
import { CheckRunUnavailable, git } from './check-source.ts';
import {
  CHECK_RUN_PREPARED_DESCRIPTOR_MAX_BYTES,
  checkRunPreparationIntentFile,
  parseUniqueJson,
  readPrivateFile,
  removePrivateFileReference,
  validateCheckRunPreparationIntent,
  writeNewPrivateFile,
  type CheckRunPreparationIntent,
  type CheckRunStateOptions,
} from './check-run-settlement.ts';

const driverRoot = resolve(import.meta.dir, '..');
const label = 'preparation journal';

export function checkRunPreparationJournalFile(invocationId: string, trustedRoot = driverRoot): string {
  if (!isCheckId(invocationId)) throw new CheckRunUnavailable('check-run: invalid preparation id');
  return join(trustedRoot, '.temp', 'check-run-preparations', `${invocationId.toLowerCase()}.json`);
}

/** Hold the same open file description in the producer and its Git writers, even if the producer is killed. */
export async function withCheckRunPreparationFence<T>(
  invocationId: string,
  operation: (lockFd: number) => T | Promise<T>,
  trustedRoot = driverRoot,
): Promise<T> {
  const directory = dirname(checkRunPreparationJournalFile(invocationId, trustedRoot));
  const parent = dirname(directory);
  if (realpathSync(trustedRoot) !== trustedRoot)
    throw new CheckRunUnavailable('check-run: driver root is not canonical');
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  if (realpathSync(parent) !== parent) throw new CheckRunUnavailable('check-run: preparation root is not canonical');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stats = lstatSync(directory);
  if (!stats.isDirectory() || (stats.mode & 0o077) !== 0 || stats.uid !== process.getuid?.())
    throw new CheckRunUnavailable('check-run: preparation journal directory is not private');
  const path = join(directory, `${invocationId.toLowerCase()}.lock`);
  const fd = openSync(path, constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  try {
    const held = fstatSync(fd);
    if (!held.isFile() || held.nlink !== 1 || held.uid !== stats.uid || (held.mode & 0o077) !== 0 || held.size !== 0)
      throw new CheckRunUnavailable('check-run: preparation lock is not an empty private file');
    const lock = Bun.spawnSync(['flock', '-n', '-E', '75', '0'], {
      stdin: fd,
      stdout: 'ignore',
      stderr: 'pipe',
      timeout: 5_000,
    });
    if (lock.exitCode === 75) throw new CheckRunUnavailable('check-run: preparation is busy');
    if (lock.exitCode !== 0) throw new CheckRunUnavailable('check-run: preparation lock unavailable');
    const assertCurrent = () => {
      const current = lstatSync(path);
      if (current.dev !== held.dev || current.ino !== held.ino || current.nlink !== 1)
        throw new CheckRunUnavailable('check-run: preparation lock changed');
    };
    assertCurrent();
    try {
      return await operation(fd);
    } finally {
      assertCurrent();
      unlinkSync(path);
    }
  } finally {
    closeSync(fd);
  }
}

function preparationStateIdentity(directory: string) {
  const { dev, ino } = lstatSync(directory, { bigint: true });
  if (realpathSync(directory) !== directory)
    throw new CheckRunUnavailable('check-run: preparation state directory is not canonical');
  return `${dev}:${ino}`;
}

export function writePreparationJournal(
  intent: CheckRunPreparationIntent,
  stateDirectory: string,
  sourceRevision: string,
): void {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(sourceRevision))
    throw new CheckRunUnavailable('check-run: invalid preparation revision');
  const common = git(intent.candidateWorkspace, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const file = checkRunPreparationJournalFile(intent.invocationId);
  const stateIdentity = preparationStateIdentity(stateDirectory);
  const bytes = Buffer.from(
    `${JSON.stringify({ schema: 1, intent, stateDirectory, stateIdentity, common, sourceRevision })}\n`,
  );
  writeNewPrivateFile(file, bytes, CHECK_RUN_PREPARED_DESCRIPTOR_MAX_BYTES, label);
}

export function readPreparationJournal(invocationId: string, stateDirectory: string, trustedRoot = driverRoot) {
  const file = checkRunPreparationJournalFile(invocationId, trustedRoot);
  if (!lstatSync(file).isFile()) throw new CheckRunUnavailable('check-run: invalid preparation journal file');
  const raw = readPrivateFile(file, CHECK_RUN_PREPARED_DESCRIPTOR_MAX_BYTES, label);
  const value = parseUniqueJson(raw.toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CheckRunUnavailable('check-run: invalid preparation journal');
  const data = value as Record<string, unknown>;
  const { sourceRevision, common } = data;
  const intent = validateCheckRunPreparationIntent(data.intent);
  if (
    data.schema !== 1 ||
    Object.keys(data).length !== 6 ||
    data.stateDirectory !== stateDirectory ||
    data.stateIdentity !== preparationStateIdentity(stateDirectory) ||
    typeof common !== 'string' ||
    resolve(common) !== common ||
    typeof sourceRevision !== 'string' ||
    !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(sourceRevision) ||
    intent.invocationId !== invocationId.toLowerCase() ||
    intent.snapshot.scratch !== join(trustedRoot, '.temp', `check-run-${intent.invocationId}`) ||
    intent.snapshot.sourceSha256 !== null ||
    intent.snapshot.inputFiles.length
  )
    throw new CheckRunUnavailable('check-run: preparation journal differs from the selected state or allocation');
  const reference = {
    file: checkRunPreparationIntentFile(intent.descriptor),
    sha256: createHash('sha256')
      .update(`${JSON.stringify(intent)}\n`)
      .digest('hex'),
  };
  const journal = { file, sha256: createHash('sha256').update(raw).digest('hex') };
  return {
    intent,
    reference,
    common,
    sourceRevision,
    discard: (options: CheckRunStateOptions) =>
      removePrivateFileReference(journal, CHECK_RUN_PREPARED_DESCRIPTOR_MAX_BYTES, label, options),
  };
}
