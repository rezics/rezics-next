import { runCommand, type CommandEvent } from '../command/command.ts';
import {
  bindCommandHistoryEvidence,
  commandHistoryIdentityAccounts,
  declareCommandHistory,
  guardHistoryAccounts,
} from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS as roles,
  MAX_SCOPE_ACCOUNTS,
  HistorySealedError,
  unionHistoryScope,
  type AccountReference,
  type CommandHistoryKind,
} from '../history/contract/index.ts';
import { memoizedValue } from '../memoized.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import {
  CLASSIFICATION_BALLOT_CHANGED,
  CLASSIFICATION_BALLOT_CLEANUP,
  IDENTITY_RATING_VOTE_EVENT,
  RATING_IDENTITY_PAGE,
  RATING_IDENTITY_WORK,
} from './events.ts';

export const CONTINUATION = 'com.rezics.semantic.identity-rating-repair.continuation.v1';

// A Realm, Semantic subject, association, repair page and work ID are never account IDs.
// Only the authenticated owner supplies the native role on these commands.
type RatingSource = Readonly<{
  role: 'voter' | 'actor' | 'creator' | 'author';
  home: 'actor' | 'question' | 'subject';
  events: readonly string[];
}>;

export function ratingSources() {
  return memoizedValue(ratingSources, () => {
    const personal = { role: 'voter', home: 'actor', events: ['com.rezics.rating.personal.changed.v1'] } as const;
    const ballot = {
      role: 'actor',
      home: 'actor',
      events: [CLASSIFICATION_BALLOT_CHANGED, CLASSIFICATION_BALLOT_CLEANUP],
    } as const;
    const identity = { role: 'voter', home: 'actor', events: [RATING_IDENTITY_WORK] } as const;
    const lifecycle = {
      role: 'actor',
      home: 'question',
      events: ['com.rezics.rating.question.lifecycle-changed.v1'],
    } as const;
    const statistic = {
      role: 'actor',
      home: 'subject',
      events: ['com.rezics.rating.source_statistic.changed.v1'],
    } as const;
    const classification = {
      role: 'actor',
      home: 'subject',
      events: ['com.rezics.rating.source_classification.changed.v1'],
    } as const;
    return {
      'rating.vote.put': {
        role: 'voter',
        home: 'actor',
        events: [IDENTITY_RATING_VOTE_EVENT, 'com.rezics.rating.vote.audience-changed.v1'],
      },
      'rating.personal.create': personal,
      'rating.personal.lifecycle': personal,
      'rating.personal.answer': personal,
      'rating.classification-ballot.set': ballot,
      'rating.classification-ballot.clear': ballot,
      'rating.identity.admit': identity,
      'rating.identity.select': identity,
      'rating.identity.commit': {
        role: 'voter',
        home: 'actor',
        events: [RATING_IDENTITY_WORK, RATING_IDENTITY_PAGE, IDENTITY_RATING_VOTE_EVENT, CONTINUATION],
      },
      'rating.identity.cancel': identity,
      'rating.question.create': {
        role: 'creator',
        home: 'question',
        events: ['com.rezics.rating.question.created.v1'],
      },
      'rating.question.label': {
        role: 'author',
        home: 'question',
        events: ['com.rezics.rating.question.label-changed.v1'],
      },
      'rating.question.lifecycle.active': lifecycle,
      'rating.question.lifecycle.retired': lifecycle,
      'rating.source_statistic.write': statistic,
      'rating.source_statistic.clear': statistic,
      'rating.source_classification.put': classification,
      'rating.source_classification.clear': classification,
    } as const satisfies Partial<Record<CommandHistoryKind, RatingSource>>;
  });
}
export type RatingKind = keyof ReturnType<typeof ratingSources>;

/** Check identities as actually bound by Access. In particular an actor's current
 * operator is not an assignment and cannot supply a missing principal. */
