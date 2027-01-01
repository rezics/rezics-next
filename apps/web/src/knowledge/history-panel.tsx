import { navigationActivation, type KnowledgeActivation } from './navigation-activation';
import { readHistoryWindow } from './history-turn';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { ResourceDetails } from '../resource-details';
import { knowledgeControl, KnowledgeIdentity } from './workspace';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { ChevronDown } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { m } from '../paraglide/messages.js';
import { ReferenceReviewPanel } from './reference-review-panel';
import { KnowledgeBacklinksPanel, type KnowledgeHistoryBacklinks } from './backlinks-panel';
import type { KnowledgePrivateAddress } from './private-knowledge';
import {
  type KnowledgeHistoryBinding,
  type KnowledgeHistoryComparison,
  type KnowledgeHistoryFailure,
  type KnowledgeHistoryOperations,
  type KnowledgeHistoryRead,
  type KnowledgeHistoryPage,
  type KnowledgeHistoryPair,
  type KnowledgeHistoryRevision,
  type KnowledgeHistoryRow,
} from './history';
import { saver, type ParagraphRecovery } from './history-paragraph';
import { KnowledgeHistoryComparisonView } from './history-comparison';
import {
  firstKnowledgeHistoryPage,
  knowledgeHistoryPages,
  retainKnowledgeHistoryNavigation,
  type KnowledgeHistoryNavigation,
} from './history-navigation';

const control = knowledgeControl;
type Selection = KnowledgeHistoryRow;
type Admission = 'unknown' | 'available' | 'denied' | 'unavailable';

function RevisionBacklinks({
  disabled,
  ...panel
}: ComponentProps<typeof KnowledgeBacklinksPanel> & { disabled: boolean; titleId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={control}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? panel.region : undefined}
        aria-describedby={panel.titleId}
        onClick={() => {
          if (panel.isCurrent()) setOpen((previous) => !previous);
        }}
      >
        {m.knowledge_backlinks_heading({}, { locale: panel.locale as never })}
        <ChevronDown aria-hidden className={open ? 'rotate-180' : undefined} />
      </Button>
      {open && <KnowledgeBacklinksPanel {...panel} />}
    </>
  );
}

