import {
  authoritativeTimeValue,
  commandTime,
  currentCommand,
  currentCommandReceipt,
  hasLiveCommandTransaction,
  type AuthoritativeTime,
  type CommandTransaction,
} from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readPartitions } from '../partition/partition.ts';
import type { AccessClient, AccessContext, AccountActor, Resource } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import shareAdmitted from './account-share-admitted.sql';
import { accessCommandAttempt, admittedCommandAccount } from './command-admission.ts';
import { AccessUnavailableError, GrantDeniedError } from './contract/errors.ts';
import { grantSubject, type PublicGrantSubject } from './grant-subject.ts';
import { lockKnowledgeRevisionAccounts } from './knowledge-contribution-admission.ts';
import memberAccount from './management-membership-source-account.sql';
import standing from './management-membership-source-actor.sql';
import membership from './management-membership-source.sql';
import lock from './manuscript-editor-lock.sql';
import lockMember from './account-organization-role-lock.sql';
import purge from './manuscript-editor-purge.sql';
import roles from './manuscript-editor-roles.sql';
import { requireResourceCommand } from './resource-denials.ts';
import mutate from './role-grant-mutate.sql';

const editorRoles = {
  title: 'content.manuscript.title_editor',
  order: 'content.manuscript.order_editor',
} as const;
export type ManuscriptEditorScope = keyof typeof editorRoles;
export type ManuscriptEditorRecipient = Exclude<PublicGrantSubject, { kind: 'active_accounts' }>;
export type ManuscriptEditor = Readonly<{
  version: string;
  recipient: ManuscriptEditorRecipient | null;
  interval: string | null;
}>;

function key(resource: Resource) {
  if (routeOf(resource.id) === null || routeOf(resource.id) !== resource.route) throw new GrantDeniedError();
  return { route: resource.route, resource_id: resource.id };
}

async function human(client: AccessClient, accountId: string) {
  const route = routeOf(accountId);
  if (route === null) return null;
  const row = await nativeSourceQuery(client, standing, { route, account_id: accountId });
  return row?.kind === 'actor' && row.state === 'active' && !row.fenced && row.operatorAccountId === null ? row : null;
}

/** Additional identity constraint. Content separately proves authorship and all owner actions. */
export async function isManuscriptEditorOwner(client: AccessClient, actor: AccountActor): Promise<boolean> {
  if (actor.requestedBy !== null) return false;
  const account = await human(client, actor.accountId);
  return !!account && BigInt(account.floor) <= BigInt(actor.authnEpoch);
}

/** The caller has already authorized the private Book read or command.
 * A missing installation, holder or frontier must never look like an empty assignment.
 */
async function selection(
  client: AccessClient,
  resource: Resource,
  time: AuthoritativeTime,
  writing: boolean,
  scope: ManuscriptEditorScope,
) {
  if (scope !== 'title' && scope !== 'order') throw new GrantDeniedError();
  const target = key(resource);
  if (writing && !(await nativeSourceQuery(client, lock, target))) throw new AccessUnavailableError('overloaded');
  const rows = await nativeSourceQuery(client, roles, { ...target, at: authoritativeTimeValue(time) });
  const owner = rows.find((row) => row.grant_role === 'content.manuscript.owner');
  if (
    !owner?.creator_id ||
    !owner.version ||
    owner.creator_id !== owner.subject_id ||
    owner.subject_role !== '' ||
    routeOf(owner.creator_id) !== resource.route
  )
    throw new AccessUnavailableError('overloaded');
  // Validate both scopes before returning either. The same recipient can hold both.
  const seen = new Set<string>();
  let editor: { recipient: ManuscriptEditorRecipient; interval: string; validity: string } | undefined;
  for (const row of rows) {
    if (
      seen.has(row.grant_role) ||
      row.subject_kind !== 'identity' ||
      !row.active ||
      !row.interval_key ||
      !row.validity ||
      routeOf(row.subject_id) === null
    )
      throw new AccessUnavailableError('overloaded');
    seen.add(row.grant_role);
    if (row === owner) continue;
    if (
      row.subject_id === owner.creator_id ||
      (row.grant_role !== editorRoles.title && row.grant_role !== editorRoles.order)
    )
      throw new AccessUnavailableError('overloaded');
    let recipient: ManuscriptEditorRecipient;
    if (row.subject_role === '') recipient = { kind: 'account', id: row.subject_id };
    else if (row.subject_role === 'owner' || row.subject_role === 'member')
      recipient = { kind: 'organization', id: row.subject_id, role: row.subject_role };
    else throw new AccessUnavailableError('overloaded');
    if (row.grant_role === editorRoles[scope])
      editor = { recipient, interval: row.interval_key, validity: row.validity };
  }
  return {
    ownerId: owner.creator_id,
    validity: editor?.validity ?? null,
    value: { version: owner.version, recipient: editor?.recipient ?? null, interval: editor?.interval ?? null },
  };
}

