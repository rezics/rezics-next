import type { QueryClient } from '@tanstack/react-query';
import { readWithin } from '../kernel/read-deadline';
import { privateReaderHeaders } from './private-reader-origin';
import { createModerationIntent } from './command-intent';
import type {
  CatalogueReportActionInput,
  CatalogueReportActionResult,
  CatalogueReportCommand,
} from './catalogue-reports-actions';
import {
  catalogueReportsReadKey,
  type CatalogueAccountInspection,
  type CatalogueManuscriptInspection,
  type CatalogueReport,
  type CatalogueReportsRead,
  type CatalogueReportsReader,
  type CatalogueSubjectRead,
  type CatalogueSubjectResult,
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
      manuscript?: CatalogueManuscriptState;
      reason: string;
      action: CatalogueReportsActionState;
      command?: CatalogueReportsCommandContext | null;
    };
export type CatalogueSubjectState =
  | { state: 'idle' | 'loading' }
  | CatalogueSubjectResult
  | { state: 'changed'; visibility: 'visible' | 'hidden' | 'taken_down' };
export function canRequestRestore(report: CatalogueReport, subject: CatalogueSubjectState) {
  return (
    report.target.kind === 'subject' &&
    (report.outcome === 'actioned' || (report.outcome === null && report.canDismiss !== false)) &&
    ((subject.state === 'unavailable' && subject.canRequestRestore === true) ||
      (subject.state === 'changed' && subject.visibility !== 'visible'))
  );
}

type CatalogueManuscriptState =
  | { state: 'idle' | 'loading' | 'error' }
  | ({ state: 'loaded' } & CatalogueManuscriptInspection);
type CatalogueAccountState =
  | { state: 'idle' | 'loading' | 'error' }
  | ({ state: 'loaded' } & CatalogueAccountInspection);
const outcomeDelays = [1500, 3000, 6000];
type OutcomeCheck = { state: 'checking' | 'unavailable' } | { state: 'waiting'; attempt: number };

export type CatalogueReportsActionState =
  | { state: 'idle' | 'sending' | 'invalid' }
  | { state: 'uncertain' }
  | { state: 'failed'; reason: Exclude<CatalogueReportActionResult, { ok: true }>['state'] }
  | { state: 'confirmed'; check?: OutcomeCheck; result: Extract<CatalogueReportActionResult, { ok: true }>['result'] };

export type CatalogueReportsCommandContext = {
  targetLabel?: string;
  report: CatalogueReport;
  input: CatalogueReportActionInput;
};

export function catalogueOutcomeDelay(action: CatalogueReportsActionState) {
  return action.state === 'confirmed' && action.check?.state === 'waiting'
    ? (outcomeDelays[action.check.attempt] ?? null)
    : null;
}

