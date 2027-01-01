import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { CursorHistory } from '../search/visited-pages';
import { readNavigationWindow } from './navigation-window';
import { placementLabels } from './placement-labels';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { KnowledgeNavigationFrontier, KnowledgeNavigationReader } from './navigation-model';
import type { KnowledgeNavigationRequest, KnowledgePlacementRow } from './navigation-read';

type OutlineRequest = Extract<KnowledgeNavigationRequest, { kind: 'outline' }>;
export type KnowledgeOutlineRow = Readonly<{
  placement: KnowledgePlacementRow;
  /** The exact page supplying this placement, even after this branch has appended more pages. */
  frontier: KnowledgeNavigationFrontier;
}>;
export type KnowledgeOutlineBranch = Readonly<{
  state: 'preparing' | 'ready' | 'unavailable' | 'changed' | 'denied' | 'signed-out' | 'retired';
  frontier: KnowledgeNavigationFrontier & { request: OutlineRequest };
  rows: readonly KnowledgeOutlineRow[];
  next: string | null;
  expanded: boolean;
  initiatedBy?: KnowledgeNavigationRequest;
  history?: CursorHistory | undefined;
  /** Resume only a bounded empty continuation interrupted by collapse. */
  paused?: boolean;
}>;
export type KnowledgeOutlineSnapshot = Readonly<{
  root: string | null;
  activeParent: string | null;
  branches: ReadonlyMap<string | null, KnowledgeOutlineBranch>;
}>;

