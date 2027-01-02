import { routeOf } from '../../route/contract.ts';
import { ACCOUNT_ROLE_BITS } from './contracts.ts';
import type { AccountReference, HistoryScope } from './locator.ts';
import { validateScope } from './locator.ts';

/** Limit on each serialized command result and outbox event retained by History. */
export const MAX_HISTORY_PAYLOAD_BYTES = 65_536;

/** Permanent numeric namespace. Append explicit IDs; never assign IDs by registration order. */
export const COMMAND_HISTORY_KINDS = Object.freeze({
  'access.account.preferences': 1,
  'library.entry.retention.purge': 2,
  'access.agent-verification.pending': 3,
  'access.agent-verification.released': 4,
  'access.agent-verification.revoked': 5,
  'access.agent-verification.deleted': 6,
  'access.agent-identity.recover': 7,
  'content.board.watch': 8,
  'content.watch.remove': 9,
  'content.thread.reading_position.set': 10,
  'content.thread.read_frontier.set': 11,
  'content.discussion_list.set': 12,
  'content.discussion_view.change': 14,
  'commerce.offer.create': 1000,
  'commerce.offer.delist': 1001,
  'commerce.offer.revise': 1002,
  'commerce.order.create': 1003,
  'commerce.order.reconcile': 1004,
  'library.collectionBulk.target': 4000,
  'content.thread.community_poll.ballot': 2001,
  'content.favorite.change': 2002,
  'content.manuscript.set_title_editor': 2003,
  'content.manuscript.edit_title': 2004,
  'content.manuscript.set_order_editor': 2005,
  'content.manuscript.reorder_chapters': 2006,
  'content.knowledge.memo.create': 2007,
  'content.knowledge.memo.revise': 2008,
  'content.knowledge.memo.trash': 2009,
  'content.knowledge.memo.restore': 2010,
  'content.knowledge.table.create': 2011,
  'content.knowledge.table.revise': 2012,
  'content.knowledge.table.rename': 2013,
  'content.knowledge.table.delete': 2014,
  'content.knowledge.memo.replace_views': 2015,
  'content.page.change': 2016,
  'context.create': 3000,
  'context:delete': 3001,
  'context:restore': 3002,
  'definitions.extension.publish': 3003,
  'definitions.extension.activate': 3004,
  'zone.create': 3010,
  'zone.configure': 3011,
  'zone.publish': 3012,
  'zone.delete': 3013,
  'zone.restore': 3014,
  'zone.takedown': 3015,
  'zone.release_takedown': 3016,
  'zone.hold': 3017,
  'zone.release_hold': 3018,
  'zone.purge': 3019,
  'subject.create': 3020,
  'subject.batch_create': 3021,
  'subject.propose': 3022,
  'subject.decide': 3023,
  'subject.adopt': 3024,
  'subject.batch_propose': 3025,
  'subject.batch_retract': 3026,
  'subject.terms': 3027,
  'subject.report_source_update': 3028,
  'subject.update_identity': 3029,
  'subject.edit_count': 3030,
  'subject.maintain_word_count': 3031,
  'subject.hide': 3032,
  'subject.take_down': 3033,
  'subject.restore': 3034,
  'statement.hide': 3035,
  'statement.take_down': 3036,
  'statement.restore': 3037,
  'statement.disclose': 3038,
  'statement.retract': 3039,
  'semantic.contribution.delete': 3040,
  'semantic.contribution.restore': 3041,
  'definitions.publish': 3042,
  'definitions.activate': 3043,
  'source_record.set_metadata': 3044,
  'subject.merge': 3045,
  'library.collection.publication.begin': 4001,
  'library.collection.publish-selected': 4002,
  'library.collection.publication.activate': 4003,
  'library.resource.put': 4004,
  'progress_session.record': 4005,
  'progress_session.start': 4006,
  'library.hosted_reading.save': 4007,
  'library.hosted_reading.clear': 4008,
  'library.hosted_reading.restore': 4009,
  'community.realm.claim-withdraw': 5001,
  'community.realm.admission': 5002,
  'community.realm.claim-request': 5003,
  'community.realm.ban': 5004,
  'community.realm.unban': 5005,
  'rating.vote.put': 7000,
  'rating.personal.create': 7001,
  'rating.personal.lifecycle': 7002,
  'rating.personal.answer': 7003,
  'rating.classification-ballot.set': 7004,
  'rating.classification-ballot.clear': 7005,
  'rating.identity.admit': 7006,
  'rating.identity.select': 7007,
  'rating.identity.commit': 7008,
  'rating.identity.cancel': 7009,
  'rating.question.create': 7010,
  'rating.question.label': 7011,
  'rating.question.lifecycle.active': 7012,
  'rating.question.lifecycle.retired': 7013,
  'rating.source_statistic.write': 7014,
  'rating.source_statistic.clear': 7015,
  'rating.source_classification.put': 7016,
  'rating.source_classification.clear': 7017,
  'rating.segment.page': 7018,
  'rating.voter-realm.membership': 7019,
  'access.private_file.change': 6101,
  'access.trash.change': 6112,
  'content.contribution.claim': 2016,
  'content.drive.recover': 2017,
  'content.media.reserve': 2100,
  'content.media.complete': 2101,
  'content.media.importFromUrl': 2102,
  'content.reaction.set': 2103,
  'content.reaction.clear': 2104,
  'content.thread.create': 2105,
  'content.post.create': 2106,
  'content.post.revise': 2107,
  'content.report.create': 2108,
  'content.report.triage': 2109,
  'content.report.dismiss': 2110,
  'content.report.withdraw': 2111,
  'access.external-identity.link': 6102,
  'access.external-identity.unlink': 6103,
  'access.agent-claim.create': 6104,
  'access.agent-claim.visibility': 6105,
  'access.agent-claim.release': 6106,
  'access.agent-claim.revoke': 6107,
  'access.agent-verification.request': 6108,
  'access.agent-verification.withdraw': 6109,
  'access.agent-verification.approve': 6110,
  'access.agent-verification.reject': 6111,
  'access.handle-held': 6200,
  'access.organization-handle-published': 6201,
  'access.transition-handle-claimed': 6202,
  'access.transition-handle-redirected': 6203,
  'access.handle-transition-completed': 6204,
  'access.handle-transition-cancelled': 6205,
  'access.handle-transition-released': 6206,
  'access.registration-expired': 6207,
  'access.registration-handle-released': 6208,
  'access.handle-reserved': 6209,
  'access.actor-pending': 6210,
  'access.actor-activated': 6211,
  'access.self-read-installed': 6212,
  'access.handle-claimed': 6213,
  'access.handle-redirected': 6214,
  'access.handle-expired': 6215,
  'access.coordination-reserved': 6216,
  'access.membership-terminalized': 6217,
  'access.organization-created': 6218,
  'access.authentication-floor-advanced': 6219,
  'access.authentication-established': 6220,
  'access.authentication-fenced': 6221,
  'access.account-handle-published': 6222,
  'access.account-updated': 6223,
  'access.membership-changed': 6224,
  'access.account-tombstoned': 6225,
  'access.cleanup-continuation.recorded': 6226,
  'access.cleanup-continuation.renewed': 6227,
  'access.membership-inverse-reserved': 6228,
  'access.membership-inverse-released': 6229,
  'access.membership-coordination-released': 6230,
  'access.organization-close.page': 6231,
  'access.organization-close.release': 6232,
  'access.organization-close.completed': 6233,
  'access.realm-membership-transition-consumed': 6234,
  'access.operator.subject-fenced': 6235,
  'access.operator.subject-unfenced': 6236,
  'access.operator.fence-page': 6237,
  'access.operator.unfence-page': 6238,
  'access.operator.management-provisioned': 6239,
  'access.operator.responsibility-reserved': 6240,
  'access.operator.relation-recorded': 6241,
  'access.operator.responsibility-retired': 6242,
  'access.operator.responsibility-released': 6243,
  'access.operator.opening-authorized': 6244,
  'access.operator.opening-consumed': 6245,
  'access.account.suspend': 6246,
  'access.account.reinstate': 6247,
  'access.standing-parent.governance': 6248,
  'access.standing-parent.setup': 6249,
  'opening.create': 8000,
  'opening.revise': 8001,
  'opening.retire': 8002,
  'opening.seen': 8003,
  'opening.request': 8004,
  'opening.withdraw': 8005,
  'opening.poll': 8006,
  'opening.respond': 8007,
  'opening.invite': 8008,
  'opening.confirm': 8009,
  'opening.standby': 8010,
  'opening.release': 8011,
  'opening.book': 8012,
  'opening.cancel': 8013,
  'opening.fulfill': 8014,
  'opening.saveStanding': 8015,
  'opening.removeStanding': 8016,
  'opening.convertStanding': 8017,
  'opening.restoreStanding': 8018,
  'search.recent.use': 8100,
  'search.recent.remove': 8101,
  'search.recent.clear': 8102,
});
export type CommandHistoryKind = string;
export type CommandHistoryScopes = Readonly<{ response: HistoryScope; events: readonly HistoryScope[] }>;

