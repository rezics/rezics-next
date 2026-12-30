/** Stored role bits: append new powers of two; never reuse or renumber a bit. */
export const ACCOUNT_ROLE_BITS = Object.freeze({
  principal: 1,
  actor: 2,
  'acting-human': 4,
  delegate: 8,
  operator: 16,
  subject: 32,
  'durable-initiator': 64,
  reporter: 128,
  author: 256,
  member: 512,
  buyer: 1024,
  creator: 2048,
  reviewer: 4096,
  owner: 8192,
  uploader: 16384,
  appellant: 32768,
  voter: 65536,
  'related-party': 131072,
  editor: 262144,
  seller: 524288,
});
export type AccountRole = keyof typeof ACCOUNT_ROLE_BITS;
export const ACCOUNT_ROLES = Object.freeze(Object.keys(ACCOUNT_ROLE_BITS) as AccountRole[]);
export const ALL_ACCOUNT_ROLES = 1048575;

export function validateRoleMask(value: unknown, allowed = ALL_ACCOUNT_ROLES): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > ALL_ACCOUNT_ROLES ||
    (value & allowed) !== value
  )
    throw new TypeError('Invalid account role mask');
  return value;
}

export function encodeRoles(roles: readonly AccountRole[]): number {
  if (!Array.isArray(roles) || roles.length > ACCOUNT_ROLES.length) throw new TypeError('Invalid account roles');
  return roles.reduce((mask, role) => {
    if (!Object.hasOwn(ACCOUNT_ROLE_BITS, role)) throw new TypeError('Unknown account role');
    return mask | ACCOUNT_ROLE_BITS[role as AccountRole];
  }, 0);
}

export function decodeRoles(mask: number): readonly AccountRole[] {
  validateRoleMask(mask);
  return ACCOUNT_ROLES.filter((role) => (mask & ACCOUNT_ROLE_BITS[role]) !== 0);
}

function artifact(skeletonFields: readonly string[]) {
  // Arbitrary owner response/event/work payloads can carry any inventory role.
  return Object.freeze({ minimizerVersion: 1, skeletonFields: Object.freeze(skeletonFields), roles: ACCOUNT_ROLES });
}

export const HISTORY_ARTIFACTS = Object.freeze({
  'command-receipt/v1': artifact([
    'partition_no',
    'principal_kind',
    'principal_id',
    'command_kind_id',
    'key_version',
    'key_token',
    'request_digest',
    'epoch',
    'position',
    'transaction_id',
    'created_at',
    'payload_state',
    'response',
  ]),
  'outbox-event/v1': artifact([
    'partition_no',
    'epoch',
    'position',
    'event_seq',
    'event_count',
    'id',
    'type',
    'recorded_at',
    'payload_state',
  ]),
  'durable-work/v1': artifact(['work_id', 'source_coordinates', 'terminal_code', 'barrier_proof']),
});
export type HistoryArtifactType = keyof typeof HISTORY_ARTIFACTS;

export function historyArtifact(type: string, minimizerVersion = 1) {
  if (typeof type !== 'string' || !Object.hasOwn(HISTORY_ARTIFACTS, type))
    throw new TypeError('Unknown history artifact type');
  const entry = HISTORY_ARTIFACTS[type as HistoryArtifactType];
  if (minimizerVersion !== entry.minimizerVersion) throw new TypeError('Unknown history minimizer version');
  return entry;
}

/** Current native Zone serializers. Keep this finite so a new or former wire producer stays a
 * visible family gap until its body and consumer disposition are adopted. */
export const ZONE_HISTORY_RECEIPT_KINDS = Object.freeze([
  'zone.create',
  'zone.configure',
  'zone.publish',
  'zone.delete',
  'zone.restore',
  'zone.takedown',
  'zone.release_takedown',
  'zone.hold',
  'zone.release_hold',
  'zone.purge',
] as const);
export const ZONE_HISTORY_EVENT_TYPES = Object.freeze([
  'com.rezics.zone.created.v1',
  'com.rezics.zone.configured.v1',
  'com.rezics.zone.published.v1',
  'com.rezics.zone.deleted.v1',
  'com.rezics.zone.restored.v1',
  'com.rezics.zone.taken_down.v1',
  'com.rezics.zone.takedown_released.v1',
  'com.rezics.zone.held.v1',
  'com.rezics.zone.hold_released.v1',
  'com.rezics.zone.purge_pending.v1',
  'com.rezics.zone.purged.v1',
] as const);
export type ZoneHistoryReceiptKind = (typeof ZONE_HISTORY_RECEIPT_KINDS)[number];
export type ZoneHistoryEventType = (typeof ZONE_HISTORY_EVENT_TYPES)[number];

