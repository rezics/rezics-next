import { canonicalLanguageKey } from '@rezics/definitions';
import { ArrowDown, ArrowLeft, RotateCw } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { watchDestinations, watchEvidence } from './watch-evidence';
import { StatementReferenceGroups } from './statement-reference-groups';
import { useCandidateWork, type CandidateWork } from '../../subject/candidate-lifetime';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { catalogueEditor, useCurrentReadingActive, useCurrentReadingVisible } from './editor-lifetime';
import { PreferredRichTextEditor as RichTextEditor } from '../../editor/preferred-rich-text-editor';
import { DocumentBody } from '../../document-body';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import type { Violation } from '@rezics/definitions/validate';
import { CandidateReview } from '../../subject/candidate-review';
import { subjectHref } from '../../subject/subject-href';
import { nativeOperationAvailability, type CandidateTransport } from '../../subject/candidates';
import { m } from '../../paraglide/messages.js';
import { editorLabels } from '../../editor/labels';
import { CandidateValue } from '../pages/scalar-value';
import { pageText, spoilerLevel } from '../pages/shared';
import { SpoilerBlur } from '../pages/values';
import {
  EditorFailure,
  PartValue,
  StatementFields,
  StatementViolationLinks,
  type StatementFieldsRead,
} from './statement-editor-view';
import {
  authoredDraftHasContent,
  citationReference,
  authoredState,
  initialAuthoredState,
  type AuthoredDraft,
} from './authored-field-state';
import { peopleAgentType } from './people-biography';
import { encyclopediaProperty } from './encyclopedia-sections';
import { AuthoredFieldNavigation } from './authored-field-navigation';
import {
  authoredProperties,
  authoredDocumentError,
  authoredStatement,
  validateAuthored,
  type AuthoredStatement,
  type AuthoredBody,
  type AuthoredRead,
  type AuthoredTransport,
} from './authored-field';
import { presentStatementViolations, type StatementFeedback } from './statement-validation-presentation';
import { profileTarget } from './profile-sections';
import type { StatementInput } from './statement-editor';

// Match the caller-level phone targets while retaining dense fine-pointer desktop controls.
const actionClassName = 'ui-control text-start';
const inputClassName = 'min-w-0';
// Keep the shared Select trigger at the same phone target size as its neighboring fields.
const selectClassName = 'h-auto min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere]';
const labelClassName = 'min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere]';
const linkClassName =
  'inline-flex max-w-full items-center whitespace-normal text-primary underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const summaryClassName =
  'min-h-10 cursor-pointer content-center text-sm font-medium [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const useFocusLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

type ReadRecoveryFocus = {
  opener: HTMLButtonElement;
  label: string;
  generation: number;
  reviewDraft: boolean;
  completed: boolean;
  cancel: () => void;
};

type DiscardQuestion = { property: string; draft: AuthoredDraft; editor: number; keyboard: boolean };

function Provenance({ body, locale }: { body: AuthoredBody | null | undefined; locale: string }) {
  if (!body?.ok || body.document.availability !== 'available' || !body.document.body) return null;
  const o = { locale: locale as never };
  const document = body.document;
  return (
    <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-1 text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
      <p>
        {m.authored_language({}, o)}: {document.language}
      </p>
      <p>
        {m.authored_licence({}, o)}:{' '}
        {'origin' in document && document.origin === 'account'
          ? document.licence
          : 'rights' in document
            ? document.rights.license
            : ''}
      </p>
      {'rights' in document && <p className="basis-full">{document.rights.attribution}</p>}
    </div>
  );
}

function Body({ body, locale }: { body: AuthoredBody | null | undefined; locale: string }) {
  const o = { locale: locale as never };
  if (!body?.ok || body.document.availability !== 'available' || !body.document.body)
    return <p role="status">{m.authored_body_unavailable({}, o)}</p>;
  const document = body.document;
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div lang={document.language} dir="auto" className="max-w-prose leading-7">
        <DocumentBody
          document={document.body!}
          locale={locale}
          labels={{ revealSpoiler: m.thread_reveal_spoiler({}, o) }}
        />
      </div>
      <Provenance body={body} locale={locale} />
    </div>
  );
}

type PreparedReview = {
  subject: string;
  subjectRevision: number;
  property: string;
  releaseDigest: string;
  reader: string;
  statement: AuthoredStatement;
  original: true;
};
type AuthoredCurrent = Extract<AuthoredRead, { ok: true }>;

function authoredLabel(current: AuthoredCurrent | undefined, property: string, locale: string) {
  if (!current || property !== 'schema:abstract')
    return pageText(current?.release.properties[property]?.labels, locale);
  const o = { locale: locale as never };
  return {
    text:
      peopleAgentType(current.release, current.public.subject.type) === 'schema:Person'
        ? m.people_biography_title({}, o)
        : m.authored_summary({}, o),
    lang: locale,
  };
}

function selectedLanguage(current: AuthoredCurrent): string | undefined {
  const content = current.selected?.value.type === 'value' ? current.selected.value.content : undefined;
  return content && typeof content === 'object' && 'language' in content && typeof content.language === 'string'
    ? content.language
    : undefined;
}

// Resolve repeated properties once for these citations, without retaining labels across readings.
function citationLabels(current: AuthoredCurrent, locale: string) {
  const labels = new Map<string, ReturnType<typeof pageText>>();
  return (id: string) => {
    const existing = labels.get(id);
    if (existing) return existing;
    const label = pageText(current.release.properties[id]?.labels, locale);
    labels.set(id, label);
    return label;
  };
}

function DraftReviewCard({
  prepared,
  current,
  locale,
  heading,
  submitted = false,
}: {
  prepared: PreparedReview;
  current: AuthoredCurrent;
  locale: string;
  heading: string;
  submitted?: boolean;
}) {
  const o = { locale: locale as never };
  const content = (
    prepared.statement.value as {
      type: 'value';
      content: { document: AuthoredDraft['document']; language: string; licence: string };
    }
  ).content;
  const documentError = authoredDocumentError(content.document);
  const watches = watchDestinations(current.public.subject.statements['rezics:watchUrl']);
  const read: StatementFieldsRead = {
    release: current.release,
    source: current.selected,
    public: { related: current.public.related, subject: { type: current.public.subject.type } },
  };
  return (
    <ContentItemFrame as="div" className="min-w-0 space-y-3 p-4">
      <ContentItemHeading className="text-lg font-semibold">{heading}</ContentItemHeading>
      {!submitted && <p className="text-sm text-muted-foreground">{m.authored_local_preview({}, o)}</p>}
      <p className="font-medium">
        {m.candidate_field({}, o)}:{' '}
        {authoredLabel(current, prepared.property, locale).text || m.subject_value_unlabelled({}, o)}
      </p>
      {documentError ? (
        <p role="alert">{m.authored_preview_unavailable({}, o)}</p>
      ) : (
        <div lang={content.language}>
          <DocumentBody
            document={content.document}
            locale={locale}
            labels={{ revealSpoiler: m.thread_reveal_spoiler({}, o) }}
          />
        </div>
      )}
      <section aria-label={m.authored_contribution_details({}, o)} className="space-y-2 text-sm">
        <h3 className="font-semibold">{m.authored_contribution_details({}, o)}</h3>
        <p>
          {m.authored_language({}, o)}: {content.language}
        </p>
        <p>
          {m.authored_licence({}, o)}: {content.licence}
        </p>
        <p>{m.authored_original({}, o)}</p>
      </section>
      <section aria-label={m.authored_evidence({}, o)} className="space-y-3">
        <h3 className="font-semibold">{m.authored_evidence({}, o)}</h3>
        {prepared.statement.references.length ? (
          <StatementReferenceGroups
            references={prepared.statement.references}
            locale={locale}
            label={citationLabels(current, locale)}
            value={(part) => <PartValue part={part} read={read} locale={locale} watches={watches} />}
            emptyGroup={m.authored_no_citations({}, o)}
          />
        ) : (
          <p>{m.authored_no_citations({}, o)}</p>
        )}
      </section>
    </ContentItemFrame>
  );
}

