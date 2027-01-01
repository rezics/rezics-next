import type { Report } from './reports-read';
import { createReportReviewAction, type ReportQueueAction } from './reports-view-action';
import type { ReportActionFailure } from './report-actions';

export type BulkItemState = 'unattempted' | 'pending' | 'dismissed' | 'uncertain' | ReportActionFailure;
export type BulkItem = { reportId: string; position: number; state: BulkItemState };
export type BulkOutcome = Pick<BulkItem, 'position' | 'state'>;
export type BulkSnapshot = {
  selected: readonly string[];
  items: readonly BulkItem[];
  phase: 'selecting' | 'review' | 'running' | 'complete';
  refreshing: boolean;
  retired: boolean;
  hideCards: boolean;
  stale: boolean;
};

/** One rendered native page, with no discovery, persistence or batch transport. */
export function createReportsBulkAction(reports: readonly Report[], originalIsCurrent: () => boolean = () => true) {
  const loaded = reports.slice(0, 20);
  const eligible = new Set<string>();
  const seen = new Set<string>();
  for (const report of loaded) {
    if (seen.has(report.id)) eligible.delete(report.id);
    else if (report.id && report.outcome === null) eligible.add(report.id);
    seen.add(report.id);
  }
  const bulkOwned = new Set<string>();
  const individual = new Set<string>();
  const intents = new Map<string, ReturnType<typeof createReportReviewAction>>();
  const listeners = new Set<() => void>();
  let alive = true;
  let retired = false;
  let connection = {};
  const current = () => alive && !retired && originalIsCurrent();
  let active = true;
  let busy = false;
  let wait = false;
  let operation = 0;
  let failedRead: { operation: number; reportId: string } | undefined;
  let snapshot: BulkSnapshot = {
    selected: [],
    items: [],
    phase: 'selecting',
    refreshing: false,
    retired: false,
    hideCards: false,
    stale: false,
  };
  function update(patch: Partial<BulkSnapshot>) {
    if (!alive) return;
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  }
  function itemState(reportId: string, state: BulkItemState) {
    update({ items: snapshot.items.map((item) => (item.reportId === reportId ? { ...item, state } : item)) });
  }
  function canSelect() {
    return current() && active && snapshot.phase === 'selecting';
  }
  async function send(reportId: string, action: ReportQueueAction, retry: boolean, expected: number) {
    if (!current() || !active || operation !== expected) return false;
    const intent = intents.get(reportId)!;
    itemState(reportId, 'pending');
    const result = retry ? await intent.retry(action) : await intent.submit({ action: 'dismiss', reportId }, action);
    // The private native intent may settle, but an obsolete page cannot publish or continue it.
    if (!active || !current() || operation !== expected) return false;
    wait = result?.ok === false && result.wait === true;
    itemState(reportId, result?.ok ? 'dismissed' : (result?.state ?? 'error'));
    return result?.ok === true;
  }
  async function refresh(read?: () => Promise<void>) {
    if (
      !current() ||
      busy ||
      snapshot.refreshing ||
      !read ||
      snapshot.phase !== 'complete' ||
      snapshot.items.some((item) => item.state === 'pending' || item.state === 'uncertain')
    )
      return;
    active = false;
    operation++;
    // The queue checks for outstanding selections synchronously before rereading.
    // Release this finished selection, retaining every outcome if that read fails.
    update({ selected: [], hideCards: true, retired: true, refreshing: true, stale: false });
    try {
      await read();
    } catch {
      if (current()) update({ stale: true });
    } finally {
      if (current()) update({ refreshing: false });
    }
  }
  async function finish(read?: () => Promise<void>) {
    update({ phase: 'complete' });
    // A missing or changed report also invalidates this list, even if the first command stopped.
    // refresh keeps every uncertain intent in place for an explicit exact retry.
    if (
      !wait &&
      snapshot.items.some(({ state }) => state === 'dismissed' || state === 'conflict' || state === 'unavailable')
    )
      await refresh(read);
  }
  return {
    isCurrent: () => current() && active,
    generation: () => connection,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    needsDecision: () =>
      current() &&
      snapshot.selected.some(
        (id) => !snapshot.items.some((item) => item.reportId === id && item.state === 'dismissed'),
      ),
    unresolved: () =>
      current() && snapshot.items.some((item) => item.state === 'pending' || item.state === 'uncertain'),
    selectable(reportId: string) {
      return canSelect() && eligible.has(reportId) && !individual.has(reportId) && !bulkOwned.has(reportId);
    },
    toggle(reportId: string) {
      if (!canSelect() || !eligible.has(reportId) || individual.has(reportId) || bulkOwned.has(reportId)) return;
      const selected = snapshot.selected.includes(reportId)
        ? snapshot.selected.filter((id) => id !== reportId)
        : [...snapshot.selected, reportId].slice(0, 20);
      update({ selected, items: [] });
    },
    selectLoaded() {
      if (canSelect())
        update({ selected: [...eligible].filter((id) => !individual.has(id) && !bulkOwned.has(id)), items: [] });
    },
    clear() {
      if (canSelect()) update({ selected: [], items: [] });
    },
    review() {
      if (canSelect() && snapshot.selected.length)
        update({ phase: 'review', selected: [...eligible].filter((id) => snapshot.selected.includes(id)) });
    },
    cancel() {
      if (current() && active && snapshot.phase === 'review') update({ phase: 'selecting' });
    },
    async confirm(action: ReportQueueAction, read?: () => Promise<void>) {
      if (!current() || !active || busy || snapshot.phase !== 'review') return;
      busy = true;
      const expected = operation;
      const items = loaded.flatMap((report, index): BulkItem[] =>
        snapshot.selected.includes(report.id)
          ? [{ reportId: report.id, position: index + 1, state: 'unattempted' }]
          : [],
      );
      for (const item of items) {
        intents.set(
          item.reportId,
          createReportReviewAction(
            () => current() && active,
            () => connection,
          ),
        );
        bulkOwned.add(item.reportId);
      }
      update({ phase: 'running', items });
      try {
        for (const item of items) {
          if (!active || !current() || !(await send(item.reportId, action, false, expected))) break;
        }
      } finally {
        busy = false;
      }
      if (!active || !current() || operation !== expected) return;
      await finish(read);
    },
    async retry(reportId: string, action: ReportQueueAction, read?: () => Promise<void>) {
      if (
        !current() ||
        !active ||
        busy ||
        snapshot.phase !== 'complete' ||
        !snapshot.items.some((item) => item.reportId === reportId && item.state === 'uncertain')
      )
        return;
      busy = true;
      const expected = operation;
      update({ phase: 'running' });
      try {
        await send(reportId, action, true, expected);
      } finally {
        busy = false;
      }
      if (!active || !current() || operation !== expected) return;
      await finish(read);
    },
    refresh,
    // A failed individual read keeps commands locked. Only its original row can repeat the read.
    canRetryRead(reportId: string) {
      return current() && failedRead?.operation === operation && failedRead.reportId === reportId;
    },
    async read(read: () => Promise<void>, reportId?: string) {
      if (!current()) return;
      const expected = operation + 1;
      active = false;
      operation++;
      update({ retired: true });
      try {
        await read();
      } catch (error) {
        if (reportId && current() && operation === expected) failedRead = { operation, reportId };
        throw error;
      }
      if (current() && operation === expected) {
        active = true;
        update({ retired: false });
      }
    },
    claimIndividual(reportId: string) {
      if (
        !current() ||
        !active ||
        snapshot.selected.includes(reportId) ||
        bulkOwned.has(reportId) ||
        individual.has(reportId)
      )
        return false;
      individual.add(reportId);
      update({});
      return true;
    },
    releaseIndividual(reportId: string) {
      individual.delete(reportId);
      update({});
    },
    individualBlocked(reportId: string) {
      return !current() || !active || snapshot.selected.includes(reportId) || bulkOwned.has(reportId);
    },
    leave() {
      active = false;
      operation++;
      update({ selected: [], items: [], retired: true, hideCards: true });
    },
    attach() {
      if (retired) return;
      alive = true;
      active = !snapshot.retired;
    },
    detach() {
      connection = {};
      active = false;
      alive = false;
      operation++;
    },
    retire() {
      connection = {};
      retired = true;
      active = false;
      alive = false;
      operation++;
      listeners.clear();
    },
  };
}
export type ReportsBulkAction = ReturnType<typeof createReportsBulkAction>;
