import { randomUUID } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative } from 'node:path';
import {
  isLibraryId,
  isLibraryRef,
  isLibraryScope,
  libraryLink,
  parseLibraryLink,
  type BindingAssociation,
  type BindingEdit,
  type BindingLocation,
  type BindingView,
  type LibraryRef,
  type LibraryScope,
} from '@rezics/library-contract';
import { record } from './rpc-values';
import { continuation, edits, location as isLocation, selection as isSelection } from './resource-requests';

export class LibraryRefusal extends Error {
  constructor(
    readonly state: string,
    readonly next: string,
  ) {
    super(next);
  }
}

export const invalid = new LibraryRefusal('invalid-input', 'Check the command schema and the offered scope.');
export const expired = new LibraryRefusal('offer-required', 'Request a fresh desktop offer.');
const lost = new LibraryRefusal('stale-handle', 'Repeat the original selection. Do not substitute another location.');

type PrivateItem =
  | { type: 'location'; location: BindingLocation; picked: boolean; identity?: string; target?: LibraryRef }
  | { type: 'binding'; id: string; revision: number; source: LibraryRef; target: LibraryRef; location: BindingLocation }
  | { type: 'cursor'; cursor: string; key: string };

export type Offer = {
  id: string;
  epoch: string;
  scope: LibraryScope;
  resourceId?: string;
  expiresAt: number;
  items: Map<string, PrivateItem>;
};

function sameTarget(a: LibraryRef, b: LibraryRef) {
  return a.scope === b.scope && a.resourceId === b.resourceId && a.targetId === b.targetId;
}

function sameLocation(a: BindingLocation, b: BindingLocation) {
  if (a.kind !== b.kind) return false;
  if ('path' in a && 'path' in b) return relative(a.path, b.path) === '';
  if (!('instanceId' in a) || !('instanceId' in b) || a.instanceId !== b.instanceId) return false;
  return a.kind !== 'world' || (b.kind === 'world' && a.world === b.world);
}

// A picker grant must not silently follow a replacement before the binding engine sees the selection.
async function identity(location: BindingLocation) {
  if (!('path' in location)) return;
  const info = await lstat(location.path, { bigint: true });
  if (location.kind === 'file' ? !info.isFile() : !info.isDirectory()) throw lost;
  return JSON.stringify([await realpath(location.path), String(info.dev), String(info.ino), String(info.birthtimeNs)]);
}

export class LibraryAccess {
  constructor(readonly offer?: Offer) {}

  scope(value: unknown, resourceId?: string) {
    if (!isLibraryScope(value)) throw invalid;
    if (this.offer && (this.offer.scope !== value || (this.offer.resourceId && this.offer.resourceId !== resourceId)))
      throw invalid;
    return value;
  }

  ref(value: unknown) {
    const ref = typeof value === 'string' ? parseLibraryLink(value) : value;
    if (!isLibraryRef(ref)) throw invalid;
    this.scope(ref.scope, ref.resourceId);
    return ref;
  }

  private keep(item: PrivateItem) {
    const { items } = this.offer!;
    if (items.size >= 256) items.delete(items.keys().next().value!);
    const handle = randomUUID();
    items.set(handle, item);
    return handle;
  }

  private lookup<T extends PrivateItem['type']>(value: unknown, type: T) {
    const { items } = this.offer!;
    if (!isLibraryId(value)) throw invalid;
    const handle = value;
    const result = items.get(handle);
    if (!result || result.type !== type) throw lost;
    // Keep the selected root usable through scans with more candidates than the handle cache.
    items.delete(handle);
    items.set(handle, result);
    return result as Extract<PrivateItem, { type: T }>;
  }

  page(operation: string, { cursor, ...params }: Record<string, unknown>) {
    const key = JSON.stringify([
      operation,
      Object.keys(params)
        .sort()
        .map((key) => [key, key === 'ref' ? libraryLink(this.ref(params.ref)) : params[key]]),
    ]);
    const unwrap = () => {
      if (!continuation(cursor)) throw invalid;
      if (!this.offer || cursor === undefined) return cursor;
      const item = this.lookup(cursor, 'cursor');
      if (item.key !== key) throw lost;
      return item.cursor;
    };
    return {
      cursor: unwrap(),
      next: (next: string | null) => (this.offer && next ? this.keep({ type: 'cursor', key, cursor: next }) : next),
    };
  }

  async offerLocation(location: BindingLocation, picked = false, target?: LibraryRef) {
    const key = await identity(location);
    return this.keep({ type: 'location', location, picked, ...(key && { identity: key }), ...(target && { target }) });
  }

  async location(value: unknown, target?: LibraryRef, root = false) {
    if (!this.offer) {
      if (!isLocation(value) || ('path' in value && !isAbsolute(value.path))) throw invalid;
      return value;
    }
    const item = this.lookup(value, 'location');
    if (root && !item.picked) throw lost;
    if (item.target && (!target || !sameTarget(item.target, target) || item.target.revision !== target.revision))
      throw lost;
    const current = await identity(item.location).catch(() => {
      throw lost;
    });
    if (item.identity !== current) throw lost;
    return item.location;
  }

  association(result: BindingAssociation, target: LibraryRef) {
    if (!this.offer || !('id' in result)) return result;
    const { state, id, revision, location } = result;
    const source = state === 'inherited' ? result.ref : target;
    const handle = this.keep({ type: 'binding', id, source, revision, target, location });
    return { state, id: handle, revision };
  }

  binding(view: BindingView, target: LibraryRef, selected?: BindingLocation) {
    const match = selected ? { matchesLocation: view.status === 'ready' && sameLocation(view.location, selected) } : {};
    if (!this.offer) return { ...view, ...match };
    const { id, revision, ref: source, preferred, status, location } = view;
    const handle = this.keep({ type: 'binding', id, source, revision, target, location });
    const derived = this.offer.resourceId && this.offer.resourceId !== source.resourceId;
    return {
      id: handle,
      revision,
      ...(derived ? { derived: true } : { ref: source }),
      preferred,
      status,
      kind: location.kind,
      ...match,
    };
  }

  previous(value: unknown) {
    if (!this.offer) return;
    const { id } = record(value);
    if (id !== undefined) return this.lookup(id, 'binding').location;
  }

  selection(args: Record<string, unknown>) {
    const ref = this.ref(args.ref);
    const handle = this.offer && args.bindingId !== undefined ? this.lookup(args.bindingId, 'binding') : undefined;
    if (handle && !sameTarget(handle.target, ref)) throw lost;
    const selection = { ...args, ref, ...(handle && { bindingId: handle.id }) };
    if (!isSelection(selection)) throw invalid;
    return { selection, expected: handle?.revision };
  }

  async edit(value: unknown): Promise<BindingEdit> {
    const row = record(value);
    const ref = this.ref(row.ref);
    const handle = this.offer && row.action !== 'bind' ? this.lookup(row.id, 'binding') : undefined;
    if (handle && (!sameTarget(handle.source, ref) || row.revision !== handle.revision)) throw lost;
    const normalized: unknown = [
      {
        ...row,
        ref,
        ...(handle && { id: handle.id }),
        ...('location' in row && { location: await this.location(row.location, ref) }),
      },
    ];
    if (!edits(normalized)) throw invalid;
    return normalized[0]!;
  }
}
