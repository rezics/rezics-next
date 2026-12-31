import { partitionOf, routeOf } from '../route/contract.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import {
  ACCOUNT_ROLE_BITS,
  unionHistoryScope,
  type AccountReference,
  type CommandHistoryKind,
  type CommandHistoryScopes,
} from '../history/contract/index.ts';
import {
  commandHistoryIdentityAccounts,
  declareCommandHistory,
  guardHistoryAccounts,
} from '../history/application/records.ts';

export const publicationCommands = [
  'library.collection.publication.begin',
  'library.collection.publish-selected',
  'library.collection.publication.activate',
] as const satisfies readonly CommandHistoryKind[];

export type CollectionPublicationHistoryOwner = Pick<AccountReference, 'accountRoute' | 'accountId'>;

/** Keep the Collection owner distinct from identity roles proved by this command's authorization. */
export function collectionPublicationHistoryScopes(
  owner: CollectionPublicationHistoryOwner,
  identityAccounts: readonly AccountReference[],
  eventCount: number,
): CommandHistoryScopes {
  if (!Number.isSafeInteger(eventCount) || eventCount < 0 || eventCount > 1000)
    throw new TypeError('Invalid Collection publication History event count');
  const accounts = unionHistoryScope(
    'command-receipt/v1',
    [{ ...owner, roles: ACCOUNT_ROLE_BITS.owner }],
    identityAccounts,
  ).accounts;
  return Object.freeze({
    response: unionHistoryScope('command-receipt/v1', accounts),
    events: Object.freeze(Array.from({ length: eventCount }, () => unionHistoryScope('outbox-event/v1', accounts))),
  });
}

// Publication is admitted on the curator's own home. Access supplies the
// identities for that attempt. A current grant or operator cannot restore
// a missing role from the original command.
export function publicationAuthority(accounts: readonly AccountReference[], partition: number) {
  const bits = ACCOUNT_ROLE_BITS;
  const actor = accounts.find((ref) => ref.roles & bits.actor);
  const principal = accounts.find((ref) => ref.roles & bits.principal);
  if (
    !actor ||
    !principal ||
    accounts.length > 3 ||
    accounts.some((ref) => routeOf(ref.accountId) !== ref.accountRoute) ||
    new Set(accounts.map((ref) => ref.accountId)).size !== accounts.length ||
    partitionOf(actor.accountRoute) !== partition ||
    accounts.filter((ref) => ref.roles & bits.operator).length > 1
  )
    return;
  for (const ref of accounts) {
    const expected =
      ref === actor
        ? bits.owner | bits.actor | (actor === principal ? bits.principal : bits.delegate)
        : ref === principal
          ? bits.principal
          : 0;
    if (!ref.roles || (ref.roles & ~(bits.operator | (ref === actor ? bits['acting-human'] : 0))) !== expected) return;
  }
  return { actor, principal };
}

/** Hold the exact copied identities against a committed erasure, including receipt replays. */
export async function guardCollectionPublicationHistory(
  tx: CommandTransaction,
  partition: number,
  owner: CollectionPublicationHistoryOwner,
  eventCount: number,
): Promise<void> {
  const scopes = collectionPublicationHistoryScopes(owner, commandHistoryIdentityAccounts(tx), eventCount);
  const accounts = unionHistoryScope(
    'command-receipt/v1',
    scopes.response.accounts,
    ...scopes.events.map(({ accounts: eventAccounts }) => eventAccounts),
  ).accounts;
  await guardHistoryAccounts(tx, partition, accounts);
}

/** Record the copied receipt and ordered event roles before the first native write. */
export async function declareCollectionPublicationHistory(
  tx: CommandTransaction,
  kind: CommandHistoryKind,
  owner: CollectionPublicationHistoryOwner,
  eventCount: number,
): Promise<void> {
  const scopes = collectionPublicationHistoryScopes(owner, commandHistoryIdentityAccounts(tx), eventCount);
  const command = currentCommand(tx);
  const authority = publicationAuthority(scopes.response.accounts, command.partition);
  if (
    !publicationCommands.some((name) => name === kind) ||
    eventCount !== 2 ||
    !authority ||
    authority.actor.accountId !== owner.accountId ||
    command.basis?.actorAccountId !== owner.accountId ||
    (command.basis.requestedBy === null
      ? authority.principal !== authority.actor
      : !command.basis.requestedBy.startsWith('urn:rezics:request:' + authority.principal.accountId + ':'))
  )
    throw new TypeError('Missing native Collection publication authority');
  await declareCommandHistory(tx, kind, scopes);
}
