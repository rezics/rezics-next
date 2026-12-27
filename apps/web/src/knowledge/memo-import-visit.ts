import { compareExcerpts, compareText, indexExcerpts, type Comparison } from './memo-import-overlap';
import type { MemoIntent, MemoOrganization, MemoOutcome } from './memo';
import type { OrganizationDraft } from './memo-organization';
import type { MemoOperations } from './memo-workspace';
import {
  importBody,
  importFailure,
  previewMemoImport,
  type ImportIssue,
  type ImportReview,
  type ImportRow,
} from './memo-import-preview';
import { memoPortableLimit } from './memo-portable-format';

type Result = 'saved' | 'rejected' | 'unavailable' | 'limit' | 'uncertain';
export type ImportOptions = { source: boolean; organization: boolean; dates: boolean };
type Edit = { draft: OrganizationDraft; organization: MemoOrganization | null };
type Copy = {
  source: boolean;
  organization?: MemoOrganization | null;
  originalCapturedAt?: string;
};
export type ImportScope = 'all' | 'overlap' | 'issues' | 'remaining' | 'saved';
type State = {
  scope: ImportScope;
  batch?: ImportRow[] | undefined;
  review?: ImportReview;
  issue?: ImportIssue;
  working?: 'reading' | 'comparing' | 'checking' | 'saving' | 'stopping' | undefined;
  comparison?: Comparison;
  compareFailed?: boolean;
  saved: ReadonlyMap<number, Copy>;
  edits: ReadonlyMap<number, Edit>;
  selected: ReadonlySet<number>;
  results: ReadonlyMap<number, Result>;
  options: ImportOptions;
  current?: number | undefined;
  stopped?: boolean;
  page: number;
};
const empty = (): State => ({
  scope: 'all',
  page: 1,
  selected: new Set(),
  saved: new Map(),
  edits: new Map(),
  results: new Map(),
  options: { source: false, organization: false, dates: false },
});
type Access = Pick<MemoOperations, 'current' | 'can' | 'read' | 'prepare' | 'write'>;
type Retry = { row: ImportRow; intent: MemoIntent };

/** Each visit belongs to one admitted reader. Never place file contents or retry credentials in query state. */
export class MemoImportVisit {
  private value = empty();
  private listeners = new Set<() => void>();
  private job: AbortController | undefined;
  private excerpts: ReturnType<typeof indexExcerpts> | undefined;
  private retry: Retry | undefined;
  constructor(private readonly access: Access) {}

  snapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish(next: Partial<State>) {
    this.value = { ...this.value, ...next };
    for (const listener of this.listeners) listener();
  }

  clear = () => {
    this.excerpts = undefined;
    this.job?.abort();
    this.job = undefined;
    this.retry = undefined;
    this.value = empty();
    this.publish({});
  };

  private active() {
    if (this.access.current() && this.access.can('create')) return true;
    this.clear();
    return false;
  }
  private owns(job: AbortController) {
    return this.job === job && this.active();
  }
  private editable() {
    return !this.job && !this.retry && this.value.review && this.active();
  }

  async choose(files: ArrayLike<File>) {
    if (!files.length || this.value.review || this.job || !this.active()) return;
    const job = new AbortController();
    this.job = job;
    this.publish({ working: 'reading' });
    try {
      const review = await previewMemoImport(files, job.signal);
      if (this.owns(job)) {
        this.value = empty();
        this.publish({ review });
      }
    } catch (error) {
      if (this.owns(job)) this.publish({ issue: importFailure(error), working: undefined });
    } finally {
      if (this.job === job) this.job = undefined;
    }
  }

  async compare(restart = false) {
    if (!this.editable() || !this.access.can('list')) return;
    const prior = restart ? undefined : this.value.comparison;
    if (prior && !prior.next) return;
    const job = new AbortController();
    this.job = job;
    this.publish({ working: 'comparing', compareFailed: false });
    const result = await this.access
      .read({ kind: 'active', ...(prior?.next ? { cursor: prior.next } : {}) })
      .catch(() => ({ state: 'unavailable' as const }));
    if (!this.owns(job)) return;
    if (result.state === 'retired' || !this.access.can('list')) return this.clear();
    this.job = undefined;
    if (result.state !== 'page') return this.publish({ compareFailed: true, working: undefined });
    this.excerpts ??= indexExcerpts(this.value.review!.rows);
    const comparison = compareExcerpts(this.excerpts, result.page, prior);
    this.publish({
      comparison,
      working: undefined,
      ...(this.value.scope === 'overlap' && { scope: 'all', page: 1 }),
    });
  }

  async check(row: ImportRow) {
    const comparison = this.value.comparison;
    const candidate = comparison?.matches.get(row.number);
    if (!comparison || !candidate || !this.editable() || !this.access.can('read')) return;
    const job = new AbortController();
    this.job = job;
    this.publish({ working: 'checking', current: row.number });
    const result = await this.access
      .read({ kind: 'read', memoId: candidate.memo.memoId, resolveLinks: false })
      .catch(() => ({ state: 'unavailable' as const }));
    if (!this.owns(job)) return;
    if (result.state === 'retired' || !this.access.can('read')) return this.clear();
    this.job = undefined;
    const matches = new Map(comparison.matches);
    matches.set(row.number, compareText(row, candidate.memo, result));
    this.publish({ comparison: { ...comparison, matches }, working: undefined, current: undefined });
  }

