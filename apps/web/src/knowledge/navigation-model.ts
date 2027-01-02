import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { resolvedCursorPages } from '../search/read-sparse-windows';
import { readNavigationWindow } from './navigation-window';
import { firstCursorPage, type CursorPage } from '../search/visited-pages';
import type { BodyPosition } from './body-read';
import type { DirectoryPosition } from './directory-scan';
import type { TitlePosition } from './title-read';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type {
  KnowledgeNavigationAddress,
  KnowledgeNavigationPage,
  KnowledgeNavigationRequest,
  KnowledgeNavigationResult,
  KnowledgePlacementRow,
} from './navigation-read';

export type KnowledgeBreadcrumb = Readonly<{ placementId: string; title: string }>;
export type KnowledgeNavigationFrontier = Readonly<{
  request: KnowledgeNavigationRequest;
  breadcrumbs: readonly KnowledgeBreadcrumb[];
  structureRevisionId?: string;
  titles?: TitlePosition;
  bodies?: BodyPosition & { revisionId: string };
  directorySearch?: DirectoryPosition & { revisionId: string; filterText?: string };
}>;
export type KnowledgeNavigationSnapshot = Readonly<{
  state: 'preparing' | 'ready' | 'denied' | 'unavailable' | 'changed' | 'signed-out' | 'retired';
  frontier: KnowledgeNavigationFrontier;
  page?: KnowledgeNavigationPage;
  initiatedBy?: KnowledgeNavigationRequest;
  /** While More is in flight, the visible rows still belong to the last successful request. */
  retainedRequest?: KnowledgeNavigationRequest;
}>;
export type KnowledgeNavigationReader = (
  request: KnowledgeNavigationRequest,
  signal?: AbortSignal,
) => Promise<KnowledgeNavigationResult>;

