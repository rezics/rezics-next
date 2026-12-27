/** Keep evidence from an ended check independently of its disposable Git checkout. */
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, realpathSync, rmdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CHECK_ARTIFACTS_MAX_BYTES, CHECK_ARTIFACTS_MAX_FILES, artifactRelativePath } from './check-artifacts.ts';
import { readOutputTreeFile, safeOutputTreePath } from './check-output-tree.ts';
import { reviewLocalSnapshotSource } from './check-run.ts';
import {
  parseUniqueJson,
  readPrivateFile,
  writeNewPrivateFile,
  syncDirectory,
  type CheckRunInvocationRecord,
  type CheckRunReturnedArtifact,
} from './check-run-settlement.ts';
import { gitList } from './check-source.ts';
import { HARD_RUN_LIFETIME_MS } from './remote-check.ts';

const manifestLimit = 1024 * 1024;
const maxFiles = 2 * CHECK_ARTIFACTS_MAX_FILES + 128;
const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
const exists = (path: string) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

type LocalCopy = {
  directory: string;
  repository: string;
  invocationId: string;
  record: CheckRunInvocationRecord | null;
  reason: 'cleaned-without-result' | 'undelivered-outputs' | 'incomplete-copy' | 'removed';
  lockFd: number;
  apply: string | undefined;
};

type SavedFile = { path: string; size: number; sha256: string; mode: number };

function directoryIdentity(path: string, privateMode: boolean) {
  const info = lstatSync(path);
  if (
    !info.isDirectory() ||
    info.uid !== process.getuid?.() ||
    (privateMode && (info.mode & 0o077) !== 0) ||
    realpathSync(path) !== path
  )
    throw new Error('check-run: local retirement needs the exact owner directory');
  return { device: info.dev, inode: info.ino };
}

function verifyArchive(directory: string, files: SavedFile[]) {
  if (!Array.isArray(files) || files.length > maxFiles) throw new Error('check-run: invalid local evidence count');
  let remaining = CHECK_ARTIFACTS_MAX_BYTES;
  for (const { size, sha256 } of files) {
    if (!/^[0-9a-f]{64}$/.test(sha256) || !Number.isSafeInteger(size) || size < 0 || size > remaining)
      throw new Error('check-run: invalid local evidence entry');
    const bytes = readPrivateFile(join(directory, sha256), size, 'local evidence');
    if (bytes.length !== size || hash(bytes) !== sha256) throw new Error('check-run: saved evidence changed');
    remaining -= size;
  }
}

function assertUnregistered(repository: string, workspace: string) {
  const registrations = gitList(repository, ['worktree', 'list', '--porcelain', '-z']);
  if (exists(workspace) || registrations.includes(`worktree ${workspace}`))
    throw new Error('check-run: local retirement could not verify both Git and directory removal');
}

/** One bounded catalogue. Staged replicas must agree, and never count as authenticated delivery. */
function evidence(scratch: string, working: string[], ignored: string[], record: CheckRunInvocationRecord | null) {
  const files: SavedFile[] = [];
  const entries = record?.final?.returns.entries ?? [];
  const originals = new Map(entries.map((entry) => [entry.path, entry]));
  const run = record?.physical?.run;
  let remaining = CHECK_ARTIFACTS_MAX_BYTES;
  const add = (path: string) => {
    if (files.length >= maxFiles) throw new Error('check-run: too many local evidence files');
    if (path.split('/').includes('.vault')) throw new Error('check-run: refusing private vault input');
    const absolute = safeOutputTreePath(scratch, path);
    const bytes = readOutputTreeFile(scratch, path, remaining);
    const mode = lstatSync(absolute).mode & 0o777;
    files.push({ path, size: bytes.length, sha256: hash(bytes), mode });
    remaining -= bytes.length;
  };
  if (record) add('caller-return-state.json');
  for (const path of working) add(`workspace/${artifactRelativePath(path)}`);
  for (const path of ignored) {
    const entry = originals.get(path);
    const runFile =
      run &&
      (path === `.temp/remote-check/receipts/${run}/physical-resources.json` ||
        path === `.temp/check-host/source-manifest-${run}.json` ||
        path.startsWith(`.temp/remote-check-git-${run}-`));
    if (!runFile && !entry) throw new Error('check-run: unreviewed ignored file in the local copy');
    add(`workspace/${artifactRelativePath(path)}`);
    if (entry) {
      const actual = files.at(-1)!;
      if (entry.size !== actual.size || entry.sha256 !== actual.sha256)
        throw new Error('check-run: original output differs from its recorded inventory');
      originals.delete(path);
    }
  }
  if (
    originals.size ||
    entries.some(({ path }) => !record?.returns.some((root) => path === root || path.startsWith(`${root}/`))) ||
    record?.returns.some((root) => !entries.some(({ path }) => path === root || path.startsWith(`${root}/`)))
  )
    throw new Error('check-run: local copies do not cover the original output inventory');

  return { files, staged: checkScratch(scratch, files, entries) };
}

