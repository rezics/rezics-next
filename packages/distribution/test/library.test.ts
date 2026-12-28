import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  emptyLibrary,
  findLibraryFiles,
  projectEvidence,
  replaceSource,
  summarizeLibrary,
  trackLibraryProject,
  trackedFiles,
  type LibrarySource,
} from '../src/library.ts';
import {
  draftLibrarySelection,
  loadAssetLibrary,
  saveAssetLibrary,
  stageLibraryFile,
  syncLibrarySource,
  verifyLibrarySelection,
} from '../src/local.ts';
import { auditProject, captureProject, compareProjects, projectCredits, readProject } from '../src/project.ts';

const old = 'a'.repeat(64),
  next = 'b'.repeat(64);
function source(name: string, paths: string[], sha256 = old): LibrarySource {
  return {
    name,
    anchor: Buffer.from(name).toString('hex').padEnd(64, 'f'),
    files: paths.map((path) => ({
      path,
      sha256,
      size: 14,
      stamp: 'c'.repeat(64),
      inspection: 'extension',
      kind: 'model',
    })),
  };
}

test('a mirrored file can still satisfy a project after a local revision moves or disappears', async () => {
  const path = 'models/private.fbx';
  const project = await captureProject({ local: { files: [{ path, sha256: old, size: 14 }] } });
  expect(await readProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
  const first = replaceSource(emptyLibrary(), source('artist', [path])).library;
  const second = replaceSource(first, source('studio', ['crate.fbx'])).library;
  const library = trackLibraryProject(second, 'level', project);
  expect(findLibraryFiles(library, { project: 'level', duplicates: true, kind: 'model' }).total).toBe(2);
  expect(findLibraryFiles(library, { folder: 'models' }).results[0]).toMatchObject({
    source: 'artist',
    copies: 2,
    projects: ['level'],
  });
  const moved = replaceSource(library, source('artist', ['archive/private.fbx']));
  expect(moved.affectedProjects).toEqual([]);
  expect(moved.changes.relocated).toEqual([expect.objectContaining({ from: path, projects: ['level'] })]);
  const edit = replaceSource(moved.library, source('artist', ['archive/private.fbx'], next));
  expect(edit.affectedProjects).toEqual(['level']);
  expect(edit.changes.changed[0]?.before.projects).toEqual(['level']);
  expect(edit.changes.changed[0]?.after.projects).toEqual([]);
  expect(trackedFiles(edit.library, 'level').files[0]?.locations).toEqual([{ source: 'studio', path: 'crate.fbx' }]);
  expect(summarizeLibrary(edit.library).projects[0]?.missing).toBe(0);
  const gone = replaceSource(edit.library, source('studio', [])).library;
  expect(summarizeLibrary(gone).projects[0]?.missing).toBe(1);
  const report = auditProject(project, { intake: projectEvidence(gone, project) });
  expect(report.issues.map((item) => item.code)).toEqual(['review-local-rights', 'missing-local-bytes']);
  expect(projectCredits(project)).not.toContain(path);
  const update = await captureProject({ local: { files: [{ path, sha256: next, size: 14 }] } });
  expect(compareProjects(project, update).updates).toEqual([{ ref: 'local:' + path, fields: ['files'] }]);
  expect(() => trackLibraryProject(gone, 'level', update)).toThrow();
  const revised = trackLibraryProject(gone, 'level', update, project.sha256);
  expect(summarizeLibrary(revised).projects[0]?.missing).toBe(0);
});

test('a missing measurement does not qualify as zero in a technical filter', () => {
  const files = source('tools', ['unread.fbx', 'prop.glb']);
  Object.assign(files.files[1]!, {
    inspection: 'measured',
    format: 'model/gltf-binary',
    facts: { triangleCount: 440 },
  });
  const library = replaceSource(emptyLibrary(), files).library;
  expect(findLibraryFiles(library, { maxFacts: { triangleCount: 440 } }).results.map((file) => file.path)).toEqual([
    'prop.glb',
  ]);
  expect(findLibraryFiles(library, { minFacts: { triangleCount: 441 } }).total).toBe(0);
});

test('many mirrors never displace a distinct project file from the bounded audit evidence', async () => {
  const sourceA = source(
    'a',
    Array.from({ length: 2050 }, (_, i) => i + '.fbx'),
  );
  const sourceB = source('b', ['extra.fbx'], next);
  const project = await captureProject({ local: { files: [sourceA.files[0], sourceB.files[0]] } });
  const library = replaceSource(replaceSource(emptyLibrary(), sourceA).library, sourceB).library;
  const evidence = projectEvidence(library, project);
  expect(evidence.omittedMirrors).toBe(3);
  expect(evidence.files).toHaveLength(2048);
  expect(
    auditProject(project, { intake: evidence }).issues.some((item) => item.code === 'missing-local-bytes'),
  ).toBeFalse();
});

test('refresh excludes private and linked files, rejects stale updates and checks bytes again on reuse', async () => {
  const temp = join(import.meta.dir, '../../../.temp');
  await mkdir(temp, { recursive: true });
  const folder = await mkdtemp(join(temp, 'creator-library-'));
  try {
    const root = join(folder, 'assets');
    const index = join(folder, 'library.json');
    const path = join(root, 'crate.fbx');
    const copy = join(folder, 'copy.fbx');
    await mkdir(join(root, '.hidden'), { recursive: true });
    await writeFile(path, Buffer.alloc(1024 * 1024 + 1, 41));
    await writeFile(join(root, '.hidden', 'private.fbx'), 'secret');
    await symlink(path, join(root, 'reference.fbx'));
    const initial = await syncLibrarySource(emptyLibrary(), { root, name: 'art' });
    expect(initial.scan).toMatchObject({ files: 1, reused: 0, hashed: 1, skipped: { hidden: 1, links: 1 } });
    const revision = await saveAssetLibrary(index, initial.library, null);
    expect(await readFile(index, 'utf8')).not.toContain(folder);
    const current = await loadAssetLibrary(index);
    expect(current.revision).toEqual(revision);
    expect((await syncLibrarySource(current.library, { root, name: 'art' })).scan.reused).toBe(1);
    const source = current.library.sources[0]!;
    const pin = source.files[0]!;
    await stageLibraryFile(source, root, pin.path, pin.sha256, copy);
    expect((await readFile(copy)).equals(await readFile(path))).toBeTrue();
    await expect(stageLibraryFile(source, root, pin.path, pin.sha256, copy)).rejects.toThrow();
    const changed = join(folder, 'replacement.fbx');
    await writeFile(changed, Buffer.alloc(pin.size, 42));
    await rename(changed, path);
    await expect(draftLibrarySelection(source, root, [pin.path], { version: '1' })).rejects.toThrow();
    await expect(verifyLibrarySelection(source, root, [pin.path])).rejects.toThrow();
    const refreshed = await syncLibrarySource(current.library, { root, name: 'art' });
    expect(refreshed.changes.changed).toHaveLength(1);
    const updated = await saveAssetLibrary(index, refreshed.library, revision);
    await expect(saveAssetLibrary(index, initial.library, revision)).rejects.toThrow();
    expect((await loadAssetLibrary(index)).revision).toBe(updated);
    await expect(syncLibrarySource(current.library, { root: folder, name: 'art' })).rejects.toThrow();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