/** Explicitly revealed native pages. Branch requests never replace a sibling or the document canvas. */
export class KnowledgeOutlineReading {
  private snapshot: KnowledgeOutlineSnapshot;
  private listeners = new Set<() => void>();
  private pending = new Map<string | null, AbortController>();
  private retired = false;
  private structureRevisionId: string | undefined;
  constructor(
    private read: KnowledgeNavigationReader,
    frontier: KnowledgeNavigationFrontier,
    expired = false,
    private current = () => true,
    // Selection, reference and export owners must retain an explicit new baseline.
    private browsing = false,
  ) {
    const request = frontier.request as OutlineRequest;
    this.structureRevisionId = frontier.structureRevisionId;
    const root = request.parentPlacementId;
    this.snapshot = {
      root,
      activeParent: root,
      branches: new Map([
        [
          root,
          {
            state: expired ? 'changed' : 'preparing',
            frontier: { ...frontier, request },
            rows: [],
            next: null,
            expanded: true,
          },
        ],
      ]),
    };
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(branches: ReadonlyMap<string | null, KnowledgeOutlineBranch>) {
    this.snapshot = { ...this.snapshot, branches };
    for (const listener of this.listeners) listener();
  }
  private replace(parent: string | null, branch: KnowledgeOutlineBranch) {
    const branches = new Map(this.snapshot.branches);
    branches.set(parent, branch);
    this.publish(branches);
  }
  private active(parent: string | null, branch: KnowledgeOutlineBranch) {
    return !this.retired && this.current() && this.snapshot.branches.get(parent) === branch;
  }
  private revealed(parent: string | null) {
    const { branches } = this.snapshot;
    const branch = branches.get(parent);
    return (
      !!branch?.expanded &&
      branch.frontier.breadcrumbs.every(({ placementId }) => branches.get(placementId)?.expanded !== false)
    );
  }
  private cancelReads() {
    for (const controller of this.pending.values()) controller.abort();
    this.pending.clear();
  }
  private conceal(state: 'changed' | 'denied' | 'signed-out' | 'retired') {
    this.cancelReads();
    const root = this.snapshot.branches.get(this.snapshot.root)!;
    if (state === 'changed') {
      this.snapshot = { ...this.snapshot, activeParent: this.snapshot.root };
      this.publish(new Map([[this.snapshot.root, { ...root, state, rows: [], next: null }]]));
    } else {
      this.structureRevisionId = undefined;
      this.snapshot = { root: null, activeParent: null, branches: new Map() };
      this.publish(
        new Map([
          [
            null,
            {
              state,
              frontier: {
                request: { kind: 'outline', notebookId: root.frontier.request.notebookId, parentPlacementId: null },
                breadcrumbs: [],
              },
              rows: [],
              next: null,
              expanded: true,
            },
          ],
        ]),
      );
    }
  }
  async open(parent = this.snapshot.root, replacement?: KnowledgeNavigationRequest) {
    const branch = this.snapshot.branches.get(parent);
    if (!branch || !this.active(parent, branch)) return;
    this.snapshot = { ...this.snapshot, activeParent: parent };
    this.pending.get(parent)?.abort();
    const controller = new AbortController();
    this.pending.set(parent, controller);
    const { signal } = controller;
    const current = () => !signal.aborted && !this.retired && this.current() && this.pending.get(parent) === controller;
    const initiatedBy = replacement ?? branch.frontier.request;
    this.replace(parent, { ...branch, state: 'preparing', initiatedBy });
    try {
      if (replacement) await nextVisibleRead(signal);
      if (!current()) return;
      const group = await readNavigationWindow(branch.frontier.request, this.read, signal, {
        current,
        history: branch.history,
        revision: this.structureRevisionId ?? branch.frontier.structureRevisionId,
        follow: () => this.revealed(parent),
      });
      if (!current()) return;
      const { result, request, revision } = group;
      if (result.state === 'denied' || result.state === 'signed-out' || result.state === 'retired') {
        this.conceal(result.state);
        return;
      }
      if (
        result.state === 'changed' ||
        (revision !== undefined && this.structureRevisionId !== undefined && revision !== this.structureRevisionId)
      ) {
        if (
          this.browsing &&
          !replacement &&
          (group.replaced || request.cursor || parent !== this.snapshot.root || result.state === 'ready')
        )
          this.revisit(initiatedBy);
        else this.conceal('changed');
        return;
      }
      const latest = this.snapshot.branches.get(parent);
      if (!latest || request.kind !== 'outline') return;
      // Collapse can finish while a requested read is pending. Keep the user's disclosure.
      const frontier = {
        ...latest.frontier,
        request,
        ...(revision !== undefined ? { structureRevisionId: revision } : {}),
      };
      if (result.state !== 'ready' || result.page.kind !== 'outline') {
        this.replace(parent, { ...latest, frontier, state: 'unavailable' });
        return;
      }
      const { page } = result;
      this.structureRevisionId = page.structureRevisionId;
      this.replace(parent, {
        ...latest,
        state: 'ready',
        frontier,
        history: group.history,
        rows: [...latest.rows, ...page.placements.map((placement) => ({ placement, frontier }))],
        next: page.next,
        paused: group.paused,
      });
    } catch (error) {
      if (!current()) return;
      if (isPlatformClosedError(error)) throw error;
      const latest = this.snapshot.branches.get(parent);
      if (latest) this.replace(parent, { ...latest, state: 'unavailable' });
    } finally {
      if (this.pending.get(parent) === controller) this.pending.delete(parent);
    }
  }
  private revisit(origin?: KnowledgeNavigationRequest) {
    const root = this.snapshot.branches.get(this.snapshot.root)!;
    const { cursor: _, ...request } = root.frontier.request;
    this.start({ request, breadcrumbs: [] }, origin ?? root.frontier.request);
  }
  private start(frontier: KnowledgeOutlineBranch['frontier'], replacement?: KnowledgeNavigationRequest) {
    this.cancelReads();
    const root = frontier.request.parentPlacementId;
    this.structureRevisionId = frontier.structureRevisionId;
    this.snapshot = { root, activeParent: root, branches: new Map() };
    this.replace(root, {
      state: 'preparing',
      frontier,
      rows: [],
      next: null,
      expanded: true,
      ...(replacement && { initiatedBy: replacement }),
    });
    void this.open(root, replacement);
  }
  filter(snapshot: KnowledgeOutlineSnapshot, read: KnowledgeNavigationReader) {
    if (snapshot !== this.snapshot) return;
    const branch = snapshot.branches.get(snapshot.activeParent)!;
    if (!this.active(snapshot.activeParent, branch) || ['denied', 'signed-out', 'retired'].includes(branch.state))
      return;
    const { cursor: _, ...request } = branch.frontier.request;
    this.read = read;
    this.start({ ...branch.frontier, request });
  }
  actions(parent: string | null, branch: KnowledgeOutlineBranch) {
    const active = () => this.active(parent, branch);
    return {
      more: () => {
        if (!active() || branch.state !== 'ready' || !branch.next) return;
        this.replace(parent, {
          ...branch,
          frontier: { ...branch.frontier, request: { ...branch.frontier.request, cursor: branch.next } },
        });
        void this.open(parent);
      },
      retry: () => {
        if (active() && branch.state === 'unavailable') void this.open(parent);
      },
      restart: () => {
        if (!active()) return;
        const { cursor: _, ...request } = branch.frontier.request;
        this.start({ request, breadcrumbs: branch.frontier.breadcrumbs });
      },
      root: () => {
        if (!active()) return;
        this.start({
          request: { kind: 'outline', notebookId: branch.frontier.request.notebookId, parentPlacementId: null },
          breadcrumbs: [],
        });
      },
      toggle: (row: KnowledgePlacementRow) => {
        if (!active()) return;
        const child = this.snapshot.branches.get(row.placementId);
        if (child) {
          this.snapshot = { ...this.snapshot, activeParent: child.expanded ? parent : row.placementId };
          this.replace(row.placementId, { ...child, expanded: !child.expanded });
          if (!child.expanded) {
            for (const [id, visible] of this.snapshot.branches) {
              if (visible.paused && this.revealed(id)) this.actions(id, visible).more();
            }
          }
          return;
        }
        this.replace(row.placementId, {
          state: 'preparing',
          frontier: {
            request: {
              kind: 'outline',
              notebookId: branch.frontier.request.notebookId,
              parentPlacementId: row.placementId,
            },
            breadcrumbs: [
              ...branch.frontier.breadcrumbs,
              {
                placementId: row.placementId,
                title: placementLabels(branch.rows.map(({ placement }) => placement))(row),
              },
            ],
            structureRevisionId: branch.frontier.structureRevisionId!,
          },
          rows: [],
          next: null,
          expanded: true,
        });
        void this.open(row.placementId);
      },
    };
  }
  remember(parent: string | null, branch: KnowledgeOutlineBranch, row: KnowledgeOutlineRow) {
    return this.active(parent, branch) ? row.frontier : undefined;
  }
  invalidate() {
    if (this.retired || !this.current()) return;
    if (this.browsing) this.revisit();
    else this.conceal('changed');
  }
  retire() {
    this.retired = true;
    this.conceal('retired');
    this.listeners.clear();
    this.read = async () => ({ state: 'retired' });
  }
}
