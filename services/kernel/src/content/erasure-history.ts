import type { CommandTransaction } from '../command/command.ts';
import { bindCommandHistoryEvidence, declareCommandHistory, declareEventHistory } from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS as bits,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';

const receipts = {
  'content.media.reserve': 'upload',
  'content.media.complete': 'upload',
  'content.media.importFromUrl': 'upload',
  'content.reaction.set': 'reaction',
  'content.reaction.clear': 'reaction',
  'content.thread.create': 'publication',
  'content.post.create': 'publication',
  'content.post.revise': 'publication',
  'content.contribution.claim': 'claim',
  'content.report.create': 'report',
  'content.report.triage': 'triage',
  'content.report.dismiss': 'dismiss',
  'content.report.withdraw': 'withdraw',
} as const;

const events = {
  'com.rezics.content.media.reserved.v1': 'upload',
  'com.rezics.content.media.import-requested.v1': 'upload',
  'com.rezics.content.media.uploaded.v1': 'image',
  'com.rezics.content.media.available.v1': 'image',
  'com.rezics.content.media.rejected.v1': 'image',
  'com.rezics.content.authored-field.created.v1': 'field',
  'com.rezics.content.reaction.changed.v1': 'reaction',
  'com.rezics.content.report.created.v1': 'report',
  'com.rezics.content.report.triaged.v1': 'triage',
  'com.rezics.content.report.resolved.v1': 'dismiss',
  'com.rezics.content.report.withdrawn.v1': 'withdraw',
  'com.rezics.content.thread.created.v1': 'publication',
  'com.rezics.content.post.created.v1': 'publication',
  'com.rezics.content.post.published.v1': 'publication',
  'com.rezics.content.revision.created.v1': 'publication',
  'com.rezics.content.thread.classified.v1': 'publication',
  'com.rezics.content.realm-discovery.changed.v1': 'publication',
  'com.rezics.content.contribution.submitted.v1': 'publication',
  'com.rezics.content.contribution.claimed.v1': 'claim',
} as const;

type Kind = keyof typeof receipts;
type Purpose = (typeof events)[keyof typeof events];
const gap = { ready: false, gap: 'content-owner-association-unavailable' } as const;

function account(accountId: string, roles: number) {
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) throw new TypeError('Invalid Content history account');
  return { accountId, accountRoute, roles };
}

/** Access binds the authenticated executor, principal and delegation. A publication
 * may have a different author. Only avatar reservations have an account container. */
export function declareContentHistory(
  tx: CommandTransaction,
  kind: Exclude<Kind, 'content.contribution.claim' | `content.report.${string}`>,
  accountId: string,
  eventCount: number,
  containerId?: string,
) {
  const purpose = receipts[kind];
  const accounts = [account(accountId, purpose === 'upload'
    ? bits.uploader | (accountId === containerId ? bits.subject : 0)
    : purpose === 'publication' ? bits.author : bits.actor)];
  return declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: Array.from({ length: eventCount }, () => ({ artifactType: 'outbox-event/v1' as const, accounts })),
  });
}

/** The report target may be an account even when the viewer submits anonymously.
 * No other target kind puts an account identity in the target slot. */
export function declareReportHistory(tx: CommandTransaction, reporter?: string, target?: string) {
  const accounts = [];
  if (reporter) accounts.push(account(reporter, bits.reporter | (reporter === target ? bits.subject : 0)));
  if (target && target !== reporter) accounts.push(account(target, bits.subject));
  return declareCommandHistory(tx, 'content.report.create', {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: [{ artifactType: 'outbox-event/v1', accounts }],
  });
}

/** The assignment relay reads the current and preceding owners and invitees.
 * Record both sides once even when the reviewer also owns the case. */
export function declareReportTransitionHistory(
  tx: CommandTransaction,
  kind: 'content.report.triage' | 'content.report.dismiss' | 'content.report.withdraw',
  actorId: string,
  assignments?: { owners: (string | null)[]; invites: (string | null)[] },
) {
  const roles = new Map<string, number>([[actorId, kind === 'content.report.withdraw' ? bits.reporter : bits.reviewer]]);
  for (const id of assignments?.owners ?? []) if (id) roles.set(id, (roles.get(id) ?? 0) | bits.owner);
  for (const id of assignments?.invites ?? []) if (id) roles.set(id, (roles.get(id) ?? 0) | bits['related-party']);
  const accounts = [...roles].map(([id, mask]) => account(id, mask));
  return declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: [{ artifactType: 'outbox-event/v1', accounts }],
  });
}

/** A moderation decision may be applied asynchronously, without a command principal. */
export function declareDecisionHistory(tx: CommandTransaction, reviewer: string) {
  const accounts = [account(reviewer, bits.reviewer)];
  bindCommandHistoryEvidence(tx, accounts);
  return declareEventHistory(tx, [{ artifactType: 'outbox-event/v1', accounts }]);
}

/** Image workers have no authenticated caller. Their locked media row supplies
 * the uploader and, for an avatar, the same account in the container role. */
