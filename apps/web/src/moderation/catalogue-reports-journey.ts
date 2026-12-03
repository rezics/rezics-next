import type { QueryClient } from '@tanstack/react-query';
import { createModerationIntent } from './command-intent';
import type {
  CatalogueReportActionInput,
  CatalogueReportActionResult,
  CatalogueReportCommand,
} from './catalogue-reports-actions';
import {
  catalogueReportsReadKey,
  type CatalogueAccountInspection,
  type CatalogueReport,
  type CatalogueReportsRead,
  type CatalogueReportsReader,
  type CatalogueSubjectRead,
  type CatalogueSubjectReader,
} from './catalogue-reports-read';
import { createPrivateReaderLifetime } from './private-reader-lifetime';

export type CatalogueReportsPageState =
  | { state: 'loading'; reports: []; next: null }
  | { state: 'denied'; reports: []; next: null }
  | { state: 'error'; reports: []; next: null }
  | { state: 'stale'; reports: []; next: null }
  | {
      state: 'loaded';
      reports: CatalogueReport[];
      next: string | null;
      selectedId: string | null;
      subject: CatalogueSubjectState;
      account?: CatalogueAccountState;
      reason: string;
      action: CatalogueReportsActionState;
      command?: CatalogueReportsCommandContext | null;
    };
export type CatalogueSubjectState =
  | { state: 'idle' | 'loading' | 'unavailable' | 'error' }
  | { state: 'loaded'; subject: { id: string; label: string; description: string | null; type: string } }
  | { state: 'changed'; visibility: 'visible' | 'hidden' | 'taken_down' };
type CatalogueAccountState =
  | { state: 'idle' | 'loading' | 'error' }
  | ({ state: 'loaded' } & CatalogueAccountInspection);
export type CatalogueReportsActionState =
  | { state: 'idle' | 'sending' | 'invalid' }
  | { state: 'uncertain' }
  | { state: 'failed'; reason: Exclude<CatalogueReportActionResult, { ok: true }>['state'] }
  | { state: 'confirmed'; result: Extract<CatalogueReportActionResult, { ok: true }>['result'] };

export type CatalogueReportsCommandContext = {
  report: CatalogueReport;
  input: CatalogueReportActionInput;
};

export type CatalogueReportsJourneyOptions = {
  cache: QueryClient;
  initial: CatalogueReportsRead;
  readPage: CatalogueReportsReader;
  readSubject: CatalogueSubjectReader;
  action: CatalogueReportCommand;
};

