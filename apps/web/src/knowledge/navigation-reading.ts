import { placementLabels } from './placement-labels';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { KnowledgeNavigationFrontier, KnowledgeNavigationReader } from './navigation-model';
import type {
  KnowledgeNavigationPage,
  KnowledgeNavigationRequest,
  KnowledgeNavigationResult,
  KnowledgePlacementRow,
} from './navigation-read';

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
  private pending = new Map<string | null, object>();
  private retired = false;
  private structureRevisionId: string | undefined;
  constructor(
    private read: KnowledgeNavigationReader,
    frontier: KnowledgeNavigationFrontier,
    expired = false,
    private current = () => true,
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
  private conceal(state: 'changed' | 'denied' | 'signed-out' | 'retired') {
    this.pending.clear();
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
  async open(parent = this.snapshot.root) {
    const branch = this.snapshot.branches.get(parent)!;
    if (!this.active(parent, branch)) return;
    // The writer chooses the branch. Out-of-order replies must never retarget a filter.
    this.snapshot = { ...this.snapshot, activeParent: parent };
    const token = {};
    this.pending.set(parent, token);
    this.replace(parent, { ...branch, state: 'preparing' });
    let result: KnowledgeNavigationResult;
    try {
      result = await this.read(branch.frontier.request);
    } catch (error) {
      if (this.retired || !this.current() || this.pending.get(parent) !== token) return;
      this.pending.delete(parent);
      if (isPlatformClosedError(error)) throw error;
      const latest = this.snapshot.branches.get(parent);
      if (latest) this.replace(parent, { ...latest, state: 'unavailable' });
      return;
    }
    if (this.retired || !this.current() || this.pending.get(parent) !== token) return;
    this.pending.delete(parent);
    if (result.state === 'denied' || result.state === 'signed-out' || result.state === 'retired') {
      this.conceal(result.state);
      return;
    }
    if (result.state === 'changed') {
      this.conceal('changed');
      return;
    }
    // A disclosure can collapse while its deliberately requested page is in flight.
    const latest = this.snapshot.branches.get(parent)!;
    if (result.state !== 'ready') {
      this.replace(parent, { ...latest, state: result.state });
      return;
    }
    const page = result.page as Extract<KnowledgeNavigationPage, { kind: 'outline' }>;
    if (
      page.notebookId !== branch.frontier.request.notebookId ||
      page.parentPlacementId !== parent ||
      page.next === branch.frontier.request.cursor ||
      (this.structureRevisionId !== undefined && this.structureRevisionId !== page.structureRevisionId)
    ) {
      this.conceal('changed');
      return;
    }
    this.structureRevisionId = page.structureRevisionId;
    const frontier = { ...latest.frontier, structureRevisionId: page.structureRevisionId };
    this.replace(parent, {
      ...latest,
      state: 'ready',
      frontier,
      rows: [...latest.rows, ...page.placements.map((placement) => ({ placement, frontier }))],
      next: page.next,
    });
  }
  private start(frontier: KnowledgeOutlineBranch['frontier']) {
    this.pending.clear();
    const root = frontier.request.parentPlacementId;
    this.structureRevisionId = frontier.structureRevisionId;
    this.snapshot = { root, activeParent: root, branches: new Map() };
    this.replace(root, { state: 'preparing', frontier, rows: [], next: null, expanded: true });
    void this.open(root);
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
    if (!this.retired && this.current()) this.conceal('changed');
  }
  retire() {
    this.retired = true;
    this.conceal('retired');
    this.listeners.clear();
    this.read = async () => ({ state: 'retired' });
  }
}
