import { artifactSources, type PublishedArtifact } from '@rezics/distribution/artifacts';
import type { ExtensionSubmission } from '@rezics/launcher-contract/registry';
import { newId, routeOf } from '../route/route.ts';
import { verifyExtensionSubmission } from './extension-verification.ts';
import submissionSave from './submission-save.sql';
import submissionApprove from './submission-approve.sql';
import reportCreate from './report-create.sql';
import reportResolve from './report-resolve.sql';
import releaseRevoke from './release-revoke.sql';
import { PLATFORM_RESOURCE } from '../access/bootstrap-governance.ts';
import {
  principalCommandIdentity,
  authoritativeTimeValue,
  noEffect,
  runCommand,
  type CommandAuthorization,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor } from '../request/access.ts';
import { launcherSearchKey } from './catalogue.ts';
import { readLauncherRelease } from './published-release.ts';
import {
  LAUNCHER_TITLE_KEY_BYTES,
  type LauncherPackage,
  type LauncherRelease,
  type LauncherReleaseReference,
  type PublishLauncherRelease,
} from './contract.ts';
import packageReserve from './package-reserve-release.sql';
import packageWithdraw from './package-withdraw-release.sql';
import releasePublish from './release-publish.sql';
import releaseWithdraw from './release-withdraw.sql';

type CommandConfig = { pool: Pool; clock: () => Date };
type CommandContext = {
  actor: AccountActor;
  deadline: number;
  key: string;
  authorization: CommandAuthorization;
};

function commandOptions(
  config: CommandConfig,
  context: CommandContext,
  action: 'publish' | 'withdraw' | 'submit' | 'report' | 'moderate' | 'revoke',
  input: unknown,
) {
  const { actor, deadline, key, authorization } = context;
  const resource =
    action === 'submit' || action === 'report'
      ? { id: actor.accountId, route: routeOf(actor.accountId) }
      : PLATFORM_RESOURCE;
  if (
    authorization.action !== `launcher:${action}` ||
    authorization.resource.id !== resource.id ||
    authorization.resource.route !== resource.route
  )
    throw new ProblemError('forbidden');
  const operation = `launcher.release.${action}`;
  return {
    partition: 0,
    clock: config.clock,
    deadline,
    authorization,
    ...principalCommandIdentity(actor),
    receipt: { kind: operation, key, digest: requestDigest(operation, actor, input) },
  };
}

function releaseEvent(
  action: 'published' | 'withdrawn' | 'revoked' | 'submitted',
  reference: LauncherReleaseReference,
) {
  return {
    type: `com.rezics.launcher.release.${action}.v1`,
    subject: PLATFORM_RESOURCE.id,
    data: reference,
  };
}

function validateArtifact(artifact: PublishedArtifact) {
  try {
    artifactSources(artifact);
  } catch {
    throw new ProblemError('invalid_request', {
      detail: 'Use one to five distinct public HTTPS file locations with a common size and SHA-256.',
    });
  }
}

function validatePublication(packageId: string, input: { package: LauncherPackage; release: LauncherRelease }) {
  const { package: pkg, release } = input;
  if (pkg.id !== packageId || release.packageId !== packageId || release.compatibility.kind !== pkg.kind)
    throw new ProblemError('invalid_request', {
      detail: 'Package, release and compatibility must name the same kind and package.',
    });
  const titleKey = launcherSearchKey(pkg.title);
  if (!titleKey || !pkg.publisher.trim())
    throw new ProblemError('invalid_request', { detail: 'A package needs a title and publisher.' });
  if (Buffer.byteLength(titleKey) > LAUNCHER_TITLE_KEY_BYTES)
    throw new ProblemError('invalid_request', { detail: 'The normalized package title is too large.' });
  if ('artifacts' in release) {
    const targets = new Set<string>();
    for (const artifact of release.artifacts) {
      const { platform, arch } = artifact;
      const target = `${platform}/${arch}`;
      if (targets.has(target))
        throw new ProblemError('invalid_request', { detail: 'Supply one artifact per platform and architecture.' });
      targets.add(target);
      validateArtifact(artifact);
    }
    return titleKey;
  }
  if (pkg.kind === 'overlay-panel' && release.artifact.size > 16_384)
    throw new ProblemError('invalid_request', { detail: 'Overlay panel artifacts must fit within 16 KiB.' });
  const workshop = release.compatibility.kind === 'minecraft-mod' && release.compatibility.workshop;
  if (workshop && (!workshop.license.trim() || !workshop.changes.trim()))
    throw new ProblemError('invalid_request', { detail: 'Provide the mod licence and changes for this release.' });
  validateArtifact(release.artifact);
  const seen = new Set<string>();
  for (const requirement of release.requires) {
    if (seen.has(requirement.packageId) || requirement.packageId === packageId)
      throw new ProblemError('invalid_request', {
        detail: 'Specify a single required release per other package.',
      });
    seen.add(requirement.packageId);
  }
  return titleKey;
}

