import { createHash, createHmac } from 'node:crypto';
import metricBuild from './metric-build.sql';
import metricRecord from './metric-record.sql';
import activeChannel from './channel-current.sql';
import saveChannel from './channel-save.sql';
import channelTarget from './channel-target.sql';
import canonicalize from 'canonicalize';
import { readSubjectPublicStates } from '../semantic/index.ts';
import { artifactSources, type PublishedArtifact } from '@rezics/distribution/artifacts';
import type { ExtensionSubmission } from '@rezics/launcher-contract/registry';
import { newId, routeOf } from '../route/route.ts';
import { verifyExtensionSubmission } from './extension-verification.ts';
import studioApprove from './studio-approve.sql';
import studioBinding from './studio-binding.sql';
import studioMember from './studio-member.sql';
import studioPermission from './studio-permission.sql';
import gameReview from './game-review.sql';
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
  type CommandTransaction,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor } from '../request/access.ts';
import { isPublicGame, launcherSearchKey } from './catalogue.ts';
import { readLauncherRelease } from './published-release.ts';
import {
  LAUNCHER_TITLE_KEY_BYTES,
  type LauncherPackage,
  type LauncherRelease,
  type LauncherReleaseReference,
  type PublishLauncherRelease,
  type StudioMember,
  type ChannelChange,
  type GameObservation,
  type GameChannel,
  type StudioBinding,
  type StudioSubmission,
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
  action: 'publish' | 'withdraw' | 'submit' | 'report' | 'observe' | 'moderate' | 'revoke',
  input: unknown,
  operation = `launcher.release.${action}`,
) {
  const { actor, deadline, key, authorization } = context;
  const resource =
    action === 'submit' || action === 'report' || action === 'observe'
      ? { id: actor.accountId, route: routeOf(actor.accountId) }
      : PLATFORM_RESOURCE;
  if (
    authorization.action !== `launcher:${action}` ||
    authorization.resource.id !== resource.id ||
    authorization.resource.route !== resource.route
  )
    throw new ProblemError('forbidden');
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
      if (artifact.payload) validateArtifact(artifact.payload);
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
  const submittedBy = 'submittedBy' in input ? input.submittedBy : undefined;
  if (submittedBy && (!('artifacts' in release) || !pkg.subjectId)) throw new ProblemError('invalid_request');
  return runCommand(config.pool, commandOptions(config, context, 'publish', input), async (tx, { time }) => {
    if (!submittedBy && pkg.kind === 'native-game' && pkg.subjectId) await requireGameSubject(tx, pkg.subjectId);
    if (submittedBy && pkg.subjectId) {
      if (submittedBy === context.actor.accountId) throw new ProblemError('forbidden');
      await requireSubmitter(tx, submittedBy, pkg.subjectId, pkg.publisher, pkg.id);
      const accepted = await studioApprove.run(tx, {
        account_id: submittedBy,
        package_id: packageId,
        digest: studioDigest(pkg, release),
        at: authoritativeTimeValue(time),
      });
      if (!accepted) throw new ProblemError('conflict', { detail: 'The current studio submission does not match.' });
    }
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
      channel: native?.channel ?? null,
      changes: native?.changes ?? null,
      requirements: JSON.stringify(release.requires),
      published_at: authoritativeTimeValue(time),
    });
    if (!inserted) throw new ProblemError('conflict', { detail: 'The release ID or version already exists.' });
    if (native) {
      await gameReview.run(tx, {
        id: newId(0),
        package_id: packageId,
        release_id: native.id,
        decision: submittedBy ? 'approved' : 'curated',
        subject_id: pkg.subjectId ?? null,
        previous_subject_id: null,
        at: authoritativeTimeValue(time),
      });
    }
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

function studioDigest(pkg: LauncherPackage, release: LauncherRelease) {
  return createHash('sha256')
    .update(canonicalize({ package: pkg, release })!)
    .digest('hex');
}

async function requireGameSubject(tx: CommandTransaction, subjectId: string) {
  if (routeOf(subjectId) === null) throw new ProblemError('invalid_request');
  const [subject] = await readSubjectPublicStates(tx, [subjectId]);
  if (!isPublicGame(subject)) throw new ProblemError('not_found');
}

async function requireSubmitter(
  tx: CommandTransaction,
  accountId: string,
  subjectId: string,
  publisher: string,
  packageId: string,
) {
  const grant = await studioPermission.run(tx, {
    account_id: accountId,
    subject_id: subjectId,
    publisher,
    package_id: packageId,
  });
  if (!grant || (grant.role !== 'submitter' && grant.role !== 'producer')) throw new ProblemError('forbidden');
  await requireGameSubject(tx, subjectId);
}

function studioEvent(decisionId: string) {
  return { type: 'com.rezics.launcher.studio.changed.v1', subject: PLATFORM_RESOURCE.id, data: { decisionId } };
}

export function updateStudioMember(config: CommandConfig, context: CommandContext, input: StudioMember) {
  if (routeOf(input.accountId) === null || !input.publisher.trim()) throw new ProblemError('invalid_request');
  return runCommand(
    config.pool,
    commandOptions(config, context, 'publish', input, 'launcher.studio.member'),
    async (tx) => {
      if (input.role !== 'remove') await requireGameSubject(tx, input.subjectId);
      const changed = await studioMember.run(tx, {
        account_id: input.accountId,
        subject_id: input.subjectId,
        publisher: input.publisher,
        role: input.role,
      });
      if (!changed?.changed) throw new ProblemError('conflict');
      const decisionId = newId(0);
      return { value: { decisionId }, events: [studioEvent(decisionId)] };
    },
  );
}

export function submitGame(config: CommandConfig, context: CommandContext, input: StudioSubmission) {
  const { package: pkg, release } = input;
  validatePublication(pkg.id, input);
  return runCommand(
    config.pool,
    commandOptions(config, context, 'submit', input, 'launcher.studio.submit'),
    async (tx, { time }) => {
      await requireSubmitter(tx, context.actor.accountId, pkg.subjectId, pkg.publisher, pkg.id);
      await submissionSave.run(tx, {
        account_id: context.actor.accountId,
        package_id: pkg.id,
        digest: studioDigest(pkg, release),
        at: authoritativeTimeValue(time),
      });
      const value = { packageId: pkg.id, releaseId: release.id };
      return { value, events: [releaseEvent('submitted', value)] };
    },
  );
}

export function bindStudioGame(config: CommandConfig, context: CommandContext, input: StudioBinding) {
  if (input.previousSubjectId === input.subjectId) throw new ProblemError('invalid_request');
  return runCommand(
    config.pool,
    commandOptions(config, context, 'publish', input, 'launcher.studio.bind'),
    async (tx, { time }) => {
      await requireGameSubject(tx, input.subjectId);
      const reference = {
        package_id: input.packageId,
        release_id: input.releaseId,
        subject_id: input.subjectId,
        previous_subject_id: input.previousSubjectId,
      };
      const updated = await studioBinding.run(tx, reference);
      if (!updated)
        throw new ProblemError('conflict', { detail: 'Check the game, release and expected previous binding.' });
      const decisionId = newId(0);
      await gameReview.run(tx, { ...reference, id: decisionId, decision: 'bound', at: authoritativeTimeValue(time) });
      return { value: { decisionId }, events: [studioEvent(decisionId)] };
    },
  );
}

export function changeGameChannel(config: CommandConfig, context: CommandContext, input: ChannelChange) {
  const { packageId, channel, expectedRevision } = input;
  if (input.action === 'promote') requireReason(input.compatibilityNotes);
  return runCommand<GameChannel>(
    config.pool,
    commandOptions(config, context, 'publish', input, 'launcher.studio.channel'),
    async (tx, { time }) => {
      const current = await activeChannel.run(tx, { package_id: packageId, channel });
      if ((current?.revision ?? 0) !== expectedRevision)
        throw new ProblemError('conflict', { detail: 'Review the current channel revision before changing it.' });
      const rollback = input.action === 'rollback';
      const target =
        input.action === 'promote' ? input.releaseId : rollback ? current?.previous_release_id : current?.release_id;
      const notes =
        input.action === 'promote'
          ? input.compatibilityNotes
          : rollback
            ? current?.previous_notes
            : current?.compatibility_notes;
      if (!target || !notes)
        throw new ProblemError('conflict', { detail: 'No reviewed release is available for that action.' });
      const live = await channelTarget.run(tx, { package_id: packageId, release_id: target });
      if (!live) throw new ProblemError('not_found');
      const replace = current && current.release_id !== target && !current.retired && !current.paused;
      // Changing a percentage or pausing must preserve the same known-good fallback.
      const previous = rollback
        ? null
        : replace
          ? current.release_id
          : current?.previous_live
            ? current.previous_release_id
            : null;
      const previousNotes = previous ? (replace ? current.compatibility_notes : current?.previous_notes) : null;
      const rollout = input.action === 'promote' ? input.rollout : rollback ? 100 : current!.rollout;
      const paused = input.action === 'pause';
      const revision = expectedRevision + 1;
      const saved = await saveChannel.run(tx, {
        package_id: packageId,
        channel,
        revision,
        release_id: target,
        compatibility_notes: notes,
        previous_release_id: previous,
        previous_notes: previousNotes ?? null,
        rollout,
        paused,
        at: authoritativeTimeValue(time),
      });
      if (!saved) throw new ProblemError('conflict');
      return {
        value: {
          packageId,
          channel,
          revision,
          releaseId: target,
          rollout,
          paused,
          compatibilityNotes: notes,
          ...(previous && previousNotes
            ? { previousReleaseId: previous, previousCompatibilityNotes: previousNotes }
            : {}),
        },
        events: [studioEvent(newId(0))],
      };
    },
  );
}

export function recordObservation(
  config: CommandConfig & { routeKey: Uint8Array },
  context: CommandContext,
  input: GameObservation,
) {
  return runCommand(
    config.pool,
    commandOptions(config, context, 'observe', input, 'launcher.studio.observe'),
    async (tx, { time }) => {
      const { packageId, releaseId, platform, arch, day } = input;
      if (day !== new Date(authoritativeTimeValue(time)).toISOString().slice(0, 10))
        throw new ProblemError('invalid_request');
      const target = { package_id: packageId, release_id: releaseId, platform, arch };
      const build = await metricBuild.run(tx, target);
      if (!build?.subject_id || build.retired) throw new ProblemError('not_found');
      await requireGameSubject(tx, build.subject_id);
      // Distinct, short-lived retry markers. Never store an account, session or device on an observation.
      const key = createHmac('sha256', config.routeKey).update('launcher.daily-stage.v1').digest();
      const stages = ['participants', ...new Set(input.stages)];
      const claims = stages.map((stage) =>
        createHmac('sha256', key)
          .update(
            JSON.stringify([
              'launcher.daily-stage',
              day,
              build.subject_id,
              packageId,
              releaseId,
              platform,
              arch,
              stage,
              context.actor.accountId,
            ]),
          )
          .digest('hex'),
      );
      const counted = await metricRecord.run(tx, {
        ...target,
        subject_id: build.subject_id,
        day,
        stages,
        claims,
        buckets: claims.map((claim) => parseInt(claim.slice(0, 2), 16) % 32),
      });
      const value = { accepted: true as const };
      if (!counted?.changed) return noEffect(value);
      return { value, events: [studioEvent(newId(0))] };
    },
  );
}
