import type { Pool } from 'pg';
import { isAtlasDefinition, type AtlasCard, type AtlasDraft, type AtlasVisibility } from '@rezics/document/atlas';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { prepareRealmHeadRead } from '../community/realm.ts';
import { partitionReadClients } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import {
  accessCheck,
  AuthenticationError,
  type Access,
  type AccessClient,
  type AccessRealmRoleReader,
  type Actor,
} from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';

export type Config = {
  pool: Pool;
  clock: () => Date;
  tokens: KeyRing;
  access: () => Access;
  roles: AccessRealmRoleReader;
  requireSubjects(actor: Actor, ids: string[], deadline: number): Promise<void>;
};
export type Head = {
  route: number;
  id: string;
  owner_id: string;
  realm_id: string | null;
  version: number;
  latest: number;
  visibility: AtlasVisibility;
  retired: boolean;
  published: number | null;
  source_id: string | null;
  source_revision: number | null;
  updated_at: Date;
  published_at: Date | null;
};
export type Item = {
  revision: number;
  author_id: string;
  title: string;
  description: string;
  subject_ids: string[];
};
export const denied = () => new ProblemError('not_found');
export const forbidden = () => new ProblemError('forbidden');
export const invalid = () => new ProblemError('invalid_request');
export const conflict = () => new ProblemError('conflict');

export function requireRoute(id: string) {
  const route = routeOf(id);
  if (route === null) throw invalid();
  return route;
}

export function requireAccount(actor: Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (!actor.scopes.includes('atlas:read')) throw forbidden();
  return actor;
}

export function viewerId(actor: Actor) {
  return actor.kind === 'account' && actor.scopes.includes('atlas:read') ? actor.accountId : null;
}

export function checkText(value: string) {
  if (!value.isWellFormed() || value.includes('\0')) throw invalid();
}

export function validateDraft(draft: AtlasDraft) {
  const title = draft.title.trim();
  checkText(title);
  checkText(draft.description);
  if (!title || !isAtlasDefinition(draft.definition)) throw invalid();
  // PostgreSQL jsonb cannot store a zero code point or an unpaired surrogate.
  const definition = JSON.stringify(draft.definition, (_, value) => {
    if (typeof value === 'string') checkText(value);
    return value;
  });
  return { title, description: draft.description, subjectIds: draft.subjectIds, definition };
}

export async function requireSubjects(config: Config, actor: Actor, draft: AtlasDraft, deadline: number) {
  const ids = new Set(draft.subjectIds);
  for (const event of draft.definition.events) if (event.subjectId) ids.add(event.subjectId);
  const subjects = [...ids];
  for (const id of subjects) requireRoute(id);
  // The native Subject reader accepts at most 100 originals per batch.
  for (let i = 0; i < subjects.length; i += 100)
    await config.requireSubjects(actor, subjects.slice(i, i + 100), deadline);
}

export type Permission = { realmId: string | null; read: boolean; manage: boolean };
const none: Permission = { realmId: null, read: false, manage: false };

// Prepare without holding a client. The check itself runs on the disclosure or writer snapshot.
export async function prepareRealm(config: Config, actor: Actor, realmId: string | null, deadline: number) {
  if (!realmId || actor.kind !== 'account' || !viewerId(actor)) return async () => none;
  const target = { route: requireRoute(realmId), id: realmId };
  const access = config.access();
  const context = { pool: config.pool, deadline };
  const read = await prepareRealmHeadRead({ pool: config.pool, access }, actor, target, deadline);
  const manage = actor.scopes.includes('realm:manage')
    ? await accessCheck(access, actor, 'realm:manage', target, context)
    : null;
  return async (db: AccessClient, time: AuthoritativeTime): Promise<Permission> => {
    if (!(await read(db, time))) return none;
    if (manage && (await manage(db, time))) return { realmId, read: true, manage: true };
    const roles = await config.roles(db, { realmId, accountId: actor.accountId, at: authoritativeTimeValue(time) });
    return { realmId, read: !!roles?.some((role) => role.member), manage: false };
  };
}

export async function activeAccounts(db: AccessClient, accounts: string[]) {
  const ids = [...new Set(accounts)];
  if (!ids.length) return new Set<string>();
  await partitionReadClients(db, [...new Set(ids.map((id) => partitionOf(requireRoute(id))))]);
  const rows = await readNativeAccountStates(db, ids);
  return new Set(rows.filter((row) => row.state === 'active' && row.fenced === false).map((row) => row.id));
}

export function canEdit(head: Head, viewer: string | null, permission: Permission) {
  return head.realm_id ? permission.realmId === head.realm_id && permission.manage : head.owner_id === viewer;
}

export function hasAudience(head: Head, permission: Permission) {
  if (head.retired || !head.published) return false;
  return head.realm_id
    ? head.visibility === 'realm' && permission.realmId === head.realm_id && permission.read
    : head.visibility === 'public';
}

export function card(head: Head, item: Item, editable: boolean, cite: boolean): AtlasCard {
  return {
    id: head.id,
    ownerId: head.owner_id,
    realmId: head.realm_id,
    revision: item.revision,
    published: head.published,
    version: editable ? head.version : item.revision,
    retired: head.retired,
    editable,
    visibility: head.visibility,
    updatedAt: (editable ? head.updated_at : head.published_at!).toISOString(),
    title: item.title,
    description: item.description,
    subjectIds: item.subject_ids,
    source:
      cite && head.source_id && head.source_revision ? { id: head.source_id, revision: head.source_revision } : null,
  };
}
