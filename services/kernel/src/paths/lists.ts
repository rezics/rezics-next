import {
  PATH_PAGE_SIZE,
  PATH_MAX_BYTES,
  normalizePathPrefix,
  ROOT_NAMESPACE_ID,
  type PathBinding,
  type PathPage,
  type PathTarget,
} from '@rezics/operations/paths';
import { resourceKey } from '@rezics/operations/resource';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { BindingQuery } from './contract.ts';
import { canNameZone, type DestinationConfig } from './destinations.ts';
import {
  account,
  describe,
  getRow,
  invalid,
  location,
  pathResource,
  reference,
  requireController,
  route,
  targetKey,
  validTarget,
  visibleNamespace,
  type BindingRow,
  type NamespaceRow,
} from './policy.ts';
import { disclose, getNamespace, present, reader } from './reads.ts';
import namespacesSql from './namespaces.sql';
import bindingsSql from './bindings.sql';
import namesSql from './names.sql';

async function position(config: DestinationConfig, scope: ListCursorBinding, after?: string) {
  if (!after) return '';
  const cursor = await decodeListCursor(config.tokens, scope, after, config.clock());
  if (!cursor.ok || cursor.epoch !== 1 || !cursor.after.length || cursor.after.some((key) => typeof key !== 'string'))
    throw new ProblemError('invalid_cursor');
  return cursor.after.join('');
}
function resume(config: DestinationConfig, scope: ListCursorBinding, key: string) {
  // Each cursor component holds at most 256 bytes. Keep the last scanned name opaque even if it was withheld.
  const after = key.match(/.{1,64}/gu)!;
  return encodeListCursor(config.tokens, scope, { epoch: 1, after }, config.clock());
}

export async function listNamespaces(
  config: DestinationConfig,
  actor: Actor,
  query: { ownerId?: string; after?: string },
  deadline: number,
) {
  const viewer = account(actor).accountId;
  const ownerId = query.ownerId ?? viewer;
  const scope = { route: 'GET /v1/paths/namespaces', viewer, query: { ownerId } };
  const after = await position(config, scope, query.after);
  const rows = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    await requireController(db, actor, ownerId, config.clock());
    return (
      await db.query<NamespaceRow>(
        namespacesSql.sql,
        nativeQueryValues(namespacesSql, {
          route: route(ownerId),
          owner_id: ownerId,
          after_id: after || '00000000-0000-0000-0000-000000000000',
          max_count: PATH_PAGE_SIZE + 1,
        }),
      )
    ).rows;
  });
  const items = rows.slice(0, PATH_PAGE_SIZE).map((row) => describe(row, 'owner'));
  return { items, next: rows.length > items.length ? await resume(config, scope, items.at(-1)!.id) : null };
}

function selectTarget({ family, id, zoneId }: BindingQuery): PathTarget | undefined {
  if (family === undefined && id === undefined && zoneId === undefined) return;
  if (!family || !id) throw invalid();
  const target = { family, id, ...(zoneId ? { zoneId } : {}) };
  validTarget(target);
  return target;
}

async function hydrate(config: DestinationConfig, actor: Actor, rows: BindingRow[], deadline: number) {
  const visible = new Map<string, PathTarget | null>();
  const targets = rows.map(reference);
  const resources = targets.flatMap((target) => {
    const resource = pathResource(target);
    return resource && target.family !== 'zone' ? [{ target, resource }] : [];
  });
  if (resources.length) {
    const summaries = await config.readResources(
      actor,
      resources.map(({ resource }) => resource),
      deadline,
    );
    for (const [index, { target }] of resources.entries()) {
      const summary = summaries[index];
      visible.set(
        resourceKey(target),
        summary
          ? { ...target, title: summary.title, ...(summary.threadId ? { threadId: summary.threadId } : {}) }
          : null,
      );
    }
  }
  const items: PathBinding[] = [];
  for (const [index, row] of rows.entries()) {
    const target = targets[index]!;
    const key = target.family === 'zone-page' ? JSON.stringify(targetKey(target)) : resourceKey(target);
    if (!visible.has(key)) visible.set(key, await disclose(config, actor, target, deadline));
    const disclosed = visible.get(key);
    if (disclosed) items.push(present(row, disclosed));
  }
  return items;
}

async function canEditRoot(config: DestinationConfig, actor: Actor, target: PathTarget, deadline: number) {
  if (actor.kind !== 'account' || !actor.scopes.includes('path:write')) return false;
  try {
    if (target.family === 'zone') return await canNameZone(config, actor, target.id, deadline);
    return target.family === 'namespace' && (await getNamespace(config, actor, target.id, deadline)).role === 'owner';
  } catch (error) {
    if (error instanceof ProblemError && (error.code === 'not_found' || error.code === 'forbidden')) return false;
    throw error;
  }
}

export async function listBindings(
  config: DestinationConfig,
  viewer: Actor,
  query: BindingQuery,
  deadline: number,
): Promise<PathPage<PathBinding>> {
  const actor = reader(viewer);
  const target = selectTarget(query);
  const { namespaceId } = query;
  if (namespaceId === ROOT_NAMESPACE_ID && !target) throw invalid();
  const scope = {
    route: 'GET /v1/paths/bindings',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: { namespaceId, prefix: query.prefix ?? '', ...(target ? targetKey(target) : {}) },
  };
  if (
    query.prefix &&
    (/[\p{Cc}]/u.test(query.prefix) || new TextEncoder().encode(query.prefix).byteLength > PATH_MAX_BYTES)
  )
    throw invalid();
  const after = await position(config, scope, query.after);
  const select = () =>
    withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
      const ns = await getRow(db, namespaceId);
      if (namespaceId !== ROOT_NAMESPACE_ID) await visibleNamespace(db, actor, ns, config.clock());
      const prefix = normalizePathPrefix(query.prefix ?? '', ns.policy);
      if (prefix === null) throw invalid();
      const range = {
        ...location(namespaceId),
        lower_bound: prefix,
        upper_bound: prefix + String.fromCodePoint(0x10ffff),
        after_name: after,
        max_count: PATH_PAGE_SIZE + 1,
      };
      if (!target) return (await db.query<BindingRow>(bindingsSql.sql, nativeQueryValues(bindingsSql, range))).rows;
      const names = async (is_primary: boolean) =>
        (
          await db.query<BindingRow>(
            namesSql.sql,
            nativeQueryValues(namesSql, {
              ...range,
              ...targetKey(target),
              is_primary,
            }),
          )
        ).rows;
      const primary = after ? [] : await names(true);
      return [...primary, ...(await names(false))];
    });
  const rows = await select();
  const scanned = rows.slice(0, PATH_PAGE_SIZE);
  const items = await hydrate(config, actor, scanned, deadline);
  const current = new Map((await select()).map((row) => [row.path, row.revision]));
  return {
    ...(namespaceId === ROOT_NAMESPACE_ID && target
      ? { canEdit: await canEditRoot(config, actor, target, deadline) }
      : {}),
    items: items.filter((item) => current.get(item.path) === item.revision),
    next: rows.length > scanned.length ? await resume(config, scope, scanned.at(-1)!.path) : null,
  };
}