/**
 * Always composes a new original work; existing rich documents and candidates remain intact.
 *
 * Cost: render the supplied authored form and readback.
 * - Touches: supplied bodies, citations and the active type's field choices; no presentation I/O.
 * - Bound: O(supplied text/citations/fields), with one unconditional form identity and fixed DOM associations.
 * - Growth check: authored-field-family.test.tsx supplies three citation/unrelated-definition scales (UNRUN).
 */
export function AuthoredField(props: Omit<ComponentProps<typeof AuthoredFieldLive>, 'work'>) {
  const subject = useRef<string | undefined>(undefined);
  if (props.initial.ok) subject.current = props.initial.public.subject.id;
  const mount = useCandidateWork(
    JSON.stringify([subject.current, props.locale, props.inspection]),
    props.transport.reader,
  );
  const active = useCurrentReadingActive();
  const work = useMemo(() => ({ ...mount, live: () => mount.live() && active() }), [mount, active]);
  if (!mount.live()) return null;
  return <AuthoredFieldEditor key={mount.generation} {...props} work={work} />;
}

function AuthoredFieldLive({
  initial,
  locale,
  inspection,
  returnTo,
  transport,
  confirm,
  work,
}: {
  work: CandidateWork;
  initial: AuthoredRead;
  locale: string;
  inspection?: string | undefined;
  returnTo?: { href: string; label: string } | undefined;
  transport: AuthoredTransport;
  confirm: CandidateTransport['confirm'];
}) {
  const formId = useId();
  const ids = {
    property: `${formId}-property`,
    document: `${formId}-document`,
    language: `${formId}-language`,
    licence: `${formId}-licence`,
    evidence: `${formId}-evidence`,
    original: `${formId}-original`,
    draft: `${formId}-draft`,
    draftHint: `${formId}-draft-hint`,
    errors: `${formId}-errors`,
    failure: `${formId}-failure`,
    discard: `${formId}-discard`,
  };
  const visible = useCurrentReadingVisible();
  const o = { locale: locale as never };
  const [metadata, setMetadata] = useState(initial);
  const [current, setCurrent] = useState(initial.ok ? initial : undefined);
  const [{ drafts, command, proposed, failure: submissionFailure }, dispatch] = useReducer(
    authoredState,
    initial,
    initialAuthoredState,
  );
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [readFailure, setReadFailure] = useState(initial.ok ? undefined : initial.reason);
  const [actionReadUnavailable, setActionReadUnavailable] = useState(false);
  const [errors, setErrors] = useState<Violation[]>([]);
  const [stage, setStage] = useState<'compose' | 'preview' | 'review'>('compose');
  const [prepared, setPrepared] = useState<PreparedReview>();
  const preparedReview = useRef<PreparedReview | undefined>(undefined);
  const [reviewing, setReviewing] = useState(false);
  const [proposalBody, setProposalBody] = useState<AuthoredBody | null>();
  const [comparisonCurrent, setComparisonCurrent] = useState<Extract<AuthoredRead, { ok: true }>>();
  const [discarding, setDiscarding] = useState<DiscardQuestion>();
  const discardQuestion = useRef<DiscardQuestion | undefined>(undefined);
  const discardGroup = useRef<HTMLDivElement>(null);
  const focusEditor = useRef(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const editorGeneration = useRef(0);
  const discardButton = useRef<HTMLButtonElement>(null);
  const readRecoveryFocus = useRef<ReadRecoveryFocus | null>(null);
  const selectedBoundary = useRef<HTMLElement>(null);
  const emptyBoundary = useRef<HTMLParagraphElement>(null);
  const draftBoundary = useRef<HTMLFormElement>(null);
  const stageBoundary = useRef<HTMLElement>(null);
  useFocusLayoutEffect(() => {
    if (stage === 'compose' || !visible || !work.live()) return;
    stageBoundary.current?.focus({ preventScroll: true });
    stageBoundary.current?.scrollIntoView?.({ block: 'start' });
  }, [stage]);
  useFocusLayoutEffect(() => {
    if (stage === 'compose' && errors.length > 0) document.getElementById(ids.errors)?.focus();
  }, [errors, stage]);
  const restoreCompositionFocus = useRef(false);
  const readFailureBoundary = useRef<HTMLParagraphElement>(null);
  const running = useRef(false);
  const session = useRef(initial.ok ? initial.session : undefined);
  const requestedProperty = useRef(initial.ok ? initial.property : '');
  const inspectionFocused = useRef(false);
  useFocusLayoutEffect(() => {
    if (!inspection || inspectionFocused.current || !visible || !work.live() || !current?.selected) return;
    const target = selectedBoundary.current;
    if (!target) return;
    const document = target.ownerDocument;
    // A delayed inspection must leave a reader who has already moved to another control alone.
    if (document.activeElement !== document.body && document.activeElement !== document.documentElement) return;
    inspectionFocused.current = true;
    target.focus();
  }, [inspection, visible, work, current]);
  const readGeneration = useRef(0);
  const comparisonGeneration = useRef(0);
  const readVersion = readGeneration.current;
  const comparisonVersion = comparisonGeneration.current;
  const readingLive = () => work.live() && readGeneration.current === readVersion;
  const comparisonLive = () => work.live() && comparisonGeneration.current === comparisonVersion;
  function retireDiscard() {
    discardQuestion.current = undefined;
    setDiscarding(undefined);
  }
  function clearReadRecoveryFocus(focus = readRecoveryFocus.current) {
    if (!focus) return;
    focus.cancel();
    if (readRecoveryFocus.current === focus) readRecoveryFocus.current = null;
  }
  function noteReadRecovery(event: ReactMouseEvent<HTMLButtonElement>, reviewDraft: boolean) {
    clearReadRecoveryFocus();
    const opener = event.currentTarget;
    const document = opener.ownerDocument;
    if (event.detail !== 0 || document.activeElement !== opener || !opener.isConnected) return undefined;
    let focus: ReadRecoveryFocus;
    const cancel = () => {
      document.removeEventListener('focusin', moved, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', tabbed, true);
      document.defaultView?.removeEventListener('blur', cancel);
      if (readRecoveryFocus.current === focus) readRecoveryFocus.current = null;
    };
    const moved = (change: FocusEvent) => {
      const lostToPage = change.target === document.body || change.target === document.documentElement;
      if (change.target !== opener && !(lostToPage && (!opener.isConnected || opener.matches(':disabled'))))
        clearReadRecoveryFocus(focus);
    };
    const tabbed = (key: KeyboardEvent) => {
      if (key.key === 'Tab') clearReadRecoveryFocus(focus);
    };
    focus = {
      opener,
      label: opener.getAttribute('aria-label') ?? opener.textContent?.trim() ?? '',
      generation: -1,
      reviewDraft,
      completed: false,
      cancel,
    };
    document.addEventListener('focusin', moved, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', tabbed, true);
    document.defaultView?.addEventListener('blur', cancel);
    readRecoveryFocus.current = focus;
    return focus;
  }
  useFocusLayoutEffect(() => () => clearReadRecoveryFocus(), []);
  useFocusLayoutEffect(() => {
    const focus = readRecoveryFocus.current;
    if (!focus) return;
    if (!work.live() || focus.generation !== readGeneration.current) {
      clearReadRecoveryFocus(focus);
      return;
    }
    if (busy || !focus.completed) return;
    const document = focus.opener.ownerDocument;
    const active = document.activeElement;
    if (active !== focus.opener && active !== document.body && active !== document.documentElement) {
      clearReadRecoveryFocus(focus);
      return;
    }
    const openerLabel = focus.opener.getAttribute('aria-label') ?? focus.opener.textContent?.trim() ?? '';
    const openerSurvives = focus.opener.isConnected && !focus.opener.disabled && openerLabel === focus.label;
    clearReadRecoveryFocus(focus);
    if (openerSurvives) {
      if (active !== focus.opener) focus.opener.focus();
      return;
    }
    (
      readFailureBoundary.current ??
      (focus.reviewDraft ? draftBoundary.current : selectedBoundary.current) ??
      emptyBoundary.current
    )?.focus();
  }, [busy, current, readFailure, work, ids.failure]);
  useFocusLayoutEffect(() => {
    if (stage !== 'compose' || !restoreCompositionFocus.current) return;
    restoreCompositionFocus.current = false;
    const alert = document.getElementById(ids.failure);
    if (alert) {
      alert.focus({ preventScroll: true });
      alert.scrollIntoView?.({ block: 'start' });
    } else focusDraft();
  }, [stage]);

  function focusDraft() {
    draftBoundary.current?.focus({ preventScroll: true });
    draftBoundary.current?.scrollIntoView?.({ block: 'start' });
  }
  function retireReading(retireComparison = true, keepFocus?: ReadRecoveryFocus) {
    retireDiscard();
    focusEditor.current = false;
    preparedReview.current = undefined;
    setPrepared(undefined);
    setStage('compose');
    if (readRecoveryFocus.current !== keepFocus) clearReadRecoveryFocus();
    const generation = ++readGeneration.current;
    setCurrent(undefined);
    if (retireComparison) {
      comparisonGeneration.current++;
      setComparisonCurrent(undefined);
      setProposalBody(undefined);
    }
    return () => work.live() && readGeneration.current === generation;
  }
  useEffect(() => {
    if (work.live() && initial.ok) session.current = initial.session ?? session.current;
  }, [initial]);
  // A metadata refresh replaces read authority without remounting or discarding the submission state.
  if (metadata !== initial) {
    retireReading();
    running.current = false;
    setBusy(false);
    setReading(false);
    if (command) dispatch({ type: 'result', result: { ok: false, reason: 'unavailable' } });
    setMetadata(initial);
    setCurrent(initial.ok ? initial : undefined);
    setReadFailure(initial.ok ? undefined : initial.reason);
    dispatch({ type: 'read', read: initial, reviewDraft: false });
  }
  const wasVisible = useRef(visible);
  const resumeRead = useRef(false);
  if (wasVisible.current !== visible) {
    wasVisible.current = visible;
    if (!visible) {
      retireReading();
      resumeRead.current = true;
      running.current = false;
      setBusy(false);
      setReading(false);
      setCurrent(undefined);
      setProposalBody(undefined);
      setReviewing(false);
      // A retired completion cannot settle a sealed command. Retain its exact retry.
      if (command) dispatch({ type: 'result', result: { ok: false, reason: 'unavailable' } });
    }
  }
  useEffect(() => {
    if (!visible || !resumeRead.current) return;
    resumeRead.current = false;
    void refresh(requestedProperty.current, false, true);
  }, [visible]);
  const property = current?.property ?? requestedProperty.current;
  const propertyLabel = authoredLabel(current, property, locale);
  const sectionHelp =
    property === 'schema:abstract' || encyclopediaProperty(property)
      ? pageText(current?.release.properties[property]?.descriptions, locale)
      : undefined;
  const draft = drafts[property];
  const [citationOptions, setCitationOptions] = useState<string>();
  const citationFocus = useRef(false);
  useFocusLayoutEffect(() => {
    if (!citationFocus.current) return;
    citationFocus.current = false;
    document.getElementById(ids.evidence)?.focus();
  }, [citationOptions]);
  const part =
    draft?.references.length === 1 && draft.references[0]?.parts.length === 1
      ? draft.references[0].parts[0]
      : undefined;
  const citationUrl =
    part?.property.id === 'schema:url' && part.value.type === 'value' && typeof part.value.content === 'string'
      ? part.value.content
      : undefined;
  const textLanguage = canonicalLanguageKey(draft?.language);
  const currentDraft = useRef(draft);
  currentDraft.current = draft;
  const failure = submissionFailure ?? (!current ? 'unavailable' : undefined);
  const proposalSelected =
    !!proposed &&
    !busy &&
    !failure &&
    current?.public.subject.statements[property]?.some(
      (statement) =>
        statement.id === proposed.candidate &&
        statement.property.id === property &&
        (statement.rank === 'normal' || statement.rank === 'preferred'),
    );
  const locked = busy || !!command || !!proposed || !current || failure === 'denied';
  const proposalAvailability = current
    ? nativeOperationAvailability(current.actions.context, 'statement:propose', 'subject.propose')
    : 'unavailable';
  const proposalAllowed =
    actionReadUnavailable || proposalAvailability === 'unavailable' ? undefined : proposalAvailability === 'allowed';
  const canDiscard = !locked && failure !== 'stale' && !!draft;
  const confirmingDiscard = canDiscard && discarding?.property === property && discarding.draft === draft;
  const title = current ? pageText(current.public.subject.labels, locale).text : '';
  const comparisonReading = comparisonCurrent ?? current;
  const id = comparisonReading?.public.subject.id;
  const outcome = useRef<HTMLParagraphElement>(null);
  const comparison = useRef<HTMLElement>(null);
  const pendingFocus = useRef<'submit' | 'compare' | undefined>(undefined);
  useFocusLayoutEffect(() => {
    const intent = pendingFocus.current;
    if (!intent || busy || !visible || !work.live()) return;
    const target =
      document.getElementById(ids.failure) ?? (intent === 'compare' ? comparison.current : outcome.current);
    if (!target) return;
    pendingFocus.current = undefined;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && !active.matches(':disabled'))
      return;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: intent === 'compare' ? 'start' : 'center' });
  }, [busy, failure, proposed, comparisonVersion, reviewing, current, visible]);
  useFocusLayoutEffect(() => {
    // A delayed candidate can grow beyond the original button. Only follow an unmoved reader.
    if (visible && work.live() && proposalBody !== undefined && document.activeElement === comparison.current)
      comparison.current?.scrollIntoView?.({ block: 'start' });
  }, [proposalBody]);
  const update = (change: Partial<AuthoredDraft>) => {
    if (
      !readingLive() ||
      locked ||
      confirmingDiscard ||
      running.current ||
      !draft ||
      editorGeneration.current !== editorVersion
    )
      return;
    retireDiscard();
    if (stage !== 'compose') restoreCompositionFocus.current = true;
    preparedReview.current = undefined;
    setPrepared(undefined);
    setStage('compose');
    currentDraft.current = undefined;
    dispatch({ type: 'edit', property, change });
    setErrors([]);
  };
  function questionLive(question: DiscardQuestion | undefined): question is DiscardQuestion {
    return (
      !!question &&
      discardQuestion.current === question &&
      readingLive() &&
      canDiscard &&
      !running.current &&
      currentDraft.current === question.draft &&
      editorGeneration.current === question.editor
    );
  }
  function questionFocused() {
    return !!discardGroup.current?.contains(discardGroup.current.ownerDocument.activeElement);
  }
  function discard(question: DiscardQuestion | undefined, keyboard: boolean) {
    if (!questionLive(question)) return;
    focusEditor.current =
      keyboard && (questionFocused() || discardButton.current?.ownerDocument.activeElement === discardButton.current);
    // Consume synchronously: callbacks retained by this question cannot act again before React commits.
    retireDiscard();
    dispatch({ type: 'discard', property: question.property });
    setErrors([]);
    // Remount the composer to clear undo history and retire delayed emissions from the discarded editor.
    setEditorVersion(++editorGeneration.current);
  }
  function cancelDiscard(question: DiscardQuestion | undefined, keyboard: boolean) {
    if (!questionLive(question)) return;
    const restoreFocus = keyboard && questionFocused();
    retireDiscard();
    if (restoreFocus) discardButton.current?.focus();
  }
  function requestDiscard(keyboard: boolean) {
    if (
      !readingLive() ||
      !canDiscard ||
      running.current ||
      !draft ||
      currentDraft.current !== draft ||
      editorGeneration.current !== editorVersion
    )
      return;
    const question = {
      property,
      draft,
      editor: editorVersion,
      keyboard: keyboard && discardButton.current?.ownerDocument.activeElement === discardButton.current,
    };
    discardQuestion.current = question;
    if (authoredDraftHasContent(draft)) setDiscarding(question);
    else discard(question, keyboard);
  }

  function returnToCompose() {
    preparedReview.current = undefined;
    setPrepared(undefined);
    restoreCompositionFocus.current = true;
    setStage('compose');
  }

  function returnToPreview() {
    if (!preparedReview.current || !readingLive()) return;
    setStage('preview');
  }

  function preparePreview() {
    if (!readingLive() || running.current || proposed || !current || !draft || !property || locked) return;
    const statement = authoredStatement(property, draft.document, draft.language, draft.licence, draft.references);
    const violations = validateAuthored(statement, current.release);
    if (!draft.original) violations.push({ pointer: '/original', code: 'required' });
    setErrors(violations);
    if (violations.length) {
      preparedReview.current = undefined;
      setPrepared(undefined);
      setStage('compose');
      return;
    }
    const next: PreparedReview = {
      subject: current.public.subject.id,
      subjectRevision: current.public.subject.revision,
      property,
      releaseDigest: current.releaseDigest,
      reader: work.reader,
      statement: structuredClone(statement),
      original: true,
    };
    preparedReview.current = next;
    setPrepared(next);
    setStage('preview');
  }

  async function refresh(
    nextProperty = property,
    reviewDraft = false,
    readingOnly = false,
    origin: CandidateWork = work,
    focus?: ReadRecoveryFocus,
  ) {
    if (!readingLive() || !origin.live() || running.current || (command && !reviewDraft && !readingOnly)) {
      clearReadRecoveryFocus(focus);
      return;
    }
    const live = retireReading(!readingOnly, focus);
    if (nextProperty !== property) {
      preparedReview.current = undefined;
      setPrepared(undefined);
      setStage('compose');
    }
    if (focus) focus.generation = readGeneration.current;
    // The owner now holds recovery; retiring its child comparison must not cancel this read.
    const readWork = { reader: origin.reader, live };
    requestedProperty.current = nextProperty;
    running.current = true;
    setBusy(true);
    setReading(true);
    setReadFailure(undefined);
    try {
      // Decision recovery refreshes both authorities. The current-text action reads only the
      // public text and leaves an independently authorized comparison intact while it remains readable.
      const comparison =
        !readingOnly && proposed && reviewing && nextProperty === property
          ? await transport.review(property, proposed.candidate, undefined, session.current, readWork)
          : undefined;
      if (!readWork.live()) return;
      const next: AuthoredRead = comparison
        ? (comparison.current ??
          (comparison.comparison.ok ? { ok: false, reason: 'unavailable' } : comparison.comparison))
        : await transport.read(nextProperty || undefined, session.current);
      if (!readWork.live()) return;
      if (comparison) {
        setComparisonCurrent(comparison.current);
        setProposalBody(comparison.body);
        if (comparison.comparison.ok) session.current = comparison.comparison.session ?? session.current;
      }
      dispatch({ type: 'read', read: next, reviewDraft });
      setReadFailure(next.ok ? undefined : next.reason);
      setActionReadUnavailable(
        !next.ok ||
          nativeOperationAvailability(next.actions.context, 'statement:propose', 'subject.propose') === 'unavailable',
      );
      if (!next.ok) {
        comparisonGeneration.current++;
        setComparisonCurrent(undefined);
        setCurrent(undefined);
        setProposalBody(undefined);
        setReviewing(false);
      } else {
        setCurrent(next);
        session.current = next.session ?? session.current;
      }
    } catch {
      if (!readWork.live()) return;
      comparisonGeneration.current++;
      setComparisonCurrent(undefined);
      setCurrent(undefined);
      setProposalBody(undefined);
      setReviewing(false);
      setReadFailure('unavailable');
      dispatch({ type: 'read', read: { ok: false, reason: 'unavailable' }, reviewDraft });
    } finally {
      if (!readWork.live()) return;
      if (focus && focus.generation === readGeneration.current) focus.completed = true;
      running.current = false;
      setBusy(false);
      setReading(false);
    }
  }

  async function rereadAfterDenial(origin: CandidateWork = work) {
    if (!readingLive() || !origin.live()) return;
    const live = retireReading();
    // A write denial clears private comparison data. Only a fresh public read may restore selected text.
    setCurrent(undefined);
    setProposalBody(undefined);
    setReviewing(false);
    try {
      const next = await transport.read(property || undefined, session.current);
      if (!live()) return;
      if (next.ok) {
        session.current = next.session ?? session.current;
        setCurrent(next);
      }
    } catch {
      // Keep the unavailable read empty; neither the draft nor the previous body is a fallback.
    } finally {
      if (live()) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  // A permission reread updates this visit. Only a replacement from the parent replaces the initial observation.
  async function verifyReview(prepared: PreparedReview) {
    if (running.current || !readingLive() || preparedReview.current !== prepared) return;
    running.current = true;
    setBusy(true);
    try {
      const latest = await transport.read(property || undefined, session.current);
      if (!readingLive()) return;
      if (!latest.ok) {
        setActionReadUnavailable(true);
        setReadFailure(latest.reason);
        setCurrent(undefined);
        setProposalBody(undefined);
        setComparisonCurrent(undefined);
        setReviewing(false);
        dispatch({ type: 'read', read: latest, reviewDraft: false });
        return;
      }
      session.current = latest.session ?? session.current;
      setCurrent(latest);
      setActionReadUnavailable(
        nativeOperationAvailability(latest.actions.context, 'statement:propose', 'subject.propose') === 'unavailable',
      );
      dispatch({ type: 'read', read: latest, reviewDraft: false });
      setReadFailure(undefined);
      if (
        prepared.reader !== work.reader ||
        prepared.subject !== latest.public.subject.id ||
        prepared.subjectRevision !== latest.public.subject.revision ||
        prepared.property !== property ||
        prepared.property !== latest.property ||
        prepared.releaseDigest !== latest.releaseDigest ||
        !authoredProperties(latest.release, latest.public.subject.type).includes(prepared.property)
      ) {
        preparedReview.current = undefined;
        setPrepared(undefined);
        setStage('compose');
        return;
      }
      return (
        preparedReview.current === prepared &&
        nativeOperationAvailability(latest.actions.context, 'statement:propose', 'subject.propose') === 'allowed'
      );
    } catch {
      if (readingLive()) {
        setActionReadUnavailable(true);
        setCurrent(undefined);
        setProposalBody(undefined);
        setComparisonCurrent(undefined);
        setReviewing(false);
        dispatch({ type: 'read', read: { ok: false, reason: 'unavailable' }, reviewDraft: false });
      }
      return;
    } finally {
      if (readingLive()) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  async function submit() {
    if (
      !readingLive() ||
      running.current ||
      proposed ||
      !current ||
      !draft ||
      failure === 'stale' ||
      discardQuestion.current ||
      failure === 'denied'
    )
      return;
    let request = command;
    if (!request) {
      const prepared = preparedReview.current;
      if (
        stage !== 'review' ||
        !prepared ||
        prepared.subject !== current.public.subject.id ||
        prepared.property !== property
      )
        return;
      if (!(await verifyReview(prepared)) || !readingLive() || preparedReview.current !== prepared || running.current)
        return;
      request = {
        id: prepared.subject,
        key: crypto.randomUUID(),
        statement: structuredClone(prepared.statement),
        ...(session.current ? { session: session.current } : {}),
      };
    }
    pendingFocus.current = 'submit';
    running.current = true;
    setBusy(true);
    setReadFailure(undefined);
    dispatch({ type: 'submit', command: request });
    try {
      const result = await transport.propose(request);
      if (!readingLive()) return;
      dispatch({ type: 'result', result });
      if (result.ok) {
        session.current = result.session ?? session.current;
      } else {
        if (result.reason === 'denied') await rereadAfterDenial();
      }
    } catch {
      if (!readingLive()) return;
      dispatch({ type: 'result', result: { ok: false, reason: 'unavailable' } });
    } finally {
      if (!readingLive()) return;
      running.current = false;
      setBusy(false);
    }
  }

  const errorField = (error: Violation) =>
    error.pointer === '/original'
      ? 'original'
      : error.pointer.includes('/language')
        ? 'language'
        : error.pointer.includes('/licence')
          ? 'licence'
          : error.pointer.includes('/references')
            ? 'evidence'
            : 'document';
  const labels = {
    original: m.authored_original({}, o),
    language: m.authored_language({}, o),
    licence: m.authored_licence({}, o),
    evidence: m.authored_evidence({}, o),
    document: m.authored_text({}, o),
  };
  const statementDraft: StatementInput | undefined =
    current && property && draft
      ? {
          property: { id: property },
          value: {
            type: 'value',
            content: { document: draft.document, language: draft.language, licence: draft.licence },
          },
          references: draft.references,
          qualifiers: [],
          rank: 'normal',
        }
      : undefined;
  const fieldsRead: StatementFieldsRead | undefined = current
    ? {
        release: current.release,
        source: current.selected,
        public: { related: current.public.related, subject: { type: current.public.subject.type } },
      }
    : undefined;
  const evidenceFeedback: StatementFeedback = {
    id: ids.evidence,
    errors:
      statementDraft && current
        ? presentStatementViolations(
            errors
              .filter((error) => errorField(error) === 'evidence')
              .map((error) => ({
                ...error,
                pointer: error.pointer.startsWith('/statement') ? error.pointer : `/statement${error.pointer}`,
              })),
            statementDraft,
            current.release,
            locale,
            ids.evidence,
          )
        : [],
  };
  const review: CandidateTransport = {
    reader: work.reader,
    read: async (field, cursor, continuity, origin = work) => {
      if (!readingLive() || !comparisonLive() || !origin.live()) return { ok: false, reason: 'denied' };
      if (!proposed || !id || field !== property) return { ok: false, reason: 'invalid' };
      setProposalBody(undefined);
      const result = await transport.review(property, proposed.candidate, cursor, continuity ?? session.current, {
        reader: origin.reader,
        live: () => comparisonLive() && origin.live(),
      });
      if (!comparisonLive() || !origin.live()) return { ok: false, reason: 'denied' };
      if (result.comparison.ok) session.current = result.comparison.session ?? session.current;
      if (readingLive() && result.current) setCurrent(result.current);
      setComparisonCurrent(result.current);
      setProposalBody(result.body);
      if (!result.comparison.ok || !result.current) return result.comparison;
      const label = authoredLabel(result.current, property, locale);
      return {
        ...result.comparison,
        fields: result.comparison.fields.map((field) =>
          field.id === property && label.text ? { ...field, label: label.text } : field,
        ),
      };
    },
    confirm: async (input, origin = work) => {
      if (!readingLive() || !comparisonLive() || !origin.live() || running.current)
        return { ok: false, reason: 'denied' };
      const result = await confirm(input, { reader: origin.reader, live: () => readingLive() && origin.live() });
      if (!readingLive() || !comparisonLive() || !origin.live()) return { ok: false, reason: 'unavailable' };
      setProposalBody(undefined);
      if (result.ok) {
        session.current = result.session ?? session.current;
        // Read the actual public statement and its authorized body, never the submission or decision receipt.
        pendingFocus.current = 'compare';
        await refresh(property, false, false, origin);
      } else if (result.reason === 'denied') {
        dispatch({ type: 'denied' });
        await rereadAfterDenial(origin);
      }
      return result;
    },
  };
  // Keep the private navigation holder mounted when the public reading retires.
  const navigation = (
    <AuthoredFieldNavigation drafts={drafts} pending={!!command || (busy && !reading)} confirmed={!!proposed} />
  );
  if (!visible) return <>{navigation}</>;
  const watches = watchDestinations(current?.public.subject.statements['rezics:watchUrl']);
  const selectedContent = current?.selected && (
    <>
      <Body body={current.body} locale={locale} />
      <details>
        <NativeDisclosureSummary className={summaryClassName}>
          {m.authored_current_citations({}, o)}
        </NativeDisclosureSummary>
        <div className="min-w-0 py-2 [overflow-wrap:anywhere] [&_a]:inline-flex [&_a]:max-w-full [&_a]:items-center [&_a]:whitespace-normal [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring">
          {current.selected.references.length ? (
            <StatementReferenceGroups
              references={current.selected.references}
              locale={locale}
              label={citationLabels(current, locale)}
              value={(part) => (
                <CandidateValue snak={watchEvidence(part, watches)} related={current.public.related} locale={locale} />
              )}
              emptyGroup={m.authored_no_citations({}, o)}
            />
          ) : (
            <p>{m.authored_no_citations({}, o)}</p>
          )}
        </div>
      </details>
      {(!current.body?.ok ||
        current.body.document.availability !== 'available' ||
        !current.body.document.body ||
        current.body.document.language !== selectedLanguage(current)) && (
        <p className="text-sm text-muted-foreground">
          {m.authored_language({}, o)}: {selectedLanguage(current) ?? m.authored_body_unavailable({}, o)}
        </p>
      )}
    </>
  );
  const selectedHeading = stage === 'compose' ? m.authored_selected({}, o) : m.authored_current_comparison({}, o);
  const selectedSection = current && (
    <section
      ref={selectedBoundary}
      id={formId + '-selected'}
      aria-label={selectedHeading}
      tabIndex={-1}
      className={profileTarget}
    >
      <ContentItemFrame as="div" className="min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <ContentItemHeading className="text-lg font-semibold">{selectedHeading}</ContentItemHeading>
          <Button
            variant="ghost"
            size="icon"
            title={m.authored_reload_current_text({}, o)}
            aria-label={m.authored_reload_current_text({}, o)}
            className={actionClassName}
            disabled={busy || !!command || confirmingDiscard}
            onClick={(event) => {
              const focus = noteReadRecovery(event, false);
              void refresh(property, false, true, work, focus);
            }}
          >
            <RotateCw aria-hidden className="size-4" />
          </Button>
        </div>
        {current.selected ? (
          spoilerLevel(current.selected) > 0 ? (
            <SpoilerBlur
              defer
              key={JSON.stringify([
                current.public.subject.context,
                current.releaseDigest,
                current.selected.id,
                current.selected.value,
                Reflect.get(current.selected, 'rezics'),
                work.reader,
              ])}
              label={m.thread_reveal_spoiler({}, o)}
            >
              {selectedContent}
            </SpoilerBlur>
          ) : (
            selectedContent
          )
        ) : (
          <p>{m.authored_no_selected({}, o)}</p>
        )}
      </ContentItemFrame>
    </section>
  );
  const stageNavigation = (
    <nav aria-label={m.authored_steps({}, o)}>
      <ol className="grid min-w-0 grid-cols-3 gap-1 text-sm [&_button]:w-full [&_button]:px-2 [&_button]:text-center [&_button[aria-current]]:opacity-100">
        <li>
          <Button
            data-authored-step
            type="button"
            variant={stage === 'compose' ? 'secondary' : 'ghost'}
            className={actionClassName}
            aria-current={stage === 'compose' ? 'step' : undefined}
            disabled={busy || stage === 'compose'}
            onClick={returnToCompose}
          >
            {m.authored_compose_step({}, o)}
          </Button>
        </li>
        <li>
          <Button
            data-authored-step
            type="button"
            variant={stage === 'preview' ? 'secondary' : 'ghost'}
            className={actionClassName}
            aria-current={stage === 'preview' ? 'step' : undefined}
            disabled={busy || !prepared || stage === 'preview'}
            onClick={() => preparedReview.current && readingLive() && setStage('preview')}
          >
            {m.authored_preview_step({}, o)}
          </Button>
        </li>
        <li>
          <Button
            data-authored-step
            type="button"
            variant={stage === 'review' ? 'secondary' : 'ghost'}
            className={actionClassName}
            aria-current={stage === 'review' ? 'step' : undefined}
            disabled={busy || !prepared || stage === 'review'}
            onClick={() => preparedReview.current && readingLive() && setStage('review')}
          >
            {m.authored_review_step({}, o)}
          </Button>
        </li>
      </ol>
    </nav>
  );

  const recovery = failure && (
    <ContentItemFrame as="div" className="min-w-0 space-y-3 py-2 [&_[role=alert]]:scroll-my-24">
      {command && failure === 'unavailable' && current ? (
        <p id={ids.failure} role="alert" tabIndex={-1}>
          {m.authored_submission_unknown({}, o)}
        </p>
      ) : readFailure && !command ? (
        <p id={ids.failure} ref={readFailureBoundary} role="alert" tabIndex={-1}>
          {readFailure === 'denied'
            ? m.catalogue_result_read_denied({}, o)
            : m.catalogue_result_read_unavailable({}, o)}
        </p>
      ) : (
        <EditorFailure reason={failure} locale={locale} id={ids.failure} tabIndex={-1} />
      )}
      <Button
        variant="outline"
        className={actionClassName}
        disabled={busy}
        onClick={(event) => {
          if (command && failure === 'unavailable' && current) void submit();
          else {
            const reviewDraft = failure === 'stale';
            const focus = noteReadRecovery(event, reviewDraft);
            void refresh(property, reviewDraft, !!readFailure || !current, work, focus);
          }
        }}
      >
        {command && failure === 'unavailable' && current
          ? m.correction_retry({}, o)
          : !current || (readFailure && !command)
            ? m.catalogue_retry_loading_result({}, o)
            : failure === 'stale'
              ? m.authored_review_draft({}, o)
              : m.correction_reload({}, o)}
      </Button>
    </ContentItemFrame>
  );
  const article = (
    <article className="mx-auto w-full min-w-0 max-w-5xl space-y-3 px-4 py-4 [overflow-wrap:anywhere] sm:px-6 sm:py-6">
      <header className="space-y-2">
        {!current && returnTo && (
          <a href={returnTo.href} className={linkClassName}>
            {returnTo.label}
          </a>
        )}
        {current && (
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm">
            <a
              className={linkClassName + ' ui-touch-target min-h-9 gap-2 font-medium'}
              lang={returnTo ? locale : pageText(current.public.subject.labels, locale).lang}
              href={returnTo?.href ?? subjectHref({ id: current.public.subject.id, label: title }, locale).href}
            >
              <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              {returnTo?.label || title || m.subject_value_unlabelled({}, o)}
            </a>
            {returnTo && (
              <strong lang={pageText(current.public.subject.labels, locale).lang}>
                {title || m.subject_value_unlabelled({}, o)}
              </strong>
            )}
            <span
              className="text-muted-foreground"
              lang={pageText(current.release.types[current.public.subject.type]?.labels, locale).lang}
            >
              {pageText(current.release.types[current.public.subject.type]?.labels, locale).text}
            </span>
          </p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{m.authored_title({}, o)}</h1>
        {property && !proposed && (
          <p className="max-w-prose text-sm leading-6 text-muted-foreground">{m.authored_intro({}, o)}</p>
        )}
      </header>
      {stage !== 'compose' && property && (current || command) && stageNavigation}
      {current && !proposed && !command && proposalAllowed !== true && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 border-s-2 border-border ps-4 text-sm leading-6"
        >
          <p>{proposalAllowed === false ? m.authored_action_denied({}, o) : m.authored_actions_unavailable({}, o)}</p>
          <Button
            type="button"
            variant="outline"
            className={actionClassName}
            disabled={busy}
            onClick={() => {
              if (stage === 'review' && prepared) void verifyReview(prepared);
              else void refresh(property, false, false);
            }}
          >
            {m.authored_check_actions({}, o)}
          </Button>
        </div>
      )}
      {(!current || !prepared || stage !== 'review') && recovery}
      {busy && <p role="status">{reading ? m.candidate_loading({}, o) : m.correction_saving({}, o)}</p>}
      {proposed && !current && <p role="status">{m.authored_submitted({}, o)}</p>}
      {current && !property && (
        <p ref={emptyBoundary} tabIndex={-1}>
          {m.authored_empty({}, o)}
        </p>
      )}
      {current && property && stage === 'compose' && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border pb-2">
          <Field
            className={sectionHelp?.text ? undefined : 'w-auto max-w-full'}
            orientation={sectionHelp?.text ? 'vertical' : 'horizontal'}
          >
            <FieldLabel htmlFor={ids.property} className={labelClassName}>
              {m.candidate_field({}, o)}
            </FieldLabel>
            <Select
              value={property === '' ? null : property}
              disabled={locked || confirmingDiscard}
              onValueChange={(nextSelectValue) => void refresh(nextSelectValue ?? '')}
            >
              <SelectTrigger id={ids.property} className={selectClassName}>
                <SelectValue lang={propertyLabel.lang}>{propertyLabel.text || property}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {authoredProperties(current.release, current.public.subject.type).map((id) => {
                    const label = authoredLabel(current, id, locale);
                    return (
                      <SelectItem key={id} value={id} lang={label.lang}>
                        {label.text || id}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              </SelectContent>
            </Select>
            {sectionHelp?.text && <FieldDescription lang={sectionHelp.lang}>{sectionHelp.text}</FieldDescription>}
          </Field>
          {current.selected && !proposed && draft && failure !== 'denied' && (
            <Button
              variant="link"
              className={actionClassName + ' px-0'}
              aria-controls={formId + '-replacement'}
              type="button"
              onClick={focusDraft}
            >
              {m.authored_replacement({}, o)}
              <ArrowDown className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      )}
      {current && property && stage === 'compose' && proposalSelected && (
        <p role="status">{m.candidate_selected({}, o)}</p>
      )}
      {current &&
        property &&
        stage === 'compose' &&
        (proposalSelected || !draft || failure === 'denied') &&
        selectedSection}
      {(current || command || comparisonCurrent) && property && (
        <>
          {(current || command) && !proposalSelected && draft && failure !== 'denied' && (
            <div
              className={
                stage === 'compose'
                  ? 'grid min-w-0 gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8'
                  : 'hidden'
              }
            >
              {stage === 'compose' && selectedSection}
              <form
                ref={draftBoundary}
                id={formId + '-replacement'}
                className={profileTarget + ' border-t border-border pt-4 lg:border-s lg:border-t-0 lg:ps-6 lg:pt-2'}
                hidden={stage !== 'compose'}
                aria-labelledby={ids.draft}
                aria-describedby={ids.draftHint}
                aria-busy={busy}
                tabIndex={-1}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (stage === 'compose') preparePreview();
                  else if (stage === 'review') void submit();
                }}
              >
                <ContentItemFrame as="div" className="min-w-0">
                  <FieldSet disabled={locked || confirmingDiscard || stage !== 'compose'} className="min-w-0 gap-4">
                    <FieldLegend className="mb-0 max-w-full">
                      <ContentItemHeading id={ids.draft} className="text-lg font-semibold">
                        {current?.selected ? m.authored_replacement({}, o) : m.authored_text({}, o)}
                      </ContentItemHeading>
                    </FieldLegend>
                    {errors.length > 0 && (
                      <FieldError id={ids.errors} tabIndex={-1} className="scroll-mt-24 space-y-2">
                        <p>{m.authored_invalid({}, o)}</p>
                        {errors.some((error) => errorField(error) === 'document') && (
                          <p>{m.authored_preview_unavailable({}, o)}</p>
                        )}
                        <ul>
                          {[...new Set(errors.map(errorField))].map((field) => (
                            <li key={field} id={`${ids[field]}-error`}>
                              <a
                                className={linkClassName + ' ui-touch-target'}
                                href={`#${ids[field]}`}
                                onClick={(event) => {
                                  event.preventDefault();
                                  document.getElementById(ids[field])?.focus();
                                }}
                              >
                                {labels[field]}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </FieldError>
                    )}
                    <Field orientation="horizontal" className="flex-wrap">
                      <FieldLabel htmlFor={ids.language} className={labelClassName}>
                        {labels.language}
                      </FieldLabel>
                      <Input
                        id={ids.language}
                        className="max-w-36"
                        value={draft.language}
                        maxLength={128}
                        disabled={locked}
                        aria-invalid={errors.some((error) => errorField(error) === 'language')}
                        aria-describedby={`${ids.language}-hint${errors.some((error) => errorField(error) === 'language') ? ` ${ids.language}-error` : ''}`}
                        placeholder="en, zh-Hant"
                        onChange={(event) => update({ language: event.target.value })}
                      />
                      <FieldDescription
                        className={errors.some((error) => errorField(error) === 'language') ? 'basis-full' : 'sr-only'}
                        id={`${ids.language}-hint`}
                      >
                        {m.authored_language_hint({}, o)}
                      </FieldDescription>
                    </Field>
                    <Field
                      id={ids.document}
                      tabIndex={-1}
                      aria-label={labels.document}
                      aria-invalid={errors.some((error) => errorField(error) === 'document')}
                      aria-describedby={
                        errors.some((error) => errorField(error) === 'document') ? `${ids.document}-error` : undefined
                      }
                      className="min-w-0 scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <RichTextEditor
                        compact
                        key={`${property}:${editorVersion}`}
                        autoFocus={focusEditor.current}
                        value={draft.document}
                        label={labels.document}
                        labels={editorLabels()}
                        disabled={locked || confirmingDiscard}
                        onChange={(document) => update({ document })}
                        {...(textLanguage ? { lang: textLanguage } : {})}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={ids.licence} className={labelClassName}>
                        {labels.licence}
                      </FieldLabel>
                      <Input
                        id={ids.licence}
                        className={inputClassName}
                        value={draft.licence}
                        maxLength={128}
                        disabled={locked}
                        aria-invalid={errors.some((error) => errorField(error) === 'licence')}
                        aria-describedby={`${ids.licence}-hint${errors.some((error) => errorField(error) === 'licence') ? ` ${ids.licence}-error` : ''}`}
                        placeholder="CC-BY-4.0"
                        onChange={(event) => update({ licence: event.target.value })}
                      />
                      <FieldDescription id={`${ids.licence}-hint`}>{m.authored_licence_hint({}, o)}</FieldDescription>
                    </Field>
                    {citationUrl !== undefined && citationOptions !== property ? (
                      <Field>
                        <FieldLabel htmlFor={ids.evidence} className={labelClassName}>
                          {m.authored_citation({}, o)}
                        </FieldLabel>
                        <Input
                          id={ids.evidence}
                          className={inputClassName}
                          value={citationUrl}
                          inputMode="url"
                          aria-invalid={!!evidenceFeedback.errors.length}
                          aria-describedby={evidenceFeedback.errors.length ? ids.evidence + '-instructions' : undefined}
                          disabled={locked}
                          placeholder="https://"
                          onChange={(event) => update({ references: citationReference(event.target.value) })}
                        />
                        {evidenceFeedback.errors.length > 0 && (
                          <p className="text-sm text-destructive" id={ids.evidence + '-instructions'}>
                            {evidenceFeedback.errors[0]?.instruction}
                          </p>
                        )}
                        <Button
                          type="button"
                          variant="link"
                          className={actionClassName + ' w-fit self-start px-0'}
                          onClick={() => {
                            citationFocus.current = true;
                            setCitationOptions(property);
                          }}
                        >
                          {m.authored_citation_options({}, o)}
                        </Button>
                      </Field>
                    ) : (
                      <div id={ids.evidence} tabIndex={-1} className="min-w-0 space-y-3">
                        {evidenceFeedback.errors.length > 0 && (
                          <StatementViolationLinks feedback={evidenceFeedback} locale={locale} active={readingLive} />
                        )}
                        {statementDraft && fieldsRead && (
                          <StatementFields
                            draft={statementDraft}
                            current={fieldsRead}
                            locale={locale}
                            change={(next) => update({ references: next.references })}
                            feedback={evidenceFeedback}
                            localDraft
                            referencePartLabel={(part, referenceIndex, partIndex) =>
                              referenceIndex === 0 && partIndex === 0 && part.property.id === 'schema:url'
                                ? m.authored_citation({}, o)
                                : undefined
                            }
                            referencesOnly
                          />
                        )}
                      </div>
                    )}
                    <FieldDescription id={ids.draftHint}>{m.authored_preserved({}, o)}</FieldDescription>
                    <Field orientation="horizontal">
                      <Checkbox
                        nativeButton
                        render={<button type="button" />}
                        id={ids.original}
                        aria-labelledby={`${ids.original}-label`}
                        className="shrink-0"
                        aria-invalid={errors.some((error) => errorField(error) === 'original')}
                        aria-describedby={
                          errors.some((error) => errorField(error) === 'original') ? `${ids.original}-error` : undefined
                        }
                        checked={draft.original}
                        disabled={locked}
                        onCheckedChange={(checked) => update({ original: checked === true })}
                      />
                      <FieldLabel
                        id={`${ids.original}-label`}
                        htmlFor={ids.original}
                        className="min-h-11 min-w-0 max-w-full whitespace-normal break-words"
                      >
                        {labels.original}
                      </FieldLabel>
                    </Field>
                    {stage === 'compose' && !command && (
                      <p
                        ref={outcome}
                        tabIndex={-1}
                        role="status"
                        className="scroll-my-24 text-sm text-muted-foreground"
                      >
                        {proposed ? m.authored_submitted({}, o) : m.authored_draft({}, o)}
                      </p>
                    )}
                    {!proposed && (
                      <Button
                        data-authored-step
                        type="button"
                        className={actionClassName}
                        disabled={locked}
                        onClick={preparePreview}
                      >
                        {m.authored_preview_draft({}, o)}
                      </Button>
                    )}
                  </FieldSet>
                  {!proposed && (
                    <div className="mt-4 space-y-3">
                      <Button
                        ref={discardButton}
                        type="button"
                        variant="outline"
                        className={actionClassName}
                        disabled={!canDiscard}
                        onClick={(event) => requestDiscard(event.detail === 0)}
                      >
                        {m.authored_discard({}, o)}
                      </Button>
                      {confirmingDiscard && (
                        <div
                          ref={discardGroup}
                          role="group"
                          aria-labelledby={ids.discard}
                          className="space-y-3"
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                              event.preventDefault();
                              cancelDiscard(discarding, true);
                            }
                          }}
                        >
                          <p id={ids.discard}>{m.authored_discard_warning({}, o)}</p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              className={actionClassName}
                              autoFocus={discarding?.keyboard}
                              onClick={(event) => cancelDiscard(discarding, event.detail === 0)}
                            >
                              {m.authored_keep_draft({}, o)}
                            </Button>
                            <Button
                              type="button"
                              className={actionClassName}
                              onClick={(event) => discard(discarding, event.detail === 0)}
                            >
                              {m.authored_discard_confirm({}, o)}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </ContentItemFrame>
              </form>
            </div>
          )}
          {prepared && current && stage === 'preview' && (
            <section
              ref={stageBoundary}
              tabIndex={-1}
              aria-label={m.authored_preview_step({}, o)}
              className={profileTarget + ' space-y-4'}
            >
              <ContentItemHeading className="text-xl font-semibold">
                {m.authored_preview_step({}, o)}
              </ContentItemHeading>
              <div className="grid min-w-0 gap-6 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0 lg:[&>*:first-child]:pe-6">
                <DraftReviewCard
                  submitted={!!proposed || !!command}
                  prepared={prepared}
                  current={current}
                  locale={locale}
                  heading={m.authored_text({}, o)}
                />
                {selectedSection}
              </div>
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className={actionClassName}
                  disabled={busy}
                  onClick={returnToCompose}
                >
                  {m.authored_edit_draft({}, o)}
                </Button>
                <Button
                  type="button"
                  className={actionClassName}
                  disabled={!readingLive() || !!command}
                  onClick={() => preparedReview.current && readingLive() && setStage('review')}
                >
                  {m.authored_continue_review({}, o)}
                </Button>
              </div>
            </section>
          )}
          {prepared && current && stage === 'review' && (
            <section
              ref={stageBoundary}
              tabIndex={-1}
              aria-label={m.authored_continue_review({}, o)}
              className={profileTarget + ' space-y-4'}
            >
              <ContentItemHeading className="text-xl font-semibold">
                {m.authored_continue_review({}, o)}
              </ContentItemHeading>
              <div className="grid min-w-0 gap-6 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0 lg:[&>*:first-child]:pe-6">
                <DraftReviewCard
                  submitted={!!proposed || !!command}
                  prepared={prepared}
                  current={current}
                  locale={locale}
                  heading={m.authored_text({}, o)}
                />
                {selectedSection}
              </div>
              {recovery}
              {!proposed && !command && (
                <p className="text-sm text-muted-foreground">{m.authored_submit_notice({}, o)}</p>
              )}
              {proposed && (
                <p ref={outcome} tabIndex={-1} className="scroll-my-24" role="status">
                  {m.authored_submitted({}, o)}
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                {!proposed && !command && (
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClassName}
                    disabled={busy}
                    onClick={returnToCompose}
                  >
                    {m.authored_edit_draft({}, o)}
                  </Button>
                )}
                {!proposed && !command && (
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClassName}
                    disabled={busy || !prepared || !readingLive()}
                    onClick={returnToPreview}
                  >
                    {m.authored_back_to_preview({}, o)}
                  </Button>
                )}
                {!proposed && !command && proposalAllowed === true && (
                  <Button type="button" className={actionClassName} disabled={locked} onClick={() => void submit()}>
                    {m.authored_submit_contribution({}, o)}
                  </Button>
                )}
              </div>
            </section>
          )}
          {proposed && id && comparisonReading && (
            <section ref={comparison} tabIndex={-1} className={profileTarget + ' space-y-4'}>
              {!reviewing ? (
                <Button
                  variant="outline"
                  className={actionClassName}
                  onClick={() => {
                    if (!readingLive()) return;
                    pendingFocus.current = 'compare';
                    setReviewing(true);
                  }}
                >
                  {m.correction_review({}, o)}
                </Button>
              ) : (
                <>
                  {!proposalSelected && proposalBody !== undefined && (
                    <section aria-label={m.authored_candidate({}, o)}>
                      <ContentItemFrame as="div" className="min-w-0 space-y-3 p-4">
                        <ContentItemHeading className="text-lg font-semibold">
                          {m.authored_candidate({}, o)}
                        </ContentItemHeading>
                        <p className="text-sm text-muted-foreground">{m.authored_candidate_hint({}, o)}</p>
                        <Body body={proposalBody} locale={locale} />
                      </ContentItemFrame>
                    </section>
                  )}
                  <CandidateReview
                    key={comparisonVersion}
                    id={id}
                    locale={locale}
                    transport={review}
                    requireActionObservation
                    initialProperty={property}
                    exactCandidate={proposed.candidate}
                    documents={{
                      public: comparisonReading.body?.ok
                        ? { [comparisonReading.body.document.candidateId]: comparisonReading.body.document }
                        : {},
                      candidates: {
                        ...(comparisonReading.body?.ok
                          ? { [comparisonReading.body.document.candidateId]: comparisonReading.body.document }
                          : {}),
                        ...(proposalBody?.ok ? { [proposalBody.document.candidateId]: proposalBody.document } : {}),
                      },
                    }}
                  />
                </>
              )}
            </section>
          )}
        </>
      )}
    </article>
  );
  return (
    <>
      {navigation}
      {article}
    </>
  );
}

const AuthoredFieldEditor = catalogueEditor(AuthoredFieldLive);