function compatibleDependency(release: LauncherRelease, dependency: LauncherRelease | null) {
  if (!dependency || release.compatibility.kind !== dependency.compatibility.kind) return false;
  if (release.compatibility.kind === 'overlay-panel') return true;
  return (
    release.compatibility.kind === 'minecraft-mod' &&
    dependency.compatibility.kind === 'minecraft-mod' &&
    release.compatibility.gameVersion === dependency.compatibility.gameVersion &&
    release.compatibility.loader === dependency.compatibility.loader
  );
}

export function publishLauncherRelease(
  config: CommandConfig,
  context: CommandContext,
  packageId: string,
  input: PublishLauncherRelease | ExtensionSubmission,
) {
  const pkg = input.package;
  const approved = 'content' in input ? verifyExtensionSubmission(input) : undefined;
  const release = approved?.release ?? ('release' in input ? input.release : undefined);
  if (!release || (!approved && pkg.kind === 'workbench-extension')) throw new ProblemError('invalid_request');
  const titleKey = validatePublication(packageId, { package: pkg, release });
  return runCommand(config.pool, commandOptions(config, context, 'publish', input), async (tx, { time }) => {
    if (approved) {
      const { provenance } = approved.release;
      const claimed = await submissionApprove.run(tx, {
        account_id: provenance.accountId,
        package_id: packageId,
        digest: approved.digest,
        at: authoritativeTimeValue(time),
        namespace: packageId.split('.')[0]!,
        publisher: pkg.publisher,
        public_key: provenance.publicKey,
      });
      if (!claimed?.accepted)
        throw new ProblemError('conflict', { detail: 'Check publisher custody and the current signed submission.' });
    }
    // Resolve only explicitly pinned predecessors. Earlier publication prevents cycles.
    for (const requirement of release.requires) {
      const dependency = await readLauncherRelease(tx, requirement.packageId, requirement.releaseId);
      if (!compatibleDependency(release, dependency))
        throw new ProblemError('conflict', {
          detail: 'A required release is missing, has been withdrawn or is incompatible.',
        });
    }
    const reserved = await packageReserve.run(tx, {
      id: pkg.id,
      kind: pkg.kind,
      publisher: pkg.publisher,
      title: pkg.title,
      title_key: titleKey,
      summary: pkg.summary,
      subject_id: pkg.subjectId ?? null,
      repository: approved?.release.artifact.repository.toLowerCase() ?? null,
      repository_id: approved ? BigInt(approved.release.artifact.repositoryId) : null,
    });
    if (!reserved) throw new ProblemError('conflict', { detail: 'Published package metadata is immutable.' });
    const native = 'artifacts' in release ? release : undefined;
    const artifact = 'artifact' in release ? release.artifact : undefined;
    const inserted = await releasePublish.run(tx, {
      package_id: packageId,
      id: release.id,
      version: release.version,
      compatibility: JSON.stringify(release.compatibility),
      artifact_url: artifact?.url ?? null,
      artifact_mirrors: artifact && 'mirrors' in artifact && artifact.mirrors ? jsonParameter(artifact.mirrors) : null,
      artifact_size: artifact ? BigInt(artifact.size) : null,
      artifact_sha256: artifact?.sha256 ?? null,
      provenance: native ? jsonParameter(native.provenance) : null,
      extension: approved ? jsonParameter(approved.release) : null,
      artifacts: native ? jsonParameter(native.artifacts) : null,
      requirements: JSON.stringify(release.requires),
      published_at: authoritativeTimeValue(time),
    });
    if (!inserted) throw new ProblemError('conflict', { detail: 'The release ID or version already exists.' });
    return { value: release, events: [releaseEvent('published', { packageId, releaseId: release.id })] };
  });
}

