import {
  libraryShelfPageSize,
  matchesLibraryQuery,
  type BindingLocation,
  type BindingPage,
  type LibraryDesktopApi,
  type LibraryPreview,
  type LibraryRef,
  type LibraryResource,
  type LibraryResourceKind,
  type LibraryScope,
} from '@rezics/library-contract';
import { useEffect, useMemo } from 'react';
import { Failure, Pending } from '../actions';
import { resourceInWorkspace, workspaceResources, type Workspace } from '../workspace-model';
import type { ResourceRead } from './read-window';
import { Source, scopeName, usePageWindow } from './shared';

export type ResourceRow = { ref: LibraryRef; item: LibraryResource; preview?: LibraryPreview };
type Match = ResourceRow | { ref: LibraryRef; item: null; unavailable: boolean };
type Request = {
  api: LibraryDesktopApi;
  accountId: string | null;
  workspace: Workspace;
  query: string;
  kind: LibraryResourceKind | '';
  filter: LibraryScope | 'all';
  team: LibraryScope | undefined;
  identify: BindingLocation | undefined;
  active: boolean;
  version: number;
  unavailable: (scope: LibraryScope) => void;
  blocked: LibraryScope | undefined;
};

function key(ref: LibraryRef) {
  return ref.scope + '/' + ref.resourceId;
}

// Several targets may share a definition. Keep the exact target from each reverse match.
async function definitions(
  api: LibraryDesktopApi,
  page: BindingPage<LibraryRef>,
  signal?: AbortSignal,
): Promise<BindingPage<Match>> {
  const unique = [...new Map(page.items.map((ref) => [key(ref), ref])).values()];
  const records = new Map<string, Omit<ResourceRow, 'ref'> | null | undefined>();
  for (let at = 0; at < unique.length; at += 4) {
    signal?.throwIfAborted();
    await Promise.all(
      unique.slice(at, at + 4).map(async (ref) => {
        const page = await api.shelf({ scope: ref.scope, resourceId: ref.resourceId }).catch(() => undefined);
        records.set(key(ref), page ? (page.items[0] ?? null) : undefined);
      }),
    );
  }
  return {
    ...page,
    items: page.items.map((ref) => {
      const entry = records.get(key(ref));
      if (!entry || (ref.targetId && !entry.item.targets.some((target) => target.id === ref.targetId)))
        return { ref, item: null, unavailable: entry === undefined };
      return { ref, ...entry };
    }),
  };
}

type Read = ResourceRead<Match>;

function useWindow(request: Request, scope: LibraryScope | undefined, read: Read | undefined) {
  const { active, unavailable, blocked } = request;
  const label = scope ? scopeName(scope) : 'Workspace items';
  const { data, error, pending, reload, cursor, navigation } = usePageWindow(read, label, {
    active,
    version: request.version,
    followEmpty: !!scope || !!request.identify,
  });
  // Pending and failed reads must never expose an earlier authorized result.
  const result = !pending && !error ? data : undefined;
  const missing = result?.items.some((entry) => !entry.item);
  const failures = useMemo(() => {
    const failed = new Set<LibraryScope>();
    if (error && scope) failed.add(scope);
    for (const entry of result?.items ?? []) {
      if ('unavailable' in entry && entry.unavailable) failed.add(entry.ref.scope);
    }
    return failed;
  }, [result, error, scope]);
  useEffect(() => {
    for (const failed of failures) unavailable(failed);
  }, [failures, unavailable]);
  const partial =
    !!read &&
    !!(pending || error || result?.next || cursor || result?.incomplete || missing || (scope && scope === blocked));
  const rows = useMemo(
    () =>
      (result?.items ?? []).filter(
        (match): match is ResourceRow => !('unavailable' in match) && match.ref.scope !== blocked,
      ),
    [result, blocked],
  );
  const status = partial && (
    <div className="resource-window" role="group" aria-label={label} aria-busy={pending}>
      <div className="resource-window-heading">
        {scope ? <Source scope={scope} /> : <strong>{label}</strong>}
        {navigation}
      </div>
      {pending && <Pending>Loading {label}…</Pending>}
      <Failure error={error} retry={reload} />
      {missing && (
        <Failure error="Some items are no longer available. Check access or refresh this page." retry={reload} />
      )}
      {result?.incomplete && (
        <p role="status" className="resource-warning">
          Some locations could not be checked. More matches may exist.
        </p>
      )}
    </div>
  );
  return { rows, loading: !!read && pending, partial, status, failures, paged: !!result && !!(cursor || result.next) };
}

function useSource(request: Request, scope: LibraryScope | undefined) {
  const { api, filter, kind, query, identify, workspace, accountId, team } = request;
  const automatic =
    workspace.rule !== 'manual' &&
    !(workspace.rule === 'games' && kind && kind !== 'game') &&
    !(workspace.rule === 'work' && kind === 'game');
  const enabled = !!scope && (filter === 'all' || filter === scope) && (!!identify || automatic);
  const type = workspace.rule === 'games' ? 'game' : kind;
  const read = useMemo<Read | undefined>(() => {
    if (!scope || !enabled) return;
    return async (cursor, signal) => {
      if (identify) return definitions(api, await api.identify(scope, identify, cursor), signal);
      const page = await api.shelf({
        scope,
        query,
        ...(type && { kind: type }),
        ...(cursor && { cursor }),
        limit: libraryShelfPageSize,
      });
      return {
        next: page.next,
        items: page.items
          .map((entry) => ({ ...entry, ref: { scope, resourceId: entry.item.id } }))
          .filter(({ ref, item }) => resourceInWorkspace(workspace, accountId, ref, item.kind)),
      };
    };
  }, [api, enabled, scope, identify, query, type, workspace, accountId, team]);
  return useWindow(request, scope, read);
}

