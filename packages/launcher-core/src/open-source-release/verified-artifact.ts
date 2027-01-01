import {
  gameChannels,
  launcherBuildPin,
  nativeBuildIdentity,
  sameNativeBuild,
  type GameUpdateChannel,
  type GameChannel,
} from '@rezics/launcher-contract';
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
import { constants } from 'node:fs';
import { chmod, copyFile, mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as v from 'valibot';
import { hashArtifactFile } from '../artifact.ts';
import { CatalogRequestError, openSourceArtifactSchema, type Catalog } from '../catalog.ts';
import { instanceFolder } from '../instance-files.ts';
import { reportPackageInstall } from '../installed.ts';
import { managedHome, instanceView, type Instances, type StoredInstance } from '../instances.ts';
import { fileInfo, isMissing, reclaimLocalTree } from '../storage.ts';
import { ensureManagedSaves, selectedTransfer } from './storage.ts';
import { sameManagedBuild } from './receipt.ts';
import { verifiedGameFile } from './downloads.ts';
import { gameIndex, matchesGameFile, replaceGameFiles, stageGameArchive, verifyGameEntry } from './game-files.ts';
import type { GameSource } from './reuse.ts';
import { requireRepairSpace } from './space.ts';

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
type ReviewedOffer = Pick<OpenSourceReleaseReview, 'package' | 'release' | 'artifact'>;

function publisherRevision({ package: pkg, release, artifact }: ReviewedOffer) {
  return createHash('sha256')
    .update(JSON.stringify({ package: pkg, release, artifact }))
    .digest('hex');
}

function requireActivationReview(
  activation: LauncherReleaseActivation,
  reviewed: OpenSourceReleaseReview,
  expected: ActivationBuild,
) {
  if (
    reviewed.package.subjectId !== activation.subjectId ||
    reviewed.release.version !== expected.version ||
    !sameNativeBuild(reviewed.artifact, expected.artifact)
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

  async setChannel(id: string, channel: GameUpdateChannel) {
    if (channel !== 'pinned' && !gameChannels.includes(channel)) throw new Error('Choose a release channel.');
    const record = await this.instances.find(id);
    if (record.kind !== 'local' || !record.openSource) throw new Error('Select an installed open-source game.');
    await this.instances.write({ ...record, updateChannel: channel });
  }

  async readInstalledRelease(id: string, cursor?: string): Promise<InstalledOpenSourceRelease> {
    const instance = await this.instances.find(id);
    if (instance.kind !== 'local' || !instance.openSource) throw new Error('Select an installed open-source game.');
    const { packageId, releaseId, version, artifact } = instance.openSource;
    const pinned = v.parse(openSourceArtifactSchema, artifact);
    const installed = {
      packageId,
      releaseId,
      version,
      artifact: nativeBuildIdentity(pinned),
      ...(pinned.saves && { saves: pinned.saves }),
    };
    const updateChannel = instance.updateChannel ?? 'stable';
    const signal = AbortSignal.timeout(20_000);
    const exact = await this.catalog
      .exact({ packageId, releaseId }, signal)
      .catch(catalogueNotFound)
      .catch(() => null);
    const published = exact && 'artifacts' in exact && exact.artifacts.find((build) => sameManagedBuild(build, pinned));
    const status =
      exact === null
        ? 'unknown'
        : !exact
          ? 'unavailable'
          : published && exact.version === version
            ? 'published'
            : 'metadata-changed';
    const page =
      exact === null
        ? null
        : await this.replacementPage(installed, instance.channelSeed ?? id, updateChannel, cursor, signal).catch(
            () => null,
          );
    return {
      installed,
      status,
      updateChannel,
      replacements: page?.replacements ?? null,
      ...(page?.recommendation && { recommendation: page.recommendation }),
    };
  }

  private async recommendation(
    packageId: string,
    id: string,
    lane: GameChannel,
    releases: CatalogRelease[],
    signal: AbortSignal,
  ) {
    const target = await this.catalog.channel(packageId, lane, signal).catch(catalogueNotFound);
    if (!target) {
      // Browse is newest first. Only an unconfigured stable channel permits an implicit suggestion.
      const first =
        lane === 'stable' &&
        releases.find(
          (item) =>
            'artifacts' in item &&
            item.packageId === packageId &&
            (item.channel ?? 'stable') === 'stable' &&
            hostBuild(item.artifacts),
        );
      return first ? { releaseId: first.id, notes: '' } : undefined;
    }
    const bucket =
      createHash('sha256')
        .update(packageId + '\n' + id)
        .digest()
        .readUInt32BE(0) % 100;
    const eligible = !target.paused && bucket < target.rollout;
    if (eligible) {
      const current = await this.catalog
        .exact({ packageId, releaseId: target.releaseId }, signal)
        .catch(catalogueNotFound);
      if (current && 'artifacts' in current && hostBuild(current.artifacts))
        return { releaseId: target.releaseId, notes: target.compatibilityNotes };
    }
    return {
      releaseId: target.previousCompatibilityNotes ? target.previousReleaseId : undefined,
      notes: target.previousCompatibilityNotes ?? '',
      withheld: target.releaseId,
    };
  }

  private async replacementPage(
    { packageId, releaseId, artifact }: InstalledOpenSourceRelease['installed'],
    instanceId: string,
    channel: GameUpdateChannel,
    cursor: string | undefined,
    signal: AbortSignal,
  ) {
    const page = await this.catalog.releases(packageId, cursor, signal);
    if (page.items.length > releasePageSize) throw new Error('The catalogue returned too many releases.');
    const offer =
      cursor || channel === 'pinned'
        ? undefined
        : await this.recommendation(packageId, instanceId, channel, page.items, signal).catch(() => undefined);
    const ids = new Set(
      page.items.flatMap((release) =>
        release.packageId === packageId &&
        release.id !== releaseId &&
        'artifacts' in release &&
        hostBuild(release.artifacts)
          ? [release.id]
          : [],
      ),
    );
    if (offer && 'withheld' in offer && offer.withheld) ids.delete(offer.withheld);
    if (offer?.releaseId && offer.releaseId !== releaseId) ids.add(offer.releaseId);
    const items: OpenSourceReplacement[] = [];
    const replacements = { items, nextCursor: page.nextCursor };
    if (!ids.size) return { replacements };
    const pkg = await this.catalog.package(packageId, signal).catch(catalogueNotFound);
    if (!pkg) return { replacements };
    if (pkg.kind !== 'native-game') throw new Error('The catalogue returned a different package kind.');
    const candidates = [...ids];

    for (let offset = 0; offset < candidates.length; offset += replacementReadConcurrency) {
      const releases = await Promise.all(
        candidates
          .slice(offset, offset + replacementReadConcurrency)
          .map((id) => this.catalog.exact({ packageId, releaseId: id }, signal).catch(catalogueNotFound)),
      );
      for (const release of releases) {
        if (!release || !('artifacts' in release)) continue;
        const build = hostBuild(release.artifacts);
        // A promoted test build keeps its immutable publication label. The channel pointer
        // governs update recommendations; the exact installation review still shows the original label.
        const lane = offer?.releaseId === release.id && channel !== 'pinned' ? channel : (release.channel ?? 'stable');
        if (!build || sameNativeBuild(build, artifact) || (lane !== 'stable' && lane !== channel)) continue;
        const entry: OpenSourceReplacement = {
          id: release.id,
          version: release.version,
          provenance: release.provenance,
          publisher: pkg.publisher,
          channel: lane,
          ...(release.changes && { changes: release.changes }),
          artifact: nativeBuildIdentity(build),
        };
        if (offer?.releaseId === release.id && lane === channel) items.unshift(entry);
        else items.push(entry);
      }
    }
    const recommendation =
      offer?.releaseId && items.find((item) => item.id === offer.releaseId && item.channel === channel)
        ? { releaseId: offer.releaseId, notes: offer.notes }
        : undefined;
    return { replacements, recommendation };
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
    const offer = { package: pkg, release, artifact };
    return { ...offer, revision: publisherRevision(offer) };
  }

  // A transfer can span a catalogue withdrawal. Only recheck publication here.
  // The instance is already locked and a Web activation was consumed at approval.
  private async confirmPublication(review: ReviewedOffer, signal?: AbortSignal) {
    const ref = { packageId: review.release.packageId, releaseId: review.release.id };
    const current = await this.offer(ref, signal).catch(catalogueNotFound);
    if (!current) throw new Error('This exact release is no longer published.');
    if (current.revision !== publisherRevision(review))
      throw new Error('The release review changed. Review the installation again.');
  }

  async review(ref: ReleaseRef, signal?: AbortSignal): Promise<OpenSourceReleaseReview> {
    const review = await this.offer(ref, signal);
    const state = await this.instances.gameInstallState(instanceId(ref, review.artifact));
    const revision = state
      ? createHash('sha256')
          .update(JSON.stringify([review.revision, state]))
          .digest('hex')
      : review.revision;
    const offer = { ...review, ...state };
    return { ...offer, revision, ...(await this.instances.gameDownloads.preview(offer)) };
  }

  async confirm(ref: ReleaseRef & { revision: string }, signal?: AbortSignal) {
    const review = await this.review(ref, signal);
    if (review.revision !== ref.revision) throw new Error('The release review changed. Review the installation again.');
    return review;
  }

  private async activationBuild(activation: LauncherReleaseActivation, signal?: AbortSignal): Promise<ActivationBuild> {
    const { version, artifacts } = await this.catalog.releaseActivation(activation, signal);
    const artifact = buildForThisHost(artifacts);
    if (activation.build && launcherBuildPin(artifact) !== activation.build) {
      throw new Error(
        'The shared build does not match the download for this computer. Choose a compatible build on the release page.',
      );
    }
    return { version, artifact };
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
        !sameNativeBuild(pinned.artifact, expected.artifact)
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
    if (review.local === 'archived') throw new Error('Restore this game from Archived instances.');
    if (review.local === 'cleanup') throw new Error('Finish storage cleanup before reinstalling.');
    const { artifact, release, package: pkg } = review;
    const previous = control?.gameSourceFolder
      ? await selectedTransfer(control.gameSourceFolder, instanceId(ref, artifact), artifact)
      : await this.previousSource(review, signal);
    const installed = await this.instances.installOpenSourceGame(
      instanceId(ref, artifact),
      pkg.title,
      pkg.subjectId,
      { packageId: release.packageId, releaseId: release.id, version: release.version, artifact },
      (file, publish, restoreDirectory) => {
        if (restoreDirectory !== review.restoreDirectory)
          throw new Error('The original game folder changed. Review the installation again.');
        return this.instances.gameDownloads.transfer(
          review,
          this.fetcher,
          async (verified) => {
            reportPackageInstall(control, { phase: 'staging' });
            if (artifact.payload) {
              const home = dirname(dirname(file));
              // Publish both files with the directory. A crash after the move
              // cannot leave a second index listed as a paused download.
              await rename(verified + '.index', join(home, gameIndex));
              await stageGameArchive(verified, home, artifact, signal, previous?.transfer ? undefined : previous);
            } else await this.stageExecutable(verified, file, artifact, signal);
            await this.confirmPublication(review, signal);
            return publish(verified);
          },
          control,
          undefined,
          previous,
        );
      },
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
    const workingDirectory = join(managedHome(instance, this.instances.directory(instance.id)), 'game');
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
    const installRepair = async (online?: { path: string; review: ReviewedOffer }) => {
      const replacement = online?.path;
      reportPackageInstall(control, { phase: 'staging' });
      if (artifact.payload) {
        await copyFile(
          replacement ? replacement + '.index' : join(root, gameIndex),
          join(staging, gameIndex),
          constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE,
        );
        await stageGameArchive(replacement ?? verified, staging, artifact, signal, { home: root, artifact });
      } else await this.stageExecutable(replacement ?? verified, pending, artifact, signal);
      signal?.throwIfAborted();
      await instanceFolder(workingDirectory, true);
      let recovery = replacement ?? verified;
      if (replacement && (await fileInfo(replacement))?.dev !== (await fileInfo(staging))?.dev) {
        recovery = join(staging, verifiedGameFile);
        await copyFile(replacement, recovery, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
        if (!(await this.matches(recovery, artifact, signal)))
          throw new Error('The copied recovery file does not match the installed release.');
      }
      signal?.throwIfAborted();
      if (online) await this.confirmPublication(online.review, signal);
      signal?.throwIfAborted();
      control?.beginCommit?.();
      reportPackageInstall(control, { phase: 'publishing' });
      await ensureManagedSaves(root, artifact);
      if (replacement) await rename(recovery, verified);
      if (artifact.payload) {
        await replaceGameFiles(root, staging, artifact);
        await rename(join(staging, gameIndex), join(root, gameIndex));
      } else await rename(pending, executable);
      if (replacement && recovery !== replacement) await rm(replacement);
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
        if (!sameManagedBuild(published, artifact) || release.version !== instance.openSource.version) {
          throw new Error('The published build differs from the installed release.');
        }
        return await this.instances.gameDownloads.transfer(
          review,
          this.fetcher,
          (path) => installRepair({ path, review }),
          control,
          instance.id,
          { home: root, artifact },
        );
      }
      await requireRepairSpace(root, artifact, join(root, gameIndex), signal);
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
