import {
  isLibraryId,
  isLibraryQuery,
  isLibraryShelfQuery,
  isLibraryRef,
  isLibraryScope,
  isLibraryWrite,
  type BindingLocation,
  type LibraryRef,
} from '@rezics/library-contract';
import { lstat } from 'node:fs/promises';
import type { ResourceLibrary } from './resource-library';
import { choiceQuery, continuation, edits, location, selection } from './resource-requests';
import type { PickOpenPath } from './rpc-types';

type Path = Extract<BindingLocation, { path: string }>;
type Grant = { identity: string; expires: number; candidate?: LibraryRef };

function remember<T>(map: Map<string, T>, key: string, value: T, limit: number) {
  map.delete(key);
  if (map.size >= limit) map.delete(map.keys().next().value!);
  map.set(key, value);
}

async function objectIdentity(item: Path) {
  const info = await lstat(item.path, { bigint: true }).catch(() => null);
  if (!info || !(item.kind === 'folder' ? info.isDirectory() : info.isFile()))
    throw new Error('Choose an available, unlinked file or folder.');
  return [item.kind, info.dev, info.ino, info.birthtimeNs].join('/');
}

/** Picker results are scoped to the renderer. Discovered children cannot authorize a broader search. */
export function resourceRpc(resources: ResourceLibrary, pick: PickOpenPath) {
  const paths = new Map<string, Grant>();
  const plans = new Map<string, number>();
  let epoch: string | undefined;

  function reset() {
    epoch = undefined;
    paths.clear();
    plans.clear();
  }

  async function resourceCall(...request: unknown[]) {
    const [accountId, command, args] = request;
    if (request.length !== 3 || !Array.isArray(args) || args.length > 3) throw new Error('Invalid Library request.');
    const session = resources.session();
    if (epoch !== session.epoch) {
      reset();
      epoch = session.epoch;
    }
    function check() {
      if (session.accountId !== accountId || session.epoch !== epoch || session.epoch !== resources.session().epoch)
        throw new Error('The Library session changed. Review this action again.');
    }
    check();
    const { reader, bindings } = session;
    const [a, b, c] = args;
    const count = args.length;
    async function grant(item: Path, candidate?: LibraryRef) {
      const identity = await objectIdentity(item);
      check();
      const previous = paths.get(item.path);
      if (
        candidate &&
        previous &&
        !previous.candidate &&
        previous.identity === identity &&
        previous.expires > Date.now()
      )
        return;
      remember(paths, item.path, { identity, expires: Date.now() + 300_000, ...(candidate && { candidate }) }, 512);
    }
    async function requireGrant(item: Path, ref?: LibraryRef) {
      const entry = paths.get(item.path);
      const from = entry?.candidate;
      if (
        !entry ||
        entry.expires <= Date.now() ||
        (from &&
          (!ref ||
            from.scope !== ref.scope ||
            from.resourceId !== ref.resourceId ||
            from.targetId !== ref.targetId ||
            from.revision !== ref.revision)) ||
        entry.identity !== (await objectIdentity(item))
      )
        throw new Error('Choose that file or folder again before continuing.');
      check();
    }

    async function execute() {
      switch (command) {
        case 'teams':
          if (count <= 1 && continuation(a)) return session.teams(a);
          break;
        case 'page':
          if (count === 2 && isLibraryRef(a) && (b === 'repository' || b === 'catalogue')) return session.page(a, b);
          break;
        case 'get':
          if (count === 2 && isLibraryScope(a) && isLibraryId(b)) return reader.get(a, b);
          break;
        case 'shelf':
          if (count === 1 && isLibraryShelfQuery(a)) return session.shelf(a);
          break;
        case 'find':
          if (count === 1 && isLibraryQuery(a)) return reader.find(a);
          break;
        case 'save':
          if (count === 1 && isLibraryWrite(a)) return reader.save(a);
          break;
        case 'list':
          if (count <= 2 && isLibraryRef(a) && continuation(b)) return bindings.list(a, b);
          break;
        case 'resolve':
          if (count === 1 && selection(a)) return bindings.resolve(a);
          break;
        case 'open':
          if (count === 1 && selection(a)) return session.open(a);
          break;
        case 'choices':
          if (count === 1 && choiceQuery(a)) return session.choices(a);
          break;
        case 'pick': {
          if (count !== 1 || (a !== 'folder' && a !== 'file')) break;
          const path = await pick({
            title: a === 'folder' ? 'Choose a Library folder' : 'Choose a Library file',
            properties: [a === 'folder' ? 'openDirectory' : 'openFile', 'noResolveAliases'],
          });
          check();
          if (!path) return null;
          const item: Path = { kind: a, path };
          await grant(item);
          return item;
        }
        case 'identify':
          if (!isLibraryScope(a) || !location(b) || !continuation(c)) break;
          if ('path' in b) await requireGrant(b);
          return bindings.identify(a, b, c);
        case 'match': {
          if (count !== 2 || !isLibraryRef(a) || !location(b)) break;
          if ('path' in b) await requireGrant(b, a);
          const result = await bindings.match(a, b);
          if ('path' in b) await requireGrant(b, a);
          return result;
        }
        case 'discover': {
          if (!isLibraryRef(a) || typeof b !== 'string' || b.length > 4096 || !continuation(c)) break;
          const root = { kind: 'folder' as const, path: b };
          await requireGrant(root);
          const page = await bindings.discover(a, b, c);
          check();
          await requireGrant(root);
          for (const { location } of page.items) {
            if ('path' in location) await grant(location, a);
          }
          return page;
        }
        case 'plan': {
          if (count !== 1 || !edits(a)) break;
          for (const edit of a) {
            if ('location' in edit && 'path' in edit.location) await requireGrant(edit.location, edit.ref);
          }
          const plan = await bindings.plan(a);
          check();
          remember(plans, plan.planId, plan.expiresAt, 32);
          return plan;
        }
        case 'apply':
          if (count !== 1 || !isLibraryId(a)) break;
          if ((plans.get(a) ?? 0) <= Date.now()) throw new Error('Review the proposed Library change again.');
          return bindings.apply(a, check);
      }
      throw new Error('Invalid Library request.');
    }

    const result = await execute();
    check();
    return result;
  }
  return { resourceCall, reset };
}