/** One private visit keeps browsed report state separate from its single retained exact command context. */
export function createCatalogueReportsJourney({
  cache,
  initial,
  readPage,
  readSubject,
  action,
}: CatalogueReportsJourneyOptions) {
  const initialReportId = initial.reportId ?? undefined;
  const targetKind = initial.targetKind;
  const owner = createPrivateReaderLifetime(
    cache,
    initial,
    catalogueReportsReadKey(initial.cursor ?? undefined, initialReportId, targetKind),
  );
  let result = initial.result;
  let reports = initial.result.state === 'loaded' ? initial.result.reports : [];
  let next = initial.result.state === 'loaded' ? initial.result.next : null;
  let selectedId = reports[0]?.id ?? null;
  let subject: CatalogueSubjectState = { state: 'idle' };
  let account: CatalogueAccountState = { state: 'idle' };
  let reason = '';
  let actionState: CatalogueReportsActionState = { state: 'idle' };
  let command: CatalogueReportActionInput | null = null;
  let commandContext: CatalogueReportsCommandContext | null = null;
  let pageRecoveryLoading = false;
  let pageGeneration = 0;
  let selectionGeneration = 0;
  let actionGeneration = 0;
  let retired = false;
  const identity = createModerationIntent();
  const listeners = new Set<() => void>();
  const publish = () => {
    for (const listener of listeners) listener();
  };
  const erase = () => {
    if (retired) return;
    retired = true;
    pageGeneration++;
    selectionGeneration++;
    actionGeneration++;
    reports = [];
    next = null;
    selectedId = null;
    subject = { state: 'idle' };
    account = { state: 'idle' };
    reason = '';
    command = null;
    commandContext = null;
    actionState = { state: 'idle' };
    pageRecoveryLoading = false;
    result = { state: 'denied', reports: [], next: null };
    identity.changed();
    publish();
  };
  const ownerUnsubscribe = owner.subscribe(() => {
    if (!owner.healthy()) erase();
    else publish();
  });

  function snapshot(): CatalogueReportsPageState {
    if (retired || !owner.healthy()) return { state: 'denied', reports: [], next: null };
    if (result.state === 'loaded' && !owner.available()) return { state: 'loading', reports: [], next: null };
    if (pageRecoveryLoading) return { state: 'loading', reports: [], next: null };
    if (result.state !== 'loaded') return { state: result.state, reports: [], next: null };
    return {
      state: 'loaded',
      reports,
      next,
      selectedId,
      subject,
      account,
      reason,
      action: actionState,
      command: commandContext,
    };
  }

  function clearPage(nextResult: CatalogueReportsRead['result'], retainedReportId?: string | null) {
    result = nextResult;
    reports = nextResult.state === 'loaded' ? nextResult.reports : [];
    next = nextResult.state === 'loaded' ? nextResult.next : null;
    selectedId = reports.find((report) => report.id === retainedReportId)?.id ?? reports[0]?.id ?? null;
    subject = { state: 'idle' };
    account = { state: 'idle' };
    reason = '';
    command = null;
    commandContext = null;
    actionState = { state: 'idle' };
    pageRecoveryLoading = false;
    identity.changed();
    publish();
    if (selectedId) void select(selectedId);
  }

  function mergeOutcome(fresh: CatalogueReport) {
    const confirmedDismissal =
      actionState.state === 'confirmed' &&
      actionState.result.kind === 'dismissed' &&
      actionState.result.reportId === fresh.id;
    if (!confirmedDismissal)
      reports = reports.map((item) =>
        item.id === fresh.id ? { ...item, outcome: fresh.outcome, resolvedAt: fresh.resolvedAt } : item,
      );
  }

  async function select(reportId: string) {
    if (!owner.isCurrent()) return;
    const report = reports.find((item) => item.id === reportId);
    if (!report) return;
    const attempt = ++selectionGeneration;
    const ticket = owner.ticket();
    selectedId = reportId;
    const isAccount = report.target.kind === 'account';
    subject = { state: isAccount ? 'idle' : 'loading' };
    account = isAccount
      ? report.accountInspection
        ? { state: 'loaded', ...report.accountInspection }
        : { state: 'loading' }
      : { state: 'idle' };
    reason = '';
    if (actionState.state === 'invalid') actionState = { state: 'idle' };
    identity.changed();
    publish();
    if (isAccount && report.accountInspection) return;
    try {
      if (isAccount) {
        const current = await readPage({ reportId, targetKind: 'account' });
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.reportId !== reportId || current.targetKind !== 'account' || !(await owner.accepts(current)))
          return owner.retire();
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.result.state === 'error') {
          account = { state: 'error' };
        } else {
          const fresh = current.result.reports[0];
          if (
            current.result.state !== 'loaded' ||
            current.result.reports.length !== 1 ||
            fresh?.id !== reportId ||
            fresh.target.kind !== 'account' ||
            fresh.target.id !== report.target.id ||
            !fresh.accountInspection
          )
            return owner.retire();
          mergeOutcome(fresh);
          account = { state: 'loaded', ...fresh.accountInspection };
        }
      } else {
        const current = await readSubject(report.target.id, report.id);
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.subjectId !== report.target.id || !(await owner.accepts(current))) return owner.retire();
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.result.state === 'loaded' && current.result.report) mergeOutcome(current.result.report);
        subject = current.result;
      }
    } catch {
      if (owner.owns(ticket) && attempt === selectionGeneration) {
        if (isAccount) account = { state: 'error' };
        else subject = { state: 'error' };
      }
    }
    if (owner.owns(ticket) && attempt === selectionGeneration) publish();
  }

  async function reload(cursor = initial.cursor ?? undefined) {
    if (!owner.isCurrent() || actionState.state === 'sending' || actionState.state === 'uncertain') return;
    const attempt = ++pageGeneration;
    const ticket = owner.ticket();
    const retainedReportId = targetKind === 'account' ? selectedId : null;
    selectionGeneration++;
    selectedId = null;
    subject = { state: 'idle' };
    account = { state: 'idle' };
    reason = '';
    actionState = { state: 'idle' };
    command = null;
    commandContext = null;
    result = { state: 'error', reports: [], next: null };
    reports = [];
    next = null;
    pageRecoveryLoading = true;
    publish();
    try {
      const selection = initialReportId === undefined ? (cursor ? { cursor } : {}) : { reportId: initialReportId };
      const page = await readPage(targetKind ? { ...selection, targetKind } : selection);
      if (!owner.owns(ticket) || attempt !== pageGeneration) return;
      if (
        page.cursor !== (cursor ?? null) ||
        (page.reportId ?? undefined) !== initialReportId ||
        page.targetKind !== targetKind ||
        !(await owner.accepts(page))
      )
        return owner.retire();
      if (!owner.owns(ticket) || attempt !== pageGeneration) return;
      clearPage(page.result, retainedReportId);
    } catch {
      if (owner.owns(ticket) && attempt === pageGeneration) {
        pageRecoveryLoading = false;
        result = { state: 'error', reports: [], next: null };
        publish();
      }
    }
  }

  async function send(input: CatalogueReportActionInput) {
    const ticket = owner.ticket();
    const attempt = ++actionGeneration;
    actionState = { state: 'sending' };
    publish();
    let outcome: CatalogueReportActionResult;
    try {
      outcome = await action(input);
    } catch {
      outcome = { ok: false, state: 'uncertain' };
    }
    if (!owner.owns(ticket) || attempt !== actionGeneration) return;
    if (outcome.ok) {
      const result = outcome.result;
      if (result.kind === 'dismissed' && result.reportId === input.reportId) {
        reports = reports.map((report) =>
          report.id === input.reportId ? { ...report, outcome: result.outcome } : report,
        );
        actionState = { state: 'confirmed', result };
      } else if (result.kind === 'visibility' && input.action !== 'dismiss' && result.subjectId === input.subjectId) {
        const selected = reports.find((report) => report.id === selectedId);
        if (selected?.target.id === result.subjectId) {
          selectionGeneration++;
          subject = { state: 'changed', visibility: result.visibility };
        }
        actionState = { state: 'confirmed', result };
      } else {
        actionState = { state: 'failed', reason: 'error' };
      }
      command = null;
      identity.changed();
    } else if (outcome.state === 'uncertain') {
      actionState = { state: 'uncertain' };
      command = input;
    } else {
      actionState = { state: 'failed', reason: outcome.state };
      command = null;
    }
    publish();
  }

  return {
    snapshot,
    serverSnapshot: () =>
      !initial.readerBinding?.retired && initial.readerOrigin && initial.result.state === 'loaded'
        ? {
            state: 'loaded' as const,
            reports: initial.result.reports,
            next: initial.result.next,
            selectedId: initial.result.reports[0]?.id ?? null,
            subject: { state: 'idle' as const },
            reason: '',
            action: { state: 'idle' as const },
            command: null,
          }
        : { state: 'loading' as const, reports: [], next: null },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    retire() {
      owner.retire();
      ownerUnsubscribe();
      erase();
    },
    isCurrent: () => !retired && owner.isCurrent(),
    select,
    retryPage: () => reload(initial.cursor ?? undefined),
    refresh: () => reload(initial.cursor ?? undefined),
    retrySubject: () => (selectedId ? select(selectedId) : Promise.resolve()),
    changeReason(value: string) {
      if (
        retired ||
        actionState.state === 'sending' ||
        actionState.state === 'uncertain' ||
        actionState.state === 'confirmed' ||
        actionState.state === 'failed'
      )
        return;
      reason = value;
      identity.changed();
      actionState = { state: 'idle' };
      publish();
    },
    act(actionName: 'dismiss' | 'hide' | 'restore', reportId: string) {
      if (
        !owner.isCurrent() ||
        retired ||
        reportId !== selectedId ||
        actionState.state === 'sending' ||
        actionState.state === 'uncertain' ||
        actionState.state === 'confirmed' ||
        actionState.state === 'failed'
      )
        return;
      const report = reports.find((item) => item.id === reportId);
      if (!report || report.outcome === 'withdrawn' || (actionName !== 'restore' && report.outcome !== null)) return;
      if (
        report.target.kind === 'account' &&
        (actionName !== 'dismiss' || account.state !== 'loaded' || !account.canDismiss)
      )
        return;
      if (actionName === 'hide' && subject.state !== 'loaded') return;
      if (actionName !== 'dismiss' && (!reason.trim() || Array.from(reason.trim()).length > 1024)) {
        actionState = { state: 'invalid' };
        publish();
        return;
      }
      const intent =
        actionName === 'dismiss'
          ? {
              action: actionName,
              reportId: report.id,
              ...(report.target.kind === 'subject' ? { subjectId: report.target.id } : {}),
            }
          : { action: actionName, reportId: report.id, subjectId: report.target.id, reason: reason.trim() };
      const idempotencyKey = identity.keyFor(intent);
      command = Object.freeze({ ...intent, idempotencyKey }) as CatalogueReportActionInput;
      commandContext = Object.freeze({
        report: Object.freeze({ ...report, target: Object.freeze({ ...report.target }) }),
        input: command,
      });
      void send(command);
    },
    retryAction() {
      if (!owner.isCurrent() || actionState.state !== 'uncertain' || !command) return;
      void send(command);
    },
  };
}
