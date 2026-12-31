import { currentCommand, type CommandAttempt, type CommandTransaction } from '../command/command.ts';
import {
  bindCommandHistoryEvidence,
  commandHistoryIdentityAccounts,
  declareCommandHistory,
  declareEventHistory,
} from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS,
  MAX_SCOPE_ACCOUNTS,
  unionHistoryScope,
  type AccountRole,
  type CommandHistoryKind,
  type CommandHistoryScopes,
} from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';
import copyRoles from './account-erasure-copy-roles.sql';
import revisionRoles from './account-erasure-revision-roles.sql';

export function semanticHistoryRole(role: string) {
  return Object.hasOwn(ACCOUNT_ROLE_BITS, role) ? ACCOUNT_ROLE_BITS[role as AccountRole] : undefined;
}

function reference({ account_id: accountId, role }: { account_id: string; role: string }) {
  const accountRoute = routeOf(accountId);
  const roles = semanticHistoryRole(role);
  if (accountRoute === null || !roles) throw new TypeError('Unknown Semantic history role');
  return { accountId, accountRoute, roles };
}

/** The native callback has just authorized this exact server-supplied actor.
 * Delegated commands always require the verified assignment from Access. */
export function bindDirectSemanticAuthority(tx: CommandTransaction, attempt: CommandAttempt, actor: string) {
  if (commandHistoryIdentityAccounts(tx).length) return;
  if (attempt.basis?.actorAccountId !== actor || attempt.basis.requestedBy !== null)
    throw new TypeError('Missing Semantic direct command authority');
  const accountRoute = routeOf(actor);
  if (accountRoute === null) throw new TypeError('Missing direct Semantic actor route');
  bindCommandHistoryEvidence(tx, [
    { accountId: actor, accountRoute, roles: ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS.principal },
  ]);
}

/** The original write basis also retains the verified human and delegate.
 * A requestedBy string by itself never establishes the assignment. */
export async function declareSemanticCommandHistory(
  tx: CommandTransaction,
  kind: CommandHistoryKind,
  scopes: CommandHistoryScopes,
) {
  const basis = currentCommand(tx).basis;
  if (!basis?.requestedBy) return declareCommandHistory(tx, kind, scopes);
  const bound = commandHistoryIdentityAccounts(tx);
  const principal = bound.find((a) => (a.roles & ACCOUNT_ROLE_BITS.principal) !== 0);
  const actor = bound.find((a) => (a.roles & ACCOUNT_ROLE_BITS.actor) !== 0);
  if (
    !principal ||
    !actor ||
    actor.accountId !== basis.actorAccountId ||
    !basis.requestedBy.startsWith(`urn:rezics:request:${principal.accountId}:`) ||
    (actor.accountId !== principal.accountId && (actor.roles & ACCOUNT_ROLE_BITS.delegate) === 0)
  )
    throw new TypeError('Missing verified Semantic assignment');
  const attribution = [
    { ...principal, roles: ACCOUNT_ROLE_BITS['acting-human'] },
    { ...actor, roles: ACCOUNT_ROLE_BITS.delegate },
  ];
  await declareCommandHistory(tx, kind, {
    response: unionHistoryScope('command-receipt/v1', scopes.response.accounts, attribution),
    events: scopes.events.map((event) => unionHistoryScope('outbox-event/v1', event.accounts, attribution)),
  });
}

/** A physical receiver page may combine originals from unrelated producers.
 * Stop before the first whole key that would exceed History's scope. */
export function semanticRolePrefix(entries: readonly (readonly { account_id: string }[])[]): number {
  const accounts = new Set<string>();
  for (const [index, roles] of entries.entries()) {
    for (const role of roles) accounts.add(role.account_id);
    if (accounts.size > MAX_SCOPE_ACCOUNTS) return index;
  }
  return entries.length;
}

/** Service-owned link, review and directory receivers have no human caller or command receipt.
 * Bind only the roles actually installed in this native attempt. Redirects, no-ops
 * and stale inputs can leave a different set from the incoming page. */
export async function declareCopyHistory(tx: CommandTransaction, events: readonly unknown[]) {
  const { partition, transactionId } = currentCommand(tx);
  const rows = await copyRoles.run(tx, { partition_no: partition, transaction_id: transactionId });
  if (!rows.length) return;
  if (rows.length > 512) throw new TypeError('Semantic copy history role bound exceeded');
  const scope = unionHistoryScope('outbox-event/v1', rows.map(reference));
  bindCommandHistoryEvidence(tx, scope.accounts);
  await declareEventHistory(tx, events.map(() => scope));
}

// The mapping runner has already resolved both the admitted job and the
// copied native link roles. Its deferred callbacks install this same set.
export async function declareMappingHistory(
  tx: CommandTransaction,
  roles: readonly { account_id: string; role: string }[],
  eventCount: number,
) {
  if (!roles.length || roles.length > 8) throw new TypeError('Missing or excessive native mapping roles');
  const scope = unionHistoryScope('outbox-event/v1', roles.map(reference));
  bindCommandHistoryEvidence(tx, scope.accounts);
  await declareEventHistory(tx, Array.from({ length: eventCount }, () => scope));
}

const disclosures = new WeakMap<CommandTransaction, string>();
const authors = new WeakMap<CommandTransaction, string>();

export function recordRevisionAuthor(tx: CommandTransaction) {
  const actor = currentCommand(tx).basis?.actorAccountId;
  if (!actor) throw new TypeError('Missing Semantic field author');
  authors.set(tx, actor);
}


/** The private target was checked against the actor and installed in this transaction. */
export function recordDisclosureHistory(tx: CommandTransaction, account: string) {
  if (currentCommand(tx).basis?.actorAccountId !== account) throw new TypeError('Unexpected disclosure principal');
  disclosures.set(tx, account);
}

export async function declareAuthoredHistory(
  tx: CommandTransaction,
  kind: CommandHistoryKind,
  eventCount: number,
  role?: 'operator' | 'subject',
) {
  const actor = currentCommand(tx).basis?.actorAccountId;
  if (!actor) throw new TypeError('Missing Semantic command actor');
  const accounts = role ? [reference({ account_id: actor, role })] : [];
  const event = unionHistoryScope('outbox-event/v1', accounts);
  await declareSemanticCommandHistory(tx, kind, {
    response: unionHistoryScope('command-receipt/v1', accounts),
    events: Array.from({ length: eventCount }, () => event),
  });
}

/** An editor can copy an earlier term's authors. The verified caller alone
 * does not identify those roles. Read the actual command's enrollment after
 * the final source copy and before either serializer runs. */
export async function declareRevisionHistory(tx: CommandTransaction, kind: CommandHistoryKind, events: readonly unknown[]) {
  const { partition, transactionId } = currentCommand(tx);
  const rows = await revisionRoles.run(tx, { partition_no: partition, transaction_id: transactionId });
  if (rows.length > 512) throw new TypeError('Revision history role bound exceeded');
  const accounts = rows.map(reference);
  const author = authors.get(tx);
  if (author) accounts.push(reference({ account_id: author, role: 'author' }));
  const target = disclosures.get(tx);
  if (target) accounts.push(reference({ account_id: target, role: 'subject' }));
  const event = unionHistoryScope('outbox-event/v1', accounts);
  await declareSemanticCommandHistory(tx, kind, {
    response: unionHistoryScope('command-receipt/v1', accounts),
    events: events.map(() => event),
  });
}
