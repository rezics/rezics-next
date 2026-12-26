import type { PublishingAs } from '@rezics/access';
import { authoritativeTimeValue, type CommandAttempt } from '../command/command.ts';
import type { AccessContext, Actor, AccountActor, Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessEvidenceDeadline } from './evidence-deadline.ts';
import { permissionReadClient } from './permission-read-connection.ts';
import { publishingForActor } from './publishing-read.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import type { ResourceCreationEntry } from './creation-manifest.ts';

export type Publication = Readonly<PublishingAs & { placeId: string }>;
type Principal = Readonly<{
  actor: AccountActor;
  action: string;
  parentId: string;
  publication: Publication;
  automated: boolean;
  deadline: number;
}>;

const active = new WeakMap<CommandAttempt, Principal>();

/** Only Content's exact discussion manifest may change the creator. Scope
 * evidence is held only during Access preparation, never on the bearer. */
export async function withPublishingPrincipal<T>(
  input: {
    attempt: CommandAttempt;
    context: AccessContext;
    actor: Actor;
    action: string;
    parent: Resource;
    declared: readonly ResourceCreationEntry[] | undefined;
    publication: Publication;
  },
  prepare: (deadline: number) => Promise<T>,
): Promise<T> {
  const { attempt, actor, action, parent, declared, publication, context } = input;
  const { accountId, grantId, placeId } = publication;
  if (
    actor.kind !== 'account' ||
    actor.requestedBy !== null ||
    actor.accountId === accountId ||
    !actor.scopes.includes(action) ||
    active.has(attempt) ||
    routeOf(accountId) === null ||
    routeOf(grantId) !== routeOf(accountId) ||
    routeOf(placeId) === null ||
    !(action === 'thread:create'
      ? parent.id === placeId &&
        declared?.length === 2 &&
        declared[0]!.type === 'content.thread' &&
        declared[1]!.type === 'content.post'
      : action === 'post:create' && declared?.length === 1 && declared[0]!.type === 'content.post')
  )
    throw new GrantDeniedError();
  const deadline = accessEvidenceDeadline(context.deadline);
  const client = permissionReadClient(context.pool, deadline);
  const row = await publishingForActor(client, actor, publication, authoritativeTimeValue(attempt.time));
  if (
    !row ||
    row.grant.status !== 'active' ||
    row.grant.placeId !== placeId ||
    !row.grant.actions.some((allowed) => allowed === action) ||
    (row.grant.threadId !== undefined && (action !== 'post:create' || row.grant.threadId !== parent.id))
  )
    throw new GrantDeniedError();
  active.set(attempt, { actor, action, parentId: parent.id, publication, automated: row.automated, deadline });
  try {
    return await prepare(deadline);
  } finally {
    active.delete(attempt);
  }
}

/** Reuse the ordinary two-party grant, role and denial formula. The source
 * assignment has already been checked at T with its own bounded lifetime. */
export function publishingPrincipal(attempt: CommandAttempt, actor: AccountActor, action: string, resource: Resource) {
  const current = active.get(attempt);
  if (!current || current.actor !== actor) return;
  if (
    (action === current.action && resource.id === current.parentId) ||
    ((action === 'realm:read' || action === 'realm:participate') && resource.id === current.publication.placeId)
  )
    return current;
}