// The regular reverse lookup covers local, personal and the selected team. For other
// teams, expose only explicit workspace members and let the reader choose to move to a different team.
function includedLocations(
  api: LibraryDesktopApi,
  refs: LibraryRef[],
  location: BindingLocation,
  selected?: LibraryScope,
): Read | undefined {
  const scopes = new Map<LibraryScope, Map<string, LibraryRef>>();
  for (const ref of refs) {
    if (!ref.scope.startsWith('organization:') || ref.scope === selected) continue;
    const members = scopes.get(ref.scope) ?? new Map<string, LibraryRef>();
    members.set(ref.resourceId, ref);
    scopes.set(ref.scope, members);
  }
  const groups = [...scopes.entries()];
  if (!groups.length) return;
  return async (cursor, signal) => {
    // This cursor stays in this visit. The inner cursor belongs solely to the current team.
    const [index, after]: [number, string | null] = cursor ? JSON.parse(cursor) : [0, null];
    const [scope, members] = groups[index]!;
    const page = await api.identify(scope, location, after ?? undefined).catch(() => null);
    const next = page?.next
      ? JSON.stringify([index, page.next])
      : index + 1 < groups.length
        ? JSON.stringify([index + 1, null])
        : null;
    if (!page) return { items: [{ ref: members.values().next().value!, item: null, unavailable: true }], next };
    const matches = await definitions(
      api,
      {
        ...page,
        items: page.items.filter((ref) => ref.scope === scope && members.has(ref.resourceId)),
        next,
      },
      signal,
    );
    return next && !page.next ? { ...matches, nextTeam: true } : matches;
  };
}

function useInclusions(request: Request) {
  const { api, accountId, workspace, filter, team, identify, query, kind } = request;
  // A manually included item can be outside the automatic kind rule or in an additional team.
  // Page the saved keys first. Never scan that team's library to recover a single shortcut.
  const refs = useMemo(
    () =>
      workspaceResources(workspace, accountId).flatMap(({ ref }) => {
        if (filter !== 'all' && ref.scope !== filter) return [];
        const outside = ref.scope.startsWith('organization:') && ref.scope !== team;
        if (!outside && workspace.rule === 'all') return [];
        return [ref];
      }),
    [workspace.included, workspace.pins, workspace.rule, accountId, filter, team],
  );
  const read = useMemo<Read | undefined>(() => {
    if (!refs.length) return;
    if (identify) return includedLocations(api, refs, identify, team);
    return (cursor) => {
      const offset = Number(cursor ?? 0);
      const end = offset + libraryShelfPageSize;
      return definitions(api, { items: refs.slice(offset, end), next: end < refs.length ? String(end) : null });
    };
  }, [api, identify, refs, query, kind, team]);
  return useWindow(request, undefined, read);
}

export function useResourceRows(request: Request) {
  const { accountId, workspace, team, identify, kind, query } = request;
  const device = useSource(request, 'local');
  const personal = useSource(request, accountId ? 'personal' : undefined);
  const organization = useSource(request, accountId ? team : undefined);
  const included = useInclusions(request);
  // Keep a stable snapshot across menu, hover, session and launcher progress renders.
  const windows = [device, personal, organization, included];
  const incomplete = windows.some((page) => page.partial);
  const rows = useMemo(() => {
    const result = new Map<string, ResourceRow>();
    const failures = new Set([
      ...device.failures,
      ...personal.failures,
      ...organization.failures,
      ...included.failures,
    ]);
    for (const items of [device.rows, personal.rows, organization.rows, included.rows]) {
      for (const row of items) {
        const { item, ref } = row;
        if (failures.has(ref.scope)) continue;
        if (
          !identify &&
          items === included.rows &&
          (!resourceInWorkspace(workspace, accountId, ref, item.kind) ||
            !matchesLibraryQuery(item, { scope: ref.scope, query, ...(kind && { kind }) }))
        )
          continue;
        const id = key(ref) + '/' + (ref.targetId ?? '');
        if (!result.has(id)) result.set(id, row);
      }
    }
    return [...result.values()];
  }, [
    device.rows,
    personal.rows,
    organization.rows,
    included.rows,
    device.failures,
    personal.failures,
    organization.failures,
    included.failures,
    workspace,
    accountId,
    identify,
    query,
    kind,
  ]);
  return {
    rows,
    loading: windows.some((page) => page.loading),
    incomplete,
    pages: incomplete && (
      <div className="resource-pages">
        {device.status}
        {personal.status}
        {organization.status}
        {included.status}
        {!rows.length && windows.some((page) => page.paged) && (
          <p className="muted">No matching saved items on these pages. Try another page.</p>
        )}
      </div>
    ),
  };
}