/** One active reading. Replacement synchronously releases every row and invalidates old callbacks/results. */
export class KnowledgeNavigationReading {
  private snapshot: KnowledgeNavigationSnapshot;
  private listeners = new Set<() => void>();
  private active?: AbortController;
  private pageAddresses: CursorPage[];
  get positions(): readonly CursorPage[] {
    return this.pageAddresses;
  }
  private retired = false;
  constructor(
    private read: KnowledgeNavigationReader,
    frontier: KnowledgeNavigationFrontier,
    expired = false,
    private current = () => true,
  ) {
    this.pageAddresses = firstCursorPage(frontier.request.cursor);
    this.snapshot = { state: expired ? 'changed' : 'preparing', frontier };
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(snapshot: KnowledgeNavigationSnapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
  async open(frontier: KnowledgeNavigationFrontier = this.snapshot.frontier, pages?: CursorPage[]) {
    if (this.retired || !this.current()) return;
    this.active?.abort();
    this.active = new AbortController();
    const { signal } = this.active;
    const current = () => !this.retired && !signal.aborted && this.current();
    const previous = this.snapshot;
    const initiatedBy = frontier.request;
    let addresses =
      pages ?? (frontier === previous.frontier ? this.pageAddresses : firstCursorPage(frontier.request.cursor));
    const retained =
      previous.page?.kind === 'owned' &&
      previous.frontier.request.kind === 'owned' &&
      frontier.request.kind === 'owned' &&
      previous.frontier.request.view === frontier.request.view &&
      previous.frontier.request.subjectId === frontier.request.subjectId
        ? previous.page
        : undefined;
    this.publish({
      state: 'preparing',
      frontier,
      ...(retained ? { page: retained, retainedRequest: previous.retainedRequest ?? previous.frontier.request } : {}),
    });
    try {
      const read = () =>
        readNavigationWindow(frontier.request, this.read, signal, {
          current,
          revision: frontier.structureRevisionId,
          prior: addresses.slice(0, -1).map(({ cursor }) => cursor),
          // A previous page can have lost its rows. Following it forward would undo Back.
          follow: () => !pages || pages.length >= this.pageAddresses.length,
        });
      let group = await read();
      if (!current()) return;
      if (group.result.state === 'changed' && group.request.cursor && group.request.kind === 'owned') {
        // Dropping a rejected position retains the Subject filter and the selected view.
        const { cursor: _, ...request } = group.request;
        frontier = { request, breadcrumbs: [] };
        addresses = firstCursorPage();
        this.publish({ state: 'preparing', frontier, initiatedBy });
        await nextVisibleRead(signal);
        if (!current()) return;
        group = await read();
      }
      if (!current()) return;
      this.pageAddresses = resolvedCursorPages(addresses, group.request.cursor);
      const position = {
        ...frontier,
        request: group.request,
        ...(group.revision !== undefined ? { structureRevisionId: group.revision } : {}),
      };
      const { result } = group;
      this.publish({
        state: result.state,
        frontier: position,
        initiatedBy,
        ...(result.state === 'ready' ? { page: result.page } : {}),
      });
    } catch (error) {
      if (!current()) return;
      if (isPlatformClosedError(error)) throw error;
      this.pageAddresses = addresses;
      this.publish({ state: 'unavailable', frontier, initiatedBy });
    }
  }
  /** Every action closes over its rendered snapshot; a replaced reading cannot be driven by a stale callback. */
  actions(snapshot: KnowledgeNavigationSnapshot) {
    const current = () => !this.retired && this.current() && this.snapshot === snapshot;
    return {
      linkedPages: (documents: boolean) => {
        const request = snapshot.frontier.request;
        if (!current() || request.kind !== 'owned' || !request.subjectId || documents === !!request.view) return;
        void this.open({
          request: { kind: 'owned', subjectId: request.subjectId, ...(documents && { view: 'documents' as const }) },
          breadcrumbs: [],
        });
      },
      filter: (subjectId?: string) => {
        const request = snapshot.frontier.request;
        if (!current() || request.kind !== 'owned' || request.subjectId === subjectId) return;
        void this.open({ request: { kind: 'owned', ...(subjectId ? { subjectId } : {}) }, breadcrumbs: [] });
      },
      retry: () => {
        if (current() && snapshot.state === 'unavailable') void this.open(snapshot.frontier);
      },
      restart: () => {
        if (!current()) return;
        const { cursor: _, ...request } = snapshot.frontier.request;
        void this.open({ request, breadcrumbs: [] });
      },
      turnPage: (pages: CursorPage[]) => {
        if (!current() || snapshot.state !== 'ready') return;
        const { cursor: _, ...request } = snapshot.frontier.request;
        const cursor = pages.at(-1)?.cursor;
        void this.open(
          {
            ...snapshot.frontier,
            request: { ...request, ...(cursor ? { cursor } : {}) },
          },
          pages,
        );
      },
      root: () => {
        if (!current() || snapshot.frontier.request.kind !== 'outline') return;
        void this.open({
          request: { kind: 'outline', notebookId: snapshot.frontier.request.notebookId, parentPlacementId: null },
          breadcrumbs: [],
        });
      },
      ancestor: (index: number) => {
        if (!current() || snapshot.frontier.request.kind !== 'outline' || snapshot.state !== 'ready') return;
        const breadcrumbs = snapshot.frontier.breadcrumbs.slice(0, index + 1);
        const parent = breadcrumbs.at(-1)!;
        void this.open({
          ...snapshot.frontier,
          request: {
            kind: 'outline',
            notebookId: snapshot.frontier.request.notebookId,
            parentPlacementId: parent.placementId,
          },
          breadcrumbs,
        });
      },
      children: (row: KnowledgePlacementRow) => {
        if (
          !current() ||
          snapshot.state !== 'ready' ||
          snapshot.page?.kind !== 'outline' ||
          snapshot.frontier.breadcrumbs.length >= 32
        )
          return;
        void this.open({
          request: { kind: 'outline', notebookId: snapshot.page.notebookId, parentPlacementId: row.placementId },
          breadcrumbs: [...snapshot.frontier.breadcrumbs, { placementId: row.placementId, title: row.title }],
          structureRevisionId: snapshot.page.structureRevisionId,
        });
      },
    };
  }
  retire() {
    this.retired = true;
    this.pageAddresses = firstCursorPage();
    this.active?.abort();
    this.publish({ state: 'retired', frontier: { request: { kind: 'owned' }, breadcrumbs: [] } });
    this.listeners.clear();
    this.read = async () => ({ state: 'retired' });
  }
}

export function knowledgeNavigationRoot(address: KnowledgeNavigationAddress): KnowledgeNavigationFrontier {
  return { request: address, breadcrumbs: [] };
}