/** Terminal-account Zone cleanup context carried from the sole Zone lifecycle owner.
 * It is provenance for History's existing copy/consumer work, not a RecordPurgeAuthority
 * and not a new admission or acknowledgement. The owner holds and revalidates its branch
 * locks while consuming the returned per-copy observation. */
export type ZoneHistoryCleanupBinding = Readonly<{
  kind: 'terminal_account';
  accountId: string;
  accountRoute: number;
  barrierVersion: number;
  barrierAt: string;
  zoneId: string;
  zoneRoute: number;
  originalHome: number;
  originalEpoch: number;
  ownerId: string;
  ownerTransactionId: string;
  zoneRevision: string;
  lifecycleRevision: string;
  deletionGeneration: string;
  protectionRevision: string;
}>;

/** Existing account erasure remains the default. A Zone branch must be explicitly carried
 * through the History receiving calls so it cannot be mistaken for ordinary record purge. */
export type HistoryReceivingDiscriminant =
  | Readonly<{ kind: 'account-erasure' }>
  | Readonly<{ kind: 'zone-cleanup'; binding: ZoneHistoryCleanupBinding }>;

export type EventClassification =
  | Readonly<{ kind: 'account-bearing'; roles: readonly AccountRole[] }>
  | Readonly<{ kind: 'non-personal'; roles: readonly [] }>;
const nonPersonal: EventClassification = Object.freeze({ kind: 'non-personal', roles: Object.freeze([] as const) });
function personal(...roles: AccountRole[]): EventClassification {
  return Object.freeze({ kind: 'account-bearing', roles: Object.freeze(roles) });
}

/** Payload/native owner associations, never inferred from UUIDs or JSON. Command scope is added even for
 * non-personal payloads; an owner's private association overrides a public-resource disposition. */
