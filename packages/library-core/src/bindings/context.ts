import {
  isLibraryRef,
  isLibraryResource,
  isLibraryScope,
  type BindingCandidate,
  type BindingLocation,
  type BindingView,
  type LibraryReader,
  type LibraryRef,
  type LibraryScope,
} from '@rezics/library-contract';
import {
  checkout,
  inspect,
  locationKey,
  locationOf,
  locationStatus,
  projection,
  Unusable,
  type Observation,
} from './locations.ts';
import { BindingStore, signature, type Binding, type Destination } from './store.ts';

export type BindingOptions = {
  dataDir: string;
  accountId: string | null;
  reader: LibraryReader;
  checkInstance(location: BindingLocation): Promise<string | false>;
};

export function candidate(location: BindingLocation, observation: Observation, moved = false): BindingCandidate {
  const labels = {
    git: 'Git checkout',
    worktree: 'Git worktree',
    folder: 'Local folder',
    file: 'Local file',
    instance: 'Installed selection',
  };
  return {
    location,
    evidence: moved ? 'Previously bound object' : labels[observation.source],
    ...(observation.branch && { branch: observation.branch }),
    ...(observation.commit && { commit: observation.commit }),
  };
}

export function belongs(row: Binding, destination: Destination) {
  return row.resource === destination.ref.resourceId && row.target === destination.ref.targetId;
}

export class NeedsTarget extends Error {
  constructor(readonly status: 'ambiguous' | 'unbound') {
    super('Select a Library target.');
  }
}

export class Context {
  readonly store: BindingStore;
  private active = true;
  constructor(readonly options: BindingOptions) {
    this.store = new BindingStore(options.dataDir);
  }

  close() {
    if (this.active) this.store.close();
    this.active = false;
  }

  check(owner?: string, version?: number) {
    if (!this.active) throw new Unusable('unavailable');
    if (owner && this.store.version(owner) !== version) throw new Unusable('changed');
  }

  owner(scope: LibraryScope) {
    this.check();
    if (!isLibraryScope(scope) || (scope !== 'local' && !this.options.accountId)) throw new Unusable('unavailable');
    return JSON.stringify([scope, scope === 'local' ? null : this.options.accountId]);
  }

  async read(ref: LibraryRef, repository = false): Promise<Destination> {
    if (!isLibraryRef(ref)) throw new Unusable('incompatible');
    const { scope, resourceId, targetId, revision } = ref;
    const owner = this.owner(scope);
    const resource = await this.options.reader.get(scope, resourceId);
    this.check();
    if (!resource) throw new Unusable('changed');
    if (!isLibraryResource(resource) || resource.id !== resourceId) throw new Unusable('unavailable');
    if (revision !== undefined && revision !== resource.revision) throw new Unusable('changed');
    if (!repository && !targetId && resource.targets.length !== 1) {
      throw new NeedsTarget(resource.targets.length ? 'ambiguous' : 'unbound');
    }
    const target = repository
      ? resource.targets.find((t) => t.kind === 'repository')
      : targetId
        ? resource.targets.find((t) => t.id === targetId)
        : resource.targets[0];
    if (!target) throw new Unusable('changed');
    return { owner, resource, target, ref: { scope, resourceId, targetId: target.id, revision: resource.revision } };
  }

  async root(destination: Destination) {
    const { repositoryId } = destination.target;
    if (!repositoryId) return undefined;
    return this.read({ scope: destination.ref.scope, resourceId: repositoryId }, true);
  }

  async observe(
    owner: string,
    scope: LibraryScope,
    location: BindingLocation,
    repositoryId?: string,
  ): Promise<Observation> {
    this.check();
    if (!('path' in location)) {
      const identity = await this.options.checkInstance({ ...location });
      this.check();
      if (identity === false) throw new Unusable('missing');
      if (!identity || typeof identity !== 'string') throw new Unusable('unavailable');
      return { identity: JSON.stringify([locationKey(location), identity]), source: 'instance' };
    }
    const observed = inspect(location);
    if (observed.linked && repositoryId) {
      const { root, admin } = observed.linked;
      if (this.store.repositoryAt(owner, root, repositoryId)) {
        const repository = await this.read({ scope, resourceId: repositoryId }, true);
        const main = this.store.at(owner, repositoryId, repository.target.id, { kind: 'folder', path: root });
        if (main && main.location.kind === 'folder' && main.signature === signature(repository.target)) {
          try {
            const current = inspect(main.location);
            if (current.source === 'git' && current.identity === main.identity) {
              Object.assign(observed, checkout(main.location.path, admin));
            }
          } catch {
            // A disconnected main checkout cannot supply branch or commit evidence.
          }
        }
        if (inspect(location).identity !== observed.identity) throw new Unusable('replaced');
      }
    }
    return observed;
  }

  async view(destination: Destination, row: Binding, root?: Destination): Promise<BindingView> {
    const source = root && belongs(row, root) ? root : destination;
    if (!belongs(row, source)) throw new Unusable('changed');
    const result: BindingView = {
      id: row.id,
      revision: row.revision,
      preferred: row.preferred,
      location: row.location,
      ref: source.ref,
      status: 'ready',
    };
    try {
      const location = locationOf(row.location, this.options.dataDir);
      if (source !== destination) result.location = projection(location, destination.target, this.options.dataDir);
      if (row.signature !== signature(source.target)) throw new Unusable('changed');
      const repositoryId = source.target.kind === 'repository' ? source.ref.resourceId : source.target.repositoryId;
      const observed = await this.observe(source.owner, source.ref.scope, location, repositoryId);
      this.check();
      if (observed.identity !== row.identity) throw new Unusable('replaced');
      if (source !== destination) {
        if (location.kind !== 'folder' || !('path' in result.location)) throw new Unusable('incompatible');
        const child = inspect(result.location, location.path);
        if (
          inspect(location).identity !== row.identity ||
          !this.store.verifyChild(row, destination.target.relativePath!, child.identity)
        ) {
          throw new Unusable('replaced');
        }
      }
      if (observed.branch) result.branch = observed.branch;
      if (observed.commit) result.commit = observed.commit;
    } catch (error) {
      result.status = locationStatus(error);
    }
    return result;
  }
}