export function declareImageHistory(tx: CommandTransaction, uploaderId: string | null, containerId: string) {
  if (!uploaderId) throw new Error('Cannot publish an image without its original reservation owner');
  const accounts = [account(uploaderId, bits.uploader | (uploaderId === containerId ? bits.subject : 0))];
  bindCommandHistoryEvidence(tx, accounts);
  return declareEventHistory(tx, [{ artifactType: 'outbox-event/v1', accounts }]);
}

function matches(artifact: HistoryArtifact, barrier: HistoryBarrier, purpose: Purpose, kind?: Kind) {
  const { locator, accounts } = artifact;
  if (locator.artifactType === 'durable-work/v1' || locator.partitionNo !== artifact.partition ||
      !accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute) ||
      accounts.some((a) => !a.roles || routeOf(a.accountId) !== a.accountRoute)) return false;
  const role = (mask: number) => accounts.filter((a) => a.roles & mask);
  const actors = role(bits.actor);
  const principals = role(bits.principal);
  if (purpose === 'report' && !actors.length) {
    return accounts.length === 1 && accounts[0]!.roles === bits.subject &&
      (locator.artifactType === 'outbox-event/v1' ||
       (locator.principalKind === 'anonymous' && locator.commandKindId === COMMAND_HISTORY_KINDS['content.report.create']));
  }
  if (purpose === 'dismiss' && !actors.length)
    return locator.artifactType === 'outbox-event/v1' && accounts.length === 1 && accounts[0]!.roles === bits.reviewer;
  if (purpose === 'image' && !actors.length) {
    return locator.artifactType === 'outbox-event/v1' && accounts.length === 1 &&
      role(bits.uploader).length === 1 && !(accounts[0]!.roles & ~(bits.uploader | bits.subject));
  }
  if (actors.length !== 1 || principals.length !== 1) return false;
  const actor = actors[0]!;
  const delegated = actor.accountId !== principals[0]!.accountId;
  if (delegated && !(actor.roles & bits.delegate)) return false;
  if (role(bits.delegate).some((a) => a.accountId !== actor.accountId)) return false;
  if (locator.artifactType === 'command-receipt/v1' &&
      (!kind || locator.commandKindId !== COMMAND_HISTORY_KINDS[kind] ||
        locator.principalKind !== 'account' || locator.principalId !== actor.accountId)) return false;
  // A single Semantic revision can retain earlier contributors in addition to the
  // authenticated author of the new field. Semantic enrolls those source roles.
  if (purpose === 'field') return !!(actor.roles & bits.author);
  const identity = bits.actor | bits.principal | bits.delegate | bits['acting-human'] | bits.operator;
  const allowed = purpose === 'report' ? bits.reporter | bits.subject
    : purpose === 'triage' ? bits.reviewer | bits.owner | bits['related-party']
    : purpose === 'dismiss' ? bits.reviewer
    : purpose === 'withdraw' ? bits.reporter
    : purpose === 'claim' ? bits.author | bits.subject
    : purpose === 'publication' ? bits.author
    : purpose === 'reaction' ? 0 : bits.uploader | bits.subject;
  if (accounts.some((a) => a.roles & ~(identity | allowed))) return false;
  if (purpose === 'reaction') return true;
  if (purpose === 'withdraw') return role(bits.reporter).length === 1 && !!(actor.roles & bits.reporter);
  if (purpose === 'triage' || purpose === 'dismiss')
    return role(bits.reviewer).length === 1 && !!(actor.roles & bits.reviewer) &&
      role(bits.owner).length <= 2 && role(bits['related-party']).length <= 2;
  if (purpose === 'report')
    return role(bits.reporter).length === 1 && !!(actor.roles & bits.reporter) && role(bits.subject).length <= 1;
  if (purpose === 'publication') return role(bits.author).length === 1;
  if (purpose === 'claim') return role(bits.author).length === 1 && role(bits.subject).length === 1 &&
    !!(actor.roles & bits.subject);
  return role(bits.uploader).length === 1 && !!(actor.roles & bits.uploader) &&
    role(bits.subject).every((a) => a.accountId === actor.accountId);
}

/** These HTTP receipts have no live work consumer. The native outbox receiver
 * additionally locks the exact relay checkpoint and all original effect receipts,
 * including upload indexing, reaction counts, publication and author projections. */
export function registerContentHistoryConsumers(history: HistoryRegistry) {
  for (const kind of Object.keys(receipts) as Kind[]) {
    history.registerOwner({
      name: kind, artifactType: 'command-receipt/v1', version: 1, selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        return artifact.locator.artifactType === 'command-receipt/v1' && matches(artifact, barrier, receipts[kind], kind)
          ? { ready: true } : gap;
      },
    });
  }
  for (const [name, purpose] of Object.entries(events)) {
    history.registerOwner({
      name, artifactType: 'outbox-event/v1', version: 1, selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        return artifact.locator.artifactType === 'outbox-event/v1' && matches(artifact, barrier, purpose)
          ? { ready: true } : gap;
      },
    });
  }
}