export const EVENT_CLASSIFICATIONS = Object.freeze({
  'com.rezics.content.board.watch.changed.v1': personal('actor'),
  'com.rezics.content.watch.removed.v1': personal('actor'),
  'com.rezics.content.thread.reading-position.changed.v1': personal('owner'),
  'com.rezics.content.thread.read-frontier.changed.v1': personal('owner'),
  'com.rezics.content.discussion-list.changed.v1': personal('owner'),
  'com.rezics.content.discussion-view.changed.v1': personal('owner'),
  'com.rezics.content.favorite.changed.v1': personal('owner'),
  'com.rezics.access.account-display-name-changed.v1': personal('subject'),
  'com.rezics.access.account-handle-published.v1': personal('subject'),
  'com.rezics.access.account-tombstoned.v1': personal('subject', 'operator'),
  'com.rezics.history.erasure-acknowledged.v1': nonPersonal,
  'com.rezics.history.family-coverage-advanced.v1': nonPersonal,
  'com.rezics.history.minimized.v1': nonPersonal,
  'com.rezics.access.erasure-progressed.v1': nonPersonal,
  'com.rezics.access.account-updated.v1': personal('subject'),
  'com.rezics.access.account.rate-tier-set.v1': personal('subject'),
  'com.rezics.access.account.reinstated.v1': personal('subject'),
  'com.rezics.access.account.suspended.v1': personal('subject'),
  'com.rezics.access.actor-activated.v1': personal('subject'),
  'com.rezics.access.actor-pending.v1': personal('subject'),
  'com.rezics.access.agent-claim.changed.v1': personal('subject'),
  'com.rezics.access.external-identity.changed.v1': personal('subject'),
  'com.rezics.access.agent-verification.approved.v1': personal('subject'),
  'com.rezics.access.agent-verification.failed.v1': personal('subject'),
  'com.rezics.access.agent-verification.rejected.v1': personal('subject'),
  'com.rezics.access.agent-verification.requested.v1': personal('subject'),
  'com.rezics.access.agent-verification.reversed.v1': personal('subject', 'reviewer'),
  'com.rezics.access.agent-verification.reversing.v1': personal('subject', 'reviewer'),
  'com.rezics.access.agent-verification.verified.v1': personal('subject'),
  'com.rezics.access.agent-verification.withdrawn.v1': personal('subject'),
  'com.rezics.access.assignment.claim.v1': personal('principal'),
  'com.rezics.access.assignment.create.v1': personal('principal'),
  'com.rezics.access.assignment.revoke.v1': personal('principal'),
  'com.rezics.access.authentication-established.v1': personal('subject'),
  'com.rezics.access.authentication-fenced.v1': personal('subject'),
  'com.rezics.access.authentication-floor-advanced.v1': personal('subject'),
  'com.rezics.access.authenticator-floor-advanced.v1': personal('subject'),
  'com.rezics.access.website-session-floor-advanced.v1': personal('subject'),
  'com.rezics.access.cleanup-continuation.recorded.v1': personal('subject'),
  'com.rezics.access.cleanup-continuation.renewed.v1': personal('subject'),
  'com.rezics.access.coordination-reserved.v1': personal('subject', 'operator'),
  'com.rezics.access.credential-approved-consumed.v1': personal('subject'),
  'com.rezics.access.credential-floor-advanced.v1': personal('subject'),
  'com.rezics.access.exposure.closed.v1': nonPersonal,
  'com.rezics.access.exposure.opened.v1': nonPersonal,
  'com.rezics.access.governance.bootstrapped.v1': personal('subject'),
  'com.rezics.access.grant.change.v1': personal('subject'),
  'com.rezics.access.grant.create.v1': personal('subject'),
  'com.rezics.access.grant.revoke.v1': personal('subject'),
  'com.rezics.access.handle-claimed.v1': personal('subject'),
  'com.rezics.access.handle-expired.v1': personal('subject'),
  'com.rezics.access.handle-held.v1': personal('subject'),
  'com.rezics.access.handle-redirected.v1': personal('subject'),
  'com.rezics.access.handle-reserved.v1': personal('subject'),
  'com.rezics.access.handle-transition-cancelled.v1': personal('subject'),
  'com.rezics.access.handle-transition-completed.v1': personal('subject'),
  'com.rezics.access.handle-transition-released.v1': personal('subject'),
  'com.rezics.access.membership-changed.v1': personal('subject', 'member'),
  'com.rezics.access.membership-coordination-released.v1': personal('subject', 'member'),
  'com.rezics.access.membership-inverse-released.v1': personal('subject', 'member'),
  'com.rezics.access.membership-inverse-reserved.v1': personal('subject', 'member'),
  'com.rezics.access.membership-terminalized.v1': personal('subject', 'member'),
  'com.rezics.access.operator.fence-page.v1': personal('operator', 'subject'),
  'com.rezics.access.operator.management-provisioned.v1': personal('operator'),
  'com.rezics.access.operator.opening-authorized.v1': personal('operator', 'subject', 'acting-human'),
  'com.rezics.access.operator.opening-consumed.v1': personal('operator', 'subject', 'acting-human'),
  'com.rezics.access.operator.relation-recorded.v1': personal('operator', 'subject'),
  'com.rezics.access.operator.responsibility-released.v1': personal('operator', 'subject'),
  'com.rezics.access.operator.responsibility-reserved.v1': personal('operator', 'subject'),
  'com.rezics.access.operator.responsibility-retired.v1': personal('operator', 'subject'),
  'com.rezics.access.operator.subject-fenced.v1': personal('subject', 'operator'),
  'com.rezics.access.operator.subject-unfenced.v1': personal('subject', 'operator'),
  'com.rezics.access.operator.unfence-page.v1': personal('operator', 'subject'),
  'com.rezics.access.organization-close.completed.v1': personal('subject', 'owner'),
  'com.rezics.access.organization-close.page.v1': personal('subject', 'member', 'owner'),
  'com.rezics.access.organization-close.release.v1': personal('subject', 'owner'),
  'com.rezics.access.organization-created.v1': personal('subject', 'owner'),
  'com.rezics.access.organization-handle-published.v1': personal('subject'),
  'com.rezics.access.rating-counter.changed.v1': personal('subject', 'voter'),
  'com.rezics.access.realm.claim.approve.v1': personal('subject'),
  'com.rezics.access.registration-expired.v1': personal('subject', 'operator'),
  'com.rezics.access.registration-handle-released.v1': personal('subject'),
  'com.rezics.access.role-grant.change.v1': personal('subject'),
  'com.rezics.access.role-grant.create.v1': personal('subject'),
  'com.rezics.access.role-grant.revoke.v1': personal('subject'),
  'com.rezics.access.self-read-installed.v1': personal('subject'),
  'com.rezics.access.standing-parent.installed.v1': nonPersonal,
  'com.rezics.access.transition-handle-claimed.v1': personal('subject'),
  'com.rezics.access.transition-handle-redirected.v1': personal('subject'),
  'com.rezics.access.workflow-approvals-swept.v1': nonPersonal,
  'com.rezics.access.workflow-approved.v1': personal('subject'),
  'com.rezics.access.workflow-bound.v1': personal('subject'),
  'com.rezics.commerce.erasure-progressed.v1': nonPersonal,
  'com.rezics.commerce.payment_profile.updated.v1': nonPersonal,
  'com.rezics.commerce.entitlement.granted.v1': personal('buyer', 'creator'),
  'com.rezics.commerce.entitlement.restored.v1': personal('buyer', 'creator'),
  'com.rezics.commerce.entitlement.revoked.v1': personal('buyer', 'creator'),
  'com.rezics.commerce.offer.created.v1': personal('creator'),
  'com.rezics.commerce.offer.delisted.v1': personal('creator'),
  'com.rezics.commerce.offer.revised.v1': personal('creator'),
  'com.rezics.commerce.order.created.v1': personal('buyer', 'creator'),
  'com.rezics.commerce.order.repair_requested.v1': personal('buyer'),
  'com.rezics.commerce.order.updated.v1': personal('buyer', 'creator'),
  'com.rezics.commerce.payout_statement.paid.v1': personal('creator'),
  'com.rezics.commerce.payout_statement.updated.v1': personal('creator'),
  'com.rezics.commerce.money.observed.v1': personal('buyer', 'creator'),
  'com.rezics.commerce.transactions.recorded.v1': personal('buyer', 'creator'),
  'com.rezics.community.publication.adopted.v1': nonPersonal,
  'com.rezics.community.book-label.decided.v1': nonPersonal,
  'com.rezics.community.publication.rejected.v1': nonPersonal,
  'com.rezics.community.publication.withdrawn.v1': nonPersonal,
  'com.rezics.community.publication-subject-candidate.projected.v1': nonPersonal,
  'com.rezics.community.publication-intent.opened.v1': nonPersonal,
  'com.rezics.community.publication-intent.aborted.v1': nonPersonal,
  'com.rezics.community.publication-subject-reservation.recorded.v1': nonPersonal,
  'com.rezics.community.publication-subject-reservation.dispatched.v1': nonPersonal,
  'com.rezics.community.realm.admission.changed.v1': personal('subject'),
  'com.rezics.community.realm.ban.v1': personal('subject', 'actor', 'member'),
  'com.rezics.community.realm.claim-withdrawn.v1': personal('subject'),
  'com.rezics.community.realm.created.v1': nonPersonal,
  'com.rezics.community.realm.membership.v1': personal('member'),
  'com.rezics.community.realm.membership.requested.v1': personal('member'),
  'com.rezics.community.realm.membership.terminalized.v1': personal('member'),
  'com.rezics.community.realm.unban.v1': personal('subject', 'actor', 'member'),
  'com.rezics.community.realm.updated.v1': nonPersonal,
  'com.rezics.community.realm.address-activated.v1': personal('owner'),
  'com.rezics.community.realm.address-changed.v1': personal('owner'),
  'com.rezics.community.realm.address-claim-accepted.v1': personal('owner'),
  'com.rezics.community.realm.address-claim-pending.v1': personal('owner'),
  'com.rezics.community.realm.address-reservation-skipped.v1': personal('owner'),
  'com.rezics.community.realm.address-reserved.v1': personal('owner'),
  'com.rezics.community.realm.removed.v1': nonPersonal,
  'com.rezics.community.realm.restored.v1': nonPersonal,
  'com.rezics.content.author-erasure.requested.v1': personal('author', 'durable-initiator'),
  'com.rezics.content.contribution.claimed.v1': personal('author', 'subject'),
  'com.rezics.content.contribution.submitted.v1': nonPersonal,
  'com.rezics.content.contribution.indexed.v1': nonPersonal,
  'com.rezics.content.author-item.projected.v1': personal('author'),
  'com.rezics.content.own-drafts.repaired.v1': nonPersonal,
  'com.rezics.content.edition.created.v1': personal('creator'),
  'com.rezics.content.edition.published.v1': personal('creator', 'durable-initiator'),
  'com.rezics.content.edition.unpublished.v1': personal('creator'),
  'com.rezics.content.edition.creator-indexed.v1': personal('creator'),
  'com.rezics.content.conversation.changed.v1': personal('owner'),
  'com.rezics.content.benchmark.changed.v1': personal('owner'),
  'com.rezics.content.benchmark.reconciled.v1': nonPersonal,
  'com.rezics.content.knowledge.notebook.created.v1': personal('owner'),
  'com.rezics.content.knowledge.notebook.renamed.v1': personal('owner'),
  'com.rezics.content.knowledge.collaborator.changed.v1': personal('owner'),
  'com.rezics.content.knowledge.document.created.v1': personal('owner'),
  'com.rezics.content.knowledge.document.revised.v1': personal('owner'),
  'com.rezics.content.knowledge.memo.changed.v1': personal('owner'),
  'com.rezics.content.knowledge.table.changed.v1': personal('owner'),
  'com.rezics.content.knowledge.memo-views.changed.v1': personal('owner'),
  'com.rezics.content.knowledge.publication.changed.v1': personal('owner'),
  'com.rezics.content.manuscript.title-editor.changed.v1': personal('author'),
  'com.rezics.content.manuscript.title-edited.v1': personal('author'),
  'com.rezics.content.manuscript.order-editor.changed.v1': personal('author'),
  'com.rezics.content.manuscript.chapters-reordered.v1': personal('author'),
  'com.rezics.content.manuscript.changed.v1': personal('author'),
  'com.rezics.content.manuscript.visibility.v1': personal('author'),
  'com.rezics.content.manuscript.erased.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.manuscript.trashed.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.manuscript.untrashed.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.manuscript.restricted.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.manuscript.restored.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.hosted-catalogue-subject.projected.v1': nonPersonal,
  'com.rezics.content.authored-field.created.v1': personal('author'),
  'com.rezics.content.board-thread.projected.v1': nonPersonal,
  'com.rezics.content.media.available.v1': personal('uploader', 'subject'),
  'com.rezics.content.drive.changed.v1': personal('owner'),
  'com.rezics.content.music.changed.v1': personal('owner'),
  'com.rezics.content.video.changed.v1': personal('owner'),
  'com.rezics.content.media.collected.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.purged.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.collection-pending.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.erased.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.trashed.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.untrashed.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.import-requested.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.rejected.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.reserved.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.taken-down.v1': personal('uploader', 'subject'),
  'com.rezics.content.media.uploaded.v1': personal('uploader', 'subject'),
  'com.rezics.content.moderation.appeal-created.v1': personal('appellant', 'author', 'operator'),
  'com.rezics.content.moderation.appeal-resolved.v1': personal('appellant', 'author', 'operator'),
  'com.rezics.content.moderation.erasure.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.moderation.restored.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.moderation.revision-restricted.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.moderation.revision-restored.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.moderation.takedown.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.post.created.v1': personal('actor', 'author'),
  'com.rezics.content.post.erased.v1': personal('author', 'operator', 'subject'),
  'com.rezics.content.reaction.changed.v1': personal('actor'),
  'com.rezics.content.community-poll.ballot-changed.v1': personal('actor', 'voter'),
  'com.rezics.content.community-poll.closed.v1': nonPersonal,
  'com.rezics.content.report-reporter.erased.v1': personal('reporter'),
  'com.rezics.content.report-reporter.projected.v1': personal('reporter'),
  'com.rezics.content.catalogue-report.projected.v1': personal('reporter'),
  'com.rezics.content.report-target.projected.v1': personal('reporter', 'author', 'operator'),
  'com.rezics.content.report.created.v1': personal('reporter', 'author', 'operator'),
  'com.rezics.content.report.evidence-erased.v1': personal('reporter', 'author', 'operator'),
  'com.rezics.content.report-assignment.projected.v1': personal('operator'),
  'com.rezics.content.report.restricted-inspected.v1': personal('operator', 'subject'),
  'com.rezics.content.report.triaged.v1': personal('reporter', 'author', 'operator'),
  'com.rezics.content.report.resolved.v1': personal('reporter', 'author', 'operator'),
  'com.rezics.content.report.withdrawn.v1': personal('reporter'),
  'com.rezics.content.revision.created.v1': personal('actor', 'author'),
  'com.rezics.content.source_fence.taken_down.v1': personal('subject'),
  'com.rezics.content.subject-thread.projected.v1': nonPersonal,
  'com.rezics.content.discussion.answer-policy.changed.v1': nonPersonal,
  'com.rezics.content.discussion.link.changed.v1': personal('actor'),
  'com.rezics.content.discussion.links.purged.v1': nonPersonal,
  'com.rezics.content.discussion.fields.changed.v1': personal('actor'),
  'com.rezics.content.thread.accepted-answer.changed.v1': personal('actor'),
  'com.rezics.content.thread.classified.v1': personal('actor'),
  'com.rezics.content.thread.status.changed.v1': personal('actor'),
  'com.rezics.content.thread.created.v1': personal('actor', 'author'),
  'com.rezics.application-data.changed.v1': nonPersonal,
  'com.rezics.definitions.activated.v1': nonPersonal,
  'com.rezics.source-record.metadata-changed.v1': personal('actor'),
  'com.rezics.definitions.published.v1': nonPersonal,
  'com.rezics.access.private-file.changed.v1': personal('owner'),
  'com.rezics.access.trash.changed.v1': personal('owner'),
  'com.rezics.launcher.release.submitted.v1': nonPersonal,
  'com.rezics.launcher.release.revoked.v1': nonPersonal,
  'com.rezics.launcher.report.created.v1': nonPersonal,
  'com.rezics.launcher.report.resolved.v1': nonPersonal,
  'com.rezics.launcher.release.published.v1': nonPersonal,
  'com.rezics.launcher.release.withdrawn.v1': nonPersonal,
  'com.rezics.path.changed.v1': nonPersonal,
  'com.rezics.template.changed.v1': nonPersonal,
  'com.rezics.template.participated.v1': nonPersonal,
  'com.rezics.economy.inference.reconciled.v1': nonPersonal,
  'com.rezics.library.bulk.confirmed.v1': personal('owner'),
  'com.rezics.library.anilist.changed.v1': personal('subject'),
  'com.rezics.library.bulk.changed.v1': personal('owner'),
  'com.rezics.library.erasure-advanced.v1': nonPersonal,
  'com.rezics.library.collection.deleted.v1': personal('owner'),
  'com.rezics.library.collection.designation.changed.v1': personal('actor'),
  'com.rezics.library.collection.listing.changed.v1': personal('owner'),
  'com.rezics.library.collection.member.changed.v1': personal('owner'),
  'com.rezics.library.reading-day.changed.v1': personal('owner'),
  'com.rezics.library.reading-match.changed.v1': personal('owner'),
  'com.rezics.library.resource.changed.v1': personal('owner'),
  'com.rezics.library.yearly-goal.changed.v1': personal('owner'),
  'com.rezics.library.reading-feedback.changed.v1': personal('owner'),
  'com.rezics.library.reading-totals.changed.v1': personal('owner'),
  'com.rezics.library.reading-declaration.changed.v1': personal('owner'),
  'com.rezics.library.reading-totals.applied.v1': nonPersonal,
  'com.rezics.library.workspace.restored.v1': personal('owner'),
  'com.rezics.library.fic.changed.v1': personal('owner'),
  'com.rezics.library.collection.reading.changed.v1': personal('owner'),
  'com.rezics.library.collection.updated.v1': personal('owner'),
  'com.rezics.library.collection.publication-requested.v1': personal('owner'),
  'com.rezics.library.copy.deleted.v1': personal('owner'),
  'com.rezics.library.copy.updated.v1': personal('owner'),
  'com.rezics.library.entry.deleted.v1': personal('owner'),
  'com.rezics.library.entry.updated.v1': personal('owner'),
  'com.rezics.library.entry.annotations.updated.v1': personal('owner'),
  'com.rezics.library.entry.source-observation.admitted.v1': personal('owner'),
  'com.rezics.library.entry.source-observation.corrected.v1': personal('owner'),
  'com.rezics.library.follow.audience.v1': personal('subject'),
  'com.rezics.library.follow.updated.v1': personal('owner', 'subject'),
  'com.rezics.library.geo-subscription.changed.v1': personal('owner'),
  'com.rezics.geo.subscription.source.changed.v1': nonPersonal,
  'com.rezics.library.label.changed.v1': personal('subject'),
  'com.rezics.library.label.consolidation.changed.v1': personal('subject'),
  'com.rezics.library.progress_session.updated.v1': personal('owner'),
  'com.rezics.library.published_log.deleted.v1': personal('owner'),
  'com.rezics.library.published_log.updated.v1': personal('owner'),
  'com.rezics.library.subject.listed.v1': nonPersonal,
  'com.rezics.presentation.profile.activated.v1': nonPersonal,
  'com.rezics.presentation.profile.published.v1': nonPersonal,
  'com.rezics.rating.aggregate.applied.v1': nonPersonal,
  'com.rezics.rating.eligibility.changed.v1': personal('voter'),
  'com.rezics.rating.identity-repair.page.v1': personal('voter'),
  'com.rezics.rating.identity-work.changed.v1': personal('voter'),
  'com.rezics.rating.personal.changed.v1': personal('voter'),
  'com.rezics.rating.population.pending.v1': nonPersonal,
  'com.rezics.rating.population-total.delivery.v1': nonPersonal,
  'com.rezics.rating.prior_epoch.work.v1': nonPersonal,
  'com.rezics.rating.public_figure.changed.v1': nonPersonal,
  'com.rezics.rating.segment.page.v1': personal('voter'),
  'com.rezics.rating.source_statistic.changed.v1': personal('subject'),
  'com.rezics.rating.subject-merge.page.v1': nonPersonal,
  'com.rezics.rating.vote.audience-changed.v1': personal('voter'),
  'com.rezics.rating.vote.changed.v1': personal('voter'),
  'com.rezics.rating.voter-realm.changed.v1': personal('voter'),
  // Operational writer notification: strict empty data and no event subject/native Account owner.
  // Command identities and source/actor owner evidence remain independent associations.
  'com.rezics.search.identity_writer.changed.v1': nonPersonal,
  'com.rezics.semantic.context.created.v1': nonPersonal,
  'com.rezics.semantic.record.deleted.v1': nonPersonal,
  'com.rezics.semantic.record.restored.v1': nonPersonal,
  'com.rezics.semantic.composite.registered.v1': nonPersonal,
  'com.rezics.semantic.erasure.scheduled.v1': nonPersonal,
  'com.rezics.semantic.erasure.checkpoint.v1': nonPersonal,
  'com.rezics.semantic.erasure.locator-scheduled.v1': nonPersonal,
  'com.rezics.semantic.erasure.locator-admitted.v1': nonPersonal,
  'com.rezics.semantic.erasure.locator-advanced.v1': nonPersonal,
  'com.rezics.semantic.erasure.progress.v1': personal('subject'),
  'com.rezics.semantic.links.changed.v1': personal('subject'),
  'com.rezics.semantic.context-directory.changed.v1': nonPersonal,
  'com.rezics.semantic.links.keys-changed.v1': personal('subject'),
  'com.rezics.semantic.links.moving.v1': personal('subject'),
  'com.rezics.semantic.links.projected.v1': nonPersonal,
  'com.rezics.semantic.links.visibility-changed.v1': personal('subject'),
  'com.rezics.semantic.relation-publication.progress.v1': nonPersonal,
  // Public subject-page publication envelopes have no account payload; command identity stays independent.
  'com.rezics.semantic.subject_page.dependencies_changed.v1': nonPersonal,
  'com.rezics.semantic.subject_page.repair_queued.v1': nonPersonal,
  'com.rezics.semantic.subject_page.repair_requested.v1': nonPersonal,
  'com.rezics.semantic.subject_page.work_committed.v1': nonPersonal,
  'com.rezics.statement.accepted.v1': nonPersonal,
  'com.rezics.statement.proposed.v1': nonPersonal,
  'com.rezics.statement.rejected.v1': nonPersonal,
  'com.rezics.statement.retracted.v1': nonPersonal,
  'com.rezics.subject.adopted.v1': nonPersonal,
  'com.rezics.subject.created.v1': nonPersonal,
  'com.rezics.subject.merged.v1': nonPersonal,
  'com.rezics.subject.relation_facet_changed.v1': nonPersonal,
  'com.rezics.source-update.reported.v1': nonPersonal,
  'com.rezics.subject.revised.v1': nonPersonal,
  'com.rezics.subject.statement_disclosed.v1': nonPersonal,
  'com.rezics.subject.statement_visibility_changed.v1': nonPersonal,
  'com.rezics.subject.visibility_changed.v1': nonPersonal,
  'capture.created': nonPersonal,
  'durable-test.created': personal('durable-initiator'),
  'durable-test.step': personal('durable-initiator'),
  'erasure-provenance-test.restored': personal('durable-initiator'),
  'com.rezics.admission-grant.v1': personal('actor'),
  'com.rezics.growth.admission.v1': personal('actor'),
  'com.rezics.library.follow.changed.v1': personal('owner', 'subject'),
  'com.rezics.community.realm.banned.v1': personal('actor', 'subject'),
  'com.rezics.community.account-records.erased.v1': personal('subject'),
  'com.rezics.community.party-locator.projected.v1': personal('subject'),
  'com.rezics.access.time-probe.v1': nonPersonal,
  'com.rezics.fixture.created.v1': nonPersonal,
  'com.rezics.fixture.finalize.v1': nonPersonal,
  'com.rezics.fixture.manifest-growth.v1': nonPersonal,
  'com.rezics.fixture.manifest.v1': nonPersonal,
  'com.rezics.fixture.resource-created.v1': nonPersonal,
  'com.rezics.growth.event.v1': nonPersonal,
  'com.rezics.growth.media-reservation.v1': nonPersonal,
  'com.rezics.growth.parent-created.v1': nonPersonal,
  'com.rezics.growth.payout-seed.v1': nonPersonal,
  'com.rezics.growth.permission-anchor.v1': nonPersonal,
  'com.rezics.growth.permission-seed.v1': nonPersonal,
  'com.rezics.growth.v1': nonPersonal,
  'com.rezics.public-floor.checked.v1': nonPersonal,
  'com.rezics.search.growth.freshness.v1': nonPersonal,
  'com.rezics.search.growth.reconcile.v1': nonPersonal,
  'com.rezics.test.admission-anonymous.v1': personal('actor'),
  'com.rezics.test.admission-created.v1': personal('actor'),
  'com.rezics.test.admission-delegated.v1': personal('actor', 'delegate'),
  'com.rezics.test.admission-growth.v1': personal('actor'),
  'com.rezics.test.admission-retry.v1': personal('actor'),
  'com.rezics.test.admission-roles.v1': personal('actor'),
  'com.rezics.test.admission.v1': personal('actor'),
  'com.rezics.test.anonymous-growth-report.v1': personal('reporter'),
  'com.rezics.test.anonymous-report.v1': personal('reporter'),
  'com.rezics.test.anonymous.v1': personal('actor'),
  'com.rezics.test.anonymous_growth.v1': personal('actor'),
  'com.rezics.test.authorized.v1': personal('actor'),
  'com.rezics.test.checked.v1': personal('actor'),
  'com.rezics.test.cover_claimed.v1': personal('actor', 'subject'),
  'com.rezics.test.growth-resource-authorized.v1': personal('actor'),
  'com.rezics.test.happened.v1': personal('actor'),
  'com.rezics.test.imported-growth.v1': personal('actor', 'subject'),
  'com.rezics.test.imported.v1': personal('actor', 'subject'),
  'com.rezics.test.left.v1': personal('actor', 'subject'),
  'com.rezics.test.migration.v1': personal('actor', 'subject'),
  'com.rezics.test.principal.v1': personal('principal'),
  'com.rezics.test.report.v1': personal('reporter'),
  'com.rezics.test.resource-authorized.v1': personal('actor'),
  'com.rezics.test.updated.v1': personal('actor', 'subject'),
  'com.rezics.zone.configured.v1': nonPersonal,
  'com.rezics.zone.created.v1': nonPersonal,
  'com.rezics.zone.deleted.v1': nonPersonal,
  'com.rezics.zone.published.v1': nonPersonal,
  'com.rezics.zone.restored.v1': nonPersonal,
  'com.rezics.zone.taken_down.v1': nonPersonal,
  'com.rezics.zone.takedown_released.v1': nonPersonal,
  'com.rezics.zone.held.v1': nonPersonal,
  'com.rezics.zone.hold_released.v1': nonPersonal,
  'com.rezics.zone.purge_pending.v1': nonPersonal,
  'com.rezics.zone.purged.v1': nonPersonal,
} satisfies Readonly<Record<string, EventClassification>>);

export function classifyEvent(type: string): EventClassification {
  if (!Object.hasOwn(EVENT_CLASSIFICATIONS, type)) throw new TypeError('Unclassified history event type');
  return EVENT_CLASSIFICATIONS[type as keyof typeof EVENT_CLASSIFICATIONS];
}

export function assertEventClassifications(types: Iterable<string>): void {
  for (const type of types) classifyEvent(type);
}
