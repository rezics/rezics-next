import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { SlotLifetime } from '../subject-library-current-origin';
import type { LibraryStateChoice } from '../profiles';
import type { SubjectLibraryReadProvenance } from '../subject-slot';
import type { SubjectSlotEntry } from '../subject-slot-contract';
import type { CurrentEntry, EntryStateChange, EntryStatePage, EntryStateReview } from './contract';
import { readEntryAfterRestore, readEntryHistoryPage, readEntryHistoryReview, sendEntryStateRestore } from './server';
import type { RestoreCommand } from './native';
import { ArrowRight } from 'lucide-react';
import { RelativeTime } from '@rezics/ui/relative-time';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';

const button = 'ui-control text-start';
type ReadNotice = 'missing' | 'stale' | 'retired' | 'denied' | 'unavailable' | 'changed';
type RestoreNotice = 'stale' | 'state_unavailable' | 'unchanged' | 'missing' | 'retired' | 'denied' | 'rejected';
type Attempt = {
  command: RestoreCommand;
  credential: string;
  expectedReader: string;
  expectedCredential: string;
  reviewedBasis: string;
};
type Receipt = {
  entry: CurrentEntry;
  readback: { kind: 'pending' | 'unavailable' | 'different' } | { kind: 'ready'; entry: CurrentEntry };
};

function basisOf(entry: SubjectSlotEntry) {
  return JSON.stringify([entry.subjectId, entry.incarnationId ?? null, entry.revision, entry.state]);
}

