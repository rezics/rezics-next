import type { SaveSelection } from '@rezics/launcher-contract';
import { lstat, readdir, rm, rmdir } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import * as v from 'valibot';
import { moveDirectoryIfVacant, type LinuxDirectoryRename } from './directory-move.ts';
import { hashSaveTree } from './save-tree.ts';
import { isPortableSaveName } from './saved-worlds.ts';
import { checkLocalDirectory, fileInfo, isMissing, readJson } from './storage.ts';
import type { SaveRoot } from './saves.ts';

const invalidJournal = 'The interrupted save restore could not be verified. Its files were kept.';
const changedDirectory =
  'A directory changed outside Launcher during the interrupted save restore. Its files were kept.';
const changedContents =
  'Save contents changed during restore. The journal and remaining files were kept. Preserve all copies before retrying.';
const sha256 = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u));
const operationId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const directoryId = v.strictObject({
  device: v.pipe(v.string(), v.regex(/^\d+$/u)),
  inode: v.pipe(v.string(), v.regex(/^\d+$/u)),
});
const state = v.picklist(['staging', 'moving', 'installed']);
const selectionShape = v.strictObject({
  kind: v.literal('world'),
  id: v.pipe(v.string(), v.check(isPortableSaveName)),
});
const currentItem = v.strictObject({
  rootId: v.string(),
  target: v.string(),
  before: v.nullable(directoryId),
  parent: v.exactOptional(directoryId),
  incoming: v.exactOptional(directoryId),
  stagingDirectory: v.exactOptional(directoryId),
  incomingSha256: v.exactOptional(sha256),
  beforeSha256: v.exactOptional(sha256),
});
const currentJournal = v.strictObject({
  version: v.literal(3),
  operation: v.pipe(v.string(), v.regex(operationId)),
  phase: state,
  selection: v.exactOptional(selectionShape),
  items: v.pipe(v.array(currentItem), v.minLength(1), v.maxLength(8)),
});

export type SaveRoots = (selection?: SaveSelection) => Promise<SaveRoot[]>;
export type SaveRestoreJournal = v.InferOutput<typeof currentJournal>;
type DirectoryIdentity = v.InferOutput<typeof directoryId>;
type RecoveryItem = SaveRestoreJournal['items'][number] & { stage: string };

export function restoreStage(target: string, operation: string, index: number): string {
  return join(dirname(target), `.rezics-restore-${operation}-${index}`);
}

export async function restoreDirectory(path: string): Promise<DirectoryIdentity | null> {
  const info = await lstat(path, { bigint: true }).catch((error: unknown) => {
    if (isMissing(error)) return null;
    throw error;
  });
  if (!info) return null;
  if (!info.isDirectory()) throw new Error('A save restore directory is unavailable or is a link.');
  return { device: info.dev.toString(), inode: info.ino.toString() };
}

function sameDirectory(a: DirectoryIdentity | null, b: DirectoryIdentity | null | undefined) {
  return a === b || Boolean(a && b && a.device === b.device && a.inode === b.inode);
}

export async function confirmRestoreDirectory(path: string, expected: DirectoryIdentity | null) {
  if (!sameDirectory(await restoreDirectory(path), expected)) throw new Error(changedDirectory);
}

async function moveVacantRestoreDirectory(source: string, destination: string, linuxRename?: LinuxDirectoryRename) {
  try {
    await moveDirectoryIfVacant(source, destination, linuxRename);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST' || (await fileInfo(destination))) {
      throw new Error(changedDirectory);
    }
    throw error;
  }
}

export async function moveRestoreDirectory(
  source: string,
  destination: string,
  expected: DirectoryIdentity,
  linuxRename?: LinuxDirectoryRename,
) {
  await confirmRestoreDirectory(source, expected);
  await moveVacantRestoreDirectory(source, destination, linuxRename);
  if (!sameDirectory(await restoreDirectory(destination), expected)) {
    await moveVacantRestoreDirectory(destination, source, linuxRename);
    throw new Error(changedDirectory);
  }
}

function isInside(path: string, other: string) {
  const child = relative(path, other);
  return !isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep);
}

function samePath(persisted: string, expected: string) {
  return isAbsolute(persisted) && resolve(persisted) === persisted && relative(persisted, expected) === '';
}

async function readRestoreRecovery(path: string, saveRoots: SaveRoots) {
  const info = await fileInfo(path);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1 || info.size > 65536) throw new Error(invalidJournal);
  const value = await readJson<unknown>(path).catch(() => {
    throw new Error(invalidJournal);
  });
  const parsed = v.safeParse(currentJournal, value);
  if (!parsed.success) throw new Error(invalidJournal);
  const journal = parsed.output;
  const roots = await saveRoots(journal.selection);
  const ids = new Set<string>();
  const items: RecoveryItem[] = [];
  for (const item of journal.items) {
    const root = roots.find(({ id }) => id === item.rootId);
    if (!root || ids.has(item.rootId)) throw new Error(invalidJournal);
    ids.add(item.rootId);
    const target = resolve(root.path);
    if (target === dirname(target) || !samePath(item.target, target)) throw new Error(invalidJournal);
    if (
      !!item.parent !== !!item.stagingDirectory ||
      !!item.incoming !== !!item.incomingSha256 ||
      (journal.phase !== 'staging' && (!item.parent || !item.incoming || !!item.before !== !!item.beforeSha256))
    )
      throw new Error(invalidJournal);
    items.push({ ...item, target, stage: restoreStage(target, journal.operation, items.length) });
  }
  const paths = items.flatMap(({ target, stage }) => [target, stage, stage + '.preserved']);
  for (const path of paths) {
    if (paths.some((other) => other !== path && isInside(path, other))) throw new Error(invalidJournal);
  }
  if (new Set(paths).size !== paths.length) throw new Error(invalidJournal);
  return { phase: journal.phase, items };
}

