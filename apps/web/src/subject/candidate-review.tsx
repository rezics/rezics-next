import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { StatementReferenceGroups } from '../features/catalogue/statement-reference-groups';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { Link } from '@tanstack/react-router';
import { useCandidateWork, type CandidateWork } from './candidate-lifetime';
import { ContextComparisonView } from '../features/catalogue/context-curation-view';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { CandidateValue, pageText } from '../features/pages/data';
import { webUrl } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { subjectHref } from './subject-href';
import { candidateCanSelect, editCandidateDraft, refreshCandidateDraft, type CandidateDraft } from './candidate-draft';
import {
  candidateContext,
  candidateSourceRecords,
  nativeOperationAvailability,
  publicCandidateSelection,
  publicSlotStatements,
  type Candidate,
  type CandidateCommand,
  type CandidateFailure,
  type CandidateRead,
  type CandidateResult,
  type CandidateSlot,
} from './candidates';
import { ContributionLifecycle } from '../features/catalogue/contribution-lifecycle-view';
import type {
  ContributionAddress,
  ContributionAvailability,
  ContributionCommand,
  ContributionResult,
} from '../features/catalogue/contribution-lifecycle';
import { isRejectedEditionDate } from './correction-resubmission';

export type CandidateTransport = {
  /** Explicit fixture observation; production inherits the prepared session boundary. */
  reader?: string;
  read: (property?: string, cursor?: string, session?: string, work?: CandidateWork) => Promise<CandidateRead>;
  confirm: (command: CandidateCommand, work?: CandidateWork) => Promise<CandidateResult>;
};

/** Session BFF for own-contribution delete/restore. Native author evidence remains authoritative. */
export type CandidateLifecycle = {
  change: (command: ContributionCommand, work: CandidateWork) => Promise<ContributionResult>;
  read: (address: ContributionAddress, work: CandidateWork) => Promise<ContributionAvailability>;
};

export type CandidateRepair = (
  candidate: Candidate,
  work: CandidateWork,
  session: string | undefined,
  trigger: HTMLButtonElement,
) => void;

/** A session-only region: the owning subject route mounts it only after sign-in hydration. */
export function CandidateReview(props: Omit<ComponentProps<typeof CandidateReviewLive>, 'work'>) {
  const { id, locale, initialProperty, exactCandidate, context, slot, returnHref, returnLabel, returnUnavailable } =
    props;
  const work = useCandidateWork(
    JSON.stringify([
      id,
      locale,
      initialProperty,
      exactCandidate,
      context,
      slot?.target,
      slot?.sameAs,
      slot?.key,
      returnHref,
      returnLabel,
      returnUnavailable,
    ]),
    props.transport.reader,
  );
  if (!work.live()) return null;
  return <CandidateReviewLive key={work.generation} {...props} work={work} />;
}

