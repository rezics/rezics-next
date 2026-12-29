import {
  isLibraryUrl,
  type BindingLocation,
  type BindingSelection,
  type BindingService,
  type LibraryDesktopApi,
  type LibraryOpen,
  type LibraryReader,
  type LibraryRef,
  type LibraryResolution,
  type LibraryScope,
  type LibrarySourcePage,
} from '@rezics/library-contract';
import { createBindings, createLocalLibrary } from '@rezics/library-core';
import { randomUUID } from 'node:crypto';
import { installedIdentity, resourceChoices, type InstalledResources } from './resource-choices';

type Account = { accountId: string; signal: AbortSignal };
type ResourceCloud = LibraryReader & Pick<LibraryDesktopApi, 'teams'>;
export type OpenDestination = Extract<BindingLocation, { path: string }> | { kind: 'url'; url: string };
export type OpenReview = { ref: LibraryRef; name: string; target: string; destination: OpenDestination };

export type ResourcePorts = {
  currentAccount(): Account | undefined;
  cloud(accountId: string, signal: AbortSignal): ResourceCloud;
  review(request: OpenReview): Promise<boolean>;
  dispatch(destination: OpenDestination): Promise<void>;
};

type Ready = Extract<LibraryResolution, { status: 'ready' }>;
type ResourceSession = {
  accountId: string | null;
  epoch: string;
  reader: LibraryReader;
  shelf: LibraryDesktopApi['shelf'];
  teams: LibraryDesktopApi['teams'];
  page(ref: LibraryRef, source: LibrarySourcePage, assertCurrent?: () => void): Promise<LibraryOpen>;
  bindings: BindingService;
  choices: ReturnType<typeof resourceChoices>;
  open(selection: BindingSelection, assertCurrent?: () => void): Promise<LibraryOpen>;
};

function sameDestination(previous: Ready, current: Ready) {
  const a = previous.location;
  const b = current.location;
  if (a.kind === 'url') return b.kind === 'url' && a.url === b.url;
  return (
    'path' in a &&
    'path' in b &&
    a.kind === b.kind &&
    a.path === b.path &&
    previous.binding !== undefined &&
    current.binding !== undefined &&
    previous.binding.id === current.binding.id &&
    previous.binding.revision === current.binding.revision &&
    previous.binding.commit === current.binding.commit &&
    previous.binding.branch === current.binding.branch
  );
}

async function reviewAndOpen(
  ports: ResourcePorts,
  request: OpenReview,
  check: () => void,
  unchanged: () => Promise<boolean>,
): Promise<LibraryOpen> {
  check();
  const deadline = Date.now() + 120_000;
  if (!(await ports.review(request))) return { status: 'cancelled' };
  check();
  const valid = await unchanged();
  check();
  if (!valid || Date.now() >= deadline) return { status: 'changed' };
  await ports.dispatch(request.destination);
  return { status: 'opened' };
}

/** An explicit source action works even if the checkout or installation is missing. */
function sourcePage(
  ports: ResourcePorts | undefined,
  reader: LibraryReader,
  core: InstalledResources,
  check: () => void,
): ResourceSession['page'] {
  return async (ref, source, assertCurrent) => {
    if (!ports) return { status: 'unavailable' };
    const { scope, resourceId, revision, targetId } = ref;
    async function read() {
      const resource = await reader.get(scope, resourceId);
      if (!resource || (revision && resource.revision !== revision)) return null;
      const target = targetId
        ? resource.targets.find((item) => item.id === targetId)
        : resource.targets.find((item) => item.kind === 'repository');
      if (targetId && !target) return null;
      const url =
        source === 'catalogue' && resource.subjectId
          ? core.catalogueSubjectUrl(resource.subjectId)
          : source === 'repository' && target?.kind === 'repository'
            ? target.url
            : undefined;
      if (!isLibraryUrl(url)) return null;
      return {
        ref: { ...ref, revision: resource.revision },
        name: resource.name,
        target: source === 'catalogue' ? 'Catalogue' : target!.name,
        destination: { kind: 'url' as const, url },
      };
    }
    try {
      const request = await read();
      if (!request) return { status: 'changed' };
      return await reviewAndOpen(
        ports,
        request,
        () => {
          check();
          assertCurrent?.();
        },
        async () => {
          const next = await read();
          return next?.ref.revision === request.ref.revision && next?.destination.url === request.destination.url;
        },
      );
    } catch {
      return { status: 'unavailable' };
    }
  };
}

