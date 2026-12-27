import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { realmReadEligibility } from '../community/access-capabilities.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { Access, AccessClient, AccessContext, Actor, Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readAccount } from './account-data.ts';
import { accessCheck } from './check.ts';
import { grantSubject } from './grant-subject.ts';
import notebookUnshared from './knowledge-notebook-unshared.sql';
import { requireResourceCommand, ResourceAccessWriteDeniedError } from './resource-denials.ts';

export type KnowledgeCollaboratorRole = 'reader' | 'editor';
export type KnowledgeCollaboratorSubject =
  | Readonly<{ kind: 'account'; id: string }>
  | Readonly<{ kind: 'realm'; id: string; role: 'member' }>;

const roleNames = {
  reader: 'content.knowledge_notebook.reader',
  editor: 'content.knowledge_notebook.editor',
} as const;
const notebookRoles = Object.values(roleNames);

type GrantKey = Readonly<{ erasure_key: string; grant_role: (typeof notebookRoles)[number] }>;
type ListedGrant = GrantKey & Readonly<{ subject_id: string; subject_role: '' | 'member' }>;

export async function isActiveKnowledgeAccount(
  client: AccessClient,
  route: number,
  accountId: string,
): Promise<boolean> {
  const account = await readAccount(client, route, accountId);
  return account?.kind === 'actor' && account.state === 'active' && !account.fenced;
}

/** Attaching a Realm requires the caller's current Realm management authority. */
export async function prepareKnowledgeCollaboratorRecipient(
  access: Access,
  actor: Actor,
  subject: KnowledgeCollaboratorSubject,
  context: AccessContext,
) {
  const route = routeOf(subject.id);
  if (route === null) return () => Promise.resolve(false);
  if (subject.kind === 'account') return (client: AccessClient) => isActiveKnowledgeAccount(client, route, subject.id);
  const resource = { route, id: subject.id };
  const manage = await accessCheck(access, actor, 'realm:manage', resource, context);
  const read = await accessCheck(
    access,
    actor,
    'realm:read',
    { ...resource, eligibility: realmReadEligibility(resource) },
    context,
  );
  return async (client: AccessClient, time: Parameters<typeof read>[1]) =>
    (await manage(client, time)) && read(client, time);
}

/** Observe installed grants in the owner's snapshot. Guarded insertions also hold the notebook lock. */
export async function isKnowledgeNotebookUnshared(client: AccessClient, resource: Resource): Promise<boolean> {
  const row = await nativeSourceQuery(client, notebookUnshared, { resource_id: resource.id, route: resource.route });
  return row.unshared;
}

/** List only the current direct and Realm-member notebook roles. */
export async function readKnowledgeCollaborationRolePage(
  client: AccessClient,
  resource: Resource,
  at: string,
  after: string,
  limit: number,
) {
  const { rows } = await client.query<ListedGrant>(
    `SELECT erasure_key::text,subject_id,subject_role,grant_role
     FROM access.resource_role_grant
     WHERE resource_id=$1 AND route=$2 AND erasure_key>$3::bigint
       AND subject_kind='identity' AND subject_role IN ('','member')
       AND grant_role=ANY($4::text[]) AND valid @> $5::timestamptz
     ORDER BY access.resource_role_grant.erasure_key LIMIT $6`,
    [resource.id, resource.route, after, notebookRoles, at, limit],
  );
  return rows.map(({ erasure_key, subject_id, subject_role, grant_role }) => ({
    key: erasure_key,
    subject: (subject_role === ''
      ? { kind: 'account', id: subject_id }
      : { kind: 'realm', id: subject_id, role: 'member' }) satisfies KnowledgeCollaboratorSubject,
    role: (grant_role === roleNames.reader ? 'reader' : 'editor') as KnowledgeCollaboratorRole,
  }));
}

/** The Content owner holds the existing notebook lock and account-update authority on this command. */
export async function replaceKnowledgeCollaborationRole(
  tx: CommandTransaction,
  resource: Resource,
  recipient: KnowledgeCollaboratorSubject,
  role: KnowledgeCollaboratorRole | null,
): Promise<boolean> {
  const at = requireResourceCommand(tx, resource);
  const command = currentCommand(tx);
  if (command.authorization?.action !== 'account:update') throw new ResourceAccessWriteDeniedError();
  const subject = grantSubject(recipient);
  if (!subject || (subject.role !== '' && subject.role !== 'member')) throw new ResourceAccessWriteDeniedError();
  const selected = role === null ? null : roleNames[role];
  if (selected === undefined) throw new ResourceAccessWriteDeniedError();
  const { rows } = await tx.query<GrantKey>(
    `SELECT erasure_key::text,grant_role FROM access.resource_role_grant
     WHERE route=$1 AND resource_id=$2 AND subject_kind='identity' AND subject_id=$3 AND subject_role=$4
       AND grant_role=ANY($5::text[]) AND valid @> $6::timestamptz`,
    [resource.route, resource.id, subject.id, subject.role, notebookRoles, at],
  );
  const heldSelected = rows.some(({ grant_role }) => grant_role === selected);
  const removed = rows.filter(({ grant_role }) => grant_role !== selected).map(({ erasure_key }) => erasure_key);
  if (removed.length === 0 && (selected === null || heldSelected)) return false;

  if (removed.length > 0) {
    await tx.query("SELECT set_config('access.role_native_transaction',$1,true)", [command.transactionId]);
    await tx.query(
      'DELETE FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2 AND erasure_key=ANY($3::bigint[])',
      [resource.route, resource.id, removed],
    );
  }
  if (selected !== null && !heldSelected) {
    await tx.query(
      `INSERT INTO access.resource_role_grant
       (route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id)
       VALUES ($1,$2,'identity',$3,$4,$5,tstzrange($6::timestamptz,NULL,'[)'),$7)`,
      [resource.route, resource.id, subject.id, subject.role, selected, at, command.transactionId],
    );
  }
  return true;
}

/** Account erasure already fenced the notebook. Remove its grant rows within the caller's page budget. */
export async function purgeKnowledgeCollaborationRoles(
  tx: CommandTransaction,
  resource: Resource,
  limit: number,
): Promise<number> {
  currentCommand(tx);
  const result = await tx.query(
    `WITH selected AS (
       SELECT erasure_key FROM access.resource_role_grant
       WHERE resource_id=$1 AND route=$2 AND grant_role=ANY($3::text[])
       ORDER BY erasure_key LIMIT $4
     )
     DELETE FROM access.resource_role_grant grant_row USING selected
     WHERE grant_row.route=$2 AND grant_row.erasure_key=selected.erasure_key`,
    [resource.id, resource.route, notebookRoles, limit],
  );
  return result.rowCount ?? 0;
}