function CandidateReviewLive({
  id,
  locale,
  transport,
  lifecycle,
  onRepair,
  initialProperty,
  exactCandidate,
  context,
  slot,
  returnHref,
  returnLabel,
  returnUnavailable,
  requireActionObservation = false,
  documents,
  work,
}: {
  work: CandidateWork;
  id: string;
  locale: string;
  transport: CandidateTransport;
  lifecycle?: CandidateLifecycle;
  onRepair?: CandidateRepair | undefined;
  initialProperty?: string | undefined;
  exactCandidate?: string;
  context?: string;
  returnHref?: string;
  returnLabel?: string;
  returnUnavailable?: boolean;
  /** Used by the authored visit, whose commands have distinct mounted native operations. */
  requireActionObservation?: boolean;
  slot?: CandidateSlot | undefined;
  documents?: { public: unknown; candidates: unknown };
}) {
  const options = { locale: locale as never };
  const [opened, setOpened] = useState(!!(initialProperty && exactCandidate));
  const [read, setRead] = useState<CandidateRead>();
  const [property, setProperty] = useState(initialProperty ?? '');
  const [candidate, setCandidate] = useState<Candidate>();
  const [lifecycleCandidate, setLifecycleCandidate] = useState(exactCandidate);
  const [confirmation, setConfirmation] = useState<CandidateCommand['operation'] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, CandidateDraft>>({});
  const [modes, setModes] = useState<Record<string, 'inherit' | 'replace' | 'suppress'>>({});
  const isContextReview = !!context && context !== candidateContext;
  const mode = isContextReview ? (modes[property] ?? 'replace') : 'replace';
  const [busy, setBusy] = useState(false);
  const [requiresReload, setRequiresReload] = useState(false);
  const [failure, setFailure] = useState<CandidateFailure>();
  const [actionFailure, setActionFailure] = useState<'denied' | 'unavailable'>();
  const [result, setResult] = useState<CandidateResult & { ok: true }>();
  const confirmationTitle = useId();
  const confirmationRegion = useRef<HTMLElement>(null);
  const confirmationTrigger = useRef<HTMLButtonElement | null>(null);
  const restoreConfirmationFocus = useRef(false);
  const request = useRef<CandidateCommand | null>(null);
  const running = useRef(false);
  const session = useRef<string | undefined>(undefined);
  const openedTarget = useRef<string | null>(null);
  const target =
    initialProperty && exactCandidate
      ? JSON.stringify([id, initialProperty, exactCandidate, context, slot?.target, slot?.sameAs, slot?.key])
      : null;
  const current = read?.ok ? read : undefined;
  const acceptanceAvailability = current?.actions
    ? nativeOperationAvailability(current.actions.context, 'context:accept', 'subject.accept_candidate')
    : undefined;
  const rejectionAvailability = current?.actions
    ? nativeOperationAvailability(current.actions.context, 'context:accept', 'subject.reject_candidate')
    : undefined;
  const selectionAvailability = current?.actions
    ? nativeOperationAvailability(current.actions.context, 'context:adopt', 'subject.adopt')
    : undefined;
  const subjectActionUnavailable =
    !!context && !!current && (!current.actions || current.actions.subject.state !== 'available');
  const actionObservationRequired = requireActionObservation || !!context;
  const actionReadUnavailable =
    [acceptanceAvailability, rejectionAvailability, selectionAvailability].some(
      (availability) => availability === 'unavailable',
    ) || subjectActionUnavailable;
  const actionDenied = [acceptanceAvailability, rejectionAvailability, selectionAvailability].some(
    (availability) => availability === 'denied',
  );
  const actionAllowed = (operation: CandidateCommand['operation']) => {
    if (!actionObservationRequired) return true;
    if (actionFailure) return false;
    const action = operation === 'adopt' ? 'context:adopt' : 'context:accept';
    const operationId =
      operation === 'adopt'
        ? 'subject.adopt'
        : operation === 'accept'
          ? 'subject.accept_candidate'
          : 'subject.reject_candidate';
    return nativeOperationAvailability(current?.actions?.context, action, operationId) === 'allowed';
  };
  const actionProjectionUnavailable =
    actionObservationRequired &&
    (actionFailure === 'unavailable' ||
      (!!current &&
        (!current.actions ||
          current.actions.context.state !== 'available' ||
          (context && current.actions.subject.state !== 'available'))));
  const publicRead = isContextReview
    ? (result?.contextReview?.reading ?? current?.contextReview?.reading)
    : result
      ? result.public
      : current?.public;
  const draft = drafts[property];
  const maximum = current?.fields.find((field) => field.id === property)?.multivalued ? 32 : 1;
  const locked = busy || confirmation !== null || !!request.current || !!result;
  const safeReturnHref =
    returnHref && returnHref.startsWith('/') && !returnHref.startsWith('//') && !returnHref.includes('\\')
      ? returnHref
      : undefined;
  const publicStatements = isContextReview
    ? (result?.contextReview?.selected ?? current?.contextReview?.selected ?? []).filter(
        (statement) => statement.rank === 'normal' || statement.rank === 'preferred',
      )
    : publicRead
      ? publicSlotStatements(publicRead, property, slot)
      : [];
  // Public values outside this page remain choices. No page ever stands in for the whole selection.
  const choices = new Map(publicStatements.map((statement) => [statement.id, { statement, eligible: true }]));
  for (const item of current?.page?.candidates ?? [])
    choices.set(item.id, { statement: item.statement, eligible: candidateCanSelect(item) });
  const valid =
    (isContextReview && mode !== 'replace') ||
    (!!draft &&
      draft.selection.length <= maximum &&
      draft.selection.every((entry) => choices.get(entry.candidate)?.eligible));
  const action =
    confirmation === 'reject'
      ? m.candidate_reject({}, options)
      : confirmation === 'adopt'
        ? isContextReview
          ? m.context_adopt({}, options)
          : m.candidate_adopt({}, options)
        : m.candidate_accept({}, options);

  function withdrawPrivateReview() {
    session.current = undefined;
    request.current = null;
    setRead(undefined);
    setCandidate(undefined);
    setLifecycleCandidate(undefined);
    setConfirmation(null);
    setDrafts({});
    setResult(undefined);
  }

  function hasExactCandidate(value: Extract<CandidateRead, { ok: true }>, field: string) {
    return (
      !exactCandidate ||
      value.page?.candidates.some(
        (item) => item.id === exactCandidate && item.retracted === null && item.statement.property.id === field,
      )
    );
  }

  async function load(field = property, cursor?: string) {
    if (!work.live() || running.current || request.current) return;
    running.current = true;
    setOpened(true);
    setBusy(true);
    setFailure(undefined);
    setActionFailure(undefined);
    setConfirmation(null);
    setCandidate(undefined);
    setResult(undefined);
    try {
      const next = await transport.read(field || undefined, cursor, session.current, work);
      if (!work.live()) return;
      if (!next.ok) {
        setFailure(next);
        if (!isContextReview && (next.clearPrivate || next.reason === 'denied')) withdrawPrivateReview();
        else {
          setRead(undefined);
          if (next.reason === 'denied') setDrafts({});
        }
        return;
      }
      session.current = next.session ?? session.current;
      if (!hasExactCandidate(next, field)) {
        if (!isContextReview) withdrawPrivateReview();
        else {
          setRead(undefined);
          setCandidate(undefined);
        }
        setFailure({ ok: false, reason: 'unavailable' });
        return;
      }
      setRead(
        cursor && current?.page && next.page
          ? {
              ...next,
              page: {
                ...next.page,
                candidates: [
                  ...new Map(
                    [...current.page.candidates, ...next.page.candidates].map((item) => [item.id, item]),
                  ).values(),
                ],
              },
            }
          : next,
      );
      if (!cursor) setRequiresReload(false);
      if (isContextReview)
        setModes((previous) => ({
          ...previous,
          [field]:
            previous[field] ??
            next.page?.adoption?.mode ??
            (next.contextReview?.context.kind === 'community'
              ? (next.contextReview.context.defaults[field] ?? 'inherit')
              : 'replace'),
        }));
      if (field)
        setDrafts((previous) => ({
          ...previous,
          [field]: refreshCandidateDraft(
            previous[field],
            next.contextReview
              ? next.contextReview.selected.flatMap((statement) =>
                  statement.rank === 'normal' || statement.rank === 'preferred'
                    ? [{ candidate: statement.id, rank: statement.rank }]
                    : [],
                )
              : publicCandidateSelection(next.public, field, slot),
          ),
        }));
      if (exactCandidate) {
        setLifecycleCandidate(exactCandidate);
        setCandidate(next.page?.candidates.find((item) => item.id === exactCandidate && item.retracted === null));
      }
    } catch {
      if (!work.live()) return;
      setRead(undefined);
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!work.live()) return;
      setBusy(false);
      running.current = false;
    }
  }

  useEffect(() => {
    if (!work.live()) return;
    if (!target) {
      openedTarget.current = null;
      return;
    }
    if (openedTarget.current === target || running.current || request.current) return;
    // An explicit exact-target handoff requests this same bounded read. Keep its identity across
    // rerenders/StrictMode, and defer retargeting until an active read or frozen command finishes.
    openedTarget.current = target;
    setProperty(initialProperty!);
    void load(initialProperty);
  });

  useEffect(() => {
    if (!work.live()) return;
    if (confirmation) confirmationRegion.current?.focus();
    else if (restoreConfirmationFocus.current) {
      restoreConfirmationFocus.current = false;
      confirmationTrigger.current?.focus();
    }
  }, [confirmation]);

  function openConfirmation(operation: CandidateCommand['operation'], trigger: HTMLButtonElement) {
    if (!work.live() || locked || requiresReload || running.current || request.current) return;
    confirmationTrigger.current = trigger;
    setConfirmation(operation);
  }

  function cancelConfirmation() {
    if (!work.live() || running.current || request.current) return;
    restoreConfirmationFocus.current = true;
    setConfirmation(null);
  }

  async function confirm() {
    const selectedAvailability =
      confirmation === 'accept'
        ? acceptanceAvailability
        : confirmation === 'reject'
          ? rejectionAvailability
          : selectionAvailability;
    if (
      !work.live() ||
      !current?.page ||
      !confirmation ||
      running.current ||
      requiresReload ||
      (confirmation === 'adopt' ? !valid : !candidate) ||
      (actionObservationRequired && (selectedAvailability !== 'allowed' || subjectActionUnavailable)) ||
      (selectedAvailability !== undefined && selectedAvailability !== 'allowed')
    )
      return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      let prepared = current;
      if (actionObservationRequired && !request.current) {
        const latest = await transport.read(property, undefined, session.current, work);
        if (!work.live()) return;
        if (!latest.ok) {
          if (!isContextReview && (latest.clearPrivate || latest.reason === 'denied')) withdrawPrivateReview();
          setActionFailure(latest.reason === 'denied' ? 'denied' : 'unavailable');
          restoreConfirmationFocus.current = true;
          setConfirmation(null);
          return;
        }
        if (!isContextReview && !hasExactCandidate(latest, property)) {
          withdrawPrivateReview();
          setFailure({ ok: false, reason: 'unavailable' });
          restoreConfirmationFocus.current = true;
          setConfirmation(null);
          return;
        }
        session.current = latest.session ?? session.current;
        setRead(latest);
        setActionFailure(undefined);
        const latestCandidate = latest.page?.candidates.find((item) => item.id === candidate?.id);
        const changedHead =
          confirmation === 'adopt'
            ? latest.page?.adoption?.head !== current.page.adoption?.head
            : !latestCandidate || latestCandidate.head !== candidate?.head || latestCandidate.retracted !== null;
        if (changedHead) {
          setFailure({ ok: false, reason: 'stale' });
          setCandidate(latestCandidate);
          setRequiresReload(true);
          restoreConfirmationFocus.current = true;
          setConfirmation(null);
          return;
        }
        prepared = latest;
        const latestAvailability = nativeOperationAvailability(
          latest.actions?.context,
          confirmation === 'adopt' ? 'context:adopt' : 'context:accept',
          confirmation === 'adopt'
            ? 'subject.adopt'
            : confirmation === 'accept'
              ? 'subject.accept_candidate'
              : 'subject.reject_candidate',
        );
        const latestSubjectUnavailable = !!context && (!latest.actions || latest.actions.subject.state !== 'available');
        if (latestSubjectUnavailable || latestAvailability !== 'allowed') {
          const unavailable = latestSubjectUnavailable || latestAvailability === 'unavailable';
          setActionFailure(unavailable ? 'unavailable' : 'denied');
          restoreConfirmationFocus.current = true;
          setConfirmation(null);
          return;
        }
      }
      request.current ??= freezeCommand({
        id,
        expectedReader: work.reader,
        property,
        // Adoption uses selection; candidate is retained for compatibility with existing scalar callers.
        candidate: candidate?.id ?? draft?.selection[0]?.candidate ?? id,
        operation: confirmation,
        head: confirmation === 'adopt' ? (prepared.page?.adoption?.head ?? null) : candidate!.head,
        key: crypto.randomUUID(),
        ...(confirmation === 'adopt'
          ? { selection: isContextReview && mode !== 'replace' ? [] : structuredClone(draft!.selection) }
          : {}),
        ...(session.current ? { session: session.current } : {}),
        ...(slot ? { slot: structuredClone(slot) } : {}),
        ...(context ? { context, mode } : {}),
      });
      const next = await transport.confirm(request.current, work);
      if (!work.live()) return;
      if (!next.ok) {
        setFailure(next);
        // An uncertain retry keeps the exact payload, old heads and key. A conflict never retries itself.
        if (next.reason !== 'unavailable') {
          setConfirmation(null);
          request.current = null;
          setRequiresReload(true);
        }
        if (!isContextReview && (next.clearPrivate || next.reason === 'denied')) withdrawPrivateReview();
        else if (next.reason === 'denied') {
          setRead(undefined);
          setCandidate(undefined);
          setDrafts({});
        }
      } else {
        session.current = next.session ?? session.current;
        setResult(next);
        if (isContextReview && next.contextRefreshFailed) {
          setRead(undefined);
          setCandidate(undefined);
        }
        setConfirmation(null);
        request.current = null;
        setRequiresReload(true);
      }
    } catch {
      if (!work.live()) return;
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!work.live()) return;
      setBusy(false);
      running.current = false;
    }
  }

  function edit(choice: string, rank: 'normal' | 'preferred' | null) {
    if (!work.live() || locked || !draft) return;
    setDrafts((previous) => ({ ...previous, [property]: editCandidateDraft(previous[property]!, choice, rank) }));
  }

  function state(item: Candidate) {
    if (item.retracted !== null) return m.candidate_retracted({}, options);
    if (item.decision === 'rejected') return m.candidate_rejected_state({}, options);
    if (publicStatements.some((statement) => statement.id === item.id))
      return isContextReview ? m.context_selected({}, options) : m.candidate_selected({}, options);
    if (item.rank === 'normal' || item.rank === 'preferred')
      return isContextReview ? m.context_pending({}, options) : m.candidate_pending({}, options);
    return item.decision === 'accepted' ? m.candidate_unselected({}, options) : m.candidate_unresolved({}, options);
  }

  const confirmationContent = confirmation && (
    <section
      ref={confirmationRegion}
      tabIndex={-1}
      aria-labelledby={confirmationTitle}
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
    >
      <ContentItemHeading level={4} id={confirmationTitle} className="font-semibold">
        {m.candidate_confirm_title({ action }, options)}
      </ContentItemHeading>
      <p className="text-sm">
        {confirmation === 'accept'
          ? isContextReview
            ? m.context_confirm_accept({}, options)
            : m.candidate_confirm_accept({}, options)
          : confirmation === 'reject'
            ? m.candidate_confirm_reject({}, options)
            : isContextReview && mode !== 'replace'
              ? m.context_empty_selection({}, options)
              : isContextReview
                ? m.context_confirm_replace({}, options)
                : m.candidate_confirm_replace({}, options)}
      </p>
      {!isContextReview && confirmation === 'adopt' && (
        <p className="text-sm">
          {m.candidate_confirm_head({ head: current?.page?.adoption?.head?.toString() ?? '—' }, options)}
        </p>
      )}
      {isContextReview && confirmation === 'adopt' && (
        <p>
          {mode === 'inherit'
            ? m.context_inherit({}, options)
            : mode === 'suppress'
              ? m.context_suppress({}, options)
              : m.context_replace({}, options)}
        </p>
      )}
      {confirmation === 'adopt' && (!isContextReview || mode === 'replace') && (
        <ul className="space-y-2">
          {draft?.selection.map((entry) => {
            const value = choices.get(entry.candidate);
            return (
              <li key={entry.candidate}>
                {value && (
                  <CandidateValue
                    snak={value.statement}
                    related={(current!.contextReview?.reading ?? current!.public).related}
                    locale={locale}
                    subject={id}
                    documents={documents?.candidates}
                  />
                )}
                <span className="ml-2 text-sm">
                  {entry.rank === 'preferred'
                    ? m.candidate_rank_preferred({}, options)
                    : m.candidate_rank_normal({}, options)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !!request.current} onClick={() => void confirm()}>
          {action}
        </Button>
        <Button
          variant="outline"

          disabled={busy || !!request.current}
          onClick={cancelConfirmation}
        >
          {m.candidate_cancel({}, options)}
        </Button>
      </div>
    </section>
  );

  return (
    <section
      id="candidate-review"
      aria-label={m.candidate_title({}, options)}
      className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 [overflow-wrap:anywhere] sm:p-6 [&_button]:h-auto [&_button]:min-h-7 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:text-start [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:[overflow-wrap:anywhere] max-md:[&_a]:inline-flex max-md:[&_a]:items-center pointer-coarse:[&_a]:inline-flex pointer-coarse:[&_a]:items-center [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-offset-2 [&_a]:focus-visible:outline-ring"
    >
      <div className="space-y-1">
        <ContentItemHeading level={2} className="text-xl font-semibold">
          {m.candidate_title({}, options)}
        </ContentItemHeading>
        <p className="text-sm text-muted-foreground">
          {isContextReview ? m.context_authority({}, options) : m.candidate_intro({}, options)}
        </p>
        {safeReturnHref && !busy && confirmation === null && !request.current && (
          <Link
            className="inline-flex items-center text-sm font-medium text-primary underline underline-offset-4"
            to={safeReturnHref as never}
            onClick={(event) => {
              if (!work.live() || busy || confirmation !== null || request.current) event.preventDefault();
            }}
          >
            {returnLabel ?? m.changes_return_to_changes()}
          </Link>
        )}
        {returnUnavailable && <p role="status">{m.candidate_unavailable({}, options)}</p>}
        {!actionObservationRequired && current && actionReadUnavailable && !result && (
          <div role="status" className="space-y-2">
            <p>{m.candidate_actions_unavailable({}, options)}</p>
            <Button
              variant="outline"

              disabled={busy || !!request.current}
              onClick={() => void load()}
            >
              {m.candidate_reload({}, options)}
            </Button>
          </div>
        )}
        {!actionObservationRequired && current?.actions && !actionReadUnavailable && actionDenied && (
          <p role="status">{m.candidate_denied({}, options)}</p>
        )}
        {actionObservationRequired && current && !actionProjectionUnavailable && !actionFailure && actionDenied && (
          <p role="status">{m.candidate_action_denied({}, options)}</p>
        )}
      </div>
      {!opened ? (
        <Button variant="outline" onClick={() => void load()}>
          {m.candidate_entry({}, options)}
        </Button>
      ) : (
        <>
          {busy && <p role="status">{m.candidate_loading({}, options)}</p>}
          {failure && (
            <div role="alert" className="space-y-2 rounded-lg border border-destructive/50 p-3">
              <p>
                {failure.reason === 'stale'
                  ? m.candidate_draft_stale({}, options)
                  : failure.reason === 'denied'
                    ? m.candidate_denied({}, options)
                    : failure.reason === 'invalid'
                      ? m.candidate_invalid({}, options)
                      : m.candidate_unavailable({}, options)}
              </p>
              <Button
                variant="outline"

                disabled={busy}
                onClick={() => void (request.current ? confirm() : load())}
              >
                {request.current ? m.candidate_retry({}, options) : m.candidate_reload({}, options)}
              </Button>
            </div>
          )}
          {(actionFailure || actionProjectionUnavailable) && (
            <div role="status" className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
              <p>
                {actionFailure === 'denied'
                  ? m.candidate_action_denied({}, options)
                  : m.candidate_actions_unavailable({}, options)}
              </p>
              <Button variant="outline" disabled={busy} onClick={() => void load()}>
                {m.candidate_reload({}, options)}
              </Button>
            </div>
          )}
          {result && (
            <div role="status" className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
              {result.contextRefreshFailed && <p>{m.context_read_unavailable({}, options)}</p>}
              <p>
                {isContextReview && confirmation === null && result.kind !== 'accepted' && result.kind !== 'rejected'
                  ? m.context_saved({}, options)
                  : result.kind === 'selected'
                    ? m.candidate_selection_confirmed({}, options)
                    : result.kind === 'accepted'
                      ? isContextReview
                        ? m.context_accepted({}, options)
                        : m.candidate_accepted({}, options)
                      : result.kind === 'rejected'
                        ? isContextReview
                          ? m.context_rejected({}, options)
                          : m.candidate_rejected({}, options)
                        : m.candidate_pending({}, options)}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {!isContextReview && result.kind === 'selected' && result.public && (
                  <a
                    className="underline underline-offset-4"
                    href={
                      subjectHref(
                        { id: result.public.subject.id, label: pageText(result.public.subject.labels, locale).text },
                        locale,
                      ).href
                    }
                  >
                    {m.candidate_view_public({}, options)}
                  </a>
                )}
                <Button variant="outline" disabled={busy} onClick={() => void load()}>
                  {m.candidate_reload({}, options)}
                </Button>
              </div>
            </div>
          )}
          {current && (
            <>
              {isContextReview && (
                <ContextComparisonView
                  read={result?.contextReview ? { ...current, contextReview: result.contextReview } : current}
                  property={property}
                  locale={locale}
                />
              )}
              <Field>
                <FieldLabel htmlFor="candidate-field">{m.candidate_field({}, options)}</FieldLabel>
                <SharedSelect.Select
                  value={property || null}
                  disabled={locked || !!exactCandidate || !!slot}
                  items={[
                    { value: null, label: m.candidate_choose_field({}, options) },
                    ...current.fields.map((field) => ({ value: field.id, label: field.label })),
                  ]}
                  onValueChange={(value) => {
                    if (!work.live()) return;
                    const field = value ?? '';
                    setProperty(field);
                    setLifecycleCandidate(exactCandidate && field === initialProperty ? exactCandidate : undefined);
                    void load(field);
                  }}
                >
                  <SharedSelect.SelectTrigger id="candidate-field" className="w-full">
                    <SharedSelect.SelectValue />
                  </SharedSelect.SelectTrigger>
                  <SharedSelect.SelectContent>
                    <SharedSelect.SelectGroup>
                      <SharedSelect.SelectItem value={null}>
                        {m.candidate_choose_field({}, options)}
                      </SharedSelect.SelectItem>
                      {current.fields.map((field) => (
                        <SharedSelect.SelectItem key={field.id} value={field.id}>
                          {field.label}
                        </SharedSelect.SelectItem>
                      ))}
                    </SharedSelect.SelectGroup>
                  </SharedSelect.SelectContent>
                </SharedSelect.Select>
              </Field>
              {current.page && (!isContextReview || !result) && (
                <>
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {isContextReview ? m.context_authority({}, options) : m.candidate_compare_hint({}, options)}
                    </p>
                    {(!current.page.candidates.length ||
                      (exactCandidate && !current.page.candidates.some((item) => item.id === exactCandidate))) && (
                      <p>{exactCandidate ? m.correction_exact_missing({}, options) : m.candidate_empty({}, options)}</p>
                    )}
                    {!candidate && (
                      <ul className="space-y-3">
                        {current.page.candidates
                          .filter((item) => !exactCandidate || item.id === exactCandidate)
                          .map((item) => (
                            <li key={item.id} className="min-w-0">
                              <ContentItemFrame as="div" className="min-w-0 space-y-3 p-3 sm:p-4" data-candidate-item>
                                <CandidateValue
                                  snak={item.statement}
                                  related={(current.contextReview?.reading ?? current.public).related}
                                  locale={locale}
                                  subject={id}
                                  documents={documents?.candidates}
                                />
                                <p className="text-sm text-muted-foreground">{state(item)}</p>
                                <CandidateProvenance candidate={item} read={current} locale={locale} />
                                <Button
                                  variant="outline"

                                  disabled={locked || item.retracted !== null}
                                  onClick={() => {
                                    if (!work.live()) return;
                                    setCandidate(item);
                                    setLifecycleCandidate(item.id);
                                  }}
                                >
                                  {m.candidate_review({}, options)}
                                </Button>
                              </ContentItemFrame>
                            </li>
                          ))}
                      </ul>
                    )}
                    {current.page.next && (
                      <Button
                        variant="outline"

                        disabled={locked || requiresReload}
                        onClick={() => void load(property, current.page!.next!)}
                      >
                        {m.candidate_more({}, options)}
                      </Button>
                    )}
                  </div>
                  {candidate && (
                    <div className="space-y-4">
                      <ContentItemHeading level={3} className="font-semibold">
                        {current.fields.find((field) => field.id === property)?.label}
                      </ContentItemHeading>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <ContentItemFrame
                          as="div"
                          className="min-w-0 space-y-2 rounded-lg bg-muted/40 p-3"
                          data-candidate-panel="current"
                        >
                          <ContentItemHeading level={4} className="text-sm font-semibold">
                            {isContextReview
                              ? m.context_selected_values({}, options)
                              : m.candidate_current({}, options)}
                          </ContentItemHeading>
                          {!publicRead ? (
                            <p>{m.candidate_public_unconfirmed({}, options)}</p>
                          ) : publicStatements.length ? (
                            publicStatements.map((statement) => (
                              <div key={statement.id}>
                                <CandidateValue
                                  snak={statement}
                                  related={publicRead.related}
                                  locale={locale}
                                  subject={id}
                                  documents={documents?.public}
                                />
                              </div>
                            ))
                          ) : (
                            <p>
                              {isContextReview ? m.context_no_values({}, options) : m.candidate_no_current({}, options)}
                            </p>
                          )}
                        </ContentItemFrame>
                        <ContentItemFrame
                          as="div"
                          className="min-w-0 space-y-2 rounded-lg border border-primary/40 p-3"
                          data-candidate-panel="proposed"
                        >
                          <ContentItemHeading level={4} className="text-sm font-semibold">
                            {m.candidate_proposed({}, options)}
                          </ContentItemHeading>
                          <CandidateValue
                            snak={candidate.statement}
                            related={(current.contextReview?.reading ?? current.public).related}
                            locale={locale}
                            subject={id}
                            documents={documents?.candidates}
                          />
                          <p className="text-sm text-muted-foreground">{state(candidate)}</p>
                          {candidate.statement.qualifiers.map((snak, index) => (
                            <div key={index}>
                              <span className="text-sm text-muted-foreground">
                                {pageText(current.names[snak.property.id], locale).text ||
                                  m.subject_value_unlabelled({}, options)}
                                :{' '}
                              </span>
                              <CandidateValue
                                snak={snak}
                                related={(current.contextReview?.reading ?? current.public).related}
                                locale={locale}
                              />
                            </div>
                          ))}
                          <CandidateProvenance candidate={candidate} read={current} locale={locale} />
                        </ContentItemFrame>
                      </div>
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap gap-2">
                          {onRepair &&
                            !isContextReview &&
                            candidate.id === exactCandidate &&
                            publicRead?.subject.type === 'bf:Instance' &&
                            isRejectedEditionDate(candidate) && (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={locked || requiresReload}
                                onClick={(event) => {
                                  if (work.live()) onRepair(candidate, work, session.current, event.currentTarget);
                                }}
                              >
                                {m.correction_title({}, options)}
                              </Button>
                            )}
                          {candidate.retracted === null &&
                            candidate.decision !== 'accepted' &&
                            actionAllowed('accept') && (
                              <Button
                                variant="outline"

                                disabled={
                                  locked ||
                                  requiresReload ||
                                  (!!context && (subjectActionUnavailable || acceptanceAvailability !== 'allowed')) ||
                                  acceptanceAvailability === 'denied' ||
                                  acceptanceAvailability === 'unavailable'
                                }
                                onClick={(event) => openConfirmation('accept', event.currentTarget)}
                              >
                                {m.candidate_accept({}, options)}
                              </Button>
                            )}
                          {candidate.retracted === null &&
                            candidate.decision !== 'rejected' &&
                            actionAllowed('reject') && (
                              <Button
                                variant="outline"

                                disabled={
                                  locked ||
                                  requiresReload ||
                                  (!!context && (subjectActionUnavailable || rejectionAvailability !== 'allowed')) ||
                                  rejectionAvailability === 'denied' ||
                                  rejectionAvailability === 'unavailable'
                                }
                                onClick={(event) => openConfirmation('reject', event.currentTarget)}
                              >
                                {m.candidate_reject({}, options)}
                              </Button>
                            )}
                          <Button
                            variant="outline"

                            disabled={locked}
                            onClick={() => work.live() && setCandidate(undefined)}
                          >
                            {m.candidate_back({}, options)}
                          </Button>
                        </div>
                        {confirmation !== 'adopt' && confirmationContent}
                      </div>
                    </div>
                  )}
                  {draft && (
                    <section
                      aria-label={
                        isContextReview ? m.context_draft({}, options) : m.candidate_selection_draft({}, options)
                      }
                      className="min-w-0"
                    >
                      <ContentItemFrame
                        as="div"
                        className="flex min-w-0 flex-col gap-3 p-3 sm:p-4"
                        data-candidate-draft
                      >
                        <ContentItemHeading level={3} className="font-semibold">
                          {isContextReview ? m.context_draft({}, options) : m.candidate_selection_draft({}, options)}
                        </ContentItemHeading>
                        {isContextReview && current.contextReview && (
                          <Field>
                            <FieldLabel htmlFor="context-mode">{m.context_mode({}, options)}</FieldLabel>
                            <SharedSelect.Select
                              value={mode}
                              disabled={locked || requiresReload}
                              items={[
                                { value: 'replace', label: m.context_replace({}, options) },
                                ...(current.contextReview.context.kind === 'community'
                                  ? [
                                      { value: 'inherit', label: m.context_inherit({}, options) },
                                      { value: 'suppress', label: m.context_suppress({}, options) },
                                    ]
                                  : []),
                              ]}
                              onValueChange={(value) => {
                                if (value !== null && work.live()) {
                                  setModes((previous) => ({ ...previous, [property]: value as typeof mode }));
                                }
                              }}
                            >
                              <SharedSelect.SelectTrigger id="context-mode">
                                <SharedSelect.SelectValue />
                              </SharedSelect.SelectTrigger>
                              <SharedSelect.SelectContent>
                                <SharedSelect.SelectGroup>
                                  <SharedSelect.SelectItem value="replace">
                                    {m.context_replace({}, options)}
                                  </SharedSelect.SelectItem>
                                  {current.contextReview.context.kind === 'community' && (
                                    <>
                                      <SharedSelect.SelectItem value="inherit">
                                        {m.context_inherit({}, options)}
                                      </SharedSelect.SelectItem>
                                      <SharedSelect.SelectItem value="suppress">
                                        {m.context_suppress({}, options)}
                                      </SharedSelect.SelectItem>
                                    </>
                                  )}
                                </SharedSelect.SelectGroup>
                              </SharedSelect.SelectContent>
                            </SharedSelect.Select>
                          </Field>
                        )}
                        <p className="text-sm text-muted-foreground">
                          {isContextReview && mode !== 'replace'
                            ? m.context_empty_selection({}, options)
                            : isContextReview
                              ? m.context_replace_hint({}, options)
                              : m.candidate_replace_hint({}, options)}
                        </p>
                        <p className="text-sm">{m.candidate_selection_limit({ limit: String(maximum) }, options)}</p>
                        {(!isContextReview || mode === 'replace') && (
                          <ul className="space-y-3">
                            {[...new Set([...choices.keys(), ...draft.selection.map((entry) => entry.candidate)])].map(
                              (choice) => {
                                const value = choices.get(choice);
                                const entry = draft.selection.find((entry) => entry.candidate === choice);
                                return (
                                  <li key={choice} className="min-w-0">
                                    <ContentItemFrame
                                      as="div"
                                      className="min-w-0 space-y-2 rounded-lg bg-muted/30 p-3"
                                      data-candidate-choice
                                    >
                                      <Field orientation="horizontal">
                                        <Checkbox
                                          id={`include-${choice}`}
                                          className="shrink-0"
                                          checked={!!entry}
                                          disabled={
                                            locked ||
                                            (!entry && (!value?.eligible || draft.selection.length >= maximum))
                                          }
                                          onCheckedChange={(checked) => edit(choice, checked ? 'normal' : null)}
                                        />
                                        <FieldLabel
                                          htmlFor={`include-${choice}`}
                                          className="min-w-0 flex-wrap [overflow-wrap:anywhere]"
                                        >
                                          <span>{m.candidate_include({}, options)}</span>
                                          {value ? (
                                            <CandidateValue
                                              snak={value.statement}
                                              related={(current.contextReview?.reading ?? current.public).related}
                                              locale={locale}
                                              subject={id}
                                              documents={documents?.candidates}
                                            />
                                          ) : (
                                            <span>{m.candidate_choice_unresolved({}, options)}</span>
                                          )}
                                        </FieldLabel>
                                      </Field>
                                      {entry && (
                                        <Field>
                                          <FieldLabel htmlFor={`rank-${choice}`}>
                                            {m.candidate_rank({}, options)}
                                          </FieldLabel>
                                          <SharedSelect.Select
                                            value={entry.rank}
                                            disabled={locked || !value?.eligible}
                                            items={[
                                              { value: 'normal', label: m.candidate_rank_normal({}, options) },
                                              { value: 'preferred', label: m.candidate_rank_preferred({}, options) },
                                            ]}
                                            onValueChange={(value) => {
                                              if (value !== null) edit(choice, value as 'normal' | 'preferred');
                                            }}
                                          >
                                            <SharedSelect.SelectTrigger id={`rank-${choice}`}>
                                              <SharedSelect.SelectValue />
                                            </SharedSelect.SelectTrigger>
                                            <SharedSelect.SelectContent>
                                              <SharedSelect.SelectGroup>
                                                <SharedSelect.SelectItem value="normal">
                                                  {m.candidate_rank_normal({}, options)}
                                                </SharedSelect.SelectItem>
                                                <SharedSelect.SelectItem value="preferred">
                                                  {m.candidate_rank_preferred({}, options)}
                                                </SharedSelect.SelectItem>
                                              </SharedSelect.SelectGroup>
                                            </SharedSelect.SelectContent>
                                          </SharedSelect.Select>
                                        </Field>
                                      )}
                                    </ContentItemFrame>
                                  </li>
                                );
                              },
                            )}
                          </ul>
                        )}
                        {!draft.selection.length && <p>{m.candidate_clear_selection({}, options)}</p>}
                        {!valid && <p role="status">{m.candidate_selection_invalid({}, options)}</p>}
                        {actionAllowed('adopt') && (
                          <Button
                            variant="outline"
                            className="self-start"
                            disabled={
                              locked ||
                              requiresReload ||
                              !valid ||
                              (!!context && (subjectActionUnavailable || selectionAvailability !== 'allowed')) ||
                              selectionAvailability === 'denied' ||
                              selectionAvailability === 'unavailable'
                            }
                            onClick={(event) => openConfirmation('adopt', event.currentTarget)}
                          >
                            {isContextReview ? m.context_adopt({}, options) : m.candidate_adopt({}, options)}
                          </Button>
                        )}
                        {confirmation === 'adopt' && confirmationContent}
                      </ContentItemFrame>
                    </section>
                  )}
                </>
              )}
              {lifecycle && property && lifecycleCandidate && (
                <ContributionLifecycle
                  address={{
                    id,
                    candidate: lifecycleCandidate,
                    property,
                    ...(session.current ? { session: session.current } : {}),
                  }}
                  locale={locale}
                  transport={{
                    change: (command) =>
                      work.live() ? lifecycle.change(command, work) : Promise.resolve({ ok: false, reason: 'denied' }),
                    read: (address) =>
                      work.live()
                        ? lifecycle.read(address, work)
                        : Promise.resolve({ subject: 'unavailable', candidate: 'unconfirmed', selected: null }),
                  }}
                  onClear={async () => {
                    if (!work.live()) return;
                    const withdrawn = lifecycleCandidate;
                    setCandidate((current) => (current?.id === withdrawn ? undefined : current));
                    setRead((current) => {
                      if (!current?.ok || !current.page) return current;
                      return {
                        ...current,
                        page: {
                          ...current.page,
                          candidates: current.page.candidates.filter((item) => item.id !== withdrawn),
                        },
                      };
                    });
                  }}
                />
              )}
            </>
          )}
          <Button
            variant="outline"

            disabled={locked}
            onClick={() => {
              if (!work.live()) return;
              setOpened(false);
              setRead(undefined);
              setCandidate(undefined);
              setResult(undefined);
              setFailure(undefined);
              setProperty(initialProperty ?? '');
            }}
          >
            {m.candidate_close({}, options)}
          </Button>
        </>
      )}
    </section>
  );
}

function CandidateProvenance({
  candidate,
  read,
  locale,
}: {
  candidate: Candidate;
  read: Extract<CandidateRead, { ok: true }>;
  locale: string;
}) {
  const options = { locale: locale as never };
  const source = candidate.source;
  const records = candidateSourceRecords(read.public.subject);
  const names: Record<string, string> = {
    bangumi: 'Bangumi',
    vndb: 'VNDB',
    openlibrary: 'Open Library',
    wikidata: 'Wikidata',
  };
  return (
    <div className="min-w-0 space-y-1 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
      <p>
        {m.candidate_source({}, options)}:{' '}
        {source && 'source' in source ? (names[source.source] ?? source.source) : m.candidate_editorial({}, options)}
      </p>
      {source && 'source' in source && (
        <details>
          <NativeDisclosureSummary className="min-h-7 cursor-pointer whitespace-normal [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            {m.candidate_provenance({}, options)}
          </NativeDisclosureSummary>
          <dl className="min-w-0 space-y-2 py-2">
            <div>
              <dt>{m.candidate_record({}, options)}</dt>
              <dd className="select-text font-mono [overflow-wrap:anywhere]" dir="ltr">
                {source.external_id}
              </dd>
            </div>
            <div>
              <dt>{m.candidate_source_revision({}, options)}</dt>
              <dd className="select-text font-mono [overflow-wrap:anywhere]" dir="ltr">
                {source.record_revision}
              </dd>
            </div>
            <div>
              <dt>{m.candidate_converter({}, options)}</dt>
              <dd className="select-text font-mono [overflow-wrap:anywhere]" dir="ltr">
                {source.converter_revision}
              </dd>
            </div>
          </dl>
        </details>
      )}
      <StatementReferenceGroups
        references={candidate.statement.references}
        locale={locale}
        label={(id) => pageText(read.names[id], locale)}
        value={(part) => <CandidateValue snak={part} related={read.public.related} locale={locale} />}
      />
      {records
        .filter((record) =>
          candidate.statement.references.some((reference) =>
            reference.parts.some((snak) => snak.value.type === 'value' && snak.value.content === record.url),
          ),
        )
        .map((record, index) => (
          <div key={index}>
            {record.url && webUrl(record.url) ? (
              <a className="underline" href={record.url} rel="noreferrer">
                {record.name}
              </a>
            ) : (
              record.name
            )}
            {record.attribution && <p>{record.attribution}</p>}
            {record.licence && (
              <p>
                {m.candidate_licence({}, options)}:{' '}
                {record.licence.url && webUrl(record.licence.url) ? (
                  <a className="underline" href={record.licence.url} rel="noreferrer">
                    {record.licence.id}
                  </a>
                ) : (
                  record.licence.id
                )}
              </p>
            )}
          </div>
        ))}
    </div>
  );
}

/** Frozen uncertain attempts never pick up a later continuity token, slot or selection. */
function freezeCommand(command: CandidateCommand): CandidateCommand {
  if (command.slot) Object.freeze(command.slot);
  if (command.selection) {
    for (const entry of command.selection) Object.freeze(entry);
    Object.freeze(command.selection);
  }
  return Object.freeze(command);
}