export function withdrawLauncherRelease(
  config: CommandConfig,
  context: CommandContext,
  reference: LauncherReleaseReference,
) {
  const { packageId, releaseId } = reference;
  return runCommand(config.pool, commandOptions(config, context, 'withdraw', reference), async (tx, { time }) => {
    const result = await releaseWithdraw.run(tx, {
      package_id: packageId,
      release_id: releaseId,
      at: authoritativeTimeValue(time),
    });
    if (!result?.present) throw new ProblemError('not_found');
    const value = { withdrawn: true as const };
    if (!result.changed) return noEffect(value);
    const reduced = await packageWithdraw.run(tx, { id: packageId });
    if (!reduced) throw new Error('Launcher package visibility counter is inconsistent');
    return { value, events: [releaseEvent('withdrawn', reference)] };
  });
}

export function submitExtension(config: CommandConfig, context: CommandContext, input: ExtensionSubmission) {
  if (input.provenance.accountId !== context.actor.accountId) throw new ProblemError('forbidden');
  const { release, digest } = verifyExtensionSubmission(input);
  validatePublication(input.package.id, { package: input.package, release });
  const reference = { packageId: release.packageId, releaseId: release.id };
  return runCommand(config.pool, commandOptions(config, context, 'submit', input), async (tx, { time }) => {
    await submissionSave.run(tx, {
      account_id: context.actor.accountId,
      package_id: release.packageId,
      digest,
      at: authoritativeTimeValue(time),
    });
    return { value: reference, events: [releaseEvent('submitted', reference)] };
  });
}

function requireReason(reason: string) {
  if (!reason || reason !== reason.trim() || /[\u202a-\u202e\u2066-\u2069]/u.test(reason))
    throw new ProblemError('invalid_request', { detail: 'Supply a short, single-line explanation.' });
}

export function revokeExtension(
  config: CommandConfig,
  context: CommandContext,
  reference: LauncherReleaseReference,
  reason: string,
) {
  requireReason(reason);
  return runCommand(
    config.pool,
    commandOptions(config, context, 'revoke', { ...reference, reason }),
    async (tx, { time }) => {
      const result = await releaseRevoke.run(tx, {
        package_id: reference.packageId,
        release_id: reference.releaseId,
        reason,
        at: authoritativeTimeValue(time),
      });
      if (!result?.present) throw new ProblemError('not_found');
      if (!result.changed) throw new ProblemError('conflict', { detail: 'This release already has a revocation.' });
      if (result.visible && !(await packageWithdraw.run(tx, { id: reference.packageId })))
        throw new Error('Launcher package visibility counter is inconsistent');
      return { value: { revoked: true as const }, events: [releaseEvent('revoked', reference)] };
    },
  );
}

export function reportExtension(
  config: CommandConfig,
  context: CommandContext,
  reference: LauncherReleaseReference,
  reason: string,
) {
  requireReason(reason);
  const reportId = newId(0);
  return runCommand(
    config.pool,
    commandOptions(config, context, 'report', { ...reference, reason }),
    async (tx, { time }) => {
      const result = await reportCreate.run(tx, {
        id: reportId,
        package_id: reference.packageId,
        release_id: reference.releaseId,
        reporter: context.actor.accountId,
        reason,
        at: authoritativeTimeValue(time),
      });
      if (!result?.present) throw new ProblemError('not_found');
      if (!result.submitted) throw new ProblemError('conflict');
      return {
        value: { reportId },
        events: [{ type: 'com.rezics.launcher.report.created.v1', subject: PLATFORM_RESOURCE.id, data: { reportId } }],
      };
    },
  );
}

export function resolveExtensionReport(
  config: CommandConfig,
  context: CommandContext,
  reportId: string,
  decision: 'withdrawn' | 'revoked' | 'dismissed',
) {
  return runCommand(
    config.pool,
    commandOptions(config, context, 'moderate', { reportId, decision }),
    async (tx, { time }) => {
      const resolved = await reportResolve.run(tx, { id: reportId, decision, at: authoritativeTimeValue(time) });
      if (!resolved?.resolved)
        throw new ProblemError('conflict', { detail: 'The report is closed, missing or awaiting that action.' });
      return {
        value: { reportId },
        events: [{ type: 'com.rezics.launcher.report.resolved.v1', subject: PLATFORM_RESOURCE.id, data: { reportId } }],
      };
    },
  );
}