export const preferenceSubjectScope = (accountRoute: number, accountId: string): CommandHistoryScopes => ({
  response: {
    artifactType: 'command-receipt/v1',
    accounts: [{ accountRoute, accountId, roles: ACCOUNT_ROLE_BITS.subject }],
  },
  events: [
    { artifactType: 'outbox-event/v1', accounts: [{ accountRoute, accountId, roles: ACCOUNT_ROLE_BITS.subject }] },
  ],
});

export function unionHistoryScope(
  type: HistoryScope['artifactType'],
  ...groups: readonly (readonly AccountReference[])[]
): HistoryScope {
  const accounts = new Map<string, AccountReference>();
  for (const group of groups)
    for (const ref of group) {
      const previous = accounts.get(ref.accountId);
      if (previous && previous.accountRoute !== ref.accountRoute) throw new TypeError('History account route mismatch');
      accounts.set(ref.accountId, { ...ref, roles: ref.roles | (previous?.roles ?? 0) });
      if (accounts.size > 64) throw new TypeError('Too many distinct history account references');
    }
  return validateScope(type, { artifactType: type, accounts: [...accounts.values()] });
}

/** The owner's exact reference to one original record source resource. */
export type RecordHistorySourceReference =
  | Readonly<{
      kind: 'contribution';
      subjectId: string;
      candidateId: string;
      revision: number;
      documentId: string | null;
    }>
  | Readonly<{ kind: 'context'; contextId: string }>
  | Readonly<{ kind: 'zone'; zoneId: string }>;

export function recordHistorySourceKey(input: RecordHistorySourceReference): string {
  const uuid = (id: string) => routeOf(id) !== null;
  if (input.kind === 'contribution') {
    if (
      Object.keys(input).length !== 5 ||
      !uuid(input.subjectId) ||
      !uuid(input.candidateId) ||
      routeOf(input.subjectId) !== routeOf(input.candidateId) ||
      !Number.isSafeInteger(input.revision) ||
      input.revision < 1 ||
      (input.documentId !== null && (!uuid(input.documentId) || routeOf(input.documentId) !== routeOf(input.subjectId)))
    )
      throw new TypeError('Invalid original record source');
    return JSON.stringify(['contribution', input.subjectId, input.candidateId, input.revision, input.documentId]);
  }
  if (input.kind === 'context' && Object.keys(input).length === 2 && uuid(input.contextId))
    return JSON.stringify(['context', input.contextId]);
  if (input.kind === 'zone' && Object.keys(input).length === 2 && uuid(input.zoneId))
    return JSON.stringify(['zone', input.zoneId]);
  throw new TypeError('Invalid original record source');
}
