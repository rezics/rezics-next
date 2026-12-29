import type { BindingService, LibraryDesktopApi } from '@rezics/library-contract';
import { Context, NeedsTarget, type BindingOptions } from './context.ts';
import { Discovery } from './discovery.ts';
import { locationStatus, Unusable } from './locations.ts';
import { Lookup } from './lookup.ts';
import { Reviews } from './review.ts';

export type { BindingOptions } from './context.ts';

// Filesystem exceptions may contain private paths. Keep details on the host.
async function run<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof NeedsTarget) throw error;
    throw new Unusable(locationStatus(error));
  }
}

export function createBindings(options: BindingOptions): BindingService & Pick<LibraryDesktopApi, 'shelf'> {
  const context = new Context({ ...options });
  const lookup = new Lookup(context);
  const discovery = new Discovery(context);
  const reviews = new Reviews(context);
  return {
    shelf: (query) => lookup.shelf(query),
    list: (ref, cursor) => run(() => lookup.list(ref, cursor)),
    identify: (scope, location, cursor) => run(() => lookup.identify(scope, location, cursor)),
    discover: (ref, root, cursor) => run(() => discovery.discover(ref, root, cursor)),
    match: (ref, location) => run(() => discovery.match(ref, location)),
    plan: (edits) => run(() => reviews.plan(edits)),
    apply: (id, beforeCommit) => run(() => reviews.apply(id, beforeCommit)),
    resolve: (selection) => lookup.resolve(selection),
    close() {
      reviews.close();
      discovery.close();
      lookup.close();
      context.close();
    },
  };
}