  scope(scope: ImportScope) {
    if (this.editable()) this.publish({ scope, page: 1 });
  }
  rows(scope = this.value.scope) {
    const { review, results, saved, comparison } = this.value;
    const rows = review?.rows ?? [];
    switch (scope) {
      case 'all':
        return rows;
      case 'overlap':
        return rows.filter((row) => row.duplicate || row.repeatedBy || comparison?.matches.has(row.number));
      case 'issues':
        return rows.filter((row) => row.issue || (results.has(row.number) && !saved.has(row.number)));
      case 'remaining':
        return rows.filter((row) => row.preview && !saved.has(row.number));
      case 'saved':
        return rows.filter((row) => saved.has(row.number));
    }
  }
  page(number: number) {
    if (this.editable()) this.publish({ page: number });
  }
  visible() {
    if (this.value.batch) return this.value.batch;
    const start = (this.value.page - 1) * memoPortableLimit;
    return this.rows().slice(start, start + memoPortableLimit);
  }
  option(name: keyof ImportOptions, value: boolean) {
    if (this.editable()) this.publish({ options: { ...this.value.options, [name]: value } });
  }
  edit(row: ImportRow, draft: OrganizationDraft, pending: string | null) {
    if (!this.editable() || !this.value.options.organization || !row.organization || this.value.saved.has(row.number))
      return;
    // As in the main editor, Save includes a valid tag still in the input.
    const organization =
      pending === null
        ? null
        : {
            pinned: draft.pinned,
            tags: pending ? [...draft.tags, pending] : draft.tags,
          };
    this.publish({ edits: new Map(this.value.edits).set(row.number, { draft, organization }) });
  }
  copy(row: ImportRow): Copy {
    const { options, saved, edits } = this.value;
    const completed = saved.get(row.number);
    if (completed) return completed;
    const copy: Copy = { source: options.source };
    if (options.dates && row.created) copy.originalCapturedAt = new Date(row.created).toISOString();
    if (options.organization && row.organization) {
      const edit = edits.get(row.number);
      copy.organization = edit ? edit.organization : row.organization;
    }
    return copy;
  }
  select(rows: ImportRow[], checked: boolean) {
    if (!this.editable()) return;
    const selected = new Set(this.value.selected);
    for (const row of rows) {
      if (!row.preview || this.value.results.get(row.number) === 'saved') continue;
      if (checked) selected.add(row.number);
      else selected.delete(row.number);
    }
    this.publish({ selected, stopped: false });
  }
  stop() {
    if (this.value.working !== 'saving') return;
    this.job?.abort();
    this.publish({ working: 'stopping' });
  }

  private finish(row: ImportRow, state: Result) {
    const selected = new Set(this.value.selected);
    if (state !== 'unavailable') selected.delete(row.number);
    const results = new Map(this.value.results).set(row.number, state);
    if (state !== 'saved') return this.publish({ selected, results });
    const saved = new Map(this.value.saved).set(row.number, this.copy(row));
    const edits = new Map(this.value.edits);
    edits.delete(row.number);
    this.publish({ selected, results, saved, edits });
  }

  /** One explicit page, one submitted command at a time. Stop never discards a late acknowledgement. */
  async save(onImported: () => void) {
    if (this.job || !this.value.review || !this.active()) return;
    const previous = this.retry;
    const rows = previous ? [previous.row] : this.visible().filter((row) => this.value.selected.has(row.number));
    if (!rows.length || rows.some((row) => this.copy(row).organization === null)) return;
    const job = new AbortController();
    this.job = job;
    let changed = false;
    // Filter membership can change with each acknowledgement. Keep the reviewed page through exact retry.
    this.publish({ batch: this.visible(), working: 'saving', stopped: false });
    for (const row of rows) {
      if (!this.owns(job) || job.signal.aborted) break;
      this.publish({ current: row.number });
      let intent = previous?.intent;
      if (!intent) {
        const { source, organization, originalCapturedAt } = this.copy(row);
        let body;
        try {
          body = importBody(row, source);
        } catch {
          this.finish(row, 'limit');
          continue;
        }
        const prepared = await this.access.prepare().catch(() => ({ state: 'unavailable' as const }));
        if (!this.owns(job) || job.signal.aborted) break;
        if (prepared.state === 'retired') return this.clear();
        if (prepared.state !== 'ready') {
          this.finish(row, 'unavailable');
          break;
        }
        intent = {
          change: {
            kind: 'create',
            body,
            ...organization,
            ...(originalCapturedAt ? { originalCapturedAt } : {}),
          },
          binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() },
        };
      }
      if (!this.owns(job) || job.signal.aborted) break;
      let result: MemoOutcome;
      try {
        result = await this.access.write(intent);
      } catch {
        result = { state: 'uncertain' };
      }
      if (!this.owns(job)) return;
      if (result.state === 'retired') return this.clear();
      if (result.state === 'acknowledged') {
        this.retry = undefined;
        this.finish(row, 'saved');
        changed = true;
      } else if (previous || result.state === 'uncertain') {
        // Even a definitive refusal on replay cannot settle a lost original response.
        this.retry = { row, intent };
        this.finish(row, 'uncertain');
        break;
      } else if (result.state === 'unavailable') {
        this.finish(row, 'unavailable');
        break;
      } else this.finish(row, 'rejected');
    }
    if (!this.owns(job)) return;
    this.job = undefined;
    const count = this.rows().length;
    this.publish({
      working: undefined,
      current: undefined,
      stopped: job.signal.aborted,
      ...(!this.retry && {
        batch: undefined,
        page: count ? Math.min(this.value.page, Math.ceil(count / memoPortableLimit)) : 1,
        scope: count ? this.value.scope : 'all',
      }),
    });
    if (changed) onImported();
  }
}
