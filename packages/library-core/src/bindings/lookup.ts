import {
  isLibraryId,
  isLibraryPage,
  isLibraryShelfQuery,
  libraryShelfPageSize,
  type BindingLocation,
  type BindingPage,
  type BindingSelection,
  type BindingView,
  type LibraryShelfQuery,
  type LibraryRef,
  type LibraryResolution,
  type LibraryScope,
  type LibraryShelfPage,
} from '@rezics/library-contract';
import { join } from 'node:path';
import { belongs, Context, NeedsTarget } from './context.ts';
import { Handles } from './handles.ts';
import {
  locationKey,
  locationOf,
  pathKey,
  Unusable,
  validBranch,
  validCommit,
  type FileLocation,
} from './locations.ts';
import { pageSize, signature, type Binding, type Destination, type RepositoryPosition } from './store.ts';

type ReverseCursor = {
  key: string;
  after?: string;
  repository?: RepositoryPosition;
  source?: string;
  page?: string;
  offset: number;
  incomplete: boolean;
};

function answer(view: BindingView): LibraryResolution {
  return view.status === 'ready'
    ? { status: 'ready', location: view.location, binding: view }
    : { status: view.status };
}

export class Lookup {
  private readonly lists = new Handles<{ key: string; after: string }>(64);
  private readonly reverse = new Handles<ReverseCursor>(64);

  constructor(private readonly context: Context) {}

  close() {
    this.lists.clear();
    this.reverse.clear();
  }

