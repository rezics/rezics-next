import type {
  CatalogRelease,
  InstalledOpenSourceRelease,
  LauncherReleaseActivation,
  LauncherReleaseActivationResult,
  OpenSourceArtifact,
  OpenSourceArtifactIdentity,
  OpenSourceReleaseReview,
  OpenSourceReplacement,
  PackageInstallControl,
  ReleaseRef,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { nativeBuildIdentity as artifactIdentity, sameNativeBuild as matchesBuild } from '@rezics/launcher-contract';
import { constants } from 'node:fs';
import { chmod, copyFile, mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as v from 'valibot';
import { hashArtifactFile } from '../artifact.ts';
import { CatalogRequestError, openSourceArtifactSchema, type Catalog } from '../catalog.ts';
import { instanceFolder } from '../instance-files.ts';
import { reportPackageInstall } from '../installed.ts';
import { instanceView, type Instances, type StoredInstance } from '../instances.ts';
import { fileInfo, isMissing, reclaimLocalTree } from '../storage.ts';
import { verifiedGameFile } from './downloads.ts';
import { gameIndex, matchesGameFile, replaceGameFiles, stageGameArchive, verifyGameEntry } from './game-files.ts';
import type { GameSource } from './reuse.ts';

const repairFolder = '.open-source-repair';
const releasePageSize = 25;
const replacementReadConcurrency = 5;

function instanceId(ref: ReleaseRef, artifact: OpenSourceArtifactIdentity) {
  const key = createHash('sha256')
    .update(JSON.stringify([ref.packageId, ref.releaseId, artifact.platform, artifact.arch]))
    .digest('hex');
  return `game-${key.slice(0, 8)}-${key.slice(8, 12)}-${key.slice(12, 16)}-${key.slice(16, 20)}-${key.slice(20, 32)}`;
}

function hostBuild<Artifact extends OpenSourceArtifactIdentity>(artifacts: Artifact[]) {
  return artifacts.find(({ platform, arch }) => platform === process.platform && arch === process.arch);
}

function buildForThisHost<Artifact extends OpenSourceArtifactIdentity>(artifacts: Artifact[]) {
  const match = hostBuild(artifacts);
  if (!match) throw new Error(`This release has no build for ${process.platform} ${process.arch}.`);
  return match;
}

type ActivationBuild = { version: string; artifact: OpenSourceArtifactIdentity };

function requireActivationReview(
  activation: LauncherReleaseActivation,
  reviewed: OpenSourceReleaseReview,
  expected: ActivationBuild,
) {
  if (
    reviewed.package.subjectId !== activation.subjectId ||
    reviewed.release.version !== expected.version ||
    !matchesBuild(reviewed.artifact, expected.artifact)
  ) {
    throw new Error('The catalogue no longer matches the exact release from the Web page.');
  }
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
      const matches = published && exact.version === version && matchesBuild(published, pinned);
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
        if (!build || build.sha256 === artifact.sha256) continue;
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

  private async offer(ref: ReleaseRef, signal?: AbortSignal) {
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

  async review(ref: ReleaseRef, signal?: AbortSignal): Promise<OpenSourceReleaseReview> {
    const review = await this.offer(ref, signal);
    return { ...review, ...(await this.instances.gameDownloads.preview(review)) };
  }

  async confirm(ref: ReleaseRef & { revision: string }, signal?: AbortSignal) {
    const review = await this.review(ref, signal);
    if (review.revision !== ref.revision) throw new Error('The release review changed. Review the installation again.');
    return review;
  }

  private async activationBuild(activation: LauncherReleaseActivation, signal?: AbortSignal): Promise<ActivationBuild> {
    const { version, artifacts } = await this.catalog.releaseActivation(activation, signal);
    return { version, artifact: buildForThisHost(artifacts) };
  }

  private async currentActivationReview(
    ref: ReleaseRef,
    signal?: AbortSignal,
    revision?: string,
  ): Promise<OpenSourceReleaseReview> {
    try {
      return await (revision === undefined ? this.review(ref, signal) : this.confirm({ ...ref, revision }, signal));
    } catch (error) {
      if (error instanceof CatalogRequestError && error.status === 404) {
        throw new Error('This exact release is no longer published.');
      }
      throw error;
    }
  }

  async resolveActivation(
    activation: LauncherReleaseActivation,
    signal?: AbortSignal,
  ): Promise<LauncherReleaseActivationResult> {
    const expected = await this.activationBuild(activation, signal);
    const existing = await this.instances.findActiveInstallation(instanceId(activation, expected.artifact), signal);
    if (existing) {
      const pinned = existing.kind === 'local' ? existing.openSource : undefined;
      if (
        existing.subjectId !== activation.subjectId ||
        pinned?.packageId !== activation.packageId ||
        pinned.releaseId !== activation.releaseId ||
        pinned.version !== expected.version ||
        !matchesBuild(pinned.artifact, expected.artifact)
      ) {
        throw new Error('The installed game receipt differs from the exact release from the Web page.');
      }
      return { kind: 'installed', instance: instanceView(existing) };
    }
    const review = await this.currentActivationReview(activation, signal);
    requireActivationReview(activation, review, expected);
    return { kind: 'review', review };
  }

  async install(
    ref: ReleaseRef & { revision: string },
    control?: PackageInstallControl,
    activation?: LauncherReleaseActivation,
  ) {
    const signal = control?.signal;
    reportPackageInstall(control, { phase: 'checking' });
    const expected = activation ? await this.activationBuild(activation, signal) : undefined;
    const review = activation
      ? await this.currentActivationReview(ref, signal, ref.revision)
      : await this.confirm(ref, signal);
    if (activation && expected) requireActivationReview(activation, review, expected);
    const { artifact, release, package: pkg } = review;
    const previous = await this.previousSource(review, signal);
    const installed = await this.instances.installOpenSourceGame(
      instanceId(ref, artifact),
      pkg.title,
      pkg.subjectId,
      { packageId: release.packageId, releaseId: release.id, version: release.version, artifact },
      (file, publish) =>
        this.instances.gameDownloads.transfer(
          review,
          this.fetcher,
          async (verified) => {
            reportPackageInstall(control, { phase: 'staging' });
            if (artifact.payload) {
              const home = dirname(dirname(file));
              await copyFile(
                verified + '.index',
                join(home, gameIndex),
                constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE,
              );
              await stageGameArchive(verified, home, artifact, signal);
            } else await this.stageExecutable(verified, file, artifact, signal);
            return publish(verified);
          },
          control,
          undefined,
          previous,
        ),
      control,
      activation?.subjectId,
    );
    // A missing reuse hint must never turn a successful publication into an installation failure.
    await this.instances.gameDownloads.remember(review, installed.id).catch(() => {});
    return installed;
  }

  private async previousSource(review: OpenSourceReleaseReview, signal?: AbortSignal): Promise<GameSource | undefined> {
    try {
      const id = await this.instances.gameDownloads.previous(review);
      if (!id) return;
      const instance = await this.instances.findActiveInstallation(id, signal);
      if (
        instance?.kind !== 'local' ||
        instance.openSource?.packageId !== review.release.packageId ||
        !instance.openSource.artifact.payload
      )
        return;
      const { artifact, workingDirectory } = this.executable(instance);
      return { home: dirname(workingDirectory), artifact };
    } catch {
      signal?.throwIfAborted();
      return;
    }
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
    if (
      !(await instanceFolder(workingDirectory)) ||
      !(artifact.payload
        ? await verifyGameEntry(dirname(workingDirectory), artifact)
        : await this.matches(executable, artifact))
    ) {
      throw new Error('The installed game executable is missing or damaged.');
    }
  }

  async repair(instance: StoredInstance, control?: PackageInstallControl) {
    const signal = control?.signal;
    reportPackageInstall(control, { phase: 'checking' });
    const { artifact, executable, workingDirectory } = this.executable(instance);
    if (instance.kind !== 'local' || !instance.openSource) throw new Error('Select an installed open-source game.');
    const root = dirname(workingDirectory);
    const staging = join(root, repairFolder);
    const verified = join(root, verifiedGameFile);
    const pending = join(staging, 'play');
    const installRepair = async (replacement?: string) => {
      reportPackageInstall(control, { phase: 'staging' });
      if (artifact.payload) {
        await copyFile(
          replacement ? replacement + '.index' : join(root, gameIndex),
          join(staging, gameIndex),
          constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE,
        );
        await stageGameArchive(replacement ?? verified, staging, artifact, signal);
      } else await this.stageExecutable(replacement ?? verified, pending, artifact, signal);
      signal?.throwIfAborted();
      await instanceFolder(workingDirectory, true);
      signal?.throwIfAborted();
      control?.beginCommit?.();
      reportPackageInstall(control, { phase: 'publishing' });
      if (replacement) await rename(replacement, verified);
      if (artifact.payload) {
        await replaceGameFiles(root, staging, artifact);
        await rename(join(staging, gameIndex), join(root, gameIndex));
      } else await rename(pending, executable);
      return instanceView(instance);
    };
    await reclaimLocalTree(staging);
    await mkdir(staging);
    try {
      if (
        !(await this.matches(verified, artifact, signal)) ||
        (artifact.payload && !(await matchesGameFile(join(root, gameIndex), artifact.payload, signal)))
      ) {
        const review = await this.offer(instance.openSource, signal);
        const { artifact: published, release } = review;
        if (!matchesBuild(published, artifact) || release.version !== instance.openSource.version) {
          throw new Error('The published build differs from the installed release.');
        }
        return await this.instances.gameDownloads.transfer(review, this.fetcher, installRepair, control, instance.id, {
          home: root,
          artifact,
        });
      }
      return await installRepair();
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
}
