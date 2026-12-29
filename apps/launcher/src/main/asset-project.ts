import type { LibraryFile } from '@rezics/distribution/library';
import { inspectLibraryFile, requireSeparatePath, stageLibraryFile } from '@rezics/distribution/local';
import { captureProject } from '@rezics/distribution/project';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, realpath, rmdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, extname, join, parse, resolve, sep } from 'node:path';
import type { AssetEntry, AssetFileReview } from '../shared/library-cloud';
import type { sourceReader } from './library-source-reader';

type Reader = ReturnType<typeof sourceReader>;
type Evidence = Awaited<ReturnType<Reader['assetEvidence']>>;

// A matching file proves only which bytes were selected. Never infer a licence or use a publisher path.
function matchFile(file: LibraryFile, evidence: Evidence) {
  let conflicting = false;
  for (const holder of evidence.files) {
    const locations = holder.identity ? [holder.identity] : holder.locations;
    for (const location of locations) {
      if (location.status === 'ambiguous' || (location.size !== undefined && location.size !== file.size)) {
        conflicting = true;
        continue;
      }
      if (!location.sha256) continue;
      if (location.sha256 === file.sha256) return { id: holder.id, revision: holder.revision };
      conflicting = true;
    }
  }
  if (conflicting)
    throw new Error('The file does not match the reported checksums or sizes. Check the version and format.');
  if (evidence.partial) throw new Error('File details are incomplete. Reopen the version and try again.');
  return null;
}

export async function reviewProjectAsset(asset: AssetEntry, path: string, reader: Reader, signal: AbortSignal) {
  const source = await inspectLibraryFile(path, signal).catch(() => {
    throw new Error('Choose a supported, nonempty local file up to 2 GiB without links.');
  });
  const file = source.files[0]!;
  const evidence = await reader.assetEvidence(asset).catch(() => {
    throw new Error('Could not check this version. Reopen the shelf and review its file details.');
  });
  signal.throwIfAborted();
  const match = matchFile(file, evidence);
  const review: AssetFileReview = {
    ticket: randomUUID(),
    subjectId: asset.subjectId,
    name: file.path,
    format: file.format ?? extname(file.path).slice(1).toUpperCase(),
    measured: !!file.format && file.inspection === 'measured',
    sha256: file.sha256,
    size: file.size,
    evidence: match ? 'matched' : 'unverified',
  };
  return { source, folder: dirname(path), review, type: asset.type, revision: evidence.revision, match };
}

export type ProjectAsset = Awaited<ReturnType<typeof reviewProjectAsset>>;

export async function copyProjectAsset(selection: ProjectAsset, destination: string, signal: AbortSignal) {
  const { review, source, folder, type, match, revision } = selection;
  const { subjectId, name, format, sha256, size } = review;
  const root = resolve(destination);
  if (
    root === parse(root).root ||
    root.split(sep).some((part) => part.toLowerCase() === '.vault') ||
    (await realpath(root)) !== root ||
    !(await lstat(root)).isDirectory()
  )
    throw new Error();
  requireSeparatePath(root, folder);
  const path = 'files/' + name;
  const project = await captureProject({ local: { files: [{ path, size, sha256 }] } });
  const record = { subjectId, type, revision, format, measured: review.measured, match, project: project.sha256 };
  signal.throwIfAborted();
  const target = await mkdtemp(join(root, 'REZICS-'));
  const files = join(target, 'files');
  const created: string[] = [];
  let createdFolder = false;
  try {
    await mkdir(files, { mode: 0o700 });
    createdFolder = true;
    for (const [filename, contents] of [
      ['project.json', project],
      ['source.json', record],
    ] as const) {
      const output = join(target, filename);
      await writeFile(output, JSON.stringify(contents, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      created.push(output);
    }
    // Open and verify the original again. The copy only becomes visible once its digest is confirmed.
    await stageLibraryFile(source, folder, name, sha256, join(files, name), signal);
    return target;
  } catch (error) {
    for (const output of created) await unlink(output).catch(() => {});
    if (createdFolder) await rmdir(files).catch(() => {});
    await rmdir(target).catch(() => {});
    throw error;
  }
}