/** The open editor owns this disclosure, its reads and all comparison selections. */
export function KnowledgeHistoryPanel({
  address,
  binding,
  admission,
  compareAdmission,
  comparisonOnly = false,
  returnWhenUnavailable,
  onReturnToDocument,
  operations,
  backlinks,
  conflictPair,
  draft,
  locale,
  isCurrent,
  onRetire,
  onRestore,
  recovery,
  onTransfer,
  workingRevisionId,
}: {
  address: KnowledgePrivateAddress;
  binding: KnowledgeHistoryBinding;
  admission: Admission;
  compareAdmission: Admission;
  comparisonOnly?: boolean;
  returnWhenUnavailable: ReactNode;
  onReturnToDocument: () => void;
  operations: KnowledgeHistoryOperations | undefined;
  backlinks?: KnowledgeHistoryBacklinks | undefined;
  conflictPair: KnowledgeHistoryPair | null;
  draft: DocumentSnapshot;
  locale: string;
  isCurrent: () => boolean;
  onRetire: (state: 'retired' | 'denied' | 'signed-out') => void;
  recovery?: ParagraphRecovery | undefined;
  onRestore?: ((revision: KnowledgeHistoryRevision) => boolean) | undefined;
  onTransfer?: ((revision: Pick<KnowledgeHistoryRevision, 'revisionId' | 'title'>) => void) | undefined;
  workingRevisionId?: string;
}) {
  const options = { locale: locale as never };
  const expected = { viewer: binding.viewer, csrfToken: binding.csrfToken };
  const id = useId();
  const live = useRef(false);
  const sequence = useRef(0);
  const busy = useRef(false);
  const pageRead = useRef<AbortController | null>(null);
  const backlinksTrigger = useRef<HTMLButtonElement>(null);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const conflictTrigger = useRef<HTMLButtonElement>(null);
  const compareTrigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returnTarget = useRef<HTMLElement | null>(null);
  const editorReturnTarget = useRef<HTMLElement | null>(null);
  const focusTarget = useRef<{ ticket: number; target: 'heading' | 'return' } | null>(null);
  const [focus] = useState(createAuthoringNavigationFocus);
  const [focusTick, setFocusTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [pending, setPending] = useState(false);
  const [page, setPage] = useState<KnowledgeHistoryPage | null>(null);
  const [pageState, setPageState] = useState('idle');
  const [navigation, setNavigation] = useState(firstKnowledgeHistoryPage);
  const [attempt, setAttempt] = useState<KnowledgeHistoryNavigation | null>(null);
  const [workingRow, setWorkingRow] = useState<Selection | null>(null);
  const [left, setLeft] = useState<Selection | null>(null);
  const [right, setRight] = useState<Selection | null>(null);
  const leftRevisionId = left?.revisionId ?? '';
  const rightRevisionId = right?.revisionId ?? '';
  const [pair, setPair] = useState<KnowledgeHistoryPair | null>(null);
  const [comparison, setComparison] = useState<KnowledgeHistoryComparison | null>(null);
  const [compareState, setCompareState] = useState('idle');
  const [liveBacklinks, setLiveBacklinks] = useState(false);

  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      pageRead.current?.abort();
      sequence.current++;
      focus.cancel();
      focusTarget.current = null;
      returnTarget.current = null;
      editorReturnTarget.current = null;
    };
  }, [focus]);
  useLayoutEffect(() => {
    const requested = focusTarget.current;
    focusTarget.current = null;
    if (!requested) return;
    if (!current(requested.ticket)) return focus.cancel();
    focus.arrive(requested.target === 'heading' ? heading.current : returnTarget.current);
  }, [focusTick, focus]);
  useLayoutEffect(() => {
    setLiveBacklinks(false);
  }, [
    address.notebookId,
    address.documentId,
    binding.viewer,
    binding.csrfToken,
    locale,
    admission,
    comparisonOnly,
    backlinks?.admission,
    backlinks?.ownedAdmission,
  ]);

  function requestFocus(event: KnowledgeActivation, ticket: number) {
    focusTarget.current = null;
    const { trigger, keyboard } = navigationActivation(event);
    return focus.request(trigger, keyboard, () => current(ticket));
  }
  function arrive(ticket: number, target: 'heading' | 'return') {
    focusTarget.current = { ticket, target };
    setFocusTick((value) => value + 1);
  }
  function current(ticket: number) {
    return live.current && isCurrent() && sequence.current === ticket;
  }
  function invalidate() {
    sequence.current++;
    pageRead.current?.abort();
    busy.current = false;
    setPending(false);
    focus.cancel();
    focusTarget.current = null;
  }
  function clearHistory() {
    setOpen(false);
    setShowComparison(false);
    setPage(null);
    setNavigation(firstKnowledgeHistoryPage());
    setAttempt(null);
    setWorkingRow(null);
    setLeft(null);
    setRight(null);
    setPair(null);
    setComparison(null);
    setPageState('idle');
    setCompareState('idle');
    setLiveBacklinks(false);
    returnTarget.current = null;
    editorReturnTarget.current = null;
  }
  function refused(result: KnowledgeHistoryFailure) {
    if (result.state === 'denied' || result.state === 'signed-out' || result.state === 'retired') {
      invalidate();
      clearHistory();
      onRetire(result.state);
    }
  }
  async function load(request: KnowledgeHistoryNavigation, event: KnowledgeActivation) {
    if (!operations || busy.current || !live.current || !isCurrent() || admission !== 'available') return;
    const ticket = ++sequence.current;
    // Keep the dialog from redirecting focus to its root when a page action unmounts.
    if (requestFocus(event, ticket) && open) focus.arrive(heading.current);
    if (!open) editorReturnTarget.current = historyTrigger.current;
    busy.current = true;
    setPending(true);
    setOpen(true);
    setShowComparison(false);
    setPage(null);
    setLiveBacklinks(false);
    setComparison(null);
    setPair(null);
    setAttempt(request);
    setPageState('preparing');
    const controller = new AbortController();
    pageRead.current = controller;
    try {
      const turn = await readHistoryWindow<KnowledgeHistoryRead>({
        request,
        signal: controller.signal,
        current: () => current(ticket),
        read: (cursor, signal) => operations.read(address, cursor, expected, signal),
        describe: (result) =>
          result.state === 'ready'
            ? { empty: !result.page.revisions.length, next: result.page.next }
            : result.state === 'stale'
              ? 'stale'
              : 'stop',
        unavailable: { state: 'unavailable' },
      });
      if (!turn || !current(ticket)) return;
      request = turn.request;
      const result = turn.value;
      if (result.state === 'ready') {
        const base = result.page.revisions.find((row) => row.revisionId === workingRevisionId);
        if (base || request.trail.page === 1) setWorkingRow(base ?? null);
        const page = turn.cycle ? { ...result.page, next: null } : result.page;
        setPage(page);
        setNavigation(retainKnowledgeHistoryNavigation(request, page.next));
        setAttempt(null);
        setPageState('ready');
      } else {
        setAttempt(request);
        setPageState(result.state);
        refused(result);
      }
    } finally {
      if (pageRead.current === controller) pageRead.current = null;
      if (current(ticket)) {
        busy.current = false;
        setPending(false);
        arrive(ticket, 'heading');
      }
    }
  }
  async function compare(
    exactPair: KnowledgeHistoryPair,
    initiator: HTMLElement | null,
    event: MouseEvent<HTMLElement>,
    choices = selected,
  ) {
    if (!operations || busy.current || !live.current || !isCurrent() || compareAdmission !== 'available') return;
    const ticket = ++sequence.current;
    // Keep the dialog from redirecting focus to its root when a page action unmounts.
    if (requestFocus(event, ticket) && open) focus.arrive(heading.current);
    if (!open) editorReturnTarget.current = initiator;
    busy.current = true;
    setPending(true);
    setOpen(true);
    setShowComparison(true);
    setLiveBacklinks(false);
    setPair(exactPair);
    setComparison(null);
    setCompareState('preparing');
    returnTarget.current = initiator;
    try {
      const result = await operations.compare(address, exactPair, expected);
      if (!current(ticket)) return;
      if (result.state === 'ready') {
        const { documentId, left, right } = result.comparison;
        if (
          documentId !== address.documentId ||
          left.documentId !== documentId ||
          right.documentId !== documentId ||
          left.revisionId !== exactPair.leftRevisionId ||
          right.revisionId !== exactPair.rightRevisionId ||
          [left, right].some((side) =>
            choices.some((choice) => choice.revisionId === side.revisionId && choice.sha256 !== side.sha256),
          )
        ) {
          setCompareState('unavailable');
          return;
        }
        setComparison(result.comparison);
        setCompareState('ready');
      } else {
        setCompareState(result.state);
        refused(result);
      }
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      if (current(ticket)) setCompareState('unavailable');
    } finally {
      if (current(ticket)) {
        busy.current = false;
        setPending(false);
        arrive(ticket, 'heading');
      }
    }
  }
  function back(event: MouseEvent<HTMLElement>) {
    if (!live.current || !isCurrent()) return;
    invalidate();
    const ticket = sequence.current;
    requestFocus(event, ticket);
    setComparison(null);
    setPair(null);
    setCompareState('idle');
    setShowComparison(false);
    arrive(ticket, 'return');
  }
  const failedPage = !showComparison && !pending ? attempt : null;
  function close() {
    if (!live.current || !isCurrent()) return;
    if (failedPage) return returnToEditor();
    const target = editorReturnTarget.current ?? historyTrigger.current;
    invalidate();
    clearHistory();
    editorReturnTarget.current = target;
  }

  function returnToEditor() {
    invalidate();
    clearHistory();
    const ticket = sequence.current;
    requestAnimationFrame(() => {
      if (current(ticket)) onReturnToDocument();
    });
  }

  const failureText = (state: string, operation: 'history' | 'page' | 'compare') => {
    if (state === 'preparing' || state === 'unknown') return m.knowledge_private_preparing({}, options);
    if (state === 'stale') return m.knowledge_history_stale({}, options);
    if (state === 'not-found') return m.knowledge_private_not_found({}, options);
    if (state === 'denied') return m.knowledge_private_denied({}, options);
    if (operation === 'compare') return m.knowledge_history_compare_unavailable({}, options);
    if (operation === 'page') return m.knowledge_history_page_unavailable({}, options);
    return m.knowledge_history_unavailable({}, options);
  };
  function transferAction(revision: Pick<KnowledgeHistoryRevision, 'revisionId' | 'title'>, description: string) {
    if (!onTransfer || comparisonOnly || conflictPair || pending) return null;
    const ticket = sequence.current;
    return (
      <Button
        type="button"
        variant="outline"
        className={control}
        aria-describedby={description}
        onClick={() => {
          if (current(ticket) && !busy.current) {
            invalidate();
            clearHistory();
            onTransfer(revision);
          }
        }}
      >
        {m.knowledge_transfer_select({}, options)}
      </Button>
    );
  }
  const state = showComparison ? compareState : pageState;
  const historyDateFormatter = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'long',
    timeZone: 'UTC',
  });
  const formatHistoryDate = (createdAt: string) => historyDateFormatter.format(new Date(createdAt));
  const leftSelectId = `${id}-history-left`;
  const rightSelectId = `${id}-history-right`;
  const historyIntroId = `${id}-history-intro`;
  const canRead = admission === 'available' && !!operations;
  const linkedOperations =
    !comparisonOnly && canRead && backlinks?.admission === 'available'
      ? { ...backlinks, returnToDocument: returnToEditor }
      : null;
  const firstPage = (
    <Button
      type="button"
      variant="outline"
      className={control}
      disabled={pending || !canRead}
      onClick={(event) => void load(firstKnowledgeHistoryPage(), event)}
    >
      {m.knowledge_history_restart({}, options)}
    </Button>
  );
  const compareStatusId = `${id}-compare-status`;
  const compareHelpId = `${id}-compare-help`;
  const compareDescribedBy =
    compareAdmission !== 'available' && (open || conflictPair)
      ? compareStatusId
      : open && !showComparison
        ? compareHelpId
        : undefined;
  const rows = page?.revisions ?? [];
  // Retain the two choices and the editing base label across replacing pages, never a prior page or body.
  const selected = page ? [left, right].filter((row): row is Selection => !!row) : [];
  const references = identityPeers(
    [...rows, ...selected.filter((choice) => !rows.some((row) => row.revisionId === choice.revisionId))],
    (row) => row.revisionId,
    (row) => [row.title, formatHistoryDate(row.createdAt)],
  );
  function revisionLabel(row: Selection) {
    const peers = references.get(row.revisionId);
    return (
      <span className="block min-w-0 whitespace-normal [overflow-wrap:anywhere]">
        <bdi className="block font-medium leading-snug">{row.title}</bdi>
        <time dateTime={row.createdAt} className="text-xs text-muted-foreground">
          {formatHistoryDate(row.createdAt)} · {saver(row, locale)}
        </time>
        {peers && (
          <bdi dir="ltr" className="ms-2 font-mono text-xs">
            {shortenIdentifier(row.revisionId, peers)}
          </bdi>
        )}
      </span>
    );
  }
  return (
    <section
      id="knowledge-revisions"
      className="min-w-0 scroll-mt-6 space-y-5 border-t border-border pt-6 [overflow-wrap:anywhere]"
      aria-label={m.knowledge_history_heading({}, options)}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        {!comparisonOnly && !canRead && (
          <>
            <p role="status" className="text-sm text-muted-foreground">
              {failureText(admission, 'history')}
            </p>
            {returnWhenUnavailable}
          </>
        )}
        {!comparisonOnly && canRead && (
          <Button
            ref={historyTrigger}
            type="button"
            variant="outline"
            className={control}
            aria-haspopup="dialog"
            disabled={pending}
            onClick={(event) => void load(firstKnowledgeHistoryPage(), event)}
          >
            {m.knowledge_history_open({}, options)}
          </Button>
        )}
        {linkedOperations && (
          <Button
            type="button"
            variant="outline"
            className={control}
            disabled={pending}
            aria-haspopup="dialog"
            ref={backlinksTrigger}
            aria-expanded={liveBacklinks}
            aria-controls={liveBacklinks ? `${id}-live` : undefined}
            onClick={() => {
              if (!live.current || !isCurrent() || busy.current) return;
              setLiveBacklinks(true);
            }}
          >
            {m.knowledge_backlinks_live({}, options)}
          </Button>
        )}
        {linkedOperations?.source.inspectReference && workingRevisionId && !pending && !conflictPair && (
          <ReferenceReviewPanel
            key={JSON.stringify([
              address,
              workingRevisionId,
              binding.viewer,
              binding.csrfToken,
              locale,
              linkedOperations.metadataAdmission,
              linkedOperations.repairAdmission,
            ])}
            address={address}
            workingRevisionId={workingRevisionId}
            operations={linkedOperations}
            binding={expected}
            locale={locale}
            isCurrent={isCurrent}
            onRetire={onRetire}
          />
        )}
        {conflictPair ? (
          <Button
            ref={conflictTrigger}
            aria-haspopup="dialog"
            type="button"
            variant="outline"
            className={control}
            disabled={pending || compareAdmission !== 'available' || !operations}
            aria-describedby={compareDescribedBy}
            onClick={(event) => void compare(conflictPair, conflictTrigger.current, event)}
          >
            {m.knowledge_history_compare_heads({}, options)}
          </Button>
        ) : null}
      </div>
      <Dialog
        open={liveBacklinks && !!linkedOperations}
        onOpenChange={(next) => {
          if (!next) setLiveBacklinks(false);
        }}
      >
        <DialogContent finalFocus={backlinksTrigger} className="gap-3 sm:max-w-3xl">
          <DialogTitle className="sr-only">{m.knowledge_backlinks_live({}, options)}</DialogTitle>
          {liveBacklinks && linkedOperations && (
            <KnowledgeBacklinksPanel
              key={JSON.stringify([
                address,
                binding.viewer,
                binding.csrfToken,
                locale,
                linkedOperations.ownedAdmission,
                workingRevisionId,
              ])}
              address={address}
              target={null}
              workingRevisionId={workingRevisionId}
              binding={binding}
              operations={linkedOperations}
              locale={locale}
              isCurrent={isCurrent}
              onRetire={onRetire}
              region={`${id}-live`}
            />
          )}
        </DialogContent>
      </Dialog>
      {compareAdmission !== 'available' && conflictPair && !open ? (
        <p id={compareStatusId} role="status">
          {failureText(compareAdmission, 'compare')}
        </p>
      ) : null}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <DialogContent
          className="min-w-0 gap-6 sm:max-w-5xl"
          aria-busy={pending}
          initialFocus={heading}
          finalFocus={() => editorReturnTarget.current ?? false}
          showCloseButton={false}
        >
          <div className="flex flex-wrap gap-x-3 gap-y-1 items-center">
            <DialogTitle
              ref={heading}
              tabIndex={-1}
              className="text-lg font-semibold leading-snug focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {showComparison ? m.knowledge_history_comparison({}, options) : m.knowledge_history_heading({}, options)}
            </DialogTitle>
            <ResourceDetails label={m.knowledge_workspace_details({}, options)}>
              <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
                <KnowledgeIdentity
                  label={m.knowledge_private_document_id({}, options)}
                  value={address.documentId}
                  locale={locale}
                />
                <KnowledgeIdentity
                  label={m.knowledge_private_notebook_id({}, options)}
                  value={address.notebookId}
                  locale={locale}
                />
              </dl>
            </ResourceDetails>
            <div className="ms-auto flex min-w-0 flex-wrap gap-3">
              {showComparison && pageState !== 'idle' ? (
                <Button type="button" variant="outline" className={control} onClick={back}>
                  {m.knowledge_history_back({}, options)}
                </Button>
              ) : null}
              <Button type="button" variant="outline" className={control} onClick={close}>
                {m.knowledge_history_return({}, options)}
              </Button>
            </div>
          </div>
          {compareAdmission !== 'available' && (
            <p id={compareStatusId} role="status">
              {failureText(compareAdmission, 'compare')}
            </p>
          )}
          <p id={historyIntroId} className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {m.knowledge_history_intro({}, options)}
          </p>
          {!['idle', 'ready'].includes(state) ? (
            <p role={state === 'preparing' ? 'status' : 'alert'}>
              {failureText(state, showComparison ? 'compare' : 'page')}
            </p>
          ) : null}
          {failedPage && canRead && (
            <div className="flex min-w-0 flex-wrap gap-3">
              {pageState === 'unavailable' && (
                <Button type="button" className={control} onClick={(event) => void load(failedPage, event)}>
                  {m.knowledge_private_retry({}, options)}
                </Button>
              )}
              {(failedPage.cursor !== null || pageState === 'stale') && firstPage}
            </div>
          )}
          <section
            hidden={!showComparison && !page}
            className="min-w-0 space-y-5 border-y border-border py-5"
            aria-label={m.knowledge_history_comparison({}, options)}
          >
            {showComparison && pair ? (
              <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
                {(['left', 'right'] as const).map((side) => {
                  const revisionId = side === 'left' ? pair.leftRevisionId : pair.rightRevisionId;
                  const row = selected.find((selection) => selection.revisionId === revisionId);
                  const revision = comparison?.[side];
                  const headingId = `${id}-${side}-revision`;
                  const label =
                    side === 'left' ? m.knowledge_history_left({}, options) : m.knowledge_history_right({}, options);
                  return (
                    <div key={side} className="min-w-0 space-y-1">
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="min-w-0 space-y-1 text-sm">
                        <div id={headingId}>
                          {row ? (
                            revisionLabel(row)
                          ) : (
                            <>
                              {revision && <bdi className="font-medium">{revision.title} </bdi>}
                              {(!revision || comparison?.left.title === comparison?.right.title) && (
                                <ResourceIdentifier
                                  value={revisionId}
                                  locale={locale}
                                  label={label}
                                  peers={[pair.leftRevisionId, pair.rightRevisionId]}
                                />
                              )}
                            </>
                          )}
                        </div>
                        {revision && transferAction(revision, headingId)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : (
              <h3 className="font-semibold">{m.knowledge_history_comparison({}, options)}</h3>
            )}
            {!showComparison ? (
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {(['left', 'right'] as const).map((side) => {
                  const value = side === 'left' ? leftRevisionId : rightRevisionId;
                  const otherValue = side === 'left' ? rightRevisionId : leftRevisionId;
                  const selectId = side === 'left' ? leftSelectId : rightSelectId;
                  const selectedLabel =
                    side === 'left' ? m.knowledge_history_left({}, options) : m.knowledge_history_right({}, options);
                  const choice = selected.find((row) => row.revisionId === value);
                  const optionsForSide =
                    choice && !rows.some((row) => row.revisionId === choice.revisionId) ? [choice, ...rows] : rows;
                  return (
                    <Field key={side} className="min-w-0">
                      <FieldLabel htmlFor={selectId}>{selectedLabel}</FieldLabel>
                      <Select
                        value={choice?.revisionId ?? null}
                        onValueChange={(nextValue) => {
                          const row = rows.find((entry) => entry.revisionId === nextValue);
                          if (!row || !live.current || !isCurrent() || busy.current || row.revisionId === otherValue)
                            return;
                          focus.cancel();
                          const change = side === 'left' ? setLeft : setRight;
                          change(row);
                        }}
                      >
                        <SelectTrigger
                          id={selectId}
                          aria-describedby={historyIntroId}
                          className="data-[size=default]:h-auto w-full min-w-0 whitespace-normal text-start [overflow-wrap:anywhere] *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:whitespace-normal"
                          disabled={pending || !page}
                        >
                          <SelectValue placeholder={m.knowledge_history_choose({}, options)}>
                            {choice ? revisionLabel(choice) : undefined}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent align="start">
                          <SelectGroup>
                            {optionsForSide.map((row) => (
                              <SelectItem
                                key={row.revisionId}
                                value={row.revisionId}
                                disabled={
                                  row.revisionId === otherValue ||
                                  !rows.some((entry) => entry.revisionId === row.revisionId)
                                }
                                className="min-h-14 items-start whitespace-normal py-2 [&>:first-child]:min-w-0 [&>:first-child]:max-w-full [&>:first-child]:shrink [&>:first-child]:whitespace-normal [&>:first-child]:[overflow-wrap:anywhere]"
                              >
                                {revisionLabel(row)}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  );
                })}
              </div>
            ) : null}
            <div className="flex min-w-0 flex-wrap items-start gap-3">
              <Button
                ref={compareTrigger}
                type="button"
                variant="outline"
                className={control}
                hidden={showComparison}
                aria-describedby={compareDescribedBy}
                disabled={
                  showComparison ||
                  pending ||
                  !operations ||
                  !page ||
                  compareAdmission !== 'available' ||
                  !leftRevisionId ||
                  !rightRevisionId ||
                  leftRevisionId === rightRevisionId
                }
                onClick={(event) => void compare({ leftRevisionId, rightRevisionId }, compareTrigger.current, event)}
              >
                {m.knowledge_history_compare({}, options)}
              </Button>
              {!showComparison && compareAdmission === 'available' ? (
                <p id={compareHelpId} className="min-w-0 flex-1 basis-48 text-sm leading-relaxed text-muted-foreground">
                  {m.knowledge_history_difference_help({}, options)}
                </p>
              ) : pair && !pending && compareState !== 'ready' && compareAdmission === 'available' ? (
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  disabled={!operations}
                  onClick={(event) => void compare(pair, returnTarget.current, event)}
                >
                  {m.knowledge_history_retry_pair({}, options)}
                </Button>
              ) : null}
            </div>
          </section>
          {showComparison ? (
            comparison ? (
              <KnowledgeHistoryComparisonView
                comparison={comparison}
                selected={selected}
                recovery={!conflictPair && !comparisonOnly ? recovery : undefined}
                onRecovered={() => {
                  invalidate();
                  clearHistory();
                }}
                draft={draft}
                locale={locale}
                {...(workingRevisionId ? { workingRevisionId } : {})}
                onRestore={
                  onRestore && !conflictPair
                    ? (revision) => {
                        if (current(sequence.current) && onRestore(revision)) close();
                      }
                    : undefined
                }
              />
            ) : null
          ) : null}
          <div hidden={showComparison || !page} className="min-w-0 space-y-5">
            {page ? (
              <>
                <ol className="min-w-0 divide-y divide-border">
                  {page.revisions.map((row) => (
                    <li key={row.revisionId} className="min-w-0 space-y-3 py-5">
                      <div className="flex min-w-0 items-start justify-between gap-x-3">
                        <div id={`${id}-revision-title-${row.revisionId}`} className="min-w-0">
                          <h3 className="font-semibold leading-snug [overflow-wrap:anywhere]">{row.title}</h3>
                          <time dateTime={row.createdAt} className="text-sm tabular-nums text-muted-foreground">
                            {formatHistoryDate(row.createdAt)} · {saver(row, locale)}
                          </time>
                          {references.has(row.revisionId) && (
                            <bdi className="ms-2 font-mono text-xs text-muted-foreground" dir="ltr">
                              {shortenIdentifier(row.revisionId, references.get(row.revisionId))}
                            </bdi>
                          )}
                          {leftRevisionId === row.revisionId || rightRevisionId === row.revisionId ? (
                            <p className="text-sm font-medium">
                              {leftRevisionId === row.revisionId
                                ? m.knowledge_history_left({}, options)
                                : m.knowledge_history_right({}, options)}
                            </p>
                          ) : null}
                        </div>
                        <ResourceDetails label={m.knowledge_workspace_details({}, options)}>
                          <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
                            <div className="min-w-0">
                              <dt className="text-sm font-medium">{m.knowledge_private_language({}, options)}</dt>
                              <dd className="text-sm text-muted-foreground">{row.language ?? '—'}</dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-sm font-medium">{m.knowledge_private_licence({}, options)}</dt>
                              <dd className="break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                                {row.licence}
                              </dd>
                            </div>
                            <KnowledgeIdentity
                              label={m.knowledge_private_revision({}, options)}
                              value={row.revisionId}
                              locale={locale}
                              peers={rows.map((entry) => entry.revisionId)}
                            />
                            <KnowledgeIdentity
                              label={m.knowledge_history_digest({}, options)}
                              value={row.sha256}
                              locale={locale}
                              peers={rows.map((entry) => entry.sha256)}
                            />
                          </dl>
                        </ResourceDetails>
                      </div>
                      {!showComparison && (
                        <div className="flex flex-wrap items-center gap-2 empty:hidden">
                          {row.revisionId === workingRevisionId && !conflictPair ? (
                            <span className="text-sm font-medium">{m.revisiondesk_current({}, options)}</span>
                          ) : (
                            workingRevisionId &&
                            !conflictPair &&
                            compareAdmission === 'available' && (
                              <Button
                                type="button"
                                variant="outline"
                                className={control}
                                disabled={pending}
                                aria-describedby={`${id}-revision-title-${row.revisionId}`}
                                onClick={(event) => {
                                  if (!live.current || !isCurrent() || busy.current) return;
                                  const base = workingRow?.revisionId === workingRevisionId ? workingRow : null;
                                  setLeft(row);
                                  setRight(base);
                                  void compare(
                                    { leftRevisionId: row.revisionId, rightRevisionId: workingRevisionId },
                                    event.currentTarget,
                                    event,
                                    base ? [row, base] : [row],
                                  );
                                }}
                              >
                                {m.revisiondesk_compare({}, options)}
                              </Button>
                            )
                          )}
                          {transferAction(row, `${id}-revision-title-${row.revisionId}`)}
                        </div>
                      )}
                      {!showComparison && linkedOperations && (
                        <RevisionBacklinks
                          key={JSON.stringify([
                            address.notebookId,
                            address.documentId,
                            row.revisionId,
                            row.sha256,
                            binding.viewer,
                            binding.csrfToken,
                            locale,
                            linkedOperations.ownedAdmission,
                          ])}
                          disabled={pending}
                          titleId={`${id}-revision-title-${row.revisionId}`}
                          address={address}
                          target={row}
                          workingRevisionId={workingRevisionId}
                          binding={binding}
                          operations={linkedOperations}
                          locale={locale}
                          isCurrent={() => live.current && isCurrent()}
                          onRetire={onRetire}
                          region={`${id}-backlinks-${row.revisionId}`}
                        />
                      )}
                    </li>
                  ))}
                </ol>
                {!page.revisions.length ? (
                  <p role="status">
                    {page.next === null
                      ? m.knowledge_history_empty({}, options)
                      : m.knowledge_history_sparse({}, options)}
                  </p>
                ) : null}
              </>
            ) : null}
            {page && (
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                {navigation.trail.page === 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    className={control}
                    disabled={pending || !canRead}
                    onClick={(event) => void load(firstKnowledgeHistoryPage(), event)}
                  >
                    {m.settings_reload({}, options)}
                  </Button>
                )}
                <VisitedPageNavigation
                  locale={locale}
                  section={m.knowledge_history_heading({}, options)}
                  busy={pending || !canRead}
                  {...knowledgeHistoryPages(navigation, page.next, load)}
                />
                {navigation.trail.page !== 1 && !navigation.trail.prior.length && (
                  <p role="status" className="max-w-prose text-sm text-muted-foreground">
                    {m.knowledge_history_window_edge({}, options)}
                  </p>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