// Git can finish removing the workspace just before the driver dies. Recheck every surviving
// caller receipt and staged replica against the pinned copy before completing that same removal.
function checkScratch(scratch: string, files: SavedFile[], entries: CheckRunReturnedArtifact[], remove = false) {
  const approved = new Map<string, CheckRunReturnedArtifact>();
  const directories = new Set<string>();
  const caller = files.find(({ path }) => path === 'caller-return-state.json');
  if (caller) approved.set(caller.path, caller);
  for (const name of ['returns', 'reconciled-returns']) {
    if (entries.length) directories.add(name);
    for (const entry of entries) {
      const path = join(name, entry.path);
      approved.set(path, entry);
      for (let parent = dirname(path); parent !== '.'; parent = dirname(parent)) directories.add(parent);
    }
  }
  const replicas: string[] = [];
  const visit = (parent: string) => {
    for (const child of readdirSync(join(scratch, parent)).sort()) {
      const path = join(parent, child);
      if (!remove && path === 'workspace') continue;
      const absolute = safeOutputTreePath(scratch, path);
      const expected = approved.get(path);
      if (directories.has(path) && lstatSync(absolute).isDirectory()) {
        visit(path);
        if (remove) rmdirSync(absolute);
      } else {
        if (!expected || hash(readOutputTreeFile(scratch, path, expected.size)) !== expected.sha256)
          throw new Error('check-run: unexpected scratch entry or staged output differs from the original inventory');
        replicas.push(path);
        if (remove) unlinkSync(absolute);
      }
    }
  };
  visit('');
  if (remove) rmdirSync(scratch);
  return replicas;
}

export async function retireLocalCopy({
  directory,
  invocationId,
  repository,
  record,
  reason,
  lockFd,
  apply,
}: LocalCopy) {
  const scratch = join(repository, '.temp', `check-run-${invocationId}`);
  const workspace = join(scratch, 'workspace');
  const archive = join(directory, `${invocationId}.local`);
  const binding = {
    schema: 1,
    invocationId,
    workspace,
    state: directoryIdentity(directory, true),
    recordSha256: record ? hash(JSON.stringify(record)) : null,
  };
  const finish = (files: SavedFile[], original: { scratch: ReturnType<typeof directoryIdentity> }) => {
    assertUnregistered(repository, workspace);
    if (!exists(scratch)) return;
    const current = directoryIdentity(scratch, true);
    if (current.device !== original.scratch.device || current.inode !== original.scratch.inode)
      throw new Error('check-run: local scratch directory was replaced');
    checkScratch(scratch, files, record?.final?.returns.entries ?? [], true);
  };
  if (!exists(workspace)) {
    if (!apply || (record?.localRetirementSha256 && record.localRetirementSha256 !== apply))
      throw new Error('check-run: missing local checkout without a matching pinned review');
    const manifestPath = join(archive, `manifest-${apply}.json`);
    directoryIdentity(archive, true);
    const bytes = readPrivateFile(manifestPath, manifestLimit, 'local retirement manifest');
    const saved = parseUniqueJson(bytes.toString('utf8')) as {
      binding: typeof binding;
      files: SavedFile[];
      identity: { scratch: ReturnType<typeof directoryIdentity> };
    };
    if (
      hash(bytes) !== apply ||
      saved.binding.workspace !== workspace ||
      saved.binding.invocationId !== invocationId ||
      JSON.stringify(saved.binding.state) !== JSON.stringify(binding.state) ||
      (!record?.localRetirementSha256 && saved.binding.recordSha256 !== binding.recordSha256)
    )
      throw new Error('check-run: missing local checkout without a matching pinned review');
    verifyArchive(archive, saved.files);
    finish(saved.files, saved.identity);
    return { invocationId, workspace, digest: apply, disposition: 'removed', manifestPath };
  }
  if (reason === 'removed') throw new Error('check-run: local retirement cannot remove a replacement checkout');
  const identity = () => ({
    scratch: directoryIdentity(scratch, true),
    workspace: directoryIdentity(workspace, false),
  });
  const original = identity();
  if (reason !== 'undelivered-outputs') {
    const cutoff = Date.now() - HARD_RUN_LIFETIME_MS;
    if (!(lstatSync(scratch).ctimeMs < cutoff) || (record && !(Date.parse(record.updatedAt) < cutoff)))
      throw new Error('check-run: incomplete copy is still within the maximum run lifetime');
  }
  const source = await reviewLocalSnapshotSource(repository, invocationId, record);
  if (reason !== 'undelivered-outputs' && source.working.length)
    throw new Error('check-run: an interrupted copy must have no working edits');
  const inspect = () => evidence(scratch, source.working, source.transient, record);
  const { files, staged } = inspect();
  const manifest = { binding, reason, identity: original, head: source.head, working: source.working, files, staged };
  const bytes = Buffer.from(JSON.stringify(manifest) + '\n');
  const digest = hash(bytes);
  const manifestPath = join(archive, `manifest-${digest}.json`);
  const review = { invocationId, workspace, reason, head: source.head, digest, files, manifestPath };
  if (!apply) return { ...review, disposition: 'ready' };
  if (apply !== digest) throw new Error('check-run: review changed before local retirement');
  if (!exists(archive)) mkdirSync(archive, { mode: 0o700 });
  directoryIdentity(archive, true);
  syncDirectory(directory);
  for (const { path, size, sha256 } of files) {
    const target = join(archive, sha256);
    if (exists(target)) continue;
    const payload = readOutputTreeFile(scratch, path, size);
    if (hash(payload) !== sha256) throw new Error('check-run: local evidence changed during preservation');
    writeNewPrivateFile(target, payload, size, 'local evidence');
  }
  verifyArchive(archive, files);
  source.assertCurrent();
  if (
    JSON.stringify(directoryIdentity(directory, true)) !== JSON.stringify(binding.state) ||
    JSON.stringify(identity()) !== JSON.stringify(original) ||
    JSON.stringify(inspect()) !== JSON.stringify({ files, staged })
  )
    throw new Error('check-run: changed local evidence or pinned retirement');
  if (!exists(manifestPath)) writeNewPrivateFile(manifestPath, bytes, manifestLimit, 'local retirement manifest');
  if (!readPrivateFile(manifestPath, manifestLimit, 'local retirement manifest').equals(bytes))
    throw new Error('check-run: pinned local retirement changed');
  source.remove(lockFd);
  finish(files, original);
  return { ...review, disposition: 'removed' };
}
