import { ResourceIdentifier } from '../../../resource-identifier';
import {
  buildJournalDraftPatch,
  emptyJournalDraft,
  journalDraftText,
  reviewJournalDraft,
  formatJournalDate,
  formatJournalAssessment,
  parseJournalDateText,
  MAX_JOURNAL_REFLECTION_CHARACTERS,
  MAX_JOURNAL_REFLECTION_BYTES,
  type JournalDraft,
  type JournalField,
  type JournalFieldDraft,
  type ProgressSessionJournalPatch,
} from '@rezics/progress';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useId,
  type FormEvent,
  type Ref,
  type ReactNode,
} from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { LibraryTitle } from '../../title';
import { SubjectCover, rowRatio } from '../../subject-row';
import { diaryPeriodTitle } from './reading-period';
import { useOperation } from '../../application';
import { useSession } from '../../application';
import type { ProgressSessionView } from '../progress/progress-reads';
import { bookSessionSubject } from '../reading-finish/target';
import {
  correctOccurrenceJournal,
  readOccurrenceJournal,
  changeOccurrenceLifecycle,
  type JournalReadResult,
  type JournalPatch,
} from './occurrence-server';

import { reviewReport } from './undated';
import { diaryRouteSearch, historyReturn } from './address';
import {
  journalEditorFields,
  PrivateJournalDraftNavigation,
  selectedJournalFields,
  usePrivateJournalDraftNavigation,
} from './draft-navigation';

const ReadingFeedbackTarget = lazy(() =>
  import('../reading-finish/feedback').then(({ ReadingFeedbackTarget }) => ({ default: ReadingFeedbackTarget })),
);

type JournalBody = JournalPatch;
type JournalCommand = {
  sessionId: string;
  viewer: string;
  csrfToken: string;
  key: string;
  body: JournalBody;
};
type LifecycleCommand = {
  action: 'reopen' | 'retire';
  sessionId: string;
  viewer: string;
  csrfToken: string;
  key: string;
  revision: number;
};

type LifecycleIntent = Readonly<{
  data: Readonly<LifecycleCommand>;
  send: typeof changeOccurrenceLifecycle;
  context: string;
}>;

type PrivateJournal = Extract<JournalReadResult, { kind: 'ready' }>['journal'];
type JournalCustody = {
  command?: JournalCommand;
  basis?: PrivateJournal;
  acknowledgedRevision?: number;
  flight?: object;
  listeners?: Set<() => void>;
  lifecycle?: LifecycleIntent;
  lifecycleFlight?: object;
  lifecycleConflict?: LifecycleIntent;
};
// Only the existing progress-reader lifetime can retain a dispatched command through a read replacement.
// Only dispatched commands and their recovery comparisons survive here. Neither authorizes a current read.
const journalCommands = new WeakMap<object, JournalCustody>();
function journalCustody(lifetime: object | undefined): JournalCustody {
  if (!lifetime) return {};
  let retained = journalCommands.get(lifetime);
  if (!retained) journalCommands.set(lifetime, (retained = {}));
  return retained;
}

function draftFromPatch(patch: ProgressSessionJournalPatch): JournalDraft {
  const draft = { ...emptyJournalDraft() };
  for (const field of ['startDate', 'finishDate', 'reflection', 'assessment'] as const) {
    if (!Object.hasOwn(patch, field)) continue;
    const value = patch[field];
    draft[field] =
      value === null
        ? { kind: 'clear' }
        : {
            kind: 'set',
            text:
              field === 'startDate' || field === 'finishDate'
                ? formatJournalDate(patch[field] ?? null)
                : field === 'reflection'
                  ? (patch.reflection ?? '')
                  : formatJournalAssessment(patch.assessment!.units),
          };
  }
  return draft;
}

function freezeJournalCommand(command: JournalCommand): JournalCommand {
  const parsed = buildJournalDraftPatch(command.body.revision, draftFromPatch(command.body));
  if (!parsed.ok) throw new Error('Invalid journal draft');
  const body = structuredClone(parsed.patch);
  for (const field of ['startDate', 'finishDate', 'assessment'] as const)
    if (body[field] && typeof body[field] === 'object') Object.freeze(body[field]);
  return Object.freeze({ ...command, body: Object.freeze(body) });
}

function currentJournal(
  result: JournalReadResult | undefined,
  sessionId: string,
  viewer: string | null,
  csrfToken: string | null,
) {
  return result?.kind === 'ready' &&
    result.journal.sessionId === sessionId &&
    result.viewer === viewer &&
    result.csrfToken === csrfToken
    ? result.journal
    : null;
}

/** Replacement of an owner, credential, source or return visit cannot inherit private commands. */
export function PrivateOccurrenceControls(props: {
  session: ProgressSessionView;
  isCurrent: () => boolean;
  lifetime?: object | undefined;
  refreshOccurrence?: (reopenedRevision?: number) => Promise<void>;
}) {
  const owner = useSession();
  const location = useLocation();
  const read = useOperation('progress_session.read');
  const journalRead = useOperation('progress_session_journal.read');
  const identity = JSON.stringify([
    owner.state,
    owner.subject,
    owner.csrfToken,
    props.session.id,
    props.session.subjectId,
    props.session.versionSubjectId,
    location.search.history,
    read,
    journalRead,
  ]);
  const source = useRef({ lifetime: props.lifetime, identity, generation: 0 });
  if (source.current.lifetime !== props.lifetime || source.current.identity !== identity) {
    const previous = source.current.lifetime && journalCommands.get(source.current.lifetime);
    if (previous) {
      delete previous.lifecycle;
      delete previous.lifecycleConflict;
    }
    source.current = { lifetime: props.lifetime, identity, generation: source.current.generation + 1 };
  }
  if (owner.state !== 'signed-in' || !owner.csrfToken || !read || !journalRead) {
    const previous = props.lifetime && journalCommands.get(props.lifetime);
    if (previous) {
      delete previous.lifecycle;
      delete previous.lifecycleConflict;
    }
    return <p role="status">{m.library_occurrence_unavailable()}</p>;
  }
  if (!props.isCurrent()) return <p role="status">{m.library_occurrence_unavailable()}</p>;
  return (
    <PrivateJournalDraftNavigation
      key={JSON.stringify([
        owner.subject,
        owner.csrfToken,
        props.session.id,
        props.session.subjectId,
        props.session.versionSubjectId,
        location.search.history,
        source.current.generation,
      ])}
    >
      <OccurrenceControls {...props} />
    </PrivateJournalDraftNavigation>
  );
}

