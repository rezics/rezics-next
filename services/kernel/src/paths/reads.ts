import {
  ROOT_NAMESPACE_ID,
  splitPublicPath,
  type PathBinding,
  type PathLookup,
  type PathTarget,
} from '@rezics/operations/paths';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { resolveZonePage, zonePageById } from '../zones/index.ts';
import { readPathTarget, resolveHandle, type DestinationConfig } from './destinations.ts';
import { findName, getRow, invalid, keyFor, missing, reference, visibleNamespace, type BindingRow } from './policy.ts';

export function reader(actor: Actor): Actor {
  return actor.kind === 'account' && actor.scopes.includes('path:read') ? actor : { kind: 'anonymous' };
}

export function getNamespace(config: DestinationConfig, actor: Actor, id: string, deadline: number) {
  return withBoundedReadOnlyTransaction(config.pool, deadline, async (db) =>
    visibleNamespace(db, reader(actor), await getRow(db, id), config.clock()),
  );
}

/** Resource reads run outside the Path connection. Never wait on an owner while holding a pool slot. */
export async function disclose(
  config: DestinationConfig,
  actor: Actor,
  target: PathTarget,
  deadline: number,
): Promise<PathTarget | null> {
  switch (target.family) {
    case 'namespace': {
      try {
        const ns = await getNamespace(config, actor, target.id, deadline);
        return { family: 'namespace', id: ns.id, title: ns.title };
      } catch (error) {
        if (error instanceof ProblemError && error.code === 'not_found') return null;
        throw error;
      }
    }
    case 'zone-page': {
      const page = await zonePageById(config, actor, target.zoneId!, target.id, deadline);
      return page ? { ...target, route: page.route, title: page.title } : null;
    }
    case 'plugin':
      return { family: target.family, id: target.id };
    default:
      return readPathTarget(config, actor, target, deadline);
  }
}
export function present(row: BindingRow, target: PathTarget): PathBinding {
  return { namespaceId: row.namespace_id, path: row.path, revision: row.revision, primary: row.is_primary, target };
}

async function lookup(db: AccessClient, actor: Actor, id: string, raw: string, at: Date) {
  const ns = await getRow(db, id);
  if (id !== ROOT_NAMESPACE_ID) await visibleNamespace(db, actor, ns, at);
  const row = await findName(db, id, keyFor(ns.policy, raw));
  if (!row || row.retired) throw missing();
  return row;
}

async function pageBinding(
  config: DestinationConfig,
  actor: Actor,
  zoneId: string,
  path: string,
  deadline: number,
): Promise<PathBinding> {
  const page = await resolveZonePage(config, actor, zoneId, path, deadline);
  if (!page) throw missing();
  return {
    namespaceId: zoneId,
    namespaceKind: 'zone',
    path,
    target: { family: 'zone-page', id: page.id, zoneId, route: page.route, title: page.title },
    primary: page.route === path,
    revision: 1,
  };
}

export async function resolve(
  config: DestinationConfig,
  viewer: Actor,
  query: PathLookup,
  deadline: number,
): Promise<PathBinding> {
  const actor = reader(viewer);
  const id = query.namespaceId ?? ROOT_NAMESPACE_ID;
  if (query.namespaceKind === 'zone') {
    if (id === ROOT_NAMESPACE_ID) throw invalid();
    return pageBinding(config, actor, id, query.path, deadline);
  }
  const parts = id === ROOT_NAMESPACE_ID ? splitPublicPath(query.path) : { root: query.path, local: null };
  if (!parts || (query.namespaceId && parts.local !== null)) throw invalid();
  const { root, local } = parts;
  if (id === ROOT_NAMESPACE_ID && (root.startsWith('u/') || root.startsWith('r/'))) {
    const handle = root.slice(2);
    const target = await resolveHandle(config, actor, root.startsWith('u/') ? 'u' : 'r', handle, deadline);
    if (!target) throw missing();
    return { namespaceId: id, path: root, target, primary: !target.handle || target.handle === handle, revision: 1 };
  }
  // A single grammar-selected boundary is the only place where a namespace may change.
  const select = () =>
    withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
      const entry = await lookup(db, actor, id, root, config.clock());
      if (local === null) return { entry, leaf: entry };
      if (!entry.is_primary) throw missing();
      if (entry.family === 'zone') return { entry, leaf: null };
      if (entry.family !== 'namespace') throw missing();
      return { entry, leaf: await lookup(db, actor, entry.target_id, local, config.clock()) };
    });
  const { entry, leaf } = await select();
  let result: PathBinding;
  if (leaf) {
    const target = await disclose(config, actor, reference(leaf), deadline);
    if (!target) throw missing();
    result = present(leaf, target);
  } else {
    result = await pageBinding(config, actor, entry.target_id, local!, deadline);
  }
  // A rename, promotion or lost namespace grant during the owner read must not disclose a stale route.
  const current = await select();
  if (current.entry.revision !== entry.revision || current.leaf?.revision !== leaf?.revision) throw missing();
  return result;
}