export async function confirmRestoreContents(path: string, identity: DirectoryIdentity, expected: string) {
  await confirmRestoreDirectory(path, identity);
  const digest = await hashSaveTree(path).catch(() => {
    throw new Error(changedContents);
  });
  if (digest.sha256 !== expected) throw new Error(changedContents);
  await confirmRestoreDirectory(path, identity);
}

async function checkStage(item: RecoveryItem) {
  const { stage, parent, target } = item;
  await checkLocalDirectory(dirname(target), 'save parent');
  if (parent) await confirmRestoreDirectory(dirname(target), parent);
  const directory = await restoreDirectory(stage);
  if (!directory) return null;
  if (!sameDirectory(directory, item.stagingDirectory)) throw new Error(changedDirectory);
  const names = await readdir(stage);
  if (names.some((name) => name !== 'next' && name !== 'previous')) throw new Error(changedContents);
  if (!item.incomingSha256 && (await fileInfo(stage + '.preserved'))) throw new Error(changedDirectory);
  return directory;
}

async function planRecovery(item: RecoveryItem, phase: SaveRestoreJournal['phase']) {
  const { target, stage, before, incoming } = item;
  const directory = await checkStage(item);
  const previousPath = join(stage, 'previous');
  const nextPath = join(stage, 'next');
  const previous = await restoreDirectory(previousPath);
  const next = await restoreDirectory(nextPath);
  if (previous && (!before || phase === 'staging')) throw new Error(invalidJournal);
  // An interrupted copy has no complete digest. Retain it for review.
  if (phase === 'staging' && !incoming) return 'keep';
  if ((previous && !sameDirectory(previous, before)) || (next && !sameDirectory(next, incoming)))
    throw new Error(changedDirectory);
  if (previous) await confirmRestoreContents(previousPath, previous, item.beforeSha256!);
  if (next) await confirmRestoreContents(nextPath, next, item.incomingSha256!);
  if (phase === 'staging') return 'keep';
  if (phase === 'installed') {
    if (directory) {
      if (next) throw new Error(invalidJournal);
      await confirmRestoreContents(target, incoming!, item.incomingSha256!);
    }
    return 'keep';
  }

  const live = await restoreDirectory(target);
  if (previous) {
    if (live && (next || !sameDirectory(live, incoming))) throw new Error(changedDirectory);
    if (!live && !next) throw new Error(changedContents);
  } else if (before) {
    if (!sameDirectory(live, before)) throw new Error(changedDirectory);
    if (directory) await confirmRestoreContents(target, before, item.beforeSha256!);
    return 'keep';
  } else if (live && (!sameDirectory(live, incoming) || next)) throw new Error(changedDirectory);
  if (live) {
    if (!directory) throw new Error(changedDirectory);
    await confirmRestoreContents(target, live, item.incomingSha256!);
    return previous ? 'rewindAndRestore' : 'rewind';
  }
  return previous ? 'restore' : 'keep';
}

// Only discard a tree still matching the receipt.
async function cleanStage(item: RecoveryItem, phase: SaveRestoreJournal['phase'], linuxRename?: LinuxDirectoryRename) {
  const directory = await checkStage(item);
  if (!directory) return;
  const { stage } = item;
  const names = await readdir(stage);
  if (names.length) {
    if (phase === 'staging' && !item.incomingSha256) {
      await moveRestoreDirectory(stage, stage + '.preserved', directory, linuxRename);
      return;
    }
    const installed = phase === 'installed';
    const child = installed ? 'previous' : 'next';
    const identity = installed ? item.before : item.incoming;
    const digest = installed ? item.beforeSha256 : item.incomingSha256;
    if (names.length !== 1 || names[0] !== child || !identity || !digest) throw new Error(changedContents);
    const path = join(stage, child);
    await confirmRestoreContents(path, identity, digest);
    await confirmRestoreDirectory(stage, directory);
    await rm(path, { recursive: true });
  }
  await confirmRestoreDirectory(stage, directory);
  await rmdir(stage);
}

export async function recoverSaveRestore(path: string, saveRoots: SaveRoots, linuxRename?: LinuxDirectoryRename) {
  const journal = await readRestoreRecovery(path, saveRoots);
  if (!journal) return;
  // Validate the entire operation before rolling back any one root.
  const actions = [];
  for (const item of journal.items) actions.push(await planRecovery(item, journal.phase));
  for (const [index, item] of journal.items.entries()) {
    const { stage, target } = item;
    const action = actions[index];
    if (action === 'keep') continue;
    if ((await planRecovery(item, journal.phase)) !== action) throw new Error(changedDirectory);
    if (action === 'rewind' || action === 'rewindAndRestore') {
      await moveRestoreDirectory(target, join(stage, 'next'), item.incoming!, linuxRename);
    }
    if (action === 'restore' || action === 'rewindAndRestore') {
      await moveRestoreDirectory(join(stage, 'previous'), target, item.before!, linuxRename);
    }
  }
  for (const item of journal.items) await cleanStage(item, journal.phase, linuxRename);
  await rm(path, { force: true });
}
