import type {
  BindingAssociation,
  BindingCandidate,
  BindingLocation,
  BindingMatch,
  BindingPage,
  LibraryRef,
} from '@rezics/library-contract';
import { opendirSync, type Dir } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { candidate, Context } from './context.ts';
import { Handles } from './handles.ts';
import {
  directoryVersion,
  inspect,
  localPath,
  locationOf,
  pathKey,
  safeSegment,
  Unusable,
  type FileLocation,
} from './locations.ts';
import { pageSize, type Destination } from './store.ts';

type Frame = { path: string; version: string; directory: Dir };
const depthPerPage = 16;
const entries = 48;

function nameKey(name: string) {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '');
}

class Scan {
  private readonly stack: Frame[] = [];
  private incomplete = false;
  private initial = true;

  constructor(
    readonly key: string,
    private readonly root: string,
  ) {
    this.open(root);
  }

  private open(path: string) {
    const version = directoryVersion(path, path === this.root ? undefined : this.root);
    const directory = opendirSync(path, { bufferSize: 1 });
    this.stack.push({ path, version, directory });
  }

  private pop() {
    try {
      this.stack.pop()!.directory.closeSync();
    } catch {
      this.incomplete = true;
    }
  }

  close() {
    while (this.stack.length) this.pop();
  }

  private current(frame: Frame) {
    if (directoryVersion(frame.path, frame.path === this.root ? undefined : dirname(frame.path)) !== frame.version) {
      throw new Unusable('changed');
    }
  }

  // Keep open directory positions instead of reading a wide directory or restarting at its prefix.
  step(context: Context, destination: Destination) {
    for (const frame of this.stack) this.current(frame);
    const items: BindingCandidate[] = [];
    const { resource, target } = destination;
    const kind = target.kind === 'file' ? 'file' : 'folder';
    const names = [resource.name, target.name, basename(target.relativePath ?? '')].map(nameKey).filter(Boolean);
    const component = target.relativePath && pathKey(target.relativePath);
    const consider = (location: FileLocation) => {
      const observed = inspect(location, this.root);
      const { state } = context.store.association(destination, location, observed.identity);
      const recognized = state !== 'new' && state !== 'replaced';
      const name = nameKey(basename(location.path));
      const suffix = component && pathKey(relative(this.root, location.path).split(sep).join('/'));
      let match: BindingMatch;
      if (recognized) match = 'recognized';
      else if (state === 'replaced') match = 'address';
      else if (location.path === this.root) match = 'picked';
      else if (component && (suffix === component || suffix?.endsWith('/' + component))) match = 'component';
      else if (names.some((part) => name === part || (part.length >= 3 && name.includes(part)))) match = 'name';
      else if (target.kind === 'repository' && (observed.source === 'git' || observed.source === 'worktree'))
        match = 'checkout';
      else return;
      items.push({
        ...candidate(location, observed, recognized),
        match,
        ...(state !== 'new' && { association: state }),
      });
    };
    if (this.initial) {
      this.initial = false;
      if (kind === 'folder') consider({ kind, path: this.root });
    }
    const depthLimit = this.stack.length + depthPerPage;
    for (
      let examined = 0;
      examined < entries && items.length < pageSize && this.stack.length < depthLimit && this.stack.length;
      examined++
    ) {
      const frame = this.stack.at(-1)!;
      let entry;
      try {
        entry = frame.directory.readSync();
      } catch {
        this.incomplete = true;
        this.pop();
        continue;
      }
      if (!entry) {
        this.current(frame);
        this.pop();
        continue;
      }
      if (entry.name.startsWith('.') || !safeSegment(entry.name) || entry.isSymbolicLink()) continue;
      try {
        const path = localPath(join(frame.path, entry.name), context.options.dataDir);
        if (entry.isDirectory()) {
          this.open(path);
          if (kind === 'folder') consider({ kind, path });
        } else if (kind === 'file' && entry.isFile()) {
          consider({ kind, path });
        }
      } catch {
        this.incomplete = true;
      }
    }
    for (const frame of this.stack) this.current(frame);
    return { items, more: this.stack.length > 0, incomplete: this.incomplete };
  }
}

export class Discovery {
  private readonly scans = new Handles<Scan>(4, (scan) => scan.close());

  constructor(private readonly context: Context) {}

  close() {
    this.scans.clear();
  }

  async match(ref: LibraryRef, input: BindingLocation): Promise<BindingAssociation> {
    const { context } = this;
    const location = locationOf(input, context.options.dataDir);
    const destination = await context.read(ref);
    const { target, owner } = destination;
    if (location.kind !== (target.kind === 'repository' ? 'folder' : target.kind)) throw new Unusable('incompatible');
    const version = context.store.version(owner);
    const repositoryId = target.kind === 'repository' ? destination.ref.resourceId : target.repositoryId;
    const observed = await context.observe(owner, destination.ref.scope, location, repositoryId);
    let result = context.store.association(destination, location, observed.identity);
    if (result.state === 'new' && 'path' in location && target.repositoryId && target.relativePath) {
      // A component may already be usable via a checkout. Prove the exact projection before selecting it.
      const suffix = sep + target.relativePath.split('/').join(sep);
      const path = location.path.slice(0, -suffix.length);
      if (
        pathKey(location.path).endsWith(pathKey(suffix)) &&
        context.store.repositoryAt(owner, path, target.repositoryId)
      ) {
        const root = await context.root(destination);
        const row = root && context.store.at(owner, root.ref.resourceId, root.ref.targetId, { kind: 'folder', path });
        if (row && root) {
          const view = await context.view(destination, row, root);
          if (view.status === 'ready')
            result = {
              state: 'inherited',
              id: view.id,
              revision: view.revision,
              ref: view.ref,
              location: view.location,
            };
        }
      }
    }
    if (destination.ref.scope !== 'local') await context.read(destination.ref);
    context.check(owner, version);
    return result;
  }

  async discover(ref: LibraryRef, input: string, cursor?: string): Promise<BindingPage<BindingCandidate>> {
    const destination = await this.context.read(ref);
    if (!['file', 'folder', 'repository'].includes(destination.target.kind)) throw new Unusable('incompatible');
    const root = localPath(input, this.context.options.dataDir);
    const version = this.context.store.version(destination.owner);
    const key = JSON.stringify([destination.owner, destination.ref, version, root]);
    const scan = cursor === undefined ? new Scan(key, root) : this.scans.take(cursor);
    try {
      if (scan.key !== key) throw new Unusable('changed');
      const { items, more, incomplete } = scan.step(this.context, destination);
      this.context.check(destination.owner, version);
      return { items, next: more ? this.scans.put(scan).id : null, ...(incomplete && { incomplete: true }) };
    } catch (error) {
      scan.close();
      throw error;
    }
  }
}
