import {
  ROOT_NAMESPACE_ID,
  rootPathFamily,
  type PathBinding,
  type PathNamespace,
  type PathTarget,
} from '@rezics/operations/paths';
import { authoritativeTimeValue, runCommand, type CommandAuthorization } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { newId, partitionOf } from '../route/route.ts';
import type { PathCommand } from './contract.ts';
import { canNameZone, isCurrentZoneOwner, type DestinationConfig } from './destinations.ts';
import {
  conflict,
  findName,
  forbidden,
  getRow,
  invalid,
  keyFor,
  location,
  missing,
  reference,
  requireController,
  route,
  targetKey,
  validateGrants,
  validTarget,
  validTitle,
  visibleNamespace,
  type NamespaceRow,
} from './policy.ts';
import { disclose, getNamespace, resolve } from './reads.ts';
import createSql from './create.sql';
import updateSql from './update.sql';
import primarySql from './primary.sql';
import aliasSql from './alias.sql';
import claimSql from './claim.sql';
import changeSql from './change.sql';

type BindingCommand = Extract<PathCommand, { namespaceId: string }>;
type Receipt = { id: string; revision: number };
type Result = PathNamespace | PathBinding | { retired: true };
function name(ns: NamespaceRow, path: string, target: PathTarget) {
  const key = keyFor(ns.policy, path);
  if (ns.id === ROOT_NAMESPACE_ID && rootPathFamily(key) !== target.family) throw invalid();
  return key;
}
async function mayEdit(db: AccessClient, actor: AccountActor, ns: NamespaceRow, at: Date) {
  if (ns.id !== ROOT_NAMESPACE_ID && (await visibleNamespace(db, actor, ns, at)).role === 'reader') throw forbidden();
}
async function requireOwner(db: AccessClient, actor: AccountActor, id: string, at: Date) {
  const row = await getRow(db, id);
  if (!row.owner_id) throw forbidden();
  await requireController(db, actor, row.owner_id, at);
}

async function prepare(config: DestinationConfig, actor: AccountActor, input: BindingCommand, deadline: number) {
  const target = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    const ns = await getRow(db, input.namespaceId);
    await mayEdit(db, actor, ns, config.clock());
    const row = input.action === 'claim' ? null : await findName(db, ns.id, keyFor(ns.policy, input.path));
    // A retired row still identifies the authority for a rename or retirement replay.
    const target = input.action === 'claim' ? input.target : row ? reference(row) : null;
    if (!target) throw missing();
    validTarget(target);
    name(ns, input.path, target);
    if (ns.id === ROOT_NAMESPACE_ID && target.family === 'namespace')
      await requireOwner(db, actor, target.id, config.clock());
    return target;
  });
  if (
    input.namespaceId === ROOT_NAMESPACE_ID &&
    target.family === 'zone' &&
    !(await canNameZone(config, actor, target.id, deadline))
  )
    throw forbidden();
  if (input.action !== 'retire' && !(await disclose(config, actor, target, deadline))) throw missing();
  return target;
}