export async function readManuscriptEditor(
  client: AccessClient,
  resource: Resource,
  time: AuthoritativeTime,
  scope: ManuscriptEditorScope,
): Promise<ManuscriptEditor> {
  return (await selection(client, resource, time, false, scope)).value;
}

async function changeRole(
  tx: CommandTransaction,
  resource: Resource,
  recipient: ManuscriptEditorRecipient,
  operation: 'create' | 'revoke',
  valid: string,
  scope: ManuscriptEditorScope,
) {
  const subject = grantSubject(recipient);
  if (!subject || subject.kind !== 'identity') throw new GrantDeniedError();
  const rows = await mutate.run(tx, {
    ...key(resource),
    subject_kind: subject.kind,
    subject_id: subject.id,
    subject_role: subject.role,
    grant_role: editorRoles[scope],
    previous_role: editorRoles[scope],
    previous_valid: valid,
    valid,
    operation,
    transaction_id: currentCommand(tx).transactionId,
  });
  if (rows.length !== 1) throw new GrantDeniedError();
}

/** Only the original author's currently authorized, locked command can replace this one interval.
 * Never require the former recipient to remain active in order to remove access.
 */
export async function replaceManuscriptEditor(
  tx: CommandTransaction,
  resource: Resource,
  expectedVersion: string,
  recipient: ManuscriptEditorRecipient | null,
  scope: ManuscriptEditorScope,
): Promise<'changed' | 'unchanged' | 'stale'> {
  const at = requireResourceCommand(tx, resource);
  const command = currentCommand(tx);
  const owner = command.basis?.actorAccountId;
  if (
    !owner ||
    command.basis?.requestedBy !== null ||
    command.authorization?.action !== 'manuscript:manage_editors' ||
    currentCommandReceipt(tx).kind !== `content.manuscript.set_${scope}_editor` ||
    command.partition !== partitionOf(resource.route) ||
    routeOf(owner) !== resource.route
  )
    throw new GrantDeniedError();
  const next = recipient === null ? null : { ...recipient };
  const author = await shareAdmitted.run(tx, { route: resource.route, account_id: owner });
  if (author?.operatorAccountId !== null) throw new GrantDeniedError();
  const { ownerId, validity, value } = await selection(tx, resource, command.time, true, scope);
  if (ownerId !== owner) throw new GrantDeniedError();
  if (expectedVersion !== value.version) return 'stale';
  if (next) {
    if (
      (next.kind !== 'account' && next.kind !== 'organization') ||
      !grantSubject(next) ||
      next.id === owner ||
      (await lockKnowledgeRevisionAccounts(tx, next.id, owner, resource.route)) !== 'active'
    )
      throw new GrantDeniedError();
    const account = await standing.run(tx, { route: routeOf(next.id)!, account_id: next.id });
    if (account?.kind !== (next.kind === 'account' ? 'actor' : 'organization') || account.operatorAccountId !== null)
      throw new GrantDeniedError();
  }
  const previous = value.recipient;
  if (
    previous?.id === next?.id &&
    previous?.kind === next?.kind &&
    (previous?.kind !== 'organization' || (next?.kind === 'organization' && previous.role === next.role))
  )
    return 'unchanged';
  if (previous && validity) await changeRole(tx, resource, previous, 'revoke', validity, scope);
  if (next) await changeRole(tx, resource, next, 'create', `[${at},)`, scope);
  return 'changed';
}

/** Bind a successful native action check to the exact grant and, for a team, the membership row.
 * This witness is only a precondition. It never substitutes for the Access formula.
 */
