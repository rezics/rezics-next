import {
  nativeBuildIdentity,
  type GameFileCheck,
  type GameVerification,
  type GameVerificationControl,
  type GameVerificationProgress,
} from '@rezics/launcher-contract';
import { join, parse, sep } from 'node:path';
import * as v from 'valibot';
import { openSourceArtifactSchema } from '../catalog.ts';
import type { StoredInstance } from '../instances.ts';
import { fileInfo } from '../storage.ts';
import { verifiedGameFile } from './reuse.ts';
import { gameEntryName, gameFiles, gameIndex, gamePathParts, matchesGameFile } from './game-files.ts';
import { managedHome } from './storage.ts';

const sampleLimit = 5;
type Identity = { size: number; sha256: string };

// Inspect only declared components. A linked folder must be rejected before looking up any child.
async function folderIssue(path: string): Promise<'missing' | 'blocked' | undefined> {
  const info = await fileInfo(path);
  return !info ? 'missing' : info.isDirectory() ? undefined : 'blocked';
}

async function homeIssue(home: string) {
  let parent = parse(home).root;
  for (const part of home.slice(parent.length).split(sep).filter(Boolean)) {
    parent = join(parent, part);
    const issue = await folderIssue(parent);
    if (issue) return issue;
  }
}

async function checkFile(
  home: string,
  parts: string[],
  identity: Identity,
  signal?: AbortSignal,
): Promise<GameFileCheck> {
  signal?.throwIfAborted();
  try {
    let parent = home;
    for (const name of parts.slice(0, -1)) {
      parent = join(parent, name);
      const issue = await folderIssue(parent);
      if (issue) return issue;
    }
    const path = join(parent, parts.at(-1)!);
    const before = await fileInfo(path);
    if (!before) return 'missing';
    if (!before.isFile() || before.nlink !== 1) return 'blocked';
    if (!(await matchesGameFile(path, identity, signal))) return 'changed';
    const after = await fileInfo(path);
    if (!after || after.dev !== before.dev || after.ino !== before.ino || after.ctimeMs !== before.ctimeMs)
      return 'changed';
    return 'verified';
  } catch {
    signal?.throwIfAborted();
    return 'blocked';
  }
}

export async function verifyInstalledFiles(
  instance: StoredInstance,
  profile: string,
  control?: GameVerificationControl,
): Promise<GameVerification> {
  const signal = control?.signal;
  signal?.throwIfAborted();
  if (instance.kind !== 'local' || !instance.openSource || instance.removed)
    throw new Error('Select an installed open-source game.');
  const { packageId, releaseId, version } = instance.openSource;
  const artifact = v.parse(openSourceArtifactSchema, instance.openSource.artifact);
  const home = managedHome(instance, profile);
  const directory = join(home, 'game');
  if (
    artifact.platform !== process.platform ||
    artifact.arch !== process.arch ||
    instance.workingDirectory !== directory ||
    instance.executable !== join(directory, gameEntryName(artifact.platform))
  )
    throw new Error('The installed game location or platform changed.');

  const receipt = { instanceId: instance.id, packageId, releaseId, version, artifact: nativeBuildIdentity(artifact) };
  const unavailable = await homeIssue(home).catch(() => 'blocked' as const);
  let checked = 0,
    total = 0,
    missing = 0,
    changed = 0,
    blocked = 0;
  const examples: GameVerification['examples'] = [];
  let last = -Infinity;
  function report(phase: GameVerificationProgress['phase'], force = false) {
    signal?.throwIfAborted();
    const now = performance.now();
    if (!control?.report || (!force && now - last < 250)) return;
    last = now;
    try {
      control.report({ phase, checked, total, problems: missing + changed + blocked });
    } catch {
      // A disconnected progress observer says nothing about the integrity of the files.
    }
    signal?.throwIfAborted();
  }

  // Count a complete, pinned index before using any of its paths. Keep only totals and a few examples.
  let index: GameFileCheck | undefined;
  if (artifact.payload) {
    report('index', true);
    index = unavailable ?? (await checkFile(home, [gameIndex], artifact.payload, signal));
  }
  if (!index || index === 'verified') {
    try {
      if (!artifact.payload) total = 1;
      else for await (const _file of gameFiles(home, artifact, signal)) total++;
      report('files', true);
      for await (const file of gameFiles(home, artifact, signal)) {
        const status = unavailable ?? (await checkFile(home, ['game', ...gamePathParts(file.path)], file, signal));
        checked++;
        if (status !== 'verified') {
          if (status === 'missing') missing++;
          else if (status === 'changed') changed++;
          else blocked++;
          if (examples.length < sampleLimit) examples.push({ path: file.path, status });
        }
        report('files', checked === total);
      }
    } catch (error) {
      signal?.throwIfAborted();
      if (!artifact.payload) throw error;
      // Never present a partly parsed or concurrently changed index as a full file check.
      index = 'changed';
      total = checked = missing = changed = blocked = 0;
      examples.length = 0;
    }
  }

  report('recovery', true);
  const recovery = unavailable ?? (await checkFile(home, [verifiedGameFile], artifact, signal));
  signal?.throwIfAborted();
  const next =
    blocked || index === 'blocked' || recovery === 'blocked'
      ? 'check-access'
      : recovery !== 'verified' || (index && index !== 'verified')
        ? 'repair-online'
        : missing || changed
          ? 'repair-local'
          : 'none';
  return { ...receipt, checked, missing, changed, blocked, examples, ...(index && { index }), recovery, next };
}