async function changeName(
  db: AccessClient,
  actor: AccountActor,
  ns: NamespaceRow,
  input: BindingCommand,
  target: PathTarget,
  time: string,
) {
  const at = new Date(time);
  await mayEdit(db, actor, ns, at);
  if (
    ns.id === ROOT_NAMESPACE_ID &&
    target.family === 'zone' &&
    !(await isCurrentZoneOwner(db, actor, target.id, time))
  )
    throw forbidden();
  if (ns.id === ROOT_NAMESPACE_ID && target.family === 'namespace') await requireOwner(db, actor, target.id, at);
  const path = name(ns, input.path, target);
  const home = location(ns.id);
  const subject = { ...home, ...targetKey(target) };
  const insert = async (path: string, is_primary: boolean) => {
    const row = (
      await db.query<{ revision: number }>(claimSql.sql, nativeQueryValues(claimSql, { ...subject, path, is_primary }))
    ).rows[0];
    if (!row) throw conflict();
    return row.revision;
  };
  const change = async (path: string, retired: boolean, is_primary: boolean) => {
    const row = (
      await db.query<{ revision: number }>(
        changeSql.sql,
        nativeQueryValues(changeSql, { ...home, path, retired, is_primary }),
      )
    ).rows[0];
    if (!row) throw conflict();
    return row.revision;
  };
  const primary = async () =>
    (await db.query<{ path: string }>(primarySql.sql, nativeQueryValues(primarySql, subject))).rows[0]?.path;
  if (input.action === 'claim') return insert(path, !(await primary()));
  const current = await findName(db, ns.id, path);
  if (
    !current ||
    current.retired ||
    current.revision !== input.revision ||
    current.family !== target.family ||
    current.target_id !== target.id ||
    current.zone_key !== subject.zone_key
  )
    throw conflict();
  switch (input.action) {
    case 'rename': {
      const next = name(ns, input.newPath, target);
      if (next === path) throw conflict();
      await change(path, true, false);
      return insert(next, current.is_primary);
    }
    case 'primary': {
      const old = await primary();
      if (!old || old === path) throw conflict();
      await change(old, false, false);
      return change(path, false, true);
    }
    case 'retire':
      // Never silently enable suffix resolution on a previously exact-only alias.
      if (current.is_primary && (await db.query(aliasSql.sql, nativeQueryValues(aliasSql, subject))).rows.length)
        throw conflict();
      return change(path, true, false);
  }
}

export async function writePath(
  config: DestinationConfig,
  actor: AccountActor,
  authorization: CommandAuthorization,
  deadline: number,
  key: string,
  input: PathCommand,
) {
  if (
    authorization.action !== 'path:write' ||
    authorization.resource.id !== actor.accountId ||
    !actor.scopes.includes('path:read') ||
    !actor.scopes.includes('path:write')
  )
    throw forbidden();
  const home =
    input.action === 'create'
      ? (input.ownerId ?? actor.accountId)
      : input.action === 'update'
        ? input.id
        : input.namespaceId;
  const target = 'namespaceId' in input ? await prepare(config, actor, input, deadline) : null;
  const operation = 'path.' + input.action;
  const result = await runCommand<Receipt>(
    config.pool,
    {
      partition: partitionOf(route(home)),
      clock: config.clock,
      deadline,
      authorization,
      basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
      receipt: {
        actorAccountId: actor.accountId,
        kind: operation,
        key,
        digest: requestDigest(operation, actor, input),
      },
    },
    async (db, { time }) => {
      const at = new Date(authoritativeTimeValue(time));
      const id = input.action === 'create' ? newId(route(home)) : home;
      let revision: number;
      if (input.action === 'create') {
        await requireController(db, actor, home, at);
        await nativeSourceQuery(db, createSql, {
          route: route(home),
          id,
          owner_id: home,
          title: validTitle(input.title),
          policy: input.policy,
          visibility: input.visibility,
        });
        revision = 1;
      } else {
        // Serialize allocations and primary switches only within this namespace.
        const ns = await getRow(db, id, input.action !== 'update');
        if (input.action === 'update') {
          if (!ns.owner_id) throw forbidden();
          await requireController(db, actor, ns.owner_id, at);
          if (ns.version !== input.version) throw conflict();
          await validateGrants(db, ns.owner_id, input.grants);
          await nativeSourceQuery(db, updateSql, {
            route: route(id),
            id,
            title: validTitle(input.title),
            visibility: input.visibility,
            version: input.version,
            grants: jsonArrayParameter(input.grants),
          });
          revision = ns.version + 1;
        } else revision = await changeName(db, actor, ns, input, target!, authoritativeTimeValue(time));
      }
      return { value: { id, revision }, events: [{ type: 'com.rezics.path.changed.v1', subject: id, data: {} }] };
    },
  );
  // Receipts contain neither path text nor grants. Resolve under current authority, including on retry.
  let value: Result;
  const { id, revision } = result.value;
  if (input.action === 'create' || input.action === 'update') {
    value = await getNamespace(config, actor, id, deadline);
    if (value.role !== 'owner') throw forbidden();
    if (value.version !== revision) throw conflict();
  } else if (input.action === 'retire') value = { retired: true };
  else {
    const path = input.action === 'rename' ? input.newPath : input.path;
    value = await resolve(config, actor, { namespaceId: id, path }, deadline);
    if (value.revision !== revision) throw conflict();
  }
  return { ...result, value };
}
