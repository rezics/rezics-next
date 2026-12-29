import {
  isLibraryId,
  isLibraryPage,
  type BindingLocation,
  type BindingPage,
  type BindingSelection,
  type BindingView,
  type LibraryRef,
  type LibraryResolution,
  type LibraryScope,
} from '@rezics/library-contract';
import { dirname, join } from 'node:path';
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
import { pageSize, signature, type Binding, type Destination } from './store.ts';

type ReverseCursor = {
  key: string;
  after?: string;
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
      if (!constrained) return rows.length > 1 ? { status: 'ambiguous' } : answer(await view(rows[0]!));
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

  // A project may never have been opened on this device. Walk authorized resource pages
  // only if there is a bound ancestor. No full local catalogue or lookup per repository.
  private async components(
    owner: string,
    scope: LibraryScope,
    location: FileLocation,
    identity: string,
    state: ReverseCursor,
  ) {
    const { store } = this.context;
    const page = await this.context.options.reader.find({
      scope,
      limit: 16,
      ...(state.source && { cursor: state.source }),
    });
    this.context.check();
    if (!isLibraryPage(page) || page.items.length > 16) throw new Unusable('unavailable');
    const version = JSON.stringify(page.items.map(({ id, revision }) => [id, revision]));
    if (state.page && version !== state.page) throw new Unusable('changed');
    const pending: { destination: Destination; path: string }[] = [];
    for (const resource of page.items) {
      for (const target of resource.targets) {
        if (target.kind !== location.kind || !target.repositoryId || !target.relativePath) continue;
        let path = location.path;
        for (const _ of target.relativePath.split('/')) path = dirname(path);
        if (
          pathKey(join(path, target.relativePath)) !== pathKey(location.path) ||
          !store.repositoryAt(owner, path, target.repositoryId)
        )
          continue;
        const ref = { scope, resourceId: resource.id, targetId: target.id, revision: resource.revision };
        pending.push({ destination: { owner, resource, target, ref }, path });
      }
    }
    const items: LibraryRef[] = [];
    const roots = new Map<string, Destination>();
    for (const { destination, path } of pending.slice(state.offset, state.offset + pageSize)) {
      const { ref, target } = destination;
      const direct = store.at(owner, ref.resourceId, ref.targetId, location);
      if (direct?.identity === identity && direct.signature === signature(target)) continue;
      const root = roots.get(target.repositoryId!) ?? (await this.context.root(destination));
      if (!root) throw new Unusable('changed');
      roots.set(target.repositoryId!, root);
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
      else delete state.source;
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
    let items: LibraryRef[];
    let more: boolean;
    if (state.after !== undefined) {
      items = await this.direct(owner, scope, location, identity, state);
      more = state.after !== undefined || ('path' in location && store.hasAncestor(owner, location.path));
    } else {
      if (!('path' in location)) throw new Unusable('changed');
      items = await this.components(owner, scope, location, identity, state);
      more = !!state.source || !!state.page;
    }
    this.context.check(owner, version);
    if ((await this.context.observe(owner, scope, location)).identity !== identity) throw new Unusable('changed');
    if (scope !== 'local') await this.context.options.reader.find({ scope, limit: 1 });
    this.context.check(owner, version);
    return { items, next: more ? this.reverse.put(state).id : null, ...(state.incomplete && { incomplete: true }) };
  }
}
