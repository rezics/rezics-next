import {
  normalizePath,
  ROOT_NAMESPACE_ID,
  type PathGrant,
  type PathNamespace,
  type PathPolicy,
  type PathTarget,
} from '@rezics/operations/paths';
import { isCollectionTarget, libraryCollectionTarget, type CollectionTarget } from '@rezics/operations/resource';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { readOrganizationRole, readOrganizationRoles } from '../access/account-data.ts';
import { partitionReadClient, partitionReadClients } from '../database/pool.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { PACKAGE_ID_PATTERN } from '../launcher/contract.ts';
import { ProblemError } from '../http/problem-error.ts';
import { AuthenticationError, type AccessClient, type AccountActor, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { ZONE_PAGE_ID_PATTERN } from '../zones/index.ts';
import namespaceSql from './namespace.sql';
import lockSql from './lock.sql';
import bindingSql from './binding.sql';

export const missing = () => new ProblemError('not_found');
export const invalid = () => new ProblemError('invalid_request');
export const forbidden = () => new ProblemError('forbidden');
export const conflict = () => new ProblemError('conflict');
export function route(id: string) {
  const key = routeOf(id);
  if (key === null) throw invalid();
  return key;
}
export function account(actor: Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (!actor.scopes.includes('path:read')) throw forbidden();
  return actor;
}
export function keyFor(policy: PathPolicy, raw: string) {
  const path = normalizePath(raw, policy);
  if (path === null) throw invalid();
  return path;
}
export function validTitle(raw: string) {
  const title = raw.trim();
  if (!title || !title.isWellFormed() || /[\p{Cc}]/u.test(title)) throw invalid();
  return title;
}

export type NamespaceRow = Pick<PathNamespace, 'id' | 'title' | 'policy' | 'version' | 'visibility' | 'grants'> & {
  owner_id: string | null;
};
export type BindingRow = {
  namespace_id: string;
  path: string;
  family: PathTarget['family'];
  target_id: string;
  zone_key: string;
  is_primary: boolean;
  revision: number;
  retired: boolean;
};
export const location = (id: string) => ({ route: route(id), namespace_id: id });
export function targetKey(target: PathTarget) {
  return { family: target.family, target_id: target.id, zone_key: target.zoneId ?? '' };
}
export function reference(row: BindingRow): PathTarget {
  return { family: row.family, id: row.target_id, ...(row.zone_key ? { zoneId: row.zone_key } : {}) };
}
/** Paths persist native resolver names. Resource reads receive the matching public locator. */
export function pathResource(target: PathTarget): CollectionTarget | null {
  const resource = target.family === 'collection' ? libraryCollectionTarget(target.id) : target;
  return isCollectionTarget(resource) ? resource : null;
}

export function validTarget(target: PathTarget) {
  if (target.family !== 'zone-page' && target.zoneId !== undefined) throw invalid();
  switch (target.family) {
    case 'plugin':
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,255}$/.test(target.id)) throw invalid();
      break;
    case 'launcher-package':
      if (!new RegExp(PACKAGE_ID_PATTERN).test(target.id)) throw invalid();
      break;
    case 'namespace':
    case 'account':
      if (target.id === ROOT_NAMESPACE_ID || routeOf(target.id) === null) throw invalid();
      break;
    case 'zone-page':
      if (!target.zoneId || routeOf(target.zoneId) === null || !new RegExp(ZONE_PAGE_ID_PATTERN).test(target.id))
        throw invalid();
      break;
    default:
      if (!pathResource(target)) throw invalid();
  }
}

export async function getRow(db: AccessClient, id: string, lock = false) {
  const home = route(id);
  if (!lock) await partitionReadClient(db, partitionOf(home));
  const sql = lock ? lockSql : namespaceSql;
  const row = (await db.query<NamespaceRow>(sql.sql, nativeQueryValues(sql, { id, route: home }))).rows[0];
  if (!row) throw missing();
  return row;
}
export async function findName(db: AccessClient, namespaceId: string, path: string) {
  return (await db.query<BindingRow>(bindingSql.sql, nativeQueryValues(bindingSql, { ...location(namespaceId), path })))
    .rows[0];
}

async function activeAccounts(db: AccessClient, requested: string[], viewer?: AccountActor) {
  const ids = [...new Set(viewer ? [...requested, viewer.accountId] : requested)];
  await partitionReadClients(db, [...new Set(ids.map((id) => partitionOf(route(id))))]);
  const active = new Map(
    (await readNativeAccountStates(db, ids))
      .filter((row) => row.state === 'active' && !row.fenced)
      .map((row) => [row.id, row] as const),
  );
  if (viewer) {
    const current = active.get(viewer.accountId);
    if (!current || BigInt(current.minimumAuthnEpoch) > BigInt(viewer.authnEpoch)) throw forbidden();
  }
  return active;
}

export async function requireController(db: AccessClient, actor: Actor, ownerId: string, at: Date) {
  const viewer = account(actor);
  const owner = (await activeAccounts(db, [ownerId], viewer)).get(ownerId);
  if (
    !owner ||
    (viewer.accountId !== ownerId &&
      !(
        owner.kind === 'organization' &&
        (await readOrganizationRole(db, route(ownerId), ownerId, viewer.accountId, at)) === 'owner'
      ))
  )
    throw forbidden();
}

export async function validateGrants(db: AccessClient, ownerId: string, grants: PathGrant[]) {
  const ids = grants.map((g) => g.accountId);
  if (!ids.length) return;
  if (new Set(ids).size !== ids.length) throw invalid();
  const active = await activeAccounts(db, ids);
  if (active.size !== ids.length || (ids.includes(ownerId) && active.get(ownerId)?.kind !== 'organization'))
    throw invalid();
}

export function describe(row: NamespaceRow, role: PathNamespace['role']): PathNamespace {
  if (!row.owner_id) throw missing();
  return {
    id: row.id,
    title: row.title,
    ownerId: row.owner_id,
    visibility: row.visibility,
    policy: row.policy,
    version: row.version,
    role,
    grants: role === 'owner' ? row.grants : [],
  };
}

/** Membership is evaluated against Access on each visit and write, never copied into a name. */
export async function visibleNamespace(db: AccessClient, actor: Actor, row: NamespaceRow, at: Date) {
  if (!row.owner_id) throw missing();
  const authenticated = actor.kind === 'account' && actor.scopes.includes('path:read') ? actor : undefined;
  const viewer = authenticated?.accountId;
  const principals = await activeAccounts(
    db,
    [row.owner_id, ...(viewer ? row.grants.map((grant) => grant.accountId) : [])],
    authenticated,
  );
  const owner = principals.get(row.owner_id);
  if (!owner) throw missing();
  if (viewer) {
    const organizations = [...principals.values()].filter((p) => p.kind === 'organization').map((p) => p.id);
    const roles = await readOrganizationRoles(db, organizations, viewer, at);
    if (owner.id === viewer || roles.get(owner.id) === 'owner') return describe(row, 'owner');
    let role: PathGrant['role'] | undefined;
    for (const grant of row.grants) {
      const principal = principals.get(grant.accountId);
      if (principal && (principal.id === viewer || roles.has(principal.id))) {
        role = grant.role;
        if (role === 'editor') break;
      }
    }
    if (role) return describe(row, role);
  }
  if (row.visibility === 'public') return describe(row, 'reader');
  throw missing();
}