function OccurrenceControls({
  session,
  isCurrent,
  lifetime,
  refreshOccurrence,
}: {
  session: ProgressSessionView;
  isCurrent: () => boolean;
  lifetime?: object | undefined;
  refreshOccurrence?: (reopenedRevision?: number) => Promise<void>;
}) {
  const router = useRouter();
  const location = useLocation();
  const address = historyReturn(location.search.history);
  const report = address && reviewReport(address);
  const returnSearch = address && diaryRouteSearch(address);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const flight = useRef(false);
  const [custody] = useState(() => journalCustody(lifetime));
  useSyncExternalStore(
    useCallback(
      (listener: () => void) => {
        (custody.listeners ??= new Set()).add(listener);
        return () => {
          custody.listeners!.delete(listener);
        };
      },
      [custody],
    ),
    () => custody.flight ?? custody.lifecycleFlight,
    () => undefined,
  );
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const listAllowed = useOperation('progress_session.list');
  const createAllowed = useOperation('progress_session.create');
  const film = session.subject?.type === 'schema:Movie';
  const viewing = film && session.state === 'completed';
  const reading = session.state === 'completed' && !!bookSessionSubject(session);
  const editLabel = film
    ? m.library_diary_film_edit()
    : reading
      ? m.reading_finish_correct()
      : m.library_journal_edit_entry();
  const readAllowed = useOperation('progress_session.read');
  const journalReadAllowed = useOperation('progress_session_journal.read');
  const journalUpdateAllowed = useOperation('progress_session_journal.update');
  const reopenAllowed = useOperation('progress_session.reopen');
  const retireAllowed = useOperation('progress_session.retire');
  const sessionState = useSession();
  const currentViewer = sessionState.state === 'signed-in' ? (sessionState.subject ?? null) : null;
  const csrfToken = sessionState.state === 'signed-in' ? (sessionState.csrfToken ?? null) : null;
  const enabled = readAllowed && journalReadAllowed && currentViewer !== null && csrfToken !== null && isCurrent();
  const queryKey = useMemo(
    () => ['private-occurrence-journal', currentViewer, csrfToken, session.id] as const,
    [currentViewer, csrfToken, session.id],
  );
  const query = useQuery<JournalReadResult>({
    queryKey,
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    throwOnError: false,
    queryFn: async ({ signal }) => {
      signal.throwIfAborted();
      const result = await readOccurrenceJournal({ data: { sessionId: session.id } });
      signal.throwIfAborted();
      // A failed refresh must leave the draft, its original read and exact Retry reachable.
      if (result.kind === 'unavailable') throw new Error('Journal read unavailable');
      const previous = currentJournal(
        queryClient.getQueryData<JournalReadResult>(queryKey),
        session.id,
        currentViewer,
        csrfToken,
      );
      if (previous && result.kind === 'ready' && result.journal.revision < previous.revision)
        throw new Error('Journal read is older than the accepted revision');
      return result;
    },
  });
  const journal = currentJournal(query.data, session.id, currentViewer, csrfToken);
  // A journal correction invalidates the old reported-period snapshot. Offer a fresh window at this session
  // separately from the original return, which still identifies its exact period and cursor.
  const finish = session.state === 'completed' ? journal?.finishDate : null;
  const savedPeriod = finish ? { year: finish.year, month: finish.month ?? ('unallocated' as const) } : {};
  const retainedCommand = custody.command;
  const retained =
    retainedCommand &&
    retainedCommand.sessionId === session.id &&
    retainedCommand.viewer === currentViewer &&
    retainedCommand.csrfToken === csrfToken
      ? retainedCommand
      : null;
  const [draft, setDraft] = useState<JournalDraft>(() =>
    retained ? draftFromPatch(retained.body) : emptyJournalDraft(),
  );
  const fields = journalEditorFields(viewing);
  const selected = selectedJournalFields(draft, viewing);
  // Reference equality identifies only the selections actually sent. Later edits get new selections.
  const submittedDraft = useRef<JournalDraft | null>(retained ? draft : null);
  const [review, setReview] = useState<JournalCommand | null>(retained);
  const [reviewBasis, setReviewBasis] = useState<PrivateJournal | null>(retained ? (custody.basis ?? null) : null);
  const [editing, setEditing] = useState(Boolean(retained));
  const refreshButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const reactionButton = useRef<HTMLButtonElement>(null);
  const reactionEntry = useRef(false);
  const journalForm = useRef<HTMLFormElement>(null);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const savedStatus = useRef<HTMLDivElement>(null);
  const focusSaved = useRef(false);
  const editField = useRef<JournalField | null>(null);
  const returningToRead = useRef(false);
  // The private read can mount after the browser has already looked for the fragment.
  const arrived = useRef(false);
  useEffect(() => {
    if (!reading || arrived.current || !enabled || !journal || location.hash?.replace(/^#/, '') !== 'reading-journal')
      return;
    const button = editButton.current;
    if (!button || button.disabled) return;
    arrived.current = true;
    const active = document.activeElement;
    if (active && active !== document.body && active.id !== 'main-content' && active.id !== 'reading-journal') return;
    button.focus({ preventScroll: true });
    button.scrollIntoView?.({ block: 'center' });
  }, [reading, enabled, journal, location.hash]);
  function focusJournalField(field: JournalField) {
    const group = journalForm.current?.querySelector<HTMLElement>(`[data-journal-field="${field}"]`);
    group?.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true });
    (field === fields[0] ? editorHeading.current : group)?.scrollIntoView?.({ block: 'start' });
  }
  useEffect(() => {
    if (!editing || retained) return;
    if (review) {
      reviewHeading.current?.focus({ preventScroll: true });
      reviewHeading.current?.scrollIntoView?.({ block: 'start' });
    } else if (editField.current) {
      const field = editField.current;
      editField.current = null;
      focusJournalField(field);
    }
  }, [editing, review]);
  useEffect(() => {
    if (!editing && returningToRead.current && !query.isFetching) {
      returningToRead.current = false;
      ((reactionEntry.current && reactionButton.current) || editButton.current || refreshButton.current)?.focus();
    }
  }, [editing, query.isFetching, journal]);
  const working = journal
    ? {
        startDate: journalDraftText(journal, draft, 'startDate'),
        finishDate: journalDraftText(journal, draft, 'finishDate'),
        reflection: journalDraftText(journal, draft, 'reflection'),
        assessment: journalDraftText(journal, draft, 'assessment'),
      }
    : { startDate: '', finishDate: '', reflection: '', assessment: '' };
  // Decimal keyboards may only offer the locale separator. Keep the input and selection
  // identity intact, and let the shared half-point parser validate the canonical text.
  const score = draft.assessment;
  const parsedDraft = buildJournalDraftPatch(
    journal?.revision ?? 0,
    score.kind === 'set' && score.text.includes(',') && new Intl.NumberFormat(getLocale()).format(0.5) === '0,5'
      ? { ...draft, assessment: { kind: 'set', text: score.text.replace(',', '.') } }
      : draft,
  );
  const body = parsedDraft.ok && parsedDraft.changedFields.length ? parsedDraft.patch : null;
  const [journalCommand, setJournalCommand] = useState<JournalCommand | null>(retained);
  const [journalNotice, setJournalNotice] = useState<'saved' | 'invalid' | 'denied' | null>(null);
  const firstUnsaved = journalNotice === 'saved' ? selected[0] : undefined;
  useEffect(() => {
    if (journalNotice !== 'saved' || !focusSaved.current) return;
    focusSaved.current = false;
    const result = savedStatus.current;
    if (!result || result.ownerDocument.activeElement !== result.ownerDocument.body) return;
    result.focus({ preventScroll: true });
    result.scrollIntoView?.({ block: 'start' });
  }, [journalNotice]);
  const acceptedRevision = journalCommand ? custody.acknowledgedRevision : undefined;
  const awaitingReadback = acceptedRevision !== undefined && (!journal || journal.revision < acceptedRevision);
  const [refusedField, setRefusedField] = useState<string | null>(null);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);
  const rejected = conflictRevision !== null && (!journal || journal.revision <= conflictRevision);
  // Focus/reconnect can also replace the comparison without a failed write.
  const changedDuringReview = !!review && !journalCommand && review.body.revision !== journal?.revision;
  const needsComparison = editing && (conflictRevision !== null || changedDuringReview);
  const lifecycleContext = JSON.stringify([currentViewer, csrfToken, session.id, location.search.history]);
  const lifecyclePermitted = (intent: LifecycleIntent) =>
    intent.context === lifecycleContext && (intent.data.action === 'reopen' ? reopenAllowed : retireAllowed);
  if (custody.lifecycle && !lifecyclePermitted(custody.lifecycle)) delete custody.lifecycle;
  if (custody.lifecycleConflict && !lifecyclePermitted(custody.lifecycleConflict)) delete custody.lifecycleConflict;
  const retainedLifecycle = custody.lifecycle ?? null;
  const [lifecycleCommand, setLifecycleCommand] = useState<LifecycleIntent | null>(retainedLifecycle);
  // This ref closes the gap between activation and rendering: no second review can replace the first intent.
  const lifecycleChoice = useRef<LifecycleIntent | null>(retainedLifecycle);
  const lifecycleDispatched = lifecycleCommand !== null && custody.lifecycle === lifecycleCommand;
  const lifecyclePending = lifecycleDispatched && !!custody.lifecycleFlight;
  const lifecyclePanel = useRef<HTMLDivElement>(null);
  const lifecycleSubmit = useRef<HTMLButtonElement>(null);
  const lifecycleLauncher = useRef<HTMLButtonElement | null>(null);
  const lifecycleRecovery = useRef<HTMLButtonElement>(null);
  const lifecycleResult = useRef<HTMLParagraphElement>(null);
  const lifecycleFocus = useRef<{
    from: Element | null;
    to: 'submit' | 'launcher' | 'recovery' | 'result';
  } | null>(null);
  const lifecycleReading = useRef(false);
  const [readingLifecycle, setReadingLifecycle] = useState(false);
  const [lifecycleNotice, setLifecycleNotice] = useState<'conflict' | 'uncertain' | 'denied' | 'saved' | null>(
    retainedLifecycle ? 'uncertain' : null,
  );
  const [lifecycleConflictRevision, setLifecycleConflictRevision] = useState<number | null>(
    custody.lifecycleConflict?.data.revision ?? null,
  );
  const [terminal, setTerminal] = useState(false);
  const authority = useRef({ journalUpdateAllowed, generation: 0 });
  if (authority.current.journalUpdateAllowed !== journalUpdateAllowed)
    authority.current = { journalUpdateAllowed, generation: authority.current.generation + 1 };
  useEffect(() => {
    // Admission replacement can retire rendering, but cannot settle a dispatched command.
    setReview(retained);
    setReviewBasis(retained ? (custody.basis ?? null) : null);
    setJournalCommand(retained);
    setJournalNotice(null);
  }, [journalUpdateAllowed]);

  if (lifecycleChoice.current && !lifecyclePermitted(lifecycleChoice.current)) {
    lifecycleChoice.current = null;
    lifecycleFocus.current = null;
  }
  useEffect(() => {
    if (lifecycleCommand && !lifecyclePermitted(lifecycleCommand)) {
      setLifecycleCommand(null);
      setLifecycleNotice(null);
    }
    if (!custody.lifecycleConflict) setLifecycleConflictRevision(null);
  }, [reopenAllowed, retireAllowed]);

  const leaving = useRef(false);
  const departed = useRef(false);
  const [departureIdentity] = useState(() => ({}));
  const currentRef = useRef({
    sessionId: session.id,
    viewer: currentViewer,
    csrfToken,
    isCurrent,
    enabled,
    journalUpdateAllowed,
    reopenAllowed,
    retireAllowed,
  });
  currentRef.current = {
    sessionId: session.id,
    viewer: currentViewer,
    csrfToken,
    isCurrent,
    enabled,
    journalUpdateAllowed,
    reopenAllowed,
    retireAllowed,
  };

  const stillCurrent = (command: { sessionId: string; viewer: string; csrfToken: string }) =>
    live.current &&
    !departed.current &&
    !leaving.current &&
    currentRef.current.enabled &&
    currentRef.current.sessionId === command.sessionId &&
    currentRef.current.viewer === command.viewer &&
    currentRef.current.csrfToken === command.csrfToken &&
    currentRef.current.isCurrent();

  useEffect(() => {
    const request = lifecycleFocus.current;
    lifecycleFocus.current = null;
    if (!request || !enabled || !isCurrent() || departed.current || leaving.current) return;
    const active = document.activeElement;
    if (active !== request.from && (request.from?.isConnected || active !== document.body)) return;
    const target =
      request.to === 'submit'
        ? lifecycleSubmit.current
        : request.to === 'launcher'
          ? lifecycleLauncher.current
          : request.to === 'recovery'
            ? lifecycleRecovery.current
            : lifecycleResult.current;
    if (target?.isConnected && !('disabled' in target && target.disabled)) target.focus();
  }, [lifecycleCommand, lifecycleNotice, lifecycleConflictRevision, session.revision]);

  usePrivateJournalDraftNavigation({
    identity: departureIdentity,
    isCurrent: () => live.current && !departed.current && !leaving.current && !terminal && enabled && isCurrent(),
    draft,
    command: journalCommand
      ? busy || custody.flight
        ? 'pending'
        : acceptedRevision !== undefined
          ? 'acknowledged'
          : 'uncertain'
      : null,
    discard: () => {
      departed.current = true;
      setDraft(emptyJournalDraft());
      setReview(null);
      setReviewBasis(null);
      setRefusedField(null);
      setEditing(false);
    },
  });

  const leaveRetiredDetail = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    setTerminal(true);
    queryClient.removeQueries({ queryKey });
    void router.navigate({ to: '/library/history', search: returnSearch ?? {} });
  }, [queryClient, queryKey, router, location.search.history]);

  useEffect(() => {
    if (query.data?.kind === 'missing' || query.data?.kind === 'retired') leaveRetiredDetail();
  }, [leaveRetiredDetail, query.data?.kind]);

  async function sendJournal(command: JournalCommand) {
    if (
      !currentRef.current.journalUpdateAllowed ||
      !stillCurrent(command) ||
      flight.current ||
      custody.flight ||
      custody.lifecycle ||
      custody.lifecycleFlight ||
      lifecycleChoice.current
    )
      return;
    if (custody.command && custody.command !== command) return;
    const replay = !!custody.command;
    if (!replay) {
      if (needsComparison || command.body.revision !== journal?.revision) return;
      submittedDraft.current = draft;
    }
    custody.command ??= command;
    if (reviewBasis !== null) custody.basis ??= reviewBasis;
    const attempt = {};
    custody.flight = attempt;
    custody.listeners?.forEach((listener) => listener());
    flight.current = true;
    const generation = authority.current.generation;
    setBusy(true);
    setJournalCommand(command);
    setJournalNotice(null);
    const result = await correctOccurrenceJournal({ data: command }).catch(() => ({ kind: 'uncertain' as const }));
    if (custody.flight === attempt) delete custody.flight;
    custody.listeners?.forEach((listener) => listener());
    flight.current = false;
    if (!stillCurrent(command)) return;
    setBusy(false);
    if (generation !== authority.current.generation) return;
    if (!currentRef.current.journalUpdateAllowed) {
      setJournalCommand(null);
      setJournalNotice(null);
      return;
    }
    // Refusal of a replay cannot establish whether the original write took effect.
    if (replay && result.kind === 'denied') {
      setJournalNotice('denied');
      return;
    }
    if (result.kind === 'uncertain' || result.kind === 'acknowledged') {
      if (result.kind === 'acknowledged') custody.acknowledgedRevision = result.revision;
      setJournalCommand(command);
      return;
    }
    delete custody.command;
    delete custody.basis;
    delete custody.acknowledgedRevision;
    setJournalCommand(null);
    setReview(null);
    if (result.kind === 'saved') {
      queryClient.setQueryData<JournalReadResult>(queryKey, (previous) => {
        if (previous && previous.kind !== 'ready') return previous;
        if (previous && previous.journal.revision > result.journal.revision) return previous;
        return {
          kind: 'ready',
          viewer: command.viewer,
          csrfToken: command.csrfToken,
          journal: result.journal,
        };
      });
      const submitted = submittedDraft.current!;
      setDraft((current) => ({
        startDate: current.startDate === submitted.startDate ? { kind: 'untouched' } : current.startDate,
        finishDate: current.finishDate === submitted.finishDate ? { kind: 'untouched' } : current.finishDate,
        reflection: current.reflection === submitted.reflection ? { kind: 'untouched' } : current.reflection,
        assessment: current.assessment === submitted.assessment ? { kind: 'untouched' } : current.assessment,
      }));
      submittedDraft.current = null;
      focusSaved.current =
        document.activeElement === document.body ||
        reviewHeading.current?.parentElement?.contains(document.activeElement) === true;
      setJournalNotice('saved');
      setConflictRevision(null);
      return;
    }
    if (result.kind === 'conflict') {
      setConflictRevision(command.body.revision);
      return;
    }
    if (result.kind === 'denied') {
      setJournalNotice('denied');
      return;
    }
    if (result.kind === 'invalid') {
      setRefusedField(result.field);
      setJournalNotice('invalid');
      return;
    }
    if (result.kind === 'missing' || result.kind === 'retired') {
      leaveRetiredDetail();
    }
  }

  function discardJournalDraft() {
    if (!isCurrent() || departed.current || leaving.current || custody.command || custody.flight || busy) return;
    setDraft(emptyJournalDraft());
    setReview(null);
    setReviewBasis(null);
    setRefusedField(null);
    if (rejected) void query.refetch();
    setJournalNotice(null);
    returningToRead.current = true;
    setEditing(false);
  }

  function submitJournal(event: FormEvent) {
    event.preventDefault();
    if (
      !journal ||
      !body ||
      !journalUpdateAllowed ||
      journalCommand ||
      lifecycleChoice.current ||
      custody.lifecycleFlight ||
      busy ||
      terminal ||
      !currentViewer ||
      !csrfToken
    )
      return;
    if (needsComparison) return;
    const command = freezeJournalCommand({
      sessionId: session.id,
      viewer: currentViewer,
      csrfToken,
      key: crypto.randomUUID(),
      body,
    });
    setReviewBasis(structuredClone(journal));
    setReview(command);
    setJournalNotice(null);
    setRefusedField(null);
  }

  function restoreLifecycleFocus(to: 'launcher' | 'recovery' | 'result') {
    if (lifecyclePanel.current?.contains(document.activeElement))
      lifecycleFocus.current = { from: document.activeElement, to };
  }

  async function submitLifecycle(intent: LifecycleIntent) {
    const command = intent.data;
    if (
      lifecycleChoice.current !== intent ||
      (custody.lifecycle && custody.lifecycle !== intent) ||
      !(command.action === 'reopen' ? currentRef.current.reopenAllowed : currentRef.current.retireAllowed) ||
      !stillCurrent(command) ||
      flight.current ||
      custody.flight ||
      custody.command ||
      custody.lifecycleFlight
    )
      return;
    // Only dispatch seals the review. Every replay uses this exact data and the sender captured at review.
    const replay = custody.lifecycle === intent;
    custody.lifecycle = intent;
    const attempt = {};
    custody.lifecycleFlight = attempt;
    custody.listeners?.forEach((listener) => listener());
    flight.current = true;
    setBusy(true);
    setLifecycleNotice(null);
    const result = await intent.send({ data: command }).catch(() => ({ kind: 'uncertain' as const }));
    if (custody.lifecycleFlight === attempt) delete custody.lifecycleFlight;
    custody.listeners?.forEach((listener) => listener());
    flight.current = false;
    if (!stillCurrent(command)) return;
    setBusy(false);
    if (custody.lifecycle !== intent) return;
    if (result.kind === 'uncertain' || (replay && result.kind === 'denied')) {
      setLifecycleNotice('uncertain');
      return;
    }
    delete custody.lifecycle;
    lifecycleChoice.current = null;
    setLifecycleCommand(null);
    if (result.kind === 'denied') {
      restoreLifecycleFocus('launcher');
      setLifecycleNotice('denied');
      return;
    }
    if (result.kind === 'saved') {
      restoreLifecycleFocus('result');
      delete custody.lifecycleConflict;
      setLifecycleConflictRevision(null);
      if (result.session.state === 'retired') {
        leaveRetiredDetail();
        return;
      }
      setLifecycleNotice('saved');
      void (refreshOccurrence?.(result.session.revision) ?? router.invalidate());
      return;
    }
    if (result.kind === 'conflict') {
      restoreLifecycleFocus('recovery');
      custody.lifecycleConflict = intent;
      setLifecycleConflictRevision(command.revision);
      setLifecycleNotice('conflict');
      void (refreshOccurrence?.() ?? router.invalidate());
      return;
    }
    leaveRetiredDetail();
  }

  function chooseLifecycle(action: 'reopen' | 'retire', launcher: HTMLButtonElement) {
    if (
      !(action === 'reopen' ? reopenAllowed : retireAllowed) ||
      !isCurrent() ||
      !currentViewer ||
      !csrfToken ||
      terminal ||
      departed.current ||
      leaving.current ||
      busy ||
      flight.current ||
      custody.flight ||
      custody.command ||
      custody.lifecycle ||
      custody.lifecycleFlight ||
      lifecycleChoice.current ||
      journalCommand !== null ||
      review !== null ||
      lifecycleConflictRevision !== null
    )
      return;
    const intent: LifecycleIntent = Object.freeze({
      data: Object.freeze({
        action,
        sessionId: session.id,
        viewer: currentViewer,
        csrfToken,
        revision: session.revision,
        key: crypto.randomUUID(),
      }),
      send: changeOccurrenceLifecycle,
      context: lifecycleContext,
    });
    lifecycleLauncher.current = launcher;
    lifecycleFocus.current = { from: document.activeElement, to: 'submit' };
    lifecycleChoice.current = intent;
    setLifecycleCommand(intent);
    setLifecycleNotice(null);
  }

  function cancelLifecycleReview(intent: LifecycleIntent) {
    if (!stillCurrent(intent.data) || custody.lifecycle || lifecycleChoice.current !== intent) return;
    restoreLifecycleFocus('launcher');
    lifecycleChoice.current = null;
    setLifecycleCommand(null);
  }

  async function readLifecycleCurrent() {
    if (!enabled || !isCurrent() || departed.current || leaving.current || lifecycleReading.current) return;
    lifecycleReading.current = true;
    setReadingLifecycle(true);
    try {
      // The selected occurrence's existing read is an observation, never a receipt for the original write.
      await (refreshOccurrence?.() ?? router.invalidate());
    } finally {
      lifecycleReading.current = false;
      if (live.current && !departed.current && !leaving.current) setReadingLifecycle(false);
    }
  }

  if (terminal || query.data?.kind === 'missing' || query.data?.kind === 'retired') {
    return (
      <section className="space-y-2 border-t pt-4" aria-live="polite">
        <h2 className="font-semibold">{m.library_occurrence_heading()}</h2>
        <p>{m.library_occurrence_retired()}</p>
        <Link
          className={buttonVariants({
            variant: 'outline',
            className: 'ui-control',
          })}
          to="/library/history"
          search={returnSearch ?? {}}
        >
          {m.library_diary_return()}
        </Link>
      </section>
    );
  }

  const filmReturn =
    film && listAllowed ? (
      <Link
        to="/library/progress"
        search={{ subjectId: session.subjectId, state: 'completed' }}
        preload={false}
        className="ui-touch-target flex w-fit items-center text-sm font-medium text-primary underline underline-offset-4"
      >
        {m.library_diary_film_all()}
      </Link>
    ) : null;

  return (
    <section
      id={reading ? 'reading-journal' : undefined}
      className="@container/journal min-w-0 scroll-mt-24 space-y-4 border-t pt-4 [overflow-wrap:anywhere]"
    >
      <div>
        <h2 className="text-lg font-semibold">
          {film ? m.library_diary_film_heading() : m.library_occurrence_heading()}
        </h2>
        <p className="text-sm text-muted-foreground">{m.library_occurrence_private_help()}</p>
      </div>

      {returnSearch ? (
        <Link
          className={buttonVariants({
            variant: 'outline',
            className: 'ui-control',
          })}
          to="/library/history"
          search={returnSearch}
        >
          {address?.review ? m.library_diary_undated() : m.library_diary_heading()}
        </Link>
      ) : null}
      {!editing && filmReturn}
      {query.isPending ? <p role="status">{m.library_occurrence_loading()}</p> : null}
      {journal && rejected && !editing ? (
        <div className="space-y-2">
          <p role="alert">{m.library_occurrence_conflict()}</p>
          <Button
            ref={refreshButton}
            type="button"
            className="ui-control"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {m.library_occurrence_read_current()}
          </Button>
        </div>
      ) : null}
      {query.isError || query.data?.kind === 'denied' ? (
        <div className="space-y-2">
          <p role="status">{query.data?.kind === 'denied' ? m.ctxw_denied() : m.library_occurrence_unavailable()}</p>
          {!journal || (!rejected && !needsComparison && !journalCommand) ? (
            <Button className="ui-control" type="button" variant="outline" onClick={() => void query.refetch()}>
              {m.library_progress_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}

      {journal && !editing && !rejected ? (
        <div className="flex flex-wrap gap-2">
          <Button
            ref={editButton}
            type="button"
            variant="outline"
            className={reading ? 'ui-control h-auto w-full whitespace-normal sm:w-auto' : 'ui-control w-full sm:w-auto'}
            disabled={!journalUpdateAllowed || (busy && !custody.lifecycle)}
            onClick={() => {
              if (!enabled || !isCurrent() || rejected) return;
              setConflictRevision(null);
              reactionEntry.current = false;
              editField.current = reading ? 'finishDate' : fields[0];
              setEditing(true);
            }}
          >
            {editLabel}
          </Button>
          {film && (
            <Button
              ref={reactionButton}
              type="button"
              variant="ghost"
              className="ui-control w-full sm:w-auto"
              disabled={!journalUpdateAllowed || (busy && !custody.lifecycle)}
              onClick={() => {
                if (!enabled || !isCurrent() || rejected) return;
                setConflictRevision(null);
                reactionEntry.current = true;
                editField.current = 'reflection';
                setEditing(true);
              }}
            >
              {m.library_film_reaction()}
            </Button>
          )}
        </div>
      ) : null}
      {reading && enabled && journal && !editing && !busy && !rejected && (
        <Suspense fallback={<p role="status">{m.library_occurrence_loading()}</p>}>
          <ReadingFeedbackTarget {...session} />
        </Suspense>
      )}
      {journal && editing ? (
        <form ref={journalForm} className="min-w-0 space-y-5" onSubmit={submitJournal} noValidate>
          <h3 ref={editorHeading} className="scroll-mt-24 text-lg font-semibold">{editLabel}</h3>
          <JournalTarget session={session} />
          <p className="text-sm text-muted-foreground">{m.library_journal_selection_help()}</p>
          <div className="grid gap-4 @min-[32rem]/journal:grid-cols-2">
            {fields.map((field) => (
              <div
                key={field}
                data-journal-field={field}
                className={field === 'reflection' ? 'min-w-0 @min-[32rem]/journal:col-span-2' : 'min-w-0 scroll-mt-24'}
              >
                <JournalFieldEditor
                  viewing={viewing}
                  field={field}
                  selection={draft[field]}
                  value={working[field]}
                  disabled={!journalUpdateAllowed || (!journalCommand && review !== null)}
                  invalid={!parsedDraft.ok && parsedDraft.field === field}
                  refused={refusedField === field}
                  onChange={(selection) => {
                    if (
                      !enabled ||
                      !isCurrent() ||
                      departed.current ||
                      leaving.current ||
                      !journalUpdateAllowed ||
                      (review && !custody.command)
                    )
                      return;
                    setDraft((current) => ({ ...current, [field]: selection }));
                    if (!custody.command) setJournalNotice(null);
                    setRefusedField(null);
                  }}
                />
              </div>
            ))}
          </div>
          {journalNotice === 'denied' ? <p role="alert">{m.ctxw_denied()}</p> : null}
          {journalNotice === 'invalid' ? (
            <p role="alert">{m.library_journal_native_refusal({ field: journalFieldLabel(refusedField, viewing) })}</p>
          ) : null}
          {review && !changedDuringReview ? (
            <JournalDraftReview
              heading={reviewHeading}
              session={session}
              journal={reviewBasis ?? journal}
              draft={draftFromPatch(review.body)}
              revision={review.body.revision}
            >
              <Button
                className="ui-control"
                type="button"
                disabled={busy || !journalUpdateAllowed || !!custody.flight}
                onClick={() => void sendJournal(review)}
              >
                {journalCommand ? m.library_rich_entry_retry() : m.library_occurrence_save()}
              </Button>
              {!journalCommand ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (isCurrent() && !custody.command) {
                      editField.current = selected[0] ?? fields[0];
                      setReview(null);
                    }
                  }}
                >
                  {m.library_journal_correct_draft()}
                </Button>
              ) : null}
            </JournalDraftReview>
          ) : (
            <Button
              className="ui-control"
              type="submit"
              disabled={
                !journalUpdateAllowed ||
                busy ||
                !body ||
                journalCommand !== null ||
                lifecycleCommand !== null ||
                !!custody.lifecycleFlight ||
                needsComparison
              }
            >
              {m.library_journal_review()}
            </Button>
          )}
          {!journalCommand && !firstUnsaved ? (
            <div className="flex justify-end border-t pt-3">
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                className="ui-control w-full sm:w-auto"
                onClick={discardJournalDraft}
              >
                {m.library_progress_cancel()}
              </Button>
            </div>
          ) : null}
          {journalCommand && !custody.flight ? (
            <div className="space-y-2">
              <p role="status">
                {acceptedRevision !== undefined
                  ? m.library_occurrence_acknowledged()
                  : m.library_occurrence_uncertain()}
              </p>
              {acceptedRevision === undefined ? (
                <p className="text-sm text-muted-foreground">{m.library_journal_retry_identity()}</p>
              ) : null}
              <p className="text-sm text-muted-foreground">{m.library_journal_separate_draft()}</p>
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={busy || query.isFetching}
                onClick={() => {
                  if (isCurrent()) void query.refetch();
                }}
              >
                {m.library_occurrence_read_current()}
              </Button>
              {acceptedRevision === undefined && query.data?.kind === 'ready' ? (
                <p role="status">
                  {m.library_occurrence_observed({
                    revision: query.data.journal.revision,
                    assessment:
                      query.data.journal.assessment.units === null
                        ? '—'
                        : formatJournalAssessment(query.data.journal.assessment.units),
                  })}
                </p>
              ) : null}
            </div>
          ) : null}
          {journalNotice === 'saved' ? (
            <div
              ref={savedStatus}
              tabIndex={-1}
              className={firstUnsaved ? 'scroll-mt-16 space-y-2 border-t pt-3' : 'scroll-mt-24 space-y-2'}
            >
              <JournalTarget session={session} />
              {firstUnsaved ? (
                <JournalRemainingDraft
                  viewing={viewing}
                  fields={selected}
                  disabled={busy || !journalUpdateAllowed}
                  onContinue={() => {
                    if (!enabled || !isCurrent() || departed.current || leaving.current || custody.command) return;
                    setJournalNotice(null);
                    focusJournalField(firstUnsaved);
                  }}
                  onDiscard={discardJournalDraft}
                />
              ) : (
                <p role="status">{m.library_journal_saved()}</p>
              )}
              {listAllowed && !firstUnsaved ? (
                <Link
                  className="ui-touch-target inline-flex items-center font-medium text-primary underline underline-offset-4"
                  to="/library/history"
                  preload={false}
                  search={diaryRouteSearch({ ...savedPeriod, startAt: session.id, returnTo: address?.returnTo })}
                >
                  {m.library_diary_show_entry()} · {diaryPeriodTitle(savedPeriod)}
                </Link>
              ) : null}
              {listAllowed && !firstUnsaved && report ? (
                <div>
                  <a
                    className="ui-touch-target inline-flex items-center font-medium text-primary underline underline-offset-4"
                    href={report.href}
                  >
                    {report.label}
                  </a>
                </div>
              ) : null}
              {!firstUnsaved && filmReturn}
            </div>
          ) : null}
          {needsComparison ? (
            <div className="space-y-3 rounded-md border p-3">
              <p role="alert">{m.library_occurrence_conflict()}</p>
              <p>{m.library_journal_draft_retained()}</p>
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={query.isFetching || busy}
                onClick={() => {
                  if (isCurrent()) void query.refetch();
                }}
              >
                {m.library_occurrence_read_current()}
              </Button>
              {!rejected ? (
                <>
                  <JournalDraftReview session={session} journal={journal} draft={draft} revision={journal.revision} />
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!isCurrent() || custody.command || custody.flight) return;
                      setConflictRevision(null);
                      setJournalNotice(null);
                      setReview(null);
                    }}
                  >
                    {m.library_occurrence_review_latest()}
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </form>
      ) : null}
      {journal && !rejected && !awaitingReadback && !custody.flight ? (
        <JournalSavedReadout
          viewing={viewing}
          journal={journal}
          observedOnly={journalCommand !== null && acceptedRevision === undefined}
        />
      ) : null}

      {reopenAllowed || retireAllowed ? (
        <div className="min-w-0 space-y-3 border-t pt-3">
          {film && listAllowed && createAllowed && retireAllowed ? (
            <p className="max-w-prose text-sm text-muted-foreground">{m.library_diary_film_replace()}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {reopenAllowed && (session.state === 'completed' || session.state === 'abandoned') ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={
                  lifecycleCommand !== null ||
                  lifecycleConflictRevision !== null ||
                  busy ||
                  !!custody.lifecycleFlight ||
                  journalCommand !== null ||
                  review !== null
                }
                onClick={(event) => chooseLifecycle('reopen', event.currentTarget)}
              >
                {m.library_occurrence_reopen()}
              </Button>
            ) : null}
            {retireAllowed ? (
              <Button
                type="button"
                variant="ghost"
                className="ui-control text-muted-foreground"
                disabled={
                  lifecycleCommand !== null ||
                  lifecycleConflictRevision !== null ||
                  busy ||
                  !!custody.lifecycleFlight ||
                  journalCommand !== null ||
                  review !== null
                }
                onClick={(event) => chooseLifecycle('retire', event.currentTarget)}
              >
                {m.library_occurrence_retire()}
              </Button>
            ) : null}
          </div>
          {lifecycleCommand && lifecyclePermitted(lifecycleCommand) ? (
            <div
              ref={lifecyclePanel}
              className="min-w-0 space-y-3 rounded-md border p-3"
              role="group"
              aria-label={m.library_occurrence_confirm_heading()}
            >
              <JournalTarget session={session} />
              <p>
                {lifecycleCommand.data.action === 'reopen'
                  ? m.library_occurrence_confirm_reopen()
                  : m.library_occurrence_confirm_retire()}
              </p>
              <p className="text-sm text-muted-foreground">
                {m.library_occurrence_lifecycle_basis({ revision: lifecycleCommand.data.revision })}
              </p>
              {lifecycleDispatched ? (
                <>
                  <p role="status">
                    {lifecyclePending ? m.library_occurrence_lifecycle_pending() : m.library_occurrence_uncertain()}
                  </p>
                  <p>{m.library_occurrence_lifecycle_retry_help()}</p>
                </>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  ref={lifecycleSubmit}
                  type="button"
                  variant="default"
                  className="ui-control"
                  disabled={busy || lifecyclePending || !!custody.flight}
                  onClick={() => void submitLifecycle(lifecycleCommand)}
                >
                  {lifecycleDispatched
                    ? m.library_occurrence_lifecycle_retry()
                    : m.library_occurrence_confirm_heading()}
                </Button>
                {!lifecycleDispatched ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    onClick={() => cancelLifecycleReview(lifecycleCommand)}
                  >
                    {m.library_progress_cancel()}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    disabled={readingLifecycle || lifecyclePending}
                    onClick={() => void readLifecycleCurrent()}
                  >
                    {m.library_occurrence_lifecycle_read_current()}
                  </Button>
                )}
              </div>
              {lifecycleDispatched ? <LifecycleObservation session={session} /> : null}
            </div>
          ) : null}
          {lifecycleConflictRevision !== null && custody.lifecycleConflict ? (
            <div
              role="group"
              aria-label={m.library_occurrence_conflict()}
              className="min-w-0 space-y-3 rounded-md border p-3"
            >
              <p role="alert">{m.library_occurrence_conflict()}</p>
              <LifecycleObservation session={session} />
              <Button
                ref={lifecycleRecovery}
                type="button"
                variant="outline"
                className="ui-control"
                disabled={readingLifecycle || busy}
                onClick={() => {
                  if (!enabled || !isCurrent() || departed.current || leaving.current) return;
                  if (session.revision !== lifecycleConflictRevision) {
                    lifecycleFocus.current = { from: document.activeElement, to: 'launcher' };
                    delete custody.lifecycleConflict;
                    setLifecycleConflictRevision(null);
                    setLifecycleNotice(null);
                  } else void readLifecycleCurrent();
                }}
              >
                {session.revision !== lifecycleConflictRevision
                  ? m.library_occurrence_review_latest()
                  : m.library_occurrence_lifecycle_read_current()}
              </Button>
            </div>
          ) : null}
          {lifecycleNotice === 'denied' ? <p role="alert">{m.ctxw_denied()}</p> : null}
          {lifecycleNotice === 'saved' ? (
            <p ref={lifecycleResult} role="status" tabIndex={-1}>
              {m.library_occurrence_reopened()}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function JournalTarget({ session }: { session: ProgressSessionView }) {
  const film = session.subject?.type === 'schema:Movie';
  const locale = getLocale();
  return (
    <div className="flex items-start gap-3 text-sm">
      <SubjectCover subject={session.subject} ratio={rowRatio([session.subject])} size="xs" />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">
          {session.subject ? (
            <LibraryTitle label={session.subject.label} locale={locale} />
          ) : (
            m.library_diary_subject_unavailable()
          )}
          {film && (
            <ResourceIdentifier className="ms-2" value={session.subjectId} label={m.library_progress_subject()} />
          )}
        </p>
        {session.versionSubjectId !== null ? (
          <p>
            {film && session.versionSubject ? (
              <span className="text-muted-foreground">{m.library_diary_film_edition()} · </span>
            ) : null}
            {session.versionSubject ? (
              <>
                <LibraryTitle label={session.versionSubject.label} locale={locale} />
                {film && (
                  <ResourceIdentifier
                    className="ms-2"
                    value={session.versionSubjectId}
                    label={m.library_diary_film_edition()}
                  />
                )}
              </>
            ) : film ? (
              m.library_diary_film_unavailable()
            ) : (
              m.library_diary_version_unavailable()
            )}
          </p>
        ) : film ? (
          <p>{m.library_diary_film_none()}</p>
        ) : null}
        <p className="text-muted-foreground">
          {session.state === 'active'
            ? m.library_progress_state_active()
            : session.state === 'completed'
              ? m.library_progress_state_completed()
              : m.library_progress_state_abandoned()}{' '}
          ·{' '}
          <time dateTime={session.startedAt}>
            {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' }).format(
              new Date(session.startedAt),
            )}{' '}
            UTC
          </time>
        </p>
      </div>
    </div>
  );
}

function LifecycleObservation({ session }: { session: ProgressSessionView }) {
  const state =
    session.state === 'active'
      ? m.library_progress_state_active()
      : session.state === 'completed'
        ? m.library_progress_state_completed()
        : m.library_progress_state_abandoned();
  return (
    <p className="text-sm text-muted-foreground" role="status">
      {m.library_occurrence_lifecycle_observed({ state, revision: session.revision })}
    </p>
  );
}

function JournalRemainingDraft({
  viewing,
  fields,
  disabled,
  onContinue,
  onDiscard,
}: {
  viewing: boolean;
  fields: JournalField[];
  disabled: boolean;
  onContinue: () => void;
  onDiscard: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const discard = useRef<HTMLButtonElement>(null);
  const help = useId();
  return (
    <>
      <div role="status" className="space-y-1">
        <p>{m.library_journal_saved_with_draft()}</p>
        <p className="text-sm font-medium">
          {new Intl.ListFormat(getLocale()).format(fields.map((field) => journalFieldLabel(field, viewing)))}
        </p>
      </div>
      <div
        role="group"
        className="flex flex-col gap-2 @min-[32rem]/journal:flex-row @min-[32rem]/journal:flex-wrap"
        onKeyDown={(event) => {
          if (!confirming || event.key !== 'Escape') return;
          event.stopPropagation();
          setConfirming(false);
          discard.current?.focus();
        }}
      >
        <Button type="button" className="ui-control" disabled={disabled} onClick={onContinue}>
          {m.library_journal_continue_editing()}
        </Button>
        <Button
          ref={discard}
          type="button"
          className="ui-control"
          variant="ghost"
          disabled={disabled}
          aria-expanded={confirming}
          onClick={() => setConfirming(!confirming)}
        >
          {confirming ? m.action_cancel() : m.library_journal_discard_changes()}
        </Button>
        {confirming ? (
          <div className="w-full space-y-2 border-t pt-3">
            <p id={help} role="status" className="text-sm">
              {m.library_journal_discard_help()}
            </p>
            <Button
              type="button"
              className="ui-control"
              variant="destructive"
              disabled={disabled}
              aria-describedby={help}
              onClick={onDiscard}
            >
              {m.library_progress_draft_navigation_discard()}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

function journalFieldLabel(field: string | null, viewing = false): string {
  if (viewing && field === 'finishDate') return m.library_diary_film_date();
  if (field === 'startDate') return m.library_occurrence_start_date();
  if (field === 'finishDate') return m.library_occurrence_finish_date();
  if (field === 'reflection') return m.library_occurrence_reflection();
  if (field === 'assessment') return m.library_occurrence_assessment();
  return m.library_occurrence_heading();
}

function journalSelectionLabel(selection: JournalFieldDraft): string {
  if (selection.kind === 'untouched') return m.library_journal_untouched();
  if (selection.kind === 'clear') return m.library_journal_clear_selected();
  return m.library_journal_value_selected();
}

/** Selection status stays next to the control, including when Clear and an empty text look alike. */
function JournalFieldEditor({
  viewing,
  field,
  selection,
  value,
  disabled,
  invalid,
  refused,
  onChange,
}: {
  viewing: boolean;
  field: JournalField;
  selection: JournalFieldDraft;
  value: string;
  disabled: boolean;
  invalid: boolean;
  refused: boolean;
  onChange: (selection: JournalFieldDraft) => void;
}) {
  const id = useId();
  const error = `${id}-error`;
  const help = `${id}-help`;
  const status = `${id}-selection`;
  const date = field === 'startDate' || field === 'finishDate';
  const description =
    field === 'reflection'
      ? m.library_journal_reflection_limit({
          characters: MAX_JOURNAL_REFLECTION_CHARACTERS,
          bytes: MAX_JOURNAL_REFLECTION_BYTES,
        })
      : field === 'assessment'
        ? m.library_occurrence_assessment_help()
        : m.library_occurrence_date_help();
  const showHelp = !invalid || date;
  const describedBy = [showHelp && help, status, (invalid || refused) && error].filter(Boolean).join(' ');
  const characters = field === 'reflection' ? Array.from(value).length : 0;
  const bytes = field === 'reflection' ? new TextEncoder().encode(value).byteLength : 0;
  const clearLabel = date
    ? m.library_occurrence_clear_date()
    : field === 'reflection'
      ? m.library_occurrence_clear_reflection()
      : m.library_occurrence_clear_assessment();
  return (
    <div className={field === 'reflection' ? 'space-y-2 @min-[32rem]/journal:col-span-2' : 'space-y-2'}>
      <label id={id + '-label'} htmlFor={id} className="block text-sm font-medium">
        {journalFieldLabel(field, viewing)}
      </label>
      {!showHelp ? null : (
        <p id={help} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {field === 'reflection' ? (
        <Textarea
          id={id}
          value={value}
          placeholder={m.library_journal_reflection_placeholder()}
          disabled={disabled}
          className="h-auto min-h-64 resize-y text-base leading-relaxed [overflow-wrap:anywhere]"
          dir="auto"
          aria-invalid={invalid || refused}
          aria-describedby={describedBy}
          onChange={(event) => onChange({ kind: 'set', text: event.currentTarget.value })}
        />
      ) : (
        <Input
          id={id}
          value={value}
          disabled={disabled}
          inputMode={date ? 'text' : 'decimal'}
          aria-invalid={invalid || refused}
          aria-describedby={describedBy}
          onChange={(event) => onChange({ kind: 'set', text: event.currentTarget.value })}
        />
      )}
      <p id={status} className="text-sm font-medium" data-journal-selection={selection.kind}>
        {journalSelectionLabel(selection)}
      </p>
      {field === 'reflection' ? (
        <p className="text-sm text-muted-foreground">{m.library_journal_reflection_count({ characters, bytes })}</p>
      ) : selection.kind === 'set' && date && parseJournalDateText(value) !== null ? (
        <p className="text-sm text-muted-foreground">
          {value.length === 4
            ? m.library_journal_precision_year()
            : value.length === 7
              ? m.library_journal_precision_month()
              : m.library_journal_precision_day()}
        </p>
      ) : null}
      {invalid || refused ? (
        <p id={error} role="alert" className="text-sm text-destructive">
          {refused
            ? m.library_journal_native_refusal({ field: journalFieldLabel(field, viewing) })
            : date
              ? m.library_occurrence_date_invalid()
              : field === 'assessment'
                ? m.library_occurrence_assessment_help()
                : m.library_journal_reflection_limit({
                    characters: MAX_JOURNAL_REFLECTION_CHARACTERS,
                    bytes: MAX_JOURNAL_REFLECTION_BYTES,
                  })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          aria-describedby={id + '-label'}
          disabled={disabled || selection.kind === 'clear'}
          onClick={() => onChange({ kind: 'clear' })}
        >
          {clearLabel}
        </Button>
        {selection.kind !== 'untouched' ? (
          <Button
            className="ui-control"
            type="button"
            variant="ghost"
            aria-describedby={id + '-label'}
            disabled={disabled}
            onClick={() => onChange({ kind: 'untouched' })}
          >
            {m.library_journal_preserve_field()}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function JournalValue({ value }: { value: string | null }) {
  if (value === null) return <span className="text-muted-foreground">{m.library_journal_no_value()}</span>;
  if (value === '') return <span className="text-muted-foreground">{m.library_journal_empty_text()}</span>;
  return (
    <span
      dir="auto"
      className="h-auto block max-w-prose whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] [unicode-bidi:plaintext]"
    >
      {value}
    </span>
  );
}

/** Review shows every preserved field as well as the deliberately addressed changes. */
function JournalDraftReview({
  heading,
  session,
  journal,
  draft,
  revision,
  children,
}: {
  journal: PrivateJournal;
  draft: JournalDraft;
  revision: number;
  heading?: Ref<HTMLHeadingElement>;
  session: ProgressSessionView;
  children?: ReactNode;
}) {
  return (
    <section className="space-y-4 border-t border-border pt-4" aria-label={m.library_journal_review()}>
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold">
        {m.library_journal_review()}
      </h3>
      <JournalTarget session={session} />
      <p className="text-sm text-muted-foreground">{m.library_journal_review_basis({ revision })}</p>
      <dl className="space-y-4">
        {reviewJournalDraft(journal, draft)
          .filter((field) => field.kind !== 'untouched')
          .map((field) => (
            <div key={field.field} className="space-y-2 border-b pb-3 last:border-0">
              <dt className="font-medium">
                {journalFieldLabel(
                  field.field,
                  session.subject?.type === 'schema:Movie' && session.state === 'completed',
                )}
              </dt>
              <dd className="space-y-2">
                <p className="text-sm font-medium">{journalSelectionLabel(draft[field.field])}</p>
                <div className="grid gap-2 @min-[32rem]/journal:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm text-muted-foreground">{m.library_journal_original_value()}</p>
                    <JournalValue value={field.before} />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm text-muted-foreground">{m.library_journal_after_save()}</p>
                    <JournalValue value={field.after} />
                  </div>
                </div>
              </dd>
            </div>
          ))}
      </dl>
      {children ? (
        <div className="h-auto sticky bottom-[var(--bottom-nav-height,0px)] flex flex-wrap gap-2 border-t bg-background py-3">
          {children}
        </div>
      ) : null}
    </section>
  );
}

/** Current read values are rendered independently of the captured write and its receipt. */
function JournalSavedReadout({
  journal,
  observedOnly,
  viewing,
}: {
  viewing: boolean;
  journal: PrivateJournal;
  observedOnly: boolean;
}) {
  // Keep zero, an explicitly empty reflection and a cleared journal distinct from an untouched session.
  if (
    !observedOnly &&
    journal.revision === 0 &&
    journal.startDate === null &&
    journal.finishDate === null &&
    journal.assessment.units === null &&
    journal.reflection === null
  )
    return null;
  const datePrecision = (date: PrivateJournal['startDate']) =>
    date === null
      ? null
      : date.day !== undefined
        ? m.library_journal_precision_day()
        : date.month !== undefined
          ? m.library_journal_precision_month()
          : m.library_journal_precision_year();
  return (
    <section className="space-y-4 border-t border-border pt-4" aria-label={m.library_journal_current_value()}>
      <div className="space-y-1">
        <h3 className="font-medium">{m.library_journal_current_value()}</h3>
        <p className="text-sm text-muted-foreground">
          {m.library_journal_current_revision({ revision: journal.revision })}
        </p>
        {observedOnly ? (
          <p role="status" className="text-sm">
            {m.library_journal_observation_only()}
          </p>
        ) : null}
      </div>
      <dl className="grid min-w-0 grid-cols-2 gap-4">
        {(['startDate', 'finishDate'] as const).map((field) => (
          <div key={field} className="space-y-1">
            <dt className="text-sm text-muted-foreground">{journalFieldLabel(field, viewing)}</dt>
            <dd className="space-y-1">
              <JournalValue value={journal[field] === null ? null : formatJournalDate(journal[field])} />
              {journal[field] !== null ? (
                <p className="text-sm text-muted-foreground">{datePrecision(journal[field])}</p>
              ) : null}
            </dd>
          </div>
        ))}
        <div className="col-span-2 space-y-1">
          <dt className="text-sm text-muted-foreground">{m.library_occurrence_assessment()}</dt>
          <dd>
            <JournalValue
              value={
                journal.assessment.units === null
                  ? null
                  : m.library_diary_assessment_value({ value: formatJournalAssessment(journal.assessment.units) })
              }
            />
          </dd>
        </div>
        <div className="min-w-0 space-y-1 col-span-2">
          <dt className="text-sm text-muted-foreground">{m.library_occurrence_reflection()}</dt>
          <dd>
            <JournalValue value={journal.reflection} />
          </dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">{m.library_journal_reported_dates()}</p>
    </section>
  );
}
