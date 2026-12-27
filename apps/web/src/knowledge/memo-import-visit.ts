import { documentText } from '@rezics/document';
import type { MemoIntent, MemoOutcome } from './memo';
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
type State = {
  review?: ImportReview;
  issue?: ImportIssue;
  working?: 'reading' | 'comparing' | 'saving' | 'stopping' | undefined;
  recent?: { checked: number; matches: ReadonlySet<number> } | 'failed';
  sourceSaved: ReadonlySet<number>;
  selected: ReadonlySet<number>;
  results: ReadonlyMap<number, Result>;
  includeSource: boolean;
  current?: number | undefined;
  stopped?: boolean;
  page: number;
};
const empty = (): State => ({
  page: 1,
  selected: new Set(),
  sourceSaved: new Set(),
  results: new Map(),
  includeSource: false,
});
type Access = Pick<MemoOperations, 'current' | 'can' | 'read' | 'prepare' | 'write'>;
type Retry = { row: ImportRow; intent: MemoIntent };

function recentMatch(excerpts: ReadonlySet<string>, row: ImportRow) {
  if (!row.preview) return false;
  // The native list exposes the first 160 code points. A match is a clue, never an identity.
  const text = documentText(row.preview.body).trim();
  return excerpts.has(Array.from(text.slice(0, 320)).slice(0, 160).join(''));
}

/** Each visit belongs to one admitted reader. Never place file contents or retry credentials in query state. */
export class MemoImportVisit {
  private value = empty();
  private listeners = new Set<() => void>();
  private job: AbortController | undefined;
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

  async compare() {
    if (!this.editable() || !this.access.can('list')) return;
    const job = new AbortController();
    this.job = job;
    this.publish({ working: 'comparing' });
    const result = await this.access.read({ kind: 'active' }).catch(() => ({ state: 'unavailable' as const }));
    if (!this.owns(job)) return;
    if (result.state === 'retired') return this.clear();
    this.job = undefined;
    if (result.state !== 'page') return this.publish({ recent: 'failed', working: undefined });
    const excerpts = new Set(result.page.items.map((item) => item.excerpt));
    const matches = new Set(
      this.value.review!.rows.filter((row) => recentMatch(excerpts, row)).map((row) => row.number),
    );
    this.publish({ recent: { matches, checked: result.page.items.length }, working: undefined });
  }

  page(number: number) {
    if (this.editable()) this.publish({ page: number });
  }
  visible() {
    const start = (this.value.page - 1) * memoPortableLimit;
    return this.value.review?.rows.slice(start, start + memoPortableLimit) ?? [];
  }
  includeSource(value: boolean) {
    if (this.editable()) this.publish({ includeSource: value });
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
    const sourceSaved = new Set(this.value.sourceSaved);
    if (state === 'saved' && this.value.includeSource) sourceSaved.add(row.number);
    this.publish({ selected, sourceSaved, results: new Map(this.value.results).set(row.number, state) });
  }

  /** One explicit page, one submitted command at a time. Stop never discards a late acknowledgement. */
  async save(onImported: () => void) {
    if (this.job || !this.value.review || !this.active()) return;
    const previous = this.retry;
    const rows = previous ? [previous.row] : this.visible().filter((row) => this.value.selected.has(row.number));
    if (!rows.length) return;
    const job = new AbortController();
    this.job = job;
    let changed = false;
    this.publish({ working: 'saving', stopped: false });
    for (const row of rows) {
      if (!this.owns(job) || job.signal.aborted) break;
      this.publish({ current: row.number });
      let intent = previous?.intent;
      if (!intent) {
        let body;
        try {
          body = importBody(row, this.value.includeSource);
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
          change: { kind: 'create', body },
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
    this.publish({ working: undefined, current: undefined, stopped: job.signal.aborted });
    if (changed) onImported();
  }
}