  private rows(destination: Destination, root?: Destination, after = '') {
    const { store } = this.context;
    const direct = store.forTarget(destination, after);
    if (!root) return direct;
    return direct.concat(store.forTarget(root, after)).sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  async shelf(query: LibraryShelfQuery): Promise<LibraryShelfPage> {
    if (!isLibraryShelfQuery(query)) throw new Unusable('incompatible');
    const owner = this.context.owner(query.scope);
    const { reader } = this.context.options;
    const exact = 'resourceId' in query;
    const limit = exact ? 1 : Math.min(query.limit ?? libraryShelfPageSize, libraryShelfPageSize);
    // Explicit workspace members can fall outside the current page or come from another team.
    const page = exact
      ? await reader.get(query.scope, query.resourceId).then((item) => ({ items: item ? [item] : [], next: null }))
      : await reader.find({ ...query, limit });
    this.context.check();
    if (!isLibraryPage(page) || page.items.length > limit) throw new Unusable('unavailable');

    if (exact && page.items.length && page.items[0]?.id !== query.resourceId) throw new Unusable('unavailable');

    // Only the authorized page can select binding rows. No per-card definition reads or device probes.
    const items = page.items.map((item) => {
      if (item.targets.length > 1)
        return { item, preview: { status: 'targets' as const, linked: this.context.store.directLinks(owner, item) } };
      const target = item.targets[0];
      if (!target || target.kind === 'link' || target.kind === 'roblox') return { item };
      return { item, preview: this.context.store.preview(owner, item.id, target) };
    });
    return { items, next: page.next };
  }

  async list(ref: LibraryRef, cursor?: string): Promise<BindingPage<BindingView>> {
    const destination = await this.context.read(ref);
    const root = await this.context.root(destination);
    const version = this.context.store.version(destination.owner);
    const key = JSON.stringify([destination.owner, destination.ref, root?.ref, version]);
    const prior = cursor === undefined ? undefined : this.lists.get(cursor);
    if (prior && prior.key !== key) throw new Unusable('changed');
    const rows = this.rows(destination, root, prior?.after);
    const items = await Promise.all(rows.slice(0, pageSize).map((row) => this.context.view(destination, row, root)));
    if (destination.ref.scope !== 'local') await this.context.read(destination.ref);
    this.context.check(destination.owner, version);
    const next = rows.length > pageSize ? this.lists.put({ key, after: items.at(-1)!.id }).id : null;
    return { items, next };
  }

  async resolve(selection: BindingSelection): Promise<LibraryResolution> {
    try {
      const { bindingId, branch, commit } = selection;
      if (
        (bindingId !== undefined && !isLibraryId(bindingId)) ||
        (branch !== undefined && !validBranch(branch)) ||
        (commit !== undefined && !validCommit(commit))
      ) {
        return { status: 'incompatible' };
      }
      const destination = await this.context.read(selection.ref);
      const { owner, target } = destination;
      const { store } = this.context;
      const constrained = branch !== undefined || commit !== undefined;
      if (target.kind === 'link' || target.kind === 'roblox') {
        if (!target.url || bindingId || constrained) return { status: 'incompatible' };
        return { status: 'ready', location: { kind: 'url', url: target.url } };
      }
      const root = await this.context.root(destination);
      const version = store.version(owner);
      const matches = (item: BindingView) =>
        (!branch || item.branch === branch) && (!commit || item.commit === commit.toLowerCase());
      const view = async (row: Binding) => {
        const item = await this.context.view(destination, row, root);
        if (item.status === 'ready' && !('path' in item.location)) await this.context.read(destination.ref);
        this.context.check(owner, version);
        return item;
      };
      if (bindingId) {
        const row = store.byId(owner, bindingId);
        if (!row || (!belongs(row, destination) && !(root && belongs(row, root)))) return { status: 'changed' };
        const selected = await view(row);
        if (selected.status === 'ready' && !matches(selected)) return { status: 'changed' };
        return answer(selected);
      }
      const preferred = store.preferred(destination) ?? (root && store.preferred(root));
      if (preferred) {
        const chosen = await view(preferred);
        if (!constrained || matches(chosen)) return answer(chosen);
      }
      const rows = this.rows(destination, root);
      if (!rows.length) return { status: 'unbound' };
      if (!constrained) {
        if (rows.length === 1) return answer(await view(rows[0]!));
        // A partially checked-out repository can supply no copy of this particular
        // component. Respect a direct link when every inherited choice is absent
        // or resolves to the same verified location. Never guess past an explicit
        // selection, a replaced object, an inaccessible root or an unseen page.
        if (root && rows.length <= pageSize) {
          const direct = rows.filter((row) => belongs(row, destination));
          if (direct.length === 1) {
            const part = await view(direct[0]!);
            if (part.status === 'ready') {
              const inherited = await Promise.all(rows.filter((row) => belongs(row, root)).map(view));
              this.context.check(owner, version);
              if (
                inherited.every(
                  (item) =>
                    item.status === 'missing' ||
                    (item.status === 'ready' && locationKey(item.location) === locationKey(part.location)),
                )
              ) {
                return answer(part);
              }
            }
          }
        }
        return { status: 'ambiguous' };
      }
      const page = await Promise.all(rows.slice(0, pageSize).map(view));
      this.context.check(owner, version);
      const choices = page.filter((item) => item.status === 'ready' && matches(item));
      if (choices.length > 1) return { status: 'ambiguous' };
      const uncertain = page.some(
        (item) =>
          item.status === 'unavailable' ||
          (item.status === 'ready' && page.length > 1 && !item.commit && (commit !== undefined || !item.branch)),
      );
      if (rows.length > pageSize || uncertain) return { status: 'incomplete' };
      if (choices.length) return answer(choices[0]!);
      return page.length === 1 && page[0]!.status !== 'ready' ? answer(page[0]!) : { status: 'changed' };
    } catch (error) {
      if (error instanceof NeedsTarget || error instanceof Unusable) return { status: error.status };
      return { status: 'unavailable' };
    }
  }

  private async direct(
    owner: string,
    scope: LibraryScope,
    location: BindingLocation,
    identity: string,
    state: ReverseCursor,
  ) {
    const rows = this.context.store.reverse(owner, location, state.after!);
    const items = await Promise.all(
      rows.slice(0, pageSize).map(async (row) => {
        if (row.identity !== identity) return;
        try {
          const destination = await this.context.read({ scope, resourceId: row.resource, targetId: row.target });
          if (row.signature === signature(destination.target)) return destination.ref;
        } catch (error) {
          if (!(error instanceof Unusable && error.status === 'changed')) throw error;
        }
      }),
    );
    if (rows.length > pageSize) state.after = rows[pageSize - 1]!.id;
    else delete state.after;
    return items.filter((ref) => ref !== undefined);
  }

  // A project may never have been opened here. Seek by repository ID and compare the
  // component suffix locally. The device never sends a folder name to the resource service.
  private async components(
    owner: string,
    scope: LibraryScope,
    location: FileLocation,
    identity: string,
    state: ReverseCursor,
  ) {
    const { store } = this.context;
    const position = state.repository;
    if (!position) throw new Unusable('changed');
    const { path, resourceId: repositoryId } = position;
    const page = await this.context.options.reader.find({
      scope,
      repositoryId,
      limit: 16,
      ...(state.source && { cursor: state.source }),
    });
    this.context.check();
    if (!isLibraryPage(page) || page.items.length > 16) throw new Unusable('unavailable');
    const version = JSON.stringify(page.items.map(({ id, revision }) => [id, revision]));
    if (state.page && version !== state.page) throw new Unusable('changed');
    const pending: Destination[] = [];
    for (const resource of page.items) {
      for (const target of resource.targets) {
        if (target.kind !== location.kind || target.repositoryId !== repositoryId || !target.relativePath) continue;
        if (pathKey(join(path, target.relativePath)) !== pathKey(location.path)) continue;
        const ref = { scope, resourceId: resource.id, targetId: target.id, revision: resource.revision };
        pending.push({ owner, resource, target, ref });
      }
    }
    const items: LibraryRef[] = [];
    let root: Destination | undefined;
    for (const destination of pending.slice(state.offset, state.offset + pageSize)) {
      const { ref, target } = destination;
      const direct = store.at(owner, ref.resourceId, ref.targetId, location);
      if (direct?.identity === identity && direct.signature === signature(target)) continue;
      root ??= await this.context.root(destination);
      if (!root) throw new Unusable('changed');
      const row = store.at(owner, root.ref.resourceId, root.ref.targetId, { kind: 'folder', path });
      if (!row) continue;
      const item = await this.context.view(destination, row, root);
      if (item.status === 'ready') items.push(ref);
      if (item.status === 'unavailable') state.incomplete = true;
    }
    state.offset += pageSize;
    if (state.offset < pending.length) state.page = version;
    else {
      state.offset = 0;
      delete state.page;
      if (page.next) state.source = page.next;
      else {
        delete state.source;
        const next = store.nextRepository(owner, location.path, position);
        if (next) state.repository = next;
        else delete state.repository;
      }
    }
    return items;
  }

  async identify(scope: LibraryScope, input: BindingLocation, cursor?: string): Promise<BindingPage<LibraryRef>> {
    const owner = this.context.owner(scope);
    const { store } = this.context;
    const location = locationOf(input, this.context.options.dataDir);
    const version = store.version(owner);
    const { identity } = await this.context.observe(owner, scope, location);
    const key = JSON.stringify([owner, version, locationKey(location), identity]);
    const state: ReverseCursor =
      cursor === undefined ? { key, after: '', offset: 0, incomplete: false } : { ...this.reverse.get(cursor) };
    if (key !== state.key) throw new Unusable('changed');
    let items: LibraryRef[] = [];
    if (state.after !== undefined) {
      items = await this.direct(owner, scope, location, identity, state);
      if (state.after === undefined && 'path' in location) {
        const first = store.nextRepository(owner, location.path);
        if (first) state.repository = first;
      }
    }
    // A user who linked only the root should see matching components immediately.
    // Never consume more than one direct page and one component page per call.
    if (!items.length && state.repository) {
      if (!('path' in location)) throw new Unusable('changed');
      items = await this.components(owner, scope, location, identity, state);
    }
    const more = state.after !== undefined || !!state.repository;
    this.context.check(owner, version);
    if ((await this.context.observe(owner, scope, location)).identity !== identity) throw new Unusable('changed');
    if (scope !== 'local') await this.context.options.reader.find({ scope, limit: 1 });
    this.context.check(owner, version);
    return { items, next: more ? this.reverse.put(state).id : null, ...(state.incomplete && { incomplete: true }) };
  }
}