export function ratingAuthority(accounts: readonly AccountReference[], source: RatingSource, partition: number) {
  const role = roles[source.role];
  const allowed = roles.actor | roles.principal | roles.delegate | roles['acting-human'] | roles.operator | role;
  if (
    !accounts.length ||
    accounts.length > MAX_SCOPE_ACCOUNTS ||
    accounts.some((a) => !a.roles || (a.roles & ~allowed) !== 0 || routeOf(a.accountId) !== a.accountRoute)
  )
    return;
  const withRole = (mask: number) => accounts.filter((a) => (a.roles & mask) !== 0);
  const actors = withRole(roles.actor);
  const principals = withRole(roles.principal);
  if (
    actors.length !== 1 ||
    principals.length !== 1 ||
    withRole(role).length !== 1 ||
    withRole(roles.operator).length > 1 ||
    withRole(roles['acting-human']).some((a) => (a.roles & (roles.actor | roles.principal | roles.operator)) === 0)
  )
    return;
  const actor = actors[0]!;
  const principal = principals[0]!;
  const delegated = actor.accountId !== principal.accountId;
  if (
    !(actor.roles & role) ||
    (source.home === 'actor' && partitionOf(actor.accountRoute) !== partition) ||
    withRole(roles.delegate).length !== Number(delegated) ||
    Boolean(actor.roles & roles.delegate) !== delegated
  )
    return;
  return { actor, principal };
}

export function ratingEventMatches(source: RatingSource, event: CommandEvent, partition: number, actorId: string) {
  if (!source.events.includes(event.type) || typeof event.data !== 'object' || event.data === null) return false;
  const data = event.data as Record<string, unknown>;
  if (event.type === CONTINUATION) return event.subject === undefined && data.voterPartition === partition;
  if (source.home === 'actor') {
    if (source.role === 'voter') return data.voterId === actorId && event.subject === actorId;
    return (
      data.actorId === actorId &&
      event.subject === (event.type === CLASSIFICATION_BALLOT_CHANGED ? data.subjectId : actorId)
    );
  }
  const target = source.home === 'question' ? data.questionId : data.subjectId;
  const route = typeof target === 'string' ? routeOf(target) : null;
  return (
    route !== null &&
    partitionOf(route) === partition &&
    event.subject === target &&
    (source.role !== 'creator' || data.ownerId === actorId)
  );
}

/** Authorize and hold every subject before the receipt read or Library's first
 * shelf write. Each fresh result supplies the exact event fan-out (including
 * zero); returning the original result preserves the executor's noEffect marker. */
export function ratingHistoryCommand(command: typeof runCommand = runCommand): typeof runCommand {
  return async (pool, input, body) => {
    const sources = ratingSources();
    if (
      input.maintenance ||
      input.principal.kind !== 'account' ||
      !input.authorization ||
      !input.receipt ||
      !Object.hasOwn(sources, input.receipt.kind)
    )
      throw new TypeError('Missing Rating command authority');
    const kind = input.receipt.kind as RatingKind;
    const source = sources[kind];
    const accountId = input.principal.id;
    const accountRoute = routeOf(accountId);
    const native = input.authorization;
    if (accountRoute === null) throw native.denied();
    const owner = [{ accountId, accountRoute, roles: roles[source.role] }];
    return command(
      pool,
      {
        ...input,
        authorization: {
          ...native,
          async authorize(tx, attempt, evidence) {
            const mode = await native.authorize(tx, attempt, evidence);
            const basis = attempt.basis;
            if (!basis || basis.actorAccountId !== accountId) throw native.denied();
            let identities = commandHistoryIdentityAccounts(tx);
            // Personal Rating scope authorization checks the authenticated
            // actor's live floor without asking Access for a resource grant.
            if (!identities.length && basis.requestedBy === null) {
              identities = [{ accountId, accountRoute, roles: roles.actor | roles.principal }];
              bindCommandHistoryEvidence(tx, identities);
            }
            if (!identities.some((ref) => ref.accountId === accountId && (ref.roles & roles.actor) !== 0))
              throw native.denied();
            const scope = unionHistoryScope('command-receipt/v1', identities, owner);
            const authority = ratingAuthority(scope.accounts, source, attempt.partition);
            if (
              !authority ||
              authority.actor.accountId !== accountId ||
              (basis.requestedBy === null
                ? authority.principal.accountId !== accountId
                : !basis.requestedBy.startsWith('urn:rezics:request:' + authority.principal.accountId + ':'))
            )
              throw native.denied();
            try {
              await guardHistoryAccounts(tx, attempt.partition, scope.accounts);
            } catch (error) {
              if (error instanceof HistorySealedError) throw native.denied();
              throw error;
            }
            return mode;
          },
        },
      },
      async (tx, context) => {
        const result = await body(tx, context);
        await declareCommandHistory(tx, kind, {
          response: unionHistoryScope('command-receipt/v1', owner),
          events: result.events.map((event) => {
            if (!ratingEventMatches(source, event, input.partition, accountId))
              throw new TypeError('Unbound Rating history event');
            return unionHistoryScope('outbox-event/v1', owner);
          }),
        });
        return result;
      },
    );
  };
}
