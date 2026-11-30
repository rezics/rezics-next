import type {
  CatalogRelease,
  InstalledOpenSourceRelease,
  OpenSourceArtifact,
  OpenSourceArtifactIdentity,
  OpenSourceReleaseReview,
  OpenSourceReplacement,
  PackageInstallControl,
  ReleaseRef,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, copyFile, mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as v from 'valibot';
import { downloadArtifact, hashArtifactFile, maxArtifactSize } from '../artifact.ts';
import { CatalogRequestError, openSourceArtifactSchema, type Catalog } from '../catalog.ts';
import { instanceFolder } from '../instance-files.ts';
import { reportPackageInstall } from '../installed.ts';
import { instanceView, type Instances, type StoredInstance } from '../instances.ts';
import { fileInfo, isMissing, reclaimLocalTree } from '../storage.ts';

const verifiedGameFile = 'verified-game';
const repairFolder = '.open-source-repair';
const releasePageSize = 25;
const replacementReadConcurrency = 5;

function instanceId(ref: ReleaseRef, artifact: OpenSourceArtifact) {
  const key = createHash('sha256')
    .update(JSON.stringify([ref.packageId, ref.releaseId, artifact.platform, artifact.arch]))
    .digest('hex');
  return `game-${key.slice(0, 8)}-${key.slice(8, 12)}-${key.slice(12, 16)}-${key.slice(16, 20)}-${key.slice(20, 32)}`;
}

function hostBuild(artifacts: OpenSourceArtifact[]) {
  return artifacts.find(({ platform, arch }) => platform === process.platform && arch === process.arch);
}

function buildForThisHost(artifacts: OpenSourceArtifact[]) {
  const match = hostBuild(artifacts);
  if (!match) throw new Error(`This release has no build for ${process.platform} ${process.arch}.`);
  if (match.size > maxArtifactSize) throw new Error('The game exceeds the supported download size.');
  return match;
}

function artifactIdentity({ platform, arch, size, sha256 }: OpenSourceArtifact): OpenSourceArtifactIdentity {
  return { platform, arch, size, sha256 };
}

function catalogueNotFound(error: unknown): undefined {
  if (error instanceof CatalogRequestError && error.status === 404) return undefined;
  throw error;
}

export class OpenSourceGames {
  constructor(
    private readonly catalog: Catalog,
    private readonly instances: Instances,
    private readonly fetcher: typeof fetch,
  ) {}

  async readInstalledRelease(id: string, cursor?: string): Promise<InstalledOpenSourceRelease> {
    const instance = await this.instances.find(id);
    if (instance.kind !== 'local' || !instance.openSource) throw new Error('Select an installed open-source game.');
    const { packageId, releaseId, version, artifact } = instance.openSource;
    const pinned = artifactIdentity(v.parse(openSourceArtifactSchema, artifact));
    const installed = { packageId, releaseId, version, artifact: pinned };
    const signal = AbortSignal.timeout(20_000);
    let exact: CatalogRelease | undefined;
    try {
      exact = await this.catalog.exact({ packageId, releaseId }, signal).catch(catalogueNotFound);
    } catch {
      return { installed, status: 'unknown' };
    }
    if (exact) {
      const published =
        'artifacts' in exact &&
        exact.artifacts.find(({ platform, arch }) => platform === pinned.platform && arch === pinned.arch);
      const matches =
        published && exact.version === version && published.size === pinned.size && published.sha256 === pinned.sha256;
      return { installed, status: matches ? 'published' : 'metadata-changed' };
    }

    const replacements = await this.replacementPage(installed, cursor, signal).catch(() => null);
    return { installed, status: 'unavailable', replacements };
  }

  private async replacementPage(
    { packageId, releaseId, artifact }: InstalledOpenSourceRelease['installed'],
    cursor: string | undefined,
    signal: AbortSignal,
  ) {
    const page = await this.catalog.releases(packageId, cursor, signal);
    if (page.items.length > releasePageSize) throw new Error('The catalogue returned too many releases.');
    const ids = [
      ...new Set(
        page.items.flatMap((release) =>
          release.packageId === packageId &&
          release.id !== releaseId &&
          'artifacts' in release &&
          hostBuild(release.artifacts)
            ? [release.id]
            : [],
        ),
      ),
    ];
    const items: OpenSourceReplacement[] = [];
    const replacements = { items, nextCursor: page.nextCursor };
    if (!ids.length) return replacements;
    const pkg = await this.catalog.package(packageId, signal).catch(catalogueNotFound);
    if (!pkg) return replacements;
    if (pkg.kind !== 'native-game') throw new Error('The catalogue returned a different package kind.');

    for (let offset = 0; offset < ids.length; offset += replacementReadConcurrency) {
      // The browse page discovers candidates. Exact reads supply the build and provenance used in the offer.
      const releases = await Promise.all(
        ids
          .slice(offset, offset + replacementReadConcurrency)
          .map((id) => this.catalog.exact({ packageId, releaseId: id }, signal).catch(catalogueNotFound)),
      );
      for (const release of releases) {
        if (!release || !('artifacts' in release)) continue;
        const build = hostBuild(release.artifacts);
        if (!build || build.size > maxArtifactSize || build.sha256 === artifact.sha256) continue;
        items.push({
          id: release.id,
          version: release.version,
          provenance: release.provenance,
          publisher: pkg.publisher,
          artifact: artifactIdentity(build),
        });
      }
    }
    return replacements;
  }

  async review(ref: ReleaseRef, signal?: AbortSignal): Promise<OpenSourceReleaseReview> {
    const [pkg, release] = await Promise.all([
      this.catalog.package(ref.packageId, signal),
      this.catalog.exact(ref, signal),
    ]);
    if (pkg.kind !== 'native-game' || !('artifacts' in release)) {
      throw new Error('Choose an open-source game release.');
    }
    const artifact = buildForThisHost(release.artifacts);
    const revision = createHash('sha256')
      .update(JSON.stringify({ package: pkg, release, artifact }))
      .digest('hex');
    return { package: pkg, release, artifact, revision };
  }

  async confirm(ref: ReleaseRef & { revision: string }, signal?: AbortSignal) {
    const review = await this.review(ref, signal);
    if (review.revision !== ref.revision) throw new Error('The release review changed. Review the installation again.');
    return review;
  }

  async install(ref: ReleaseRef & { revision: string }, control?: PackageInstallControl) {
    const signal = control?.signal;
    reportPackageInstall(control, { phase: 'checking' });
    const { artifact, release, package: pkg } = await this.confirm(ref, signal);
    const onTransfer = (phase: 'downloading' | 'verifying', bytes: number) =>
      reportPackageInstall(control, {
        phase,
        title: pkg.title,
        position: 1,
        total: 1,
        bytes,
        totalBytes: artifact.size,
      });
    return this.instances.installOpenSourceGame(
      instanceId(ref, artifact),
      pkg.title,
      pkg.subjectId,
      { packageId: release.packageId, releaseId: release.id, version: release.version, artifact },
      async (file) => {
        const verified = join(dirname(dirname(file)), verifiedGameFile);
        onTransfer('downloading', 0);
        await this.download(artifact, verified, signal, onTransfer);
        reportPackageInstall(control, { phase: 'staging' });
        await this.stageExecutable(verified, file, artifact, signal);
      },
      control,
    );
  }

  private executable(instance: StoredInstance) {
    if (instance.kind !== 'local' || !instance.openSource) throw new Error('Select an installed open-source game.');
    const artifact = buildForThisHost([v.parse(openSourceArtifactSchema, instance.openSource.artifact)]);
    const workingDirectory = this.instances.gamePath(instance.id);
    const executable = join(workingDirectory, artifact.platform === 'win32' ? 'play.exe' : 'play');
    if (instance.workingDirectory !== workingDirectory || instance.executable !== executable) {
      throw new Error('The installed game location changed.');
    }
    return { artifact, executable, workingDirectory };
  }

  async verify(instance: StoredInstance) {
    const { artifact, executable, workingDirectory } = this.executable(instance);
    if (!(await instanceFolder(workingDirectory)) || !(await this.matches(executable, artifact))) {
      throw new Error('The installed game executable is missing or damaged.');
    }
  }

  async repair(instance: StoredInstance, signal?: AbortSignal) {
    const { artifact, executable, workingDirectory } = this.executable(instance);
    if (instance.kind !== 'local' || !instance.openSource) throw new Error('Select an installed open-source game.');
    const root = dirname(workingDirectory);
    const staging = join(root, repairFolder);
    const verified = join(root, verifiedGameFile);
    const pending = join(staging, 'play');
    await reclaimLocalTree(staging);
    await mkdir(staging);
    try {
      if (!(await this.matches(verified, artifact))) {
        const { artifact: published, release } = await this.review(instance.openSource, signal);
        if (
          published.size !== artifact.size ||
          published.sha256.toLowerCase() !== artifact.sha256.toLowerCase() ||
          release.version !== instance.openSource.version
        ) {
          throw new Error('The published build differs from the installed release.');
        }
        const replacement = join(staging, verifiedGameFile);
        await this.download(published, replacement, signal);
        await this.stageExecutable(replacement, pending, artifact);
        signal?.throwIfAborted();
        await rename(replacement, verified);
      } else {
        await this.stageExecutable(verified, pending, artifact);
      }
      signal?.throwIfAborted();
      await instanceFolder(workingDirectory, true);
      await rename(pending, executable);
      return instanceView(instance);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  private async matches(file: string, artifact: OpenSourceArtifact, signal?: AbortSignal) {
    if (!(await fileInfo(file))?.isFile()) return false;
    try {
      return (await hashArtifactFile(file, artifact.size, 'sha256', signal)) === artifact.sha256.toLowerCase();
    } catch (error) {
      if (isMissing(error)) return false;
      throw error;
    }
  }

  private async stageExecutable(verified: string, pending: string, artifact: OpenSourceArtifact, signal?: AbortSignal) {
    signal?.throwIfAborted();
    await copyFile(verified, pending, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    if (!(await this.matches(pending, artifact, signal))) throw new Error('The recovery copy failed verification.');
    if (artifact.platform !== 'win32') await chmod(pending, 0o700);
  }

  private async download(
    artifact: OpenSourceArtifact,
    file: string,
    signal?: AbortSignal,
    onTransfer?: Parameters<typeof downloadArtifact>[4],
  ) {
    await downloadArtifact(
      this.fetcher,
      { url: artifact.url, size: artifact.size, algorithm: 'sha256', digest: artifact.sha256 },
      file,
      signal,
      onTransfer,
    );
    signal?.throwIfAborted();
  }
}