/** Launcher inspection never executes a tool, file or game. Only the desktop may dispatch an external action. */
function desktopOpen(
  ports: ResourcePorts | undefined,
  reader: LibraryReader,
  bindings: BindingService,
  check: () => void,
) {
  return async (selection: BindingSelection, assertCurrent?: () => void): Promise<LibraryOpen> => {
    if (!ports) return { status: 'unavailable' };
    try {
      const { scope, resourceId, revision, targetId } = selection.ref;
      const resource = await reader.get(scope, resourceId);
      if (!resource || (revision !== undefined && revision !== resource.revision)) return { status: 'changed' };
      const target = targetId
        ? resource.targets.find((item) => item.id === targetId)
        : resource.targets.length === 1
          ? resource.targets[0]
          : undefined;
      if (!target) return { status: 'changed' };
      const ref = { scope, resourceId, revision: resource.revision, targetId: target.id };
      const pinned = { ...selection, ref };
      const ready = await bindings.resolve(pinned);
      check();
      assertCurrent?.();
      if (ready.status !== 'ready') return { status: ready.status === 'unavailable' ? 'unavailable' : 'changed' };
      const destination = ready.location;
      if ('instanceId' in destination) return { status: 'inspect', location: destination };
      if (
        destination.kind === 'url' &&
        (!['roblox', 'link'].includes(target.kind) ||
          destination.url !== target.url ||
          !isLibraryUrl(destination.url, target.kind === 'roblox'))
      )
        return { status: 'changed' };
      return await reviewAndOpen(
        ports,
        { ref, name: resource.name, target: target.name, destination },
        () => {
          check();
          assertCurrent?.();
        },
        async () => {
          const current = await bindings.resolve(pinned);
          return current.status === 'ready' && sameDestination(ready, current);
        },
      );
    } catch {
      return { status: 'unavailable' };
    }
  };
}

export function createResourceLibrary(dataDir: string, core: InstalledResources, initialPorts?: ResourcePorts) {
  let closed = false;
  let ports = initialPorts;
  let local: ReturnType<typeof createLocalLibrary> | undefined;
  let current: { session: ResourceSession; signal?: AbortSignal; cancel: AbortController } | undefined;

  function reset() {
    const previous = current;
    current = undefined;
    if (!previous) return;
    previous.signal?.removeEventListener('abort', reset);
    previous.cancel.abort();
    previous.session.bindings.close();
  }

  function refresh() {
    const account = ports?.currentAccount();
    if (
      current &&
      (current.signal !== account?.signal ||
        current.session.accountId !== (account?.accountId ?? null) ||
        current.signal?.aborted)
    )
      reset();
    return account;
  }

  function session(): ResourceSession {
    if (closed) throw new Error('Library is closed.');
    const account = refresh();
    if (current) return current.session;
    if (account?.signal.aborted) throw new Error('Review the current Library account.');
    const cancel = new AbortController();
    const epoch = randomUUID();
    const accountId = account?.accountId ?? null;
    const availability = ports;
    let online: ResourceCloud | undefined;

    function check() {
      refresh();
      if (closed || cancel.signal.aborted || current?.session.epoch !== epoch)
        throw new Error('The Library session changed. Review this action again.');
    }

    function cloud() {
      check();
      if (!availability || !accountId) throw new Error('Connect your device to use this Library.');
      return (online ??= availability.cloud(accountId, cancel.signal));
    }
    async function use<T>(scope: LibraryScope, run: (reader: LibraryReader) => Promise<T>) {
      check();
      const source = scope === 'local' ? (local ??= createLocalLibrary(dataDir)) : cloud();
      const result = await run(source);
      check();
      return result;
    }
    const reader: LibraryReader = {
      find: (query) => use(query.scope, (source) => source.find(query)),
      get: (scope, id) => use(scope, (source) => source.get(scope, id)),
      save: (change) => use(change.scope, (source) => source.save(change)),
    };
    const bindings = createBindings({
      dataDir,
      accountId,
      reader,
      checkInstance: (location) => installedIdentity(core, location),
    });
    const session: ResourceSession = {
      epoch,
      accountId,
      reader,
      bindings,
      shelf: bindings.shelf,
      async teams(cursor) {
        const page = await cloud().teams(cursor);
        check();
        return page;
      },
      choices: resourceChoices(core, check),
      page: sourcePage(availability, reader, core, check),
      open: desktopOpen(availability, reader, bindings, check),
    };
    current = { session, cancel, ...(account && { signal: account.signal }) };
    account?.signal.addEventListener('abort', reset, { once: true });
    return session;
  }

  return {
    session,
    refresh,
    reset,
    connect(next: ResourcePorts) {
      reset();
      ports = next;
    },
    close() {
      closed = true;
      reset();
      local?.close();
      local = undefined;
    },
  };
}

export type ResourceLibrary = ReturnType<typeof createResourceLibrary>;