export async function verifyManuscriptEditor(
  client: AccessClient,
  resource: Resource,
  time: AuthoritativeTime,
  actor: AccountActor,
  ownerId: string,
  write: { tx: CommandTransaction; context: AccessContext } | undefined,
  scope: ManuscriptEditorScope,
): Promise<string | null> {
  const route = routeOf(actor.accountId);
  if (
    actor.requestedBy !== null ||
    route === null ||
    actor.accountId === ownerId ||
    routeOf(ownerId) !== resource.route
  )
    return null;
  if (write) {
    const attempt = accessCommandAttempt(write.context);
    if (
      client !== write.tx ||
      !hasLiveCommandTransaction(write.tx) ||
      commandTime(write.tx) !== time ||
      attempt?.time !== time ||
      attempt.partition !== partitionOf(resource.route)
    )
      return null;
  }
  const selected = await selection(client, resource, time, !!write, scope);
  const { recipient, interval } = selected.value;
  if (selected.ownerId !== ownerId || !recipient || !interval) return null;
  if (recipient.kind === 'account' && recipient.id !== actor.accountId) return null;
  if (write) {
    const admitted = admittedCommandAccount(write.context, actor);
    if (
      admitted?.operatorAccountId !== null ||
      (await lockKnowledgeRevisionAccounts(write.tx, actor.accountId, ownerId, resource.route)) !== 'active' ||
      (recipient.kind === 'organization' &&
        (await lockKnowledgeRevisionAccounts(write.tx, recipient.id, ownerId, resource.route)) !== 'active')
    )
      return null;
    const account = await shareAdmitted.run(write.tx, { route, account_id: actor.accountId });
    if (account?.operatorAccountId !== null || account.minimumAuthnEpoch !== admitted.minimumAuthnEpoch) return null;
  } else {
    const homes = new Set([partitionOf(route), partitionOf(resource.route), partitionOf(routeOf(recipient.id)!)]);
    const current = await readPartitions(client, [...homes]);
    if (
      current.length !== homes.size ||
      current.some((home) => home.node !== current[0]!.node || home.writeState !== 'active' || home.movedTo !== null)
    )
      throw new AccessUnavailableError('overloaded');
    if (!(await isManuscriptEditorOwner(client, actor))) return null;
  }
  if (!(await human(client, ownerId))) return null;
  if (recipient.kind === 'account') return interval;
  const member = {
    route: routeOf(recipient.id)!,
    organization_id: recipient.id,
    member_id: actor.accountId,
    at: authoritativeTimeValue(time),
  };
  const anchor = await nativeSourceQuery(client, memberAccount, {
    route,
    member_id: actor.accountId,
    organization_id: recipient.id,
  });
  if (
    !anchor?.complete ||
    anchor.state !== 'active' ||
    anchor.fenced ||
    !anchor.reservationId ||
    !anchor.reservationTransactionId
  )
    return null;
  const proof = await nativeSourceQuery(client, membership, { ...member, reservation_id: anchor.reservationId });
  if (
    proof?.role !== recipient.role ||
    proof.kind !== 'organization' ||
    proof.state !== 'active' ||
    proof.fenced ||
    !proof.membershipKey ||
    proof.reservationId !== anchor.reservationId
  )
    return null;
  if (write) {
    const locked = await lockMember.run(write.tx, { ...member, role: recipient.role });
    if (locked?.membershipKey !== proof.membershipKey || locked.role !== proof.role) return null;
  }
  return [interval, proof.membershipKey, anchor.reservationId].join('/');
}

/** The Content caller has transitioned this exact opening to terminal state in the same transaction. */
export async function purgeManuscriptEditor(tx: CommandTransaction, resource: Resource): Promise<boolean> {
  const command = currentCommand(tx);
  const receipt = currentCommandReceipt(tx);
  if (receipt.principal.kind !== 'account' || command.partition !== partitionOf(resource.route))
    throw new GrantDeniedError();
  const owner = receipt.principal.id;
  const terminal =
    command.basis === null && command.authorization === null && receipt.kind === 'content.account-erasure.manuscripts';
  if (!terminal) {
    requireResourceCommand(tx, resource);
    if (command.authorization?.action !== 'manuscript:erase' || command.basis?.actorAccountId !== owner)
      throw new GrantDeniedError();
  }
  if (routeOf(owner) !== resource.route) throw new GrantDeniedError();
  const rows = await purge.run(tx, { ...key(resource), owner_id: owner, terminal });
  if (new Set(rows.map((row) => row.grant_role)).size !== rows.length) throw new AccessUnavailableError('overloaded');
  return rows.length > 0;
}
