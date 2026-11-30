import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  artifactRunRelativePath,
  captureArtifactReturns,
  parseArtifactManifest,
  registerArtifactDeclarations,
} from '../../../../../scripts/check-artifacts.ts';
import { readOutputTreeFile, safeOutputTreePath } from '../../../../../scripts/check-output-tree.ts';

const receiptDirectory = '.temp/subject-publication-receipts';
const repository = resolve(import.meta.dir, '../../../../..');
const maxReceiptBytes = 2 * 1024 * 1024;

/** Retain this fixture's report through the current check's ordinary artifact return. */
export async function retainSubjectPublicationReceipt(report: Record<string, unknown>): Promise<void> {
  const stage = process.env.REZICS_CHECK_ARTIFACTS_DIR;
  const physicalRunId = process.env.REZICS_CHECK_ARTIFACTS_PHYSICAL_RUN_ID;
  if (!stage || !physicalRunId) return;
  if (stage !== artifactRunRelativePath(physicalRunId))
    throw new Error('Subject receipt staging does not match its physical run');

  const manifest = () =>
    parseArtifactManifest(readOutputTreeFile(repository, stage + '/manifest.json', 256 * 1024), physicalRunId);
  try {
    if (!manifest()) throw new Error('Subject receipt staging has no valid artifact manifest');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }

  const bytes = Buffer.from(JSON.stringify(report) + '\n');
  if (bytes.length > maxReceiptBytes) throw new Error('Subject publication receipt exceeds 2 MiB');
  const parent = dirname(safeOutputTreePath(repository, receiptDirectory + '/receipt.json', true));
  const directory = mkdtempSync(join(parent, 'run-'));
  const path = relative(repository, join(directory, 'receipt.json')).split(sep).join('/');
  await registerArtifactDeclarations(repository, stage, physicalRunId, [path]);
  writeFileSync(safeOutputTreePath(repository, path), bytes, { flag: 'wx', mode: 0o600 });
  await captureArtifactReturns(repository, stage, physicalRunId, [path]);
  const retained = manifest()?.entries.find((entry) => entry.path === path);
  if (
    retained?.status !== 'returned' ||
    retained.size !== bytes.length ||
    retained.sha256 !== createHash('sha256').update(bytes).digest('hex')
  )
    throw new Error('Subject publication receipt was not retained by the check');
}