export function catalogueActionLocked(
  action: CatalogueReportsActionState,
  context: CatalogueReportsCommandContext | null | undefined,
  report: CatalogueReport | undefined,
) {
  if (action.state === 'sending' || action.state === 'uncertain' || action.state === 'failed') return true;
  if (action.state !== 'confirmed') return false;
  if (!context || !report || report.id === context.report.id) return true;
  // A target change can affect every report for that same Subject or manuscript.
  return (
    action.result.kind !== 'dismissed' &&
    report.target.kind === context.report.target.kind &&
    report.target.id === context.report.target.id
  );
}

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
  // A failed refresh can retry the same queue. Only a fresh result may select this ID again.
  let retrySelection: string | null = null;
  let subject: CatalogueSubjectState = { state: 'idle' };
  let account: CatalogueAccountState = { state: 'idle' };
  let manuscript: CatalogueManuscriptState = { state: 'idle' };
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
    retrySelection = null;
    subject = { state: 'idle' };
    account = { state: 'idle' };
    manuscript = { state: 'idle' };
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
      manuscript:
        manuscript.state === 'loaded' && !owner.canCommand()
          ? { ...manuscript, canDismiss: false, canTakeDown: false }
          : manuscript,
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
    manuscript = { state: 'idle' };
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
        item.id === fresh.id && !(item.outcome !== null && fresh.outcome === null)
          ? {
              ...item,
              ...(fresh.target.kind === 'manuscript' ? { reason: fresh.reason, evidence: fresh.evidence } : {}),
              outcome: fresh.outcome,
              resolvedAt: fresh.resolvedAt,
            }
          : item,
      );
  }

  async function select(reportId: string) {
    if (!owner.isCurrent()) return;
    const report = reports.find((item) => item.id === reportId);
    if (!report) return;
    const attempt = ++selectionGeneration;
    const ticket = owner.ticket();
    selectedId = reportId;
    const kind = report.target.kind;
    subject = { state: kind === 'subject' ? 'loading' : 'idle' };
    manuscript =
      kind === 'manuscript'
        ? report.manuscriptInspection && initialReportId === reportId
          ? { state: 'loaded', ...report.manuscriptInspection }
          : { state: 'loading' }
        : { state: 'idle' };
    account =
      kind === 'account'
        ? report.accountInspection
          ? { state: 'loaded', ...report.accountInspection }
          : { state: 'loading' }
        : { state: 'idle' };
    reason = '';
    if (actionState.state === 'invalid') actionState = { state: 'idle' };
    identity.changed();
    publish();
    if (account.state === 'loaded' || manuscript.state === 'loaded') return;
    try {
      if (kind === 'account' || kind === 'manuscript') {
        const current = await readPage({ reportId, targetKind: kind });
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.reportId !== reportId || current.targetKind !== kind || !(await owner.accepts(current)))
          return owner.retire();
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.result.state === 'error') {
          if (kind === 'account') account = { state: 'error' };
          else manuscript = { state: 'error' };
        } else {
          const fresh = current.result.reports[0];
          if (
            current.result.state !== 'loaded' ||
            current.result.reports.length !== 1 ||
            fresh?.id !== reportId ||
            fresh.target.kind !== kind ||
            fresh.target.id !== report.target.id ||
            fresh.revisionId !== report.revisionId
          )
            return owner.retire();
          if (kind === 'account' && fresh.accountInspection) account = { state: 'loaded', ...fresh.accountInspection };
          else if (kind === 'manuscript' && fresh.manuscriptInspection)
            manuscript = { state: 'loaded', ...fresh.manuscriptInspection };
          else return owner.retire();
          mergeOutcome(fresh);
        }
      } else {
        const current = await readSubject(report.target.id, report.id);
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.subjectId !== report.target.id || !(await owner.accepts(current))) return owner.retire();
        if (!owner.owns(ticket) || attempt !== selectionGeneration) return;
        if (current.result.state !== 'error' && current.result.report) mergeOutcome(current.result.report);
        subject = current.result;
      }
    } catch {
      if (owner.owns(ticket) && attempt === selectionGeneration) {
        if (kind === 'account') account = { state: 'error' };
        else if (kind === 'manuscript') manuscript = { state: 'error' };
        else subject = { state: 'error' };
      }
    }
    if (owner.owns(ticket) && attempt === selectionGeneration) publish();
  }

  async function reload() {
    if (!owner.isCurrent() || pageRecoveryLoading) return;
    if (actionState.state === 'sending' || actionState.state === 'uncertain') return;
    const cursor = initial.cursor ?? undefined;
    const attempt = ++pageGeneration;
    const ticket = owner.ticket();
    const retainedReportId = selectedId ?? retrySelection;
    retrySelection = retainedReportId;
    selectionGeneration++;
    selectedId = null;
    subject = { state: 'idle' };
    account = { state: 'idle' };
    manuscript = { state: 'idle' };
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
      if (page.result.state !== 'error') retrySelection = null;
      clearPage(page.result, retainedReportId);
    } catch {
      if (owner.owns(ticket) && attempt === pageGeneration) {
        pageRecoveryLoading = false;
        result = { state: 'error', reports: [], next: null };
        publish();
      }
    }
  }

  async function checkOutcome(receipt: CatalogueReportsActionState, attempt: number) {
    if (
      !owner.isCurrent() ||
      !initial.readerOrigin ||
      receipt !== actionState ||
      receipt.state !== 'confirmed' ||
      !commandContext
    )
      return;
    const context = commandContext;
    const original = context.report;
    const kind = original.target.kind === 'manuscript' ? 'manuscript' : undefined;
    const reportId = original.id;
    const checking = { ...receipt, check: { state: 'checking' as const } };
    actionState = checking;
    const ticket = owner.ticket();
    const active = () => owner.owns(ticket) && commandContext === context && actionState === checking;
    publish();
    try {
      const headers = await privateReaderHeaders(
        initial.readerOrigin,
        catalogueReportsReadKey(undefined, reportId, kind),
      );
      if (!active()) return;
      const current = await readWithin(
        (signal) => readPage(kind ? { reportId, targetKind: kind } : { reportId }, { headers, signal }),
        undefined,
        10_000,
      );
      if (!active()) return;
      if (
        current.readerBinding?.retired ||
        current.reportId !== reportId ||
        current.cursor !== null ||
        current.targetKind !== kind ||
        !(await owner.accepts(current))
      )
        return owner.retire();
      if (!active()) return;
      if (current.result.state === 'error') throw new Error('Report outcome unavailable');
      const fresh = current.result.reports[0];
      if (
        current.result.state !== 'loaded' ||
        current.result.reports.length !== 1 ||
        !fresh ||
        fresh.id !== reportId ||
        fresh.target.kind !== original.target.kind ||
        fresh.target.id !== original.target.id ||
        fresh.revisionId !== original.revisionId ||
        fresh.createdAt !== original.createdAt
      )
        return owner.retire();
      // The security receipt concerns the target. Only this exact report can supply the disposition.
      const previous = reports.find((item) => item.id === reportId);
      if (!previous || (previous.outcome !== null && previous.outcome !== fresh.outcome)) return owner.retire();
      const report = { ...original, outcome: fresh.outcome, resolvedAt: fresh.resolvedAt };
      mergeOutcome(report);
      commandContext = { ...context, report };
      actionState = {
        state: 'confirmed',
        result: receipt.result,
        ...(fresh.outcome === null ? { check: { state: 'waiting' as const, attempt } } : {}),
      };
    } catch {
      if (!active()) return;
      actionState = { ...receipt, check: { state: 'unavailable' } };
    }
    publish();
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
      if (result.kind === 'dismissed' && input.action === 'dismiss' && result.reportId === input.reportId) {
        reports = reports.map((report) =>
          report.id === input.reportId ? { ...report, outcome: result.outcome } : report,
        );
        actionState = { state: 'confirmed', result };
      } else if (
        result.kind === 'taken-down' &&
        input.action === 'take-down' &&
        result.documentId === input.documentId
      ) {
        actionState = { state: 'confirmed', result };
      } else if (
        result.kind === 'visibility' &&
        (input.action === 'hide' || input.action === 'restore') &&
        result.subjectId === input.subjectId
      ) {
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
      if (actionState.state === 'confirmed') reason = '';
      if (
        actionState.state === 'confirmed' &&
        commandContext?.report.outcome === null &&
        (result.kind === 'taken-down' ||
          (result.kind === 'visibility' && input.action === 'hide' && result.visibility !== 'visible'))
      ) {
        await checkOutcome(actionState, 0);
        return;
      }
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
    checkOutcome(receipt: CatalogueReportsActionState) {
      if (
        receipt.state === 'confirmed' &&
        receipt.check?.state === 'waiting' &&
        catalogueOutcomeDelay(receipt) !== null
      )
        return checkOutcome(receipt, receipt.check.attempt + 1);
    },
    retryPage: () => (result.state === 'error' ? reload() : Promise.resolve()),
    refresh(receipt: CatalogueReportsCommandContext | null = null) {
      // A queue control rendered before a draft or command cannot consume the newer state.
      if (result.state !== 'loaded' || receipt !== commandContext || (!receipt && reason.length > 0))
        return Promise.resolve();
      if (actionState.state === 'confirmed' && actionState.check) {
        if (actionState.check.state === 'checking' || catalogueOutcomeDelay(actionState) !== null)
          return Promise.resolve();
        return checkOutcome(actionState, outcomeDelays.length);
      }
      return reload();
    },
    retrySubject: () => (selectedId ? select(selectedId) : Promise.resolve()),
    changeReason(value: string) {
      if (
        retired ||
        result.state !== 'loaded' ||
        catalogueActionLocked(
          actionState,
          commandContext,
          reports.find((item) => item.id === selectedId),
        )
      )
        return;
      reason = value;
      commandContext = null;
      identity.changed();
      actionState = { state: 'idle' };
      publish();
    },
    act(actionName: CatalogueReportActionInput['action'], reportId: string) {
      if (
        !owner.isCurrent() ||
        retired ||
        reportId !== selectedId ||
        catalogueActionLocked(
          actionState,
          commandContext,
          reports.find((item) => item.id === selectedId),
        )
      )
        return;
      const report = reports.find((item) => item.id === reportId);
      if (!report || report.outcome === 'withdrawn' || (actionName !== 'restore' && report.outcome !== null)) return;
      if (
        report.target.kind === 'account' &&
        (actionName !== 'dismiss' || account.state !== 'loaded' || !account.canDismiss)
      )
        return;
      if (report.target.kind === 'manuscript') {
        if (!owner.canCommand() || manuscript.state !== 'loaded' || !report.revisionId) return;
        if (
          actionName === 'dismiss'
            ? !manuscript.canDismiss
            : actionName !== 'take-down' || !manuscript.available || !manuscript.canTakeDown
        )
          return;
      } else if (actionName === 'take-down') return;
      if (actionName === 'dismiss' && report.canDismiss === false) return;
      if (actionName === 'restore' && !canRequestRestore(report, subject)) return;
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
          : actionName === 'take-down'
            ? {
                action: actionName,
                reportId: report.id,
                documentId: report.target.id,
                expectedRevisionId: report.revisionId!,
                reason: reason.trim(),
              }
            : { action: actionName, reportId: report.id, subjectId: report.target.id, reason: reason.trim() };
      const idempotencyKey = identity.keyFor(intent);
      command = Object.freeze({ ...intent, idempotencyKey }) as CatalogueReportActionInput;
      // The selected row can change before a receipt arrives. Retain only the
      // admitted label for this command, never a live link to another row.
      const targetLabel =
        report.target.kind === 'subject' && subject.state === 'loaded' && subject.subject.id === report.target.id
          ? subject.subject.label
          : report.target.kind === 'account' && account.state === 'loaded' && account.profile
            ? '@' + account.profile.handle
            : null;
      commandContext = Object.freeze({
        ...(targetLabel ? { targetLabel } : {}),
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
