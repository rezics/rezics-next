import {
  compareExcerpts,
  compareText,
  indexExcerpts,
  refill,
  type Comparison,
  type Matches,
} from './memo-import-overlap';
import { currentClock, interpretClock, type ClockChoice } from './memo-import-clock';
import { taskLayout } from './memo-import-tasks';
import { documentText } from '@rezics/document';
import type { RecordedCopy, RecordProposal } from './memo-import-record';
import type { MemoIntent, MemoOrganization, MemoOutcome, MemoReceipt } from './memo';
import type { OrganizationDraft } from './memo-organization';
import type { MemoOperations } from './memo-workspace';
import {
  importBody,
  copyTexts,
  importFailure,
  previewMemoImport,
  type ImportIssue,
  type ImportReview,
  type ImportRow,
} from './memo-import-preview';
import { memoPortableLimit } from './memo-portable-format';

type Result = 'review' | 'saved' | 'rejected' | 'unavailable' | 'limit' | 'uncertain';
export type ImportOptions = { source: boolean; organization: boolean; dates: boolean; links: boolean; titles: boolean };
type Edit = { draft: OrganizationDraft; organization: MemoOrganization | null };
type Copy = {
  links?: boolean;
  titles?: boolean;
  source: boolean;
  organization?: MemoOrganization | null;
  originalCapturedAt?: string;
};
export type ImportScope = 'all' | 'overlap' | 'issues' | 'remaining' | 'saved' | 'skipped' | 'recorded';
type State = {
  scope: ImportScope;
  group?: ImportRow[] | undefined;
  progress?: { read: number; total: number } | undefined;
  skipped: ReadonlySet<number>;
  batch?: ImportRow[] | undefined;
  review?: ImportReview;
  sourceFile?: File;
  restored?: boolean;
  recorded: ReadonlyMap<number, RecordedCopy>;
  issue?: ImportIssue;
  working?: 'reading' | 'comparing' | 'checking' | 'saving' | 'stopping' | undefined;
  comparison?: Comparison;
  compareFailed?: boolean;
  saved: ReadonlyMap<number, RecordedCopy & { copy: Copy }>;
  clocks: ReadonlyMap<number, ClockChoice>;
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
  skipped: new Set(),
  saved: new Map(),
  recorded: new Map(),
  clocks: new Map(),
  edits: new Map(),
  results: new Map(),
  options: { source: false, organization: false, dates: false, links: false, titles: true },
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
    const sourceFile = files.length === 1 ? files[0] : undefined;
    this.publish({ working: 'reading', progress: undefined });
    try {
      const review = await previewMemoImport(files, job.signal, (read, total) => {
        if (this.owns(job)) this.publish({ progress: { read, total } });
      });
      if (this.owns(job)) {
        this.value = empty();
        this.publish({
          review,
          ...(sourceFile && (review.browser || review.flomo || /\.zip$/i.test(sourceFile.name)) && { sourceFile }),
        });
      }
    } catch (error) {
      if (this.owns(job)) this.publish({ issue: importFailure(error), working: undefined });
    } finally {
      if (this.job === job) this.job = undefined;
    }
  }

  canResume() {
    const { review, group, selected, edits, saved, skipped, results, restored } = this.value;
    return (
      !!review &&
      !group &&
      !selected.size &&
      !edits.size &&
      !this.value.clocks.size &&
      !saved.size &&
      !skipped.size &&
      !results.size &&
      !restored &&
      !this.job &&
      !this.retry
    );
  }

  resume(proposal: RecordProposal) {
    if (
      !this.canResume() ||
      !this.active() ||
      proposal.review !== this.value.review ||
      !this.access.can('read') ||
      !this.access.can('list')
    )
      return;
    const { recorded, skipped, uncertain } = proposal;
    const results = new Map<number, Result>();
    for (const number of uncertain) results.set(number, 'review');
    this.publish({
      recorded,
      skipped,
      results,
      restored: true,
      page: 1,
      scope: [...uncertain].some((number) => !skipped.has(number))
        ? 'issues'
        : recorded.size + skipped.size < proposal.review.rows.length
          ? 'remaining'
          : 'all',
    });
  }

  async compare(restart = false) {
    if (!this.editable() || this.value.group || !this.access.can('list')) return;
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

  async check(row: ImportRow, next = false) {
    const { comparison, saved } = this.value;
    const prior = this.value.recorded.get(row.number);
    const copy = prior ?? saved.get(row.number);
    let candidates = comparison?.matches.get(row.number);
    if ((!copy && !candidates) || !this.editable() || !this.access.can('read')) return;
    const job = new AbortController();
    this.job = job;
    this.publish({ working: 'checking', current: row.number });
    const finish = (checked: Matches) => {
      this.job = undefined;
      const matches = new Map(comparison!.matches).set(row.number, checked);
      this.publish({ comparison: { ...comparison!, matches }, working: undefined, current: undefined });
    };
    if (!copy && candidates && next) {
      if (!candidates.later.length && candidates.resume) {
        if (!this.access.can('list')) return this.clear();
        const result = await this.access
          .read({ kind: 'active', cursor: candidates.resume })
          .catch(() => ({ state: 'unavailable' as const }));
        if (!this.owns(job)) return;
        if (result.state === 'retired' || !this.access.can('list') || !this.access.can('read')) return this.clear();
        if (result.state !== 'page') return finish({ ...candidates, interrupted: true });
        candidates = refill(candidates, row, result.page);
      }
      const [memo, ...later] = candidates.later;
      if (!memo) return finish(candidates);
      candidates = { ...candidates, current: { memo }, position: candidates.position + 1, later };
    }
    const expected = copy?.receipt ?? candidates!.current.memo;
    const result = await this.access
      .read({ kind: 'read', memoId: expected.memoId, resolveLinks: false })
      .catch(() => ({ state: 'unavailable' as const }));
    if (!this.owns(job)) return;
    if (result.state === 'retired' || !this.access.can('read')) return this.clear();
    if (copy) {
      let verified: RecordedCopy['verified'] = 'unavailable';
      let addedLine = false;
      if (result.state === 'missing') verified = 'changed';
      if (result.state === 'detail') {
        const detail = result.detail;
        const current =
          detail.memoId === expected.memoId &&
          detail.versionId === expected.versionId &&
          detail.revisionId === expected.revisionId;
        verified = current ? 'same' : 'changed';
        if (prior && current) {
          // A user-supplied address can point to a different current memo in this account.
          const variants = copyTexts(row, documentText(row.preview!.body));
          const match = variants.indexOf(documentText(detail.body));
          if (match < 0) verified = 'changed';
          else if (match >= 2) verified = taskLayout(detail.body) ? 'changed' : 'markers';
          else if (taskLayout(detail.body) !== taskLayout(row.preview!.body)) verified = 'changed';
          addedLine = match === 1 || match === 3;
        }
      }
      this.job = undefined;
      this.publish({
        ...(prior
          ? { recorded: new Map(this.value.recorded).set(row.number, { ...prior, verified, addedLine }) }
          : { saved: new Map(saved).set(row.number, { ...saved.get(row.number)!, verified }) }),
        working: undefined,
        current: undefined,
      });
    } else if (candidates) {
      finish({ ...candidates, current: compareText(row, candidates.current.memo, result) });
    }
  }

  /** Stage only unambiguous captures after an explicit comparison through the last active page. */
  nextGroup() {
    const { comparison, selected, group, results, edits, compareFailed } = this.value;
    if (this.value.review?.incomplete || group || selected.size || !comparison || comparison.next || compareFailed)
      return [];
    return this.rows('remaining')
      .filter(
        (row) =>
          row.preview &&
          !row.duplicate &&
          !row.repeatedBy &&
          !comparison.matches.has(row.number) &&
          !results.has(row.number) &&
          !edits.has(row.number) &&
          !this.value.clocks.has(row.number) &&
          !row.archived &&
          !row.reply &&
          !row.attachment &&
          !row.literal &&
          !row.orderedMarkers &&
          !row.invalidDate &&
          !row.invalidPin &&
          !row.omittedTags,
      )
      .slice(0, 100);
  }

  stage() {
    if (!this.editable()) return;
    const group = this.nextGroup();
    if (group.length)
      this.publish({ group, selected: new Set(group.map((row) => row.number)), page: 1, stopped: false });
  }

  leaveGroup() {
    if (this.editable()) this.publish({ group: undefined, selected: new Set(), scope: 'all', page: 1, stopped: false });
  }

  skip(row: ImportRow) {
    if (!this.editable() || this.value.recorded.has(row.number) || this.value.saved.has(row.number) || !row.preview)
      return;
    const skipped = new Set(this.value.skipped);
    const selected = new Set(this.value.selected);
    selected.delete(row.number);
    if (!skipped.delete(row.number)) skipped.add(row.number);
    const clocks = new Map(this.value.clocks);
    clocks.delete(row.number);
    this.value = { ...this.value, skipped, selected, clocks };
    this.publish(this.value.group ? {} : this.location());
  }

  private location(): Pick<State, 'page' | 'scope'> {
    const count = this.rows().length;
    return {
      page: count ? Math.min(this.value.page, Math.ceil(count / memoPortableLimit)) : 1,
      scope: count ? this.value.scope : 'all',
    };
  }

  scope(scope: ImportScope) {
    if (this.editable()) this.publish({ scope, page: 1 });
  }
  rows(scope = this.value.scope) {
    const { review, results, saved, comparison, skipped, recorded } = this.value;
    const rows = review?.rows ?? [];
    switch (scope) {
      case 'all':
        return rows;
      case 'overlap':
        return rows.filter((row) => row.duplicate || row.repeatedBy || comparison?.matches.has(row.number));
      case 'issues':
        return rows.filter(
          (row) => row.issue || (results.has(row.number) && !saved.has(row.number) && !skipped.has(row.number)),
        );
      case 'remaining':
        return rows.filter((row) => !saved.has(row.number) && !skipped.has(row.number) && !recorded.has(row.number));
      case 'recorded':
        return rows.filter((row) => recorded.has(row.number));
      case 'skipped':
        return rows.filter((row) => skipped.has(row.number));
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
    return (this.value.group ?? this.rows()).slice(start, start + memoPortableLimit);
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
  // The preview is one visible page, even when Save spans a staged group.
  clockRows() {
    const { review, selected, saved, recorded, skipped } = this.value;
    if (!review?.flomo) return [];
    return this.visible().filter(
      ({ number, wallClock, preview }) =>
        preview &&
        wallClock &&
        selected.has(number) &&
        !saved.has(number) &&
        !recorded.has(number) &&
        !skipped.has(number),
    );
  }

  assignClocks(rows: readonly { row: ImportRow; next: ClockChoice | undefined }[], reset: boolean) {
    if (!this.editable() || !rows.length || rows.length > memoPortableLimit) return false;
    const eligible = new Set(this.clockRows());
    const clocks = new Map(this.value.clocks);
    for (const { row, next } of rows) {
      if (!eligible.has(row)) return false;
      if (reset) clocks.delete(row.number);
      else {
        if (!next) return false;
        const choice = interpretClock(row.wallClock!, next.offset);
        if (!choice || choice.instant !== next.instant || choice.journalDay !== next.journalDay) return false;
        clocks.set(row.number, choice);
      }
    }
    this.publish({ clocks });
    return true;
  }

  copy(row: ImportRow): Copy {
    const { options, saved, edits } = this.value;
    const completed = saved.get(row.number);
    if (completed) return completed.copy;
    const copy: Copy = { source: options.source };
    if (row.browser?.title) copy.titles = options.titles;
    if (row.links) copy.links = options.links;
    const clock = this.value.clocks.get(row.number);
    if (clock) copy.originalCapturedAt = clock.instant;
    else if (options.dates && row.created) copy.originalCapturedAt = new Date(row.created).toISOString();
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
      if (
        !row.preview ||
        this.value.recorded.has(row.number) ||
        this.value.skipped.has(row.number) ||
        this.value.results.get(row.number) === 'saved'
      )
        continue;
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

  private finish(row: ImportRow, state: Result, receipt?: MemoReceipt) {
    const selected = new Set(this.value.selected);
    if (state !== 'unavailable') selected.delete(row.number);
    const prior = this.value.results.get(row.number);
    const results = new Map(this.value.results).set(
      row.number,
      prior === 'review' && state !== 'saved' && state !== 'uncertain' ? 'review' : state,
    );
    if (!receipt) return this.publish({ selected, results });
    const saved = new Map(this.value.saved).set(row.number, { copy: this.copy(row), receipt });
    const edits = new Map(this.value.edits);
    edits.delete(row.number);
    this.publish({ selected, results, saved, edits });
  }

  /** One explicit page or staged group, one submitted command at a time. Stop never discards a late acknowledgement. */
  async save(onImported: () => void) {
    if (this.job || !this.value.review || !this.active()) return;
    const previous = this.retry;
    const rows = previous
      ? [previous.row]
      : (this.value.group ?? this.visible()).filter((row) => this.value.selected.has(row.number));
    if (!rows.length || rows.some((row) => this.copy(row).organization === null)) return;
    if (
      !previous &&
      rows.some(({ number }) => {
        const clock = this.value.clocks.get(number);
        return clock && !currentClock(clock);
      })
    )
      return this.publish({});
    const job = new AbortController();
    this.job = job;
    let changed = false;
    // Filter membership can change with each acknowledgement. Keep the reviewed page through exact retry.
    const batch = previous ? this.value.batch : this.visible();
    this.publish({ batch, working: 'saving', stopped: false });
    for (const row of rows) {
      if (!this.owns(job) || job.signal.aborted) break;
      this.publish({ current: row.number });
      let intent = previous?.intent;
      if (!intent) {
        const { source, organization, originalCapturedAt, links, titles } = this.copy(row);
        let body;
        try {
          body = importBody(row, source, links, titles);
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
        this.finish(row, 'saved', result.receipt);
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
    const group = this.value.group;
    // A group can be launched from any of its pages. Bring the lost request or first unsent
    // selection back into view without changing the set of rows the writer reviewed.
    const resume = group?.findIndex((row) =>
      this.retry ? this.retry.row === row : this.value.selected.has(row.number),
    );
    this.publish({
      working: undefined,
      current: undefined,
      stopped: job.signal.aborted,
      ...(group
        ? {
            batch: undefined,
            ...(resume !== undefined && resume >= 0
              ? { page: 1 + Math.floor(resume / memoPortableLimit) }
              : { group: undefined, scope: 'all' as const, page: 1 }),
          }
        : !this.retry && { batch: undefined, ...this.location() }),
    });
    if (changed) onImported();
  }
}
