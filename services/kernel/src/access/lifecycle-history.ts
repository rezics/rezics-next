import { currentCommand, type CommandTransaction } from '../command/command.ts';
import {
  bindCommandHistoryEvidence,
  commandHistoryIdentityAccounts,
  declareCommandHistory,
  guardHistoryAccounts,
} from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS,
  type AccountReference,
  type COMMAND_HISTORY_KINDS,
  unionHistoryScope,
} from '../history/contract/index.ts';
import { derivedId, routeOf } from '../route/route.ts';

export const LIFECYCLE_SERVICE_ID = '00000000-0000-8000-8000-000000000001';
export const LIFECYCLE_ID_NAMESPACE = '9e068400-e1f4-8ba0-925e-098dec304890';
export const fenceReceiptId = (transactionId: string, route: number) =>
  derivedId(LIFECYCLE_ID_NAMESPACE, `${transactionId}:fence`, route);

/** One explicit serializer inventory. Adding a producer also requires a permanent
 * command id and a disposition for every extra event slot. */
export const lifecycleKinds = [
  'access.handle-held',
  'access.organization-handle-published',
  'access.transition-handle-claimed',
  'access.transition-handle-redirected',
  'access.handle-transition-completed',
  'access.handle-transition-cancelled',
  'access.handle-transition-released',
  'access.registration-expired',
  'access.registration-handle-released',
  'access.handle-reserved',
  'access.actor-pending',
  'access.actor-activated',
  'access.self-read-installed',
  'access.handle-claimed',
  'access.handle-redirected',
  'access.handle-expired',
  'access.coordination-reserved',
  'access.membership-terminalized',
  'access.organization-created',
  'access.authentication-floor-advanced',
  'access.authentication-established',
  'access.authentication-fenced',
  'access.account-handle-published',
  'access.account-updated',
  'access.membership-changed',
  'access.account-tombstoned',
  'access.cleanup-continuation.recorded',
  'access.cleanup-continuation.renewed',
  'access.membership-inverse-reserved',
  'access.membership-inverse-released',
  'access.membership-coordination-released',
  'access.organization-close.page',
  'access.organization-close.release',
  'access.organization-close.completed',
  'access.realm-membership-transition-consumed',
  'access.operator.subject-fenced',
  'access.operator.subject-unfenced',
  'access.operator.fence-page',
  'access.operator.unfence-page',
  'access.operator.management-provisioned',
  'access.operator.responsibility-reserved',
  'access.operator.relation-recorded',
  'access.operator.responsibility-retired',
  'access.operator.responsibility-released',
  'access.operator.opening-authorized',
  'access.operator.opening-consumed',
  'access.account.suspend',
  'access.account.reinstate',
  'access.standing-parent.governance',
] as const satisfies readonly (keyof typeof COMMAND_HISTORY_KINDS)[];
export type LifecycleCommandKind = (typeof lifecycleKinds)[number];
// Governance commands have their own executors and distinct event names.
export type LifecycleOperation =
  Exclude<
    LifecycleCommandKind,
    `access.account.${string}` | 'access.standing-parent.governance'
  > extends `access.${infer K}`
    ? K
    : never;

export type LifecycleParties = Readonly<{
  subject: string;
  member?: string | readonly string[];
  owner?: string | readonly string[];
  operator?: string | null;
  previousOperator?: string | null;
  human?: string;
  children?: readonly string[];
}>;
export type LifecycleHistory = LifecycleParties | ((tx: CommandTransaction) => Promise<LifecycleParties>);

function ref(accountId: string, roles: number): AccountReference {
  const accountRoute = routeOf(accountId);
  if (accountRoute === null || accountId === LIFECYCLE_SERVICE_ID)
    throw new TypeError('Invalid lifecycle history party');
  return { accountRoute, accountId, roles };
}

/** Parties come from the command's validated inputs or locked native preimage.
 * Handles, reservation ids, Realm ids and continuation ids are never accounts. */
export function lifecycleRoles(parties: LifecycleParties): readonly AccountReference[] {
  const bits = ACCOUNT_ROLE_BITS;
  const rows = [ref(parties.subject, bits.subject)];
  for (const member of [parties.member ?? []].flat()) rows.push(ref(member, bits.member));
  for (const owner of [parties.owner ?? []].flat()) rows.push(ref(owner, bits.owner));
  for (const child of parties.children ?? []) rows.push(ref(child, bits.subject));
  if (parties.operator != null) rows.push(ref(parties.operator, bits.operator));
  if (parties.previousOperator != null) rows.push(ref(parties.previousOperator, bits.operator));
  if (parties.human !== undefined) rows.push(ref(parties.human, bits['acting-human']));
  return unionHistoryScope('command-receipt/v1', rows).accounts;
}

/** The service principal is a fixed machine marker. Public calls retain the
 * opaque actor, principal, delegate and human evidence from this exact attempt. */
export async function prepareLifecycleHistory(
  tx: CommandTransaction,
  kind: LifecycleCommandKind,
  source: LifecycleHistory,
  variableSlots: boolean,
) {
  const command = currentCommand(tx);
  const basis = command.basis;
  const identity = commandHistoryIdentityAccounts(tx);
  if (
    basis?.actorAccountId === LIFECYCLE_SERVICE_ID &&
    basis.clientId === 'internal-access' &&
    basis.requestedBy === null
  ) {
    if (!identity.length) bindCommandHistoryEvidence(tx, []);
  } else if (!identity.some((a) => a.accountId === basis?.actorAccountId && a.roles & ACCOUNT_ROLE_BITS.actor)) {
    throw new TypeError('Lifecycle command requires its verified Access actor');
  }
  const parties = typeof source === 'function' ? await source(tx) : source;
  const accounts = lifecycleRoles(parties);
  const primary = { artifactType: 'outbox-event/v1' as const, accounts };
  const declare = (extra: readonly { type: string }[]) =>
    declareCommandHistory(tx, kind, {
      response: { artifactType: 'command-receipt/v1', accounts },
      events: [
        primary,
        ...extra.map((event) => {
          if (kind === 'access.membership-inverse-released' && event.type === 'com.rezics.library.follow.updated.v1')
            return {
              artifactType: 'outbox-event/v1' as const,
              accounts: [ref(parties.subject, ACCOUNT_ROLE_BITS.owner | ACCOUNT_ROLE_BITS.subject)],
            };
          if (
            (kind === 'access.account-updated' && event.type === 'com.rezics.access.account-display-name-changed.v1') ||
            (kind === 'access.account-tombstoned' && event.type === 'com.rezics.access.account-updated.v1') ||
            (kind === 'access.operator.relation-recorded' &&
              event.type === 'com.rezics.access.rating-counter.changed.v1')
          )
            return primary;
          throw new TypeError('Unknown lifecycle event slot');
        }),
      ],
    });
  if (!variableSlots) {
    await declare([]);
    return;
  }
  // Conditional events depend on the write result. Lock the whole party set
  // first, then declare the actual ordered slots before serialization.
  await guardHistoryAccounts(
    tx,
    command.partition,
    unionHistoryScope('command-receipt/v1', identity, accounts).accounts,
  );
  return declare;
}