export function EntryStateHistory({
  renderEditor,
  locale,
  currentEntryActions,
  entry,
  stateOptions,
  provenance,
  lifetime,
  canReview,
  canRestore,
  canReceiveCurrent,
  onReadback,
  onRefresh,
}: {
  locale: string;
  renderEditor: (locked: boolean) => ReactNode;
  currentEntryActions: ReactNode;
  entry: SubjectSlotEntry;
  stateOptions: readonly LibraryStateChoice[];
  provenance: SubjectLibraryReadProvenance;
  lifetime: SlotLifetime;
  canReview: boolean;
  canRestore: boolean;
  canReceiveCurrent: () => boolean;
  onReadback: (entry: CurrentEntry) => void;
  onRefresh: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const basis = basisOf(entry);
  const latest = useRef({ basis, entry, lifetime, canReceiveCurrent });
  latest.current = { basis, entry, lifetime, canReceiveCurrent };
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [epoch, setEpoch] = useState(0);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const attemptRef = useRef<Attempt | null>(null);
  const running = useRef(false);
  const [attemptStatus, setAttemptStatus] = useState<'sending' | 'uncertain' | null>(null);
  const [restoreNotice, setRestoreNotice] = useState<RestoreNotice | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  useEffect(() => {
    setRestoreNotice(null);
  }, [basis]);
  useEffect(() => {
    if (attemptRef.current && attemptRef.current.command.incarnationId !== entry.incarnationId) {
      attemptRef.current = null;
      setAttempt(null);
      setAttemptStatus(null);
      setRestoreNotice('stale');
    }
    if (receipt && receipt.entry.incarnationId !== entry.incarnationId) setReceipt(null);
  }, [entry.incarnationId, receipt]);

  const current = (...operations: Parameters<SlotLifetime['current']>) =>
    alive.current && latest.current.lifetime.current('library_entry.get', ...operations);
  const readable = (capturedBasis: string, ...operations: Parameters<SlotLifetime['current']>) =>
    current(...operations) && latest.current.basis === capturedBasis;

  const [checking, setChecking] = useState<string | null>(null);
  const [restarted, setRestarted] = useState<string | null>(null);
  const reserved = useRef(false);
  const reopening = useRef<string | null>(null);
  function changed() {
    if (reserved.current || !latest.current.canReceiveCurrent() || !readable(basis, 'library_entry_state_history.list'))
      return;
    // Only a new, accepted page restores the budget for another changed history.
    reserved.current = true;
    setRestarted(null);
    setChecking(basis);
  }
  async function readChangedEntry(expected: string) {
    const admitted = () =>
      readable(expected, 'library_entry_state_history.list') &&
      latest.current.canReceiveCurrent() &&
      !attemptRef.current;
    try {
      if (!admitted()) return;
      const result = await readEntryAfterRestore({
        data: {
          subjectId: entry.subjectId,
          expectedReader: provenance.viewer,
          expectedCredential: provenance.csrfToken!,
        },
        headers: { 'X-CSRF-Token': provenance.csrfToken! },
      });
      if (
        !admitted() ||
        result.viewer !== provenance.viewer ||
        result.subjectId !== entry.subjectId ||
        result.result.kind !== 'ready'
      )
        return;
      const observed = result.result.value;
      if (
        (observed.incarnationId ?? null) !== (entry.incarnationId ?? null) ||
        observed.revision < entry.revision ||
        (observed.revision === entry.revision && observed.state !== entry.state)
      )
        return;
      setRestoreNotice(null);
      reopening.current = basisOf(observed);
      if (observed.revision > entry.revision) onReadback(observed);
      setEpoch((value) => value + 1);
    } catch {
      // The existing refresh remains available for the original failure.
    } finally {
      if (alive.current) setChecking(null);
    }
  }
  useVisibleRead(checking, checking ? 0 : null, () => {
    if (checking) void readChangedEntry(checking);
  });

  async function dispatch(original: Attempt, replay: boolean) {
    if (running.current || !current('library_entry_state_history.restore') || !canRestore) return;
    if (attemptRef.current !== original) return;
    if (
      latest.current.entry.incarnationId !== original.command.incarnationId ||
      (!replay && latest.current.basis !== original.reviewedBasis)
    )
      return;
    const dispatchBasis = latest.current.basis;
    running.current = true;
    setAttemptStatus('sending');
    setRestoreNotice(null);
    try {
      const response = await sendEntryStateRestore({
        data: {
          expectedReader: original.expectedReader,
          expectedCredential: original.expectedCredential,
          credential: original.credential,
          ...original.command,
        },
        headers: { 'X-CSRF-Token': original.expectedCredential },
      });
      if (!readable(dispatchBasis, 'library_entry_state_history.restore') || attemptRef.current !== original) {
        if (current('library_entry_state_history.restore') && attemptRef.current === original)
          setAttemptStatus('uncertain');
        return;
      }
      if (response.viewer !== original.expectedReader || response.subjectId !== original.command.subjectId) {
        setAttemptStatus('uncertain');
        return;
      }
      const result = response.result;
      if (result.kind === 'uncertain') {
        setAttemptStatus('uncertain');
        return;
      }
      attemptRef.current = null;
      setAttempt(null);
      setAttemptStatus(null);
      setEpoch((value) => value + 1);
      if (result.kind !== 'recorded') {
        if (result.kind === 'stale') changed();
        setRestoreNotice(result.kind);
        return;
      }
      const recorded = result.entry;
      setReceipt({ entry: recorded, readback: { kind: 'pending' } });
      let readback: Awaited<ReturnType<typeof readEntryAfterRestore>>;
      try {
        readback = await readEntryAfterRestore({
          data: {
            subjectId: original.command.subjectId,
            expectedReader: original.expectedReader,
            expectedCredential: original.expectedCredential,
          },
          headers: { 'X-CSRF-Token': original.expectedCredential },
        });
      } catch {
        if (current('library_entry_state_history.list'))
          setReceipt({ entry: recorded, readback: { kind: 'unavailable' } });
        return;
      }
      if (!current('library_entry_state_history.list')) return;
      if (latest.current.entry.incarnationId !== recorded.incarnationId) {
        setReceipt({ entry: recorded, readback: { kind: 'different' } });
        return;
      }
      if (
        readback.viewer !== original.expectedReader ||
        readback.subjectId !== original.command.subjectId ||
        readback.result.kind !== 'ready'
      ) {
        setReceipt({ entry: recorded, readback: { kind: 'unavailable' } });
        return;
      }
      const observed = readback.result.value;
      if (
        observed.incarnationId !== recorded.incarnationId ||
        observed.revision < recorded.revision ||
        (observed.revision === recorded.revision && observed.state !== recorded.state) ||
        observed.revision < latest.current.entry.revision
      ) {
        setReceipt({ entry: recorded, readback: { kind: 'different' } });
        return;
      }
      setReceipt({ entry: recorded, readback: { kind: 'ready', entry: observed } });
      onReadback(observed);
    } catch {
      if (current('library_entry_state_history.restore') && attemptRef.current === original)
        setAttemptStatus('uncertain');
    } finally {
      running.current = false;
    }
  }

  function startRestore(review: EntryStateReview, credential: string, reviewedBasis: string) {
    if (
      attemptRef.current?.command.incarnationId === entry.incarnationId ||
      running.current ||
      !canRestore ||
      !readable(reviewedBasis, 'library_entry_state_history.review', 'library_entry_state_history.restore') ||
      review.availability !== 'available' ||
      review.change.beforeState === entry.state ||
      !review.current.incarnationId ||
      review.current.incarnationId !== (entry.incarnationId ?? null) ||
      review.current.revision !== entry.revision
    )
      return;
    const original: Attempt = {
      command: {
        subjectId: entry.subjectId,
        changeRevision: review.change.revision,
        incarnationId: review.current.incarnationId,
        currentRevision: review.current.revision,
        key: crypto.randomUUID(),
      },
      credential,
      expectedReader: provenance.viewer,
      expectedCredential: provenance.csrfToken!,
      reviewedBasis,
    };
    heading.current?.focus();
    attemptRef.current = original;
    setRestarted(null);
    setAttempt(original);
    void dispatch(original, false);
  }

  const visibleReceipt =
    receipt?.entry.incarnationId === (entry.incarnationId ?? null) &&
    (receipt.readback.kind !== 'ready' || entry.revision <= receipt.readback.entry.revision)
      ? receipt
      : null;
  const activeAttempt = attempt?.command.incarnationId === entry.incarnationId ? attempt : null;
  const visibleReadback =
    visibleReceipt?.readback.kind === 'ready' &&
    entry.revision === visibleReceipt.readback.entry.revision &&
    entry.state !== visibleReceipt.readback.entry.state
      ? { kind: 'different' as const }
      : visibleReceipt?.readback;
  const retryCurrent =
    !!activeAttempt && attemptStatus === 'uncertain' && current('library_entry_state_history.restore') && canRestore;
  // A restore can supersede the displayed state before the native readback arrives.
  const refreshNeeded = restoreNotice === 'stale' || restoreNotice === 'missing' || restoreNotice === 'retired';
  const settled =
    !activeAttempt &&
    !checking &&
    !refreshNeeded &&
    (!visibleReceipt || visibleReadback?.kind === 'ready' || entry.revision > visibleReceipt.entry.revision);
  const history = (
    <section
      aria-label={m.library_entry_management_history()}
      className="min-w-0 space-y-3 border-t pt-6 wrap-anywhere"
    >
      <h2
        ref={heading}
        tabIndex={-1}
        className="scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.library_entry_management_history()}
      </h2>
      {activeAttempt && attemptStatus === 'sending' ? <p role="status">{m.library_entry_history_restoring()}</p> : null}
      {activeAttempt && attemptStatus === 'uncertain' ? (
        <div className="space-y-2" role="status">
          <p>{m.library_entry_history_uncertain()}</p>
          {retryCurrent ? (
            <Button variant="outline" className={button} onClick={() => void dispatch(activeAttempt, true)}>
              {m.library_entry_history_retry_original()}
            </Button>
          ) : (
            <p>{m.library_entry_history_fresh_review()}</p>
          )}
        </div>
      ) : null}
      {checking ? <p role="status">{m.library_entry_history_readback_loading()}</p> : null}
      {restarted === basis && !checking && !restoreNotice ? (
        <p role="status">{m.library_entry_history_reloaded()}</p>
      ) : null}
      {restoreNotice && !checking ? (
        <div className="space-y-2" role="alert">
          <p>{restoreMessage(restoreNotice)}</p>
          {refreshNeeded ? (
            <Button variant="outline" className={button} onClick={onRefresh}>
              {m.library_entry_history_refresh_entry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {visibleReceipt ? (
        <div className="space-y-2" role="status">
          <p>{m.library_entry_history_recorded_success()}</p>
          <NativeDisclosure label={m.library_entry_management_details()}>
            <p>{m.library_entry_history_receipt_revision({ revision: visibleReceipt.entry.revision })}</p>
            <StateEvidence state={visibleReceipt.entry.state} options={stateOptions} />
            {visibleReadback?.kind === 'ready' ? (
              <div>
                <p>{m.library_entry_history_readback_current({ revision: visibleReadback.entry.revision })}</p>
                <StateEvidence state={visibleReadback.entry.state} options={stateOptions} />
              </div>
            ) : null}
          </NativeDisclosure>
          {visibleReadback?.kind === 'pending' ? <p>{m.library_entry_history_readback_loading()}</p> : null}
          {visibleReadback?.kind === 'unavailable' ? <p>{m.library_entry_history_readback_unavailable()}</p> : null}
          {visibleReadback?.kind === 'different' ? <p>{m.library_entry_history_readback_different()}</p> : null}
          {!settled && (visibleReadback?.kind === 'unavailable' || visibleReadback?.kind === 'different') && (
            <Button variant="outline" onClick={onRefresh}>
              {m.library_entry_management_refresh()}
            </Button>
          )}
        </div>
      ) : null}
      <HistoryPage
        key={`${basis}:${epoch}`}
        locale={locale}
        basis={basis}
        entry={entry}
        stateOptions={stateOptions}
        provenance={provenance}
        canReview={canReview}
        canRestore={canRestore}
        commandPending={!settled}
        isCurrent={readable}
        onChanged={changed}
        onAccepted={() => {
          if (reopening.current === basis) setRestarted(basis);
          reopening.current = null;
          reserved.current = false;
        }}
        checking={!!checking}
        onRestore={startRestore}
        onRefresh={onRefresh}
      />
    </section>
  );
  return (
    <>
      {renderEditor(!settled)}
      {history}
      {settled ? currentEntryActions : null}
    </>
  );
}

function HistoryPage({
  locale,
  basis,
  entry,
  stateOptions,
  provenance,
  canReview,
  canRestore,
  commandPending,
  isCurrent,
  checking,
  onChanged,
  onAccepted,
  onRestore,
  onRefresh,
}: {
  locale: string;
  basis: string;
  entry: SubjectSlotEntry;
  stateOptions: readonly LibraryStateChoice[];
  provenance: SubjectLibraryReadProvenance;
  canReview: boolean;
  canRestore: boolean;
  commandPending: boolean;
  isCurrent: (basis: string, ...operations: Parameters<SlotLifetime['current']>) => boolean;
  checking: boolean;
  onChanged: () => void;
  onAccepted: () => void;
  onRestore: (review: EntryStateReview, credential: string, basis: string) => void;
  onRefresh: () => void;
}) {
  const [page, setPage] = useState<EntryStatePage | null>(null);
  const [pages, setPages] = useState(() => firstCursorPage());
  const [review, setReview] = useState<{ value: EntryStateReview; credential: string } | null>(null);
  const [notice, setNotice] = useState<ReadNotice | null>(null);
  const [busy, setBusy] = useState<'page' | 'review' | null>(null);
  const [limit, setLimit] = useState(20);
  const [expanded, setExpanded] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (review && opener.current === document.activeElement) {
      panel.current?.scrollIntoView({ block: 'center' });
    }
  }, [review]);
  function cancelReview() {
    if (commandPending || busy) return;
    setReview(null);
    opener.current?.focus();
  }
  const flight = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      flight.current++;
    };
  }, []);
  const current = (id: number, ...operations: Parameters<SlotLifetime['current']>) =>
    mounted.current && flight.current === id && isCurrent(basis, ...operations);

  async function load(next: CursorPage[] = firstCursorPage()) {
    const cursor = next.at(-1)?.cursor;
    if (busy || commandPending || !isCurrent(basis, 'library_entry_state_history.list')) return;
    const id = ++flight.current;
    setBusy('page');
    setPage(null);
    setReview(null);
    setNotice(null);
    try {
      const response = await readEntryHistoryPage({
        data: {
          subjectId: entry.subjectId,
          expectedReader: provenance.viewer,
          expectedCredential: provenance.csrfToken!,
          limit,
          ...(cursor === undefined ? {} : { cursor }),
        },
        headers: { 'X-CSRF-Token': provenance.csrfToken! },
      });
      if (!current(id, 'library_entry_state_history.list')) return;
      if (response.viewer !== provenance.viewer || response.subjectId !== entry.subjectId) {
        setNotice('unavailable');
      } else if (response.result.kind !== 'ready') {
        if (response.result.kind === 'stale') onChanged();
        setNotice(response.result.kind);
      } else if (
        response.result.value.incarnationId !== (entry.incarnationId ?? null) ||
        response.result.value.currentRevision !== entry.revision
      ) {
        onChanged();
        setNotice('changed');
      } else {
        onAccepted();
        setPages(next);
        setPage(response.result.value);
      }
    } catch {
      if (current(id, 'library_entry_state_history.list')) setNotice('unavailable');
    } finally {
      if (current(id)) setBusy(null);
    }
  }

  // A new entry basis remounts this reader. Only an explicit continuation replaces the first page.
  useEffect(() => {
    if (page || notice || busy || commandPending) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [limit, commandPending]);

  async function address(change: EntryStateChange) {
    if (!page || busy || commandPending || !canReview || !isCurrent(basis, 'library_entry_state_history.review'))
      return;
    const id = ++flight.current;
    setBusy('review');
    setReview(null);
    setNotice(null);
    try {
      const response = await readEntryHistoryReview({
        data: {
          subjectId: entry.subjectId,
          expectedReader: provenance.viewer,
          expectedCredential: provenance.csrfToken!,
          changeRevision: change.revision,
        },
        headers: { 'X-CSRF-Token': provenance.csrfToken! },
      });
      if (!current(id, 'library_entry_state_history.review')) return;
      if (response.viewer !== provenance.viewer || response.subjectId !== entry.subjectId) {
        setNotice('unavailable');
      } else if (response.result.kind !== 'ready') {
        if (response.result.kind === 'stale') onChanged();
        setNotice(response.result.kind);
      } else if (
        !response.credential ||
        JSON.stringify(response.result.value.change) !== JSON.stringify(change) ||
        response.result.value.current.incarnationId !== page.incarnationId ||
        response.result.value.current.revision !== page.currentRevision ||
        response.result.value.current.state !== entry.state
      ) {
        setPage(null);
        onChanged();
        setNotice('changed');
      } else {
        setReview({ value: response.result.value, credential: response.credential });
      }
    } catch {
      if (current(id, 'library_entry_state_history.review')) setNotice('unavailable');
    } finally {
      if (current(id)) setBusy(null);
    }
  }

  function stateName(state: string | null, other: string | null, review = false) {
    if (state === null) return m.library_entry_management_empty();
    const label = stateOptions.find(({ id }) => id === state)?.label;
    const otherLabel = stateOptions.find(({ id }) => id === other)?.label;
    const sameLabel = other !== null && other !== state && label?.text === otherLabel?.text;
    return (
      <>
        {label ? <bdi lang={label.lang}>{label.text}</bdi> : null}
        {!label || sameLabel ? (
          <ResourceIdentifier
            className={label ? 'ms-2' : undefined}
            label={m.library_entry_status()}
            value={state}
            peers={sameLabel ? [other] : undefined}
            full={review}
          />
        ) : null}
      </>
    );
  }
  const previewSize = 3;
  const coverage =
    page?.changes.length === 0 && page.coverage === 'complete' ? 'unknown' : (page?.coverage ?? 'unknown');
  return (
    <div className="space-y-3 text-sm">
      {!page && !busy && notice === 'unavailable' ? (
        <Button variant="outline" className={button} disabled={commandPending} onClick={() => void load()}>
          {m.library_entry_history_open()}
        </Button>
      ) : null}
      {busy === 'page' ? <p role="status">{m.library_entry_history_loading()}</p> : null}
      {notice && !checking ? (
        <div role="status" className="space-y-2">
          <p>{readMessage(notice)}</p>
          {notice === 'changed' || notice === 'stale' || notice === 'missing' || notice === 'retired' ? (
            <Button variant="outline" className={button} onClick={onRefresh}>
              {m.library_entry_history_refresh_entry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {page ? (
        <>
          {coverage !== 'complete' && <p className="text-muted-foreground">{coverageMessage(coverage)}</p>}
          {!page.changes.length && <p>{m.library_entry_history_empty()}</p>}
          <ol className="divide-y">
            {(expanded ? page.changes : page.changes.slice(0, previewSize)).map((change) => {
              const selected = review?.value.change.revision === change.revision ? review : null;
              return (
                <li
                  key={change.revision}
                  className="space-y-2 py-3"
                  onKeyDown={(event) => {
                    if (selected && event.key === 'Escape' && !event.defaultPrevented) {
                      event.preventDefault();
                      cancelReview();
                    }
                  }}
                >
                  <div className="grid min-w-0 justify-items-start gap-1">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground">
                          {stateName(change.beforeState, change.afterState)}
                        </span>
                        <ArrowRight className="size-4 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                        <strong className="font-medium">{stateName(change.afterState, change.beforeState)}</strong>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {Number.isFinite(Date.parse(change.changedAt)) ? (
                          <RelativeTime value={change.changedAt} locale={locale} timeZone="UTC" />
                        ) : (
                          change.changedAt
                        )}
                      </div>
                    </div>
                    {canReview && change.beforeState !== null && (
                      <Button
                        size="sm"
                        variant="outline"
                        aria-expanded={!!selected}
                        className="ui-control-sm"
                        aria-disabled={!!busy || commandPending}
                        onClick={(event) => {
                          if (busy || commandPending) return;
                          opener.current = event.currentTarget;
                          if (selected) cancelReview();
                          else void address(change);
                        }}
                      >
                        {m.library_entry_history_review()}
                      </Button>
                    )}
                  </div>
                  {selected && (
                    <article ref={panel} className="space-y-3 rounded-lg bg-muted p-4">
                      <h3 className="font-medium">{m.library_entry_history_review_title()}</h3>
                      <dl className="grid grid-cols-2 gap-2">
                        <div>
                          <dt className="text-muted-foreground">{m.library_entry_history_current_state()}</dt>
                          <dd>{stateName(selected.value.current.state, selected.value.change.beforeState, true)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{m.library_entry_history_restore_target()}</dt>
                          <dd className="font-medium">
                            {stateName(selected.value.change.beforeState, selected.value.current.state, true)}
                          </dd>
                        </div>
                      </dl>
                      <p>
                        {selected.value.change.beforeState === selected.value.current.state
                          ? m.library_entry_history_unchanged()
                          : availabilityMessage(selected.value.availability)}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          className={button}
                          variant="outline"
                          disabled={!!busy || commandPending}
                          onClick={cancelReview}
                        >
                          {m.action_cancel()}
                        </Button>
                        {selected.value.availability === 'available' &&
                          selected.value.change.beforeState !== selected.value.current.state &&
                          canRestore && (
                            <Button
                              disabled={!!busy || commandPending}
                              className={button}
                              onClick={() => onRestore(selected.value, selected.credential, basis)}
                            >
                              {m.library_entry_history_restore()}
                            </Button>
                          )}
                      </div>
                    </article>
                  )}
                  <NativeDisclosure
                    label={m.library_entry_management_details()}
                    className="text-xs text-muted-foreground"
                  >
                    <div className="space-y-2">
                      <p>
                        {selected
                          ? m.library_entry_history_reviewed_revision({ revision: change.revision })
                          : m.library_entry_history_change_revision({ revision: change.revision })}
                      </p>
                      <p>{m.library_entry_history_profile_note()}</p>
                      <ChangeEvidence change={change} options={stateOptions} />
                    </div>
                  </NativeDisclosure>
                </li>
              );
            })}
          </ol>
          {!expanded && (page.changes.length > previewSize || page.next) && (
            <Button variant="outline" disabled={!!busy || commandPending} onClick={() => setExpanded(true)}>
              {m.library_entry_management_all_history()}
            </Button>
          )}
          {expanded && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex flex-wrap items-center gap-2">
                {m.library_entry_history_page_size()}
                <Select<string, false>
                  items={[
                    { value: '20', label: '20' },
                    { value: '50', label: '50' },
                  ]}
                  value={String(limit)}
                  disabled={!!busy || commandPending}
                  onValueChange={(value) => {
                    if (value === null || Number(value) === limit) return;
                    setLimit(Number(value));
                    setPage(null);
                    setReview(null);
                    setNotice(null);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="20">20</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </label>
              <VisitedPageNavigation
                section={m.library_entry_history_title()}
                busy={!!busy || commandPending}
                {...cursorPageNavigation(pages, page.next, (next) => void load(next))}
              />
              {!pages.at(-1)?.cursor && (
                <Button variant="outline" disabled={!!busy || commandPending} onClick={() => void load()}>
                  {m.library_entry_history_restart()}
                </Button>
              )}
            </div>
          )}
          {expanded && (
            <NativeDisclosure label={m.library_entry_history_title()} className="text-xs text-muted-foreground">
              <div className="space-y-1">
                <p>{m.library_entry_history_intro()}</p>
                {page.incarnationId && (
                  <p>
                    {m.library_entry_history_incarnation_id()}{' '}
                    <ResourceIdentifier
                      full
                      value={page.incarnationId}
                      label={m.library_entry_history_incarnation_id()}
                    />
                  </p>
                )}
                <p>{m.library_entry_history_current_revision({ revision: page.currentRevision })}</p>
                {coverage === 'complete' && <p>{coverageMessage(coverage)}</p>}
              </div>
            </NativeDisclosure>
          )}
        </>
      ) : null}
      {busy === 'review' && <p role="status">{m.library_entry_history_review_loading()}</p>}
    </div>
  );
}

function StateEvidence({ state, options }: { state: string | null; options: readonly LibraryStateChoice[] }) {
  if (state === null) return <span>{m.library_entry_history_absent()}</span>;
  const label = options.find((option) => option.id === state)?.label;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-baseline gap-2">
      <ResourceIdentifier full value={state} label={m.library_entry_status()} />
      {label ? (
        <span lang={label.lang}>
          ({m.library_entry_history_released_label()}: {label.text})
        </span>
      ) : null}
    </span>
  );
}

function ProfilePinEvidence({
  pin,
  missing,
  shared,
}: {
  pin: EntryStateChange['beforeProfilePin'];
  missing: 'no_prior' | 'unavailable';
  shared?: boolean;
}) {
  if (pin === null)
    return (
      <p>
        {missing === 'no_prior' ? m.library_entry_history_pin_no_prior() : m.library_entry_history_pin_unavailable()}
      </p>
    );
  return (
    <div className="min-w-0">
      {shared ? null : <p className="font-medium">{m.library_entry_history_pin_recorded()}</p>}
      <dl className="min-w-0 space-y-1">
        <div>
          <dt>{m.library_entry_history_pin_provenance()}</dt>
          <dd>{pin.provenance}</dd>
        </div>
        <IdentifierDetail label={m.library_entry_history_pin_release_digest()} value={pin.releaseDigest} />
        <IdentifierDetail label={m.library_entry_history_pin_accepting_type()} value={pin.acceptingType} />
        <IdentifierDetail label={m.library_entry_history_pin_profile_id()} value={pin.profileId} />
      </dl>
    </div>
  );
}

function ChangeEvidence({ change, options }: { change: EntryStateChange; options: readonly LibraryStateChoice[] }) {
  const { beforeProfilePin: before, afterProfilePin: after } = change;
  const shared =
    before !== null &&
    before.profileId === after.profileId &&
    before.releaseDigest === after.releaseDigest &&
    before.acceptingType === after.acceptingType &&
    before.provenance === after.provenance;
  return (
    <dl className="grid min-w-0 gap-2 text-sm sm:grid-cols-2">
      <div>
        <dt>{m.library_entry_history_before()}</dt>
        <dd className="space-y-2">
          <StateEvidence state={change.beforeState} options={options} />
          {shared ? null : (
            <ProfilePinEvidence pin={before} missing={change.beforeState === null ? 'no_prior' : 'unavailable'} />
          )}
        </dd>
      </div>
      <div>
        <dt>{m.library_entry_history_after()}</dt>
        <dd className="space-y-2">
          <StateEvidence state={change.afterState} options={options} />
          {shared ? null : <ProfilePinEvidence pin={after} missing="unavailable" />}
        </dd>
      </div>
      {shared ? (
        <div className="min-w-0 sm:col-span-2">
          <dt className="font-medium">{m.library_entry_history_pin_shared()}</dt>
          <dd>
            <ProfilePinEvidence pin={after} shared missing="unavailable" />
          </dd>
        </div>
      ) : null}
      <div>
        <dt>{m.library_entry_history_prior_revision()}</dt>
        <dd>{change.priorRevision ?? m.library_entry_history_absent()}</dd>
      </div>
      <div>
        <dt>{m.library_entry_history_changed_at()}</dt>
        <dd>
          <time dateTime={change.changedAt}>{change.changedAt}</time>
        </dd>
      </div>
      <div>
        <dt>{m.library_entry_history_command_kind()}</dt>
        <dd>
          <code className="break-all">{change.commandKind}</code>
        </dd>
      </div>
      <IdentifierDetail label={m.library_entry_history_command_id()} value={change.commandId} />
    </dl>
  );
}

function coverageMessage(coverage: EntryStatePage['coverage']) {
  if (coverage === 'complete') return m.library_entry_history_coverage_complete();
  if (coverage === 'partial') return m.library_entry_history_coverage_partial();
  return m.library_entry_history_coverage_unknown();
}
function availabilityMessage(availability: EntryStateReview['availability']) {
  if (availability === 'available') return m.library_entry_history_available();
  if (availability === 'no_prior_state') return m.library_entry_history_no_prior();
  return m.library_entry_history_state_unavailable();
}
function readMessage(notice: ReadNotice) {
  if (notice === 'missing') return m.library_entry_history_missing();
  if (notice === 'stale') return m.library_entry_history_stale_page();
  if (notice === 'changed') return m.library_entry_history_changed();
  if (notice === 'retired' || notice === 'denied') return m.library_entry_history_denied();
  return m.library_entry_history_unavailable();
}
function restoreMessage(notice: RestoreNotice) {
  if (notice === 'stale') return m.library_entry_history_stale_restore();
  if (notice === 'state_unavailable') return m.library_entry_history_state_unavailable();
  if (notice === 'unchanged') return m.library_entry_history_unchanged();
  if (notice === 'missing') return m.library_entry_history_missing();
  if (notice === 'retired' || notice === 'denied') return m.library_entry_history_denied();
  return m.library_entry_history_rejected();
}
