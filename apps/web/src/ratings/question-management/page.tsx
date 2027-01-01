import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { startTrail, type PageTrail } from '../../search/visited-pages';
import { flushSync } from 'react-dom';
import { grainLabel, meaningExcerpt } from '../question-presentation';
import type { QuestionLabel } from '@rezics/client';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { ArrowUp, ChevronRight, List, Plus } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ResourceDetails } from '../../resource-details';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { PageHeading } from '../../shell/page-heading';
import { GovernanceReturn, GovernanceSignIn, GovernanceLoading } from '../../community/members/governance-return';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { DefinitionTextField } from '../question-definition-field';
import { DefinitionReview, QuestionPublication, ScoreChoices } from './definition';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import type { BrowserObservationSnapshot } from '../../reader/lifetime/index';
import {
  executeQuestionManagementIntent,
  readQuestionManagementForViewer,
  readQuestionManagementHistory,
} from './actions';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { QuestionManagementWindows, QuestionWindow } from './window-navigation';
import { OwnVotesDeparture, type OwnVotesDepartureControl } from '../own-votes/departure';
import {
  captureQuestionManagementIntent,
  questionManagementIntentMatchesPage,
  validQuestionManagementBody,
  validDefinitionScale,
} from './intent';
import type {
  ManagementQuestion,
  QuestionCaptionInput,
  QuestionDefinitionInput,
  QuestionLifecycleInput,
  QuestionManagementAction,
  QuestionManagementActionState,
  QuestionManagementAddress,
  QuestionManagementCommandResult,
  QuestionManagementHistoryRead,
  QuestionManagementFocusTicket,
  QuestionManagementIntent,
  QuestionManagementPageData,
  QuestionManagementRead,
  QuestionManagementVisit,
} from './types';

type PageAddress = Omit<QuestionManagementAddress, 'realmId'>;

export function QuestionManagementNotice({
  realmId,
  message,
  role = 'status',
  children,
}: {
  realmId?: string;
  message: string;
  role?: 'status' | 'alert';
  children?: ReactNode;
}) {
  return (
    <section className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6">
      {realmId ? <GovernanceReturn realmId={realmId} /> : null}
      <PageHeading className="text-2xl font-semibold">{m.rw_governance_ratings()}</PageHeading>
      <p role={role} className="max-w-prose text-muted-foreground">
        {message}
      </p>
      {children}
    </section>
  );
}

type QuestionDraft = { questionId: string; caption: string } | { definition: QuestionDefinitionInput };

type QuestionVisitLease = {
  draft?: QuestionDraft;
  active: boolean;
  mounted: boolean;
  initial: QuestionManagementVisit;
  addressKey: string;
  locale: string;
  observation: BrowserObservationSnapshot;
  sessionState: string;
  subject: string | null | undefined;
  csrfToken: string | null;
  controllers: Set<AbortController>;
};

function retireQuestionVisit(visit: QuestionVisitLease | null) {
  if (!visit?.active) return;
  visit.active = false;
  delete visit.draft;
  for (const controller of visit.controllers) controller.abort();
  visit.controllers.clear();
}

async function digest(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const newScale = { min: 0, max: 10, displayStep: 1 };

function captionAuthor(author: NonNullable<QuestionLabel['author']>) {
  if (author.state === 'deleted') return m.realm_question_author_deleted();
  const name = author.displayName?.trim();
  const handle = author.handle ? '@' + author.handle : null;
  return name && handle && name !== handle ? name + ' ' + handle : name || handle || m.realm_question_author();
}

export function QuestionManagementInspection({
  question,
  peers,
  onHeading,
}: {
  question: ManagementQuestion;
  peers?: readonly string[] | undefined;
  onHeading?: (node: HTMLHeadingElement | null) => void;
}) {
  return (
    <section className="min-w-0 space-y-4" aria-labelledby="realm-question-selected-heading">
      <div className="space-y-1">
        <p id="realm-question-selected-status" className="text-sm font-medium text-muted-foreground">
          {grainLabel(question.grain)} ·{' '}
          <span
            className={
              question.lifecycle.state === 'retired'
                ? 'rounded bg-muted px-2 py-1 font-semibold text-foreground'
                : undefined
            }
          >
            {question.lifecycle.state === 'active'
              ? m.realm_question_management_active()
              : m.realm_question_management_retired()}
          </span>
        </p>
        <h2
          ref={onHeading}
          tabIndex={-1}
          id="realm-question-selected-heading"
          aria-describedby="realm-question-selected-status"
          className="w-fit max-w-full scroll-mt-24 text-xl font-semibold leading-snug tracking-tight sm:text-2xl"
        >
          <bdi>{question.label}</bdi>
          {peers && (
            <>
              {' '}
              <ResourceIdentifier value={question.id} label={m.rating_population_source_question()} peers={peers} />
            </>
          )}
        </h2>
      </div>
      <dl className="space-y-4">
        <div className="space-y-1">
          <dt className="text-sm font-medium text-muted-foreground">{m.realm_question_management_meaning()}</dt>
          <dd className="max-w-prose whitespace-pre-wrap leading-relaxed" dir="auto">
            {question.meaning}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-sm font-medium text-muted-foreground">{m.realm_question_management_units()}</dt>
          <dd>
            <ScoreChoices scale={question.scale} />
          </dd>
          {question.scale.min === 0 ? (
            <dd className="text-sm text-muted-foreground">{m.realm_question_management_zero()}</dd>
          ) : null}
        </div>
      </dl>

      <details className="text-sm">
        <NativeDisclosureSummary className="w-fit max-w-full cursor-pointer py-2 font-medium">
          {m.realm_question_management_definition_revision({ revision: String(question.revision) })}
        </NativeDisclosureSummary>
        <div className="space-y-1 py-2 text-muted-foreground">
          {question.canonicalLabel !== question.label ? (
            <p>
              <bdi>{question.canonicalLabel}</bdi>
            </p>
          ) : null}
          <p>{m.realm_question_management_caption_revision({ revision: String(question.labelRevision) })}</p>
          <p>{m.realm_question_management_lifecycle_revision({ revision: String(question.lifecycle.revision) })}</p>
          <ResourceIdentifier full value={question.id} label={m.rating_population_source_question()} />
        </div>
      </details>
    </section>
  );
}

type SelectPage = (cursor: string | null, keyboard: boolean) => void;

function QuestionPages({
  current,
  offered,
  section,
  nextLabel,
  trail = startTrail(current ?? undefined),
  disabled,
  onMove,
}: {
  current: string | null;
  offered: string | null;
  section: string;
  nextLabel: string;
  trail?: PageTrail | undefined;
  disabled: boolean;
  onMove?: SelectPage | undefined;
}) {
  if (trail.page !== null)
    return (
      <VisitedPageNavigation
        current={current ?? undefined}
        offered={offered}
        trail={trail}
        section={section}
        busy={disabled}
        onSelect={(cursor, _movement, _trigger, keyboard) => onMove?.(cursor ?? null, keyboard)}
      />
    );
  const previous = trail.prior.at(-1);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {previous !== undefined && (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={(event) => onMove?.(previous, event.detail === 0)}
        >
          {m.realm_question_window_previous()}
        </Button>
      )}
      <Button
        className="ui-control"
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={(event) => onMove?.(null, event.detail === 0)}
      >
        {m.realm_question_window_first()}
      </Button>
      {offered && (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={(event) => onMove?.(offered, event.detail === 0)}
        >
          {nextLabel}
        </Button>
      )}
    </div>
  );
}

export function QuestionManagementContent({
  page,
  address,
  onSelect,
  onDirectoryPage,
  directoryTrail,
  onDirectoryHeading,
  navigationBusy = false,
  onSelectedHeading,
  onDirtyChange,
  onCreate,
  onCaption,
  onLifecycle,
  onRetryOriginal,
  commandStates = {},
  history: observedHistory,
  historyPending = false,
  onHistoryPage,
  historyTrail,
  onHistoryHeading,
  onRetryHistory,
  onRestartHistory,
  requireFreshInspection = false,
  refreshingConflict = false,
  recoveredDraft,
}: {
  page: QuestionManagementPageData;
  address: PageAddress;
  onSelect: (questionId: string) => void;
  onDirectoryPage: SelectPage;
  directoryTrail?: PageTrail;
  onDirectoryHeading?: (node: HTMLHeadingElement | null) => void;
  navigationBusy?: boolean;
  onSelectedHeading?: (node: HTMLHeadingElement | null) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onCreate?: (body: QuestionDefinitionInput) => void;
  onCaption?: (body: QuestionCaptionInput) => void;
  onLifecycle?: (action: 'retire' | 'restore', body: QuestionLifecycleInput) => void;
  onRetryOriginal?: (action: QuestionManagementAction) => void;
  commandStates?: Partial<Record<QuestionManagementAction, QuestionManagementActionState>>;
  history?: QuestionManagementHistoryRead;
  historyPending?: boolean;
  onHistoryPage?: SelectPage;
  historyTrail?: PageTrail;
  onHistoryHeading?: (node: HTMLHeadingElement | null) => void;
  onRetryHistory?: () => void;
  onRestartHistory?: () => void;
  requireFreshInspection?: boolean;
  refreshingConflict?: boolean;
  recoveredDraft?: QuestionDraft;
}) {
  const directoryHeading = useRef<HTMLHeadingElement | null>(null);
  const definitionHeading = useRef<HTMLHeadingElement | null>(null);
  const lifecycleHeading = useRef<HTMLHeadingElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const createHeading = useRef<HTMLHeadingElement>(null);
  const captionButton = useRef<HTMLButtonElement>(null);
  const captionHeading = useRef<HTMLHeadingElement>(null);
  const lifecycleButton = useRef<HTMLButtonElement>(null);
  const focusCreateTriggerOnReturn = useRef(false);
  const focusCaptionTriggerOnReturn = useRef(false);
  const focusLifecycleTriggerOnReturn = useRef(false);
  const selectedId = page.selected?.question.id ?? null;
  const restoredDefinition =
    recoveredDraft && 'definition' in recoveredDraft && page.actions.create ? recoveredDraft.definition : null;
  const restoredCaption =
    recoveredDraft &&
    'caption' in recoveredDraft &&
    recoveredDraft.questionId === selectedId &&
    page.selected?.actions.caption
      ? recoveredDraft.caption
      : null;
  const [createOpen, setCreateOpen] = useState(restoredDefinition !== null);
  const [createReview, setCreateReview] = useState(false);
  const freshDefinition = (): QuestionDefinitionInput => ({
    meaning: '',
    label: '',
    grain: 'release',
    scale: newScale,
  });
  const [definition, setDefinition] = useState(() => restoredDefinition ?? freshDefinition());
  const [captionOpen, setCaptionOpen] = useState(restoredCaption !== null);
  const [captionReview, setCaptionReview] = useState(false);
  const [caption, setCaption] = useState(restoredCaption ?? page.selected?.question.label ?? '');
  const [lifecycleConfirm, setLifecycleConfirm] = useState<'retire' | 'restore' | null>(null);
  const createState = commandStates.create ?? 'idle';
  const captionState = commandStates.caption ?? 'idle';
  const lifecycleAction = page.selected?.question.lifecycle.state === 'active' ? 'retire' : 'restore';
  const lifecycleState = commandStates[lifecycleAction] ?? 'idle';
  const actionBusy = Object.values(commandStates).some((state) => state === 'sending');
  const scaleValid = validDefinitionScale(definition.scale);
  const createValid = validQuestionManagementBody('create', definition);
  const captionValid =
    page.selected !== null &&
    validQuestionManagementBody('caption', {
      expectedLabelRevision: page.selected.question.labelRevision,
      label: caption,
    });
  const createDirty =
    createOpen &&
    (definition.meaning.length > 0 ||
      definition.label.length > 0 ||
      definition.grain !== 'release' ||
      definition.scale.min !== newScale.min ||
      definition.scale.max !== newScale.max ||
      definition.scale.displayStep !== newScale.displayStep);
  const captionDirty = captionOpen && caption !== (page.selected?.question.label ?? '');
  const dirty = createDirty || captionDirty || lifecycleConfirm !== null;

  useEffect(() => {
    if (createOpen) {
      createHeading.current?.focus();
      createHeading.current?.scrollIntoView?.({ block: 'start' });
    } else if (focusCreateTriggerOnReturn.current) {
      focusCreateTriggerOnReturn.current = false;
      createButton.current?.focus();
    }
  }, [createOpen, createReview]);
  useEffect(() => {
    if (captionOpen) {
      captionHeading.current?.focus();
      captionHeading.current?.scrollIntoView?.({ block: 'start' });
    } else if (focusCaptionTriggerOnReturn.current) {
      focusCaptionTriggerOnReturn.current = false;
      captionButton.current?.focus();
    }
  }, [captionOpen, captionReview]);
  useEffect(() => {
    if (lifecycleConfirm) {
      lifecycleHeading.current?.focus();
      lifecycleHeading.current?.scrollIntoView?.({ block: 'start' });
    }
    if (lifecycleConfirm === null && focusLifecycleTriggerOnReturn.current) {
      focusLifecycleTriggerOnReturn.current = false;
      lifecycleButton.current?.focus();
    }
  }, [lifecycleConfirm]);
  const previousSelection = useRef(selectedId);
  const captionAvailable = Boolean(page.selected?.actions.caption);
  useLayoutEffect(() => {
    if (previousSelection.current === selectedId) return;
    previousSelection.current = selectedId;
    setCaptionOpen(false);
    setCaptionReview(false);
    setLifecycleConfirm(null);
  }, [selectedId]);
  useLayoutEffect(() => {
    if (!captionOpen) setCaption(page.selected?.question.label ?? '');
    if (!captionAvailable) {
      setCaptionReview(false);
      setCaptionOpen(false);
    }
  }, [captionOpen, page.selected?.question.label, captionAvailable]);
  useLayoutEffect(() => {
    if (captionState === 'stale') setCaptionReview(false);
  }, [captionState]);
  useLayoutEffect(() => {
    setLifecycleConfirm(null);
    setCaptionReview(false);
  }, [page.selected?.question.labelRevision, page.selected?.question.lifecycle.revision]);
  useEffect(() => {
    if (createState === 'stale') setCreateReview(false);
  }, [createState]);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const cancelCreate = () => {
    setDefinition(freshDefinition());
    setCreateOpen(false);
    setCreateReview(false);
    focusCreateTriggerOnReturn.current = true;
  };
  const create = () => {
    onCreate?.(definition);
  };
  const saveCaption = () => {
    if (page.selected) onCaption?.({ expectedLabelRevision: page.selected.question.labelRevision, label: caption });
  };
  const confirmLifecycle = (action: 'retire' | 'restore') => {
    if (page.selected) onLifecycle?.(action, { expectedLifecycleRevision: page.selected.question.lifecycle.revision });
  };
  const notice = (action: QuestionManagementAction, state: QuestionManagementActionState) => {
    if (state === 'uncertain')
      return (
        <div className="space-y-2" role="status">
          <p>{m.realm_question_action_uncertain()}</p>
          <Button
            className="ui-control"
            type="button"
            disabled={actionBusy || requireFreshInspection}
            onClick={() => onRetryOriginal?.(action)}
          >
            {m.realm_question_retry_original()}
          </Button>
        </div>
      );
    if (state === 'stale' && action === 'caption' && !refreshingConflict && !captionReview && captionDirty)
      return (
        <p role="status" className="text-sm">
          {m.realm_question_draft()}
        </p>
      );
    if (state === 'denied') return <p role="status">{m.home_questions_denied()}</p>;
    if (state === 'invalid') return <p role="status">{m.home_questions_invalid()}</p>;
    if (state === 'unavailable') return <p role="status">{m.home_questions_unavailable()}</p>;
    if (state === 'sending') return <p role="status">{m.home_questions_loading()}</p>;
    return null;
  };

  const canManage = Boolean(page.actions.create);
  const changing = captionOpen || lifecycleConfirm !== null;
  const history = observedHistory?.questionId === selectedId ? observedHistory : undefined;
  const historyLoading = historyPending || history?.state === 'loading';
  const historyBusy = historyLoading || navigationBusy || actionBusy;
  const authors =
    history?.state === 'ready' ? history.page.labels.flatMap((item) => (item.author ? [item.author] : [])) : [];
  const authorPeers = identityPeers(
    authors,
    (author) => author.id,
    (author) => [captionAuthor(author)],
  );
  // The selected definition can be retired or off this page. Its visible past captions still belong to that ID.
  const selectedQuestion = page.selected?.question;
  const visibleQuestions = [...page.directory.ratingQuestions];
  if (selectedQuestion) {
    visibleQuestions.push(selectedQuestion);
    if (captionOpen && captionReview) visibleQuestions.push({ ...selectedQuestion, label: caption });
    if (history?.state === 'ready') {
      for (const item of history.page.labels)
        if (item.questionId === selectedQuestion.id) visibleQuestions.push({ ...selectedQuestion, label: item.label });
    }
  }
  const questionPeers = identityPeers(
    visibleQuestions,
    (question) => question.id,
    (question) => [question.label, question.grain, question.scale.min, question.scale.max, question.scale.displayStep],
  );
  const selectedPeers = selectedId ? questionPeers.get(selectedId) : undefined;
  const selectedMeaning =
    selectedPeers && selectedQuestion ? (
      <p className="text-sm text-muted-foreground wrap-anywhere" dir="auto">
        {meaningExcerpt(selectedQuestion.meaning)}
      </p>
    ) : null;
  const backToDefinition = page.selected ? (
    <Button
      className="ui-control"
      type="button"
      variant="ghost"
      aria-describedby="realm-question-selected-heading"
      onClick={() => definitionHeading.current?.focus()}
    >
      <ArrowUp aria-hidden="true" className="size-4" />
      {m.rwcriteria_back_to_definition()}
    </Button>
  ) : null;
  return (
    <article className="@container mx-auto w-full min-w-0 max-w-5xl space-y-5 px-4 py-4 text-foreground [overflow-wrap:anywhere] sm:px-6 sm:py-6 [&_button:not([role=combobox])]:h-auto">
      <header className="space-y-2 border-b pb-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <GovernanceReturn realmId={page.realmId} section={canManage ? 'publishing' : undefined} />
          <ResourceDetails label={m.realm_review_realm()}>
            <ResourceIdentifier full value={page.realmId} label={m.realm_resource_label()} />
          </ResourceDetails>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {canManage ? m.realm_question_management_link() : m.rw_governance_ratings()}
          </PageHeading>
          <div className="flex min-w-0 flex-wrap gap-2">
            {page.selected && !createReview ? (
              <Button
                type="button"
                className="ui-control @3xl:hidden"
                variant="ghost"
                onClick={() => directoryHeading.current?.focus()}
              >
                <List aria-hidden="true" className="size-4" />
                {m.rwcriteria_active_questions()}
              </Button>
            ) : null}
            {page.actions.create && onCreate && !createOpen ? (
              <Button
                className="ui-control"
                ref={createButton}
                type="button"
                disabled={changing || actionBusy || requireFreshInspection || createState === 'uncertain'}
                onClick={() => setCreateOpen(true)}
              >
                <Plus aria-hidden="true" className="size-4" />
                {m.realm_question_create()}
              </Button>
            ) : null}
          </div>
        </div>
        {!canManage ? (
          <p className="max-w-prose text-sm leading-6 text-muted-foreground">{m.rw_governance_readonly()}</p>
        ) : null}
      </header>
      {refreshingConflict ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.realm_question_action_conflict()}
        </p>
      ) : null}
      {page.actions.create && onCreate && createOpen ? (
        <section className="max-w-3xl pb-6" aria-labelledby="realm-question-create-heading">
          <div className="min-w-0 space-y-4">
            <h2
              ref={createHeading}
              tabIndex={-1}
              id="realm-question-create-heading"
              className="scroll-mt-20 text-lg font-semibold"
            >
              {createReview ? m.realm_question_review_definition() : m.realm_question_create()}
            </h2>
            {createReview && <DefinitionReview definition={definition} />}
            <QuestionPublication realmId={page.realmId} />
            {!createReview ? (
              <form
                className="grid min-w-0 gap-4 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (createValid && !actionBusy && !requireFreshInspection) setCreateReview(true);
                }}
              >
                <DefinitionTextField
                  field="label"
                  value={definition.label}
                  disabled={createState === 'uncertain' || requireFreshInspection}
                  onChange={(label) => setDefinition((current) => ({ ...current, label }))}
                />
                <Field className="gap-1">
                  <FieldLabel htmlFor="question-management-grain">{m.realm_question_grain()}</FieldLabel>
                  <SharedSelect.Select
                    value={definition.grain}
                    disabled={createState === 'uncertain' || requireFreshInspection}
                    items={(['work', 'release', 'episode', 'character'] as const).map((grain) => ({
                      value: grain,
                      label: grainLabel(grain),
                    }))}
                    onValueChange={(value) => {
                      if (value === null) return;
                      const grain = value as QuestionDefinitionInput['grain'];
                      setDefinition((current) => ({
                        ...current,
                        grain,
                      }));
                    }}
                  >
                    <SharedSelect.SelectTrigger id="question-management-grain" className="w-full">
                      <SharedSelect.SelectValue />
                    </SharedSelect.SelectTrigger>
                    <SharedSelect.SelectContent>
                      <SharedSelect.SelectGroup>
                        {(['work', 'release', 'episode', 'character'] as const).map((grain) => (
                          <SharedSelect.SelectItem key={grain} value={grain}>
                            {grainLabel(grain)}
                          </SharedSelect.SelectItem>
                        ))}
                      </SharedSelect.SelectGroup>
                    </SharedSelect.SelectContent>
                  </SharedSelect.Select>
                </Field>
                <div className="sm:col-span-2">
                  <DefinitionTextField
                    field="meaning"
                    value={definition.meaning}
                    disabled={createState === 'uncertain' || requireFreshInspection}
                    onChange={(meaning) => setDefinition((current) => ({ ...current, meaning }))}
                  />
                </div>
                <fieldset
                  className="grid min-w-0 gap-3 sm:col-span-2 @min-[18rem]:grid-cols-3"
                  aria-describedby="question-scale-hint"
                >
                  <legend className="mb-2 text-sm font-medium">{m.realm_question_management_units()}</legend>
                  {(
                    [
                      ['min', m.guide_minimum()],
                      ['max', m.guide_maximum()],
                      ['displayStep', m.rw_governance_step()],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex min-w-0 flex-col justify-end gap-1">
                      <span className="block text-sm">{label}</span>
                      <Input
                        type="number"
                        min={key === 'min' ? 0 : 1}
                        aria-invalid={
                          (!scaleValid &&
                            (key === 'displayStep' ||
                              !Number.isSafeInteger(definition.scale[key]) ||
                              definition.scale[key] < 0 ||
                              definition.scale[key] > 20 ||
                              definition.scale.min >= definition.scale.max)) ||
                          undefined
                        }
                        aria-describedby="question-scale-hint"
                        max={20}
                        step={1}
                        required
                        className="w-full"
                        value={Number.isNaN(definition.scale[key]) ? '' : definition.scale[key]}
                        disabled={createState === 'uncertain' || requireFreshInspection}
                        onChange={(event) => {
                          const value = event.currentTarget.valueAsNumber;
                          setDefinition((current) => ({
                            ...current,
                            scale: { ...current.scale, [key]: value },
                          }));
                        }}
                      />
                    </label>
                  ))}
                  <div className="space-y-2 @min-[18rem]:col-span-3" aria-live="polite">
                    {scaleValid && <ScoreChoices scale={definition.scale} />}
                    <p className="text-sm">{m.realm_question_scale_direction()}</p>
                    <p
                      id="question-scale-hint"
                      className={scaleValid ? 'text-sm text-muted-foreground' : 'text-sm font-medium text-destructive'}
                    >
                      {m.rw_governance_scale()}
                    </p>
                  </div>
                </fieldset>
                <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                  <Button
                    className="ui-control"
                    type="submit"
                    disabled={actionBusy || requireFreshInspection || !createValid}
                  >
                    {m.realm_question_review_definition()}
                  </Button>
                  <Button
                    className="ui-control"
                    type="button"
                    variant="ghost"
                    disabled={createState === 'uncertain'}
                    onClick={cancelCreate}
                  >
                    {m.container_lifecycle_cancel()}
                  </Button>
                </div>
              </form>
            ) : null}
            {notice('create', createState)}
            {createReview ? (
              <div className="flex flex-wrap items-center gap-2">
                {createState === 'uncertain' ? null : (
                  <Button
                    className="ui-control"
                    type="button"
                    disabled={actionBusy || requireFreshInspection}
                    onClick={create}
                  >
                    {m.realm_question_confirm_create()}
                  </Button>
                )}
                <Button
                  className="ui-control"
                  type="button"
                  variant="ghost"
                  disabled={actionBusy || createState === 'uncertain'}
                  onClick={() => setCreateReview(false)}
                >
                  {m.access_review_edit()}
                </Button>
                <Button
                  className="ui-control"
                  type="button"
                  variant="ghost"
                  disabled={actionBusy || createState === 'uncertain'}
                  onClick={cancelCreate}
                >
                  {m.container_lifecycle_cancel()}
                </Button>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      <div
        hidden={createReview}
        className={
          page.selected
            ? 'grid min-w-0 items-start gap-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(16rem,34%)] @3xl:gap-8'
            : 'min-w-0'
        }
      >
        {page.selected ? (
          <div className="min-w-0 space-y-5">
            <QuestionManagementInspection
              question={page.selected.question}
              peers={selectedPeers}
              onHeading={(node) => {
                definitionHeading.current = node;
                onSelectedHeading?.(node);
              }}
            />

            <div className="flex min-w-0 flex-wrap items-start gap-3">
              {page.selected.actions.caption && onCaption ? (
                <section
                  className={captionOpen ? 'w-full min-w-0 border-t pt-4' : 'min-w-0'}
                  aria-labelledby={captionOpen ? 'realm-question-caption-heading' : undefined}
                >
                  {!captionOpen ? (
                    <Button
                      className="ui-control"
                      ref={captionButton}
                      type="button"
                      variant="outline"
                      disabled={
                        createOpen ||
                        lifecycleConfirm !== null ||
                        actionBusy ||
                        requireFreshInspection ||
                        captionState === 'uncertain'
                      }
                      onClick={() => setCaptionOpen(true)}
                    >
                      {m.realm_question_caption_edit()}
                    </Button>
                  ) : (
                    <div className="space-y-4">
                      <h2
                        ref={captionHeading}
                        tabIndex={-1}
                        id="realm-question-caption-heading"
                        className="scroll-mt-20 text-lg font-semibold"
                      >
                        {captionReview ? m.rw_governance_review_caption() : m.realm_question_caption_edit()}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        {m.realm_question_management_caption_revision({
                          revision: String(page.selected.question.labelRevision),
                        })}
                      </p>
                      <p className="text-sm text-muted-foreground">{m.realm_question_answers()}</p>
                      {captionReview ? (
                        <dl className="space-y-3 border-s-2 ps-4">
                          <div>
                            <dt className="text-sm text-muted-foreground">{m.collection_review_before()}</dt>
                            <dd>
                              <bdi>{page.selected.question.label}</bdi>
                              {selectedPeers && (
                                <>
                                  {' '}
                                  <ResourceIdentifier
                                    value={page.selected.question.id}
                                    label={m.rating_population_source_question()}
                                    peers={selectedPeers}
                                  />
                                </>
                              )}
                              {selectedMeaning}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-sm text-muted-foreground">{m.collection_review_after()}</dt>
                            <dd className="font-medium">
                              <bdi>{caption}</bdi>
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <label className="block max-w-xl space-y-1">
                          <span className="block text-sm font-medium">{m.rw_governance_caption()}</span>
                          <Input
                            required
                            maxLength={400}
                            className="w-full"
                            value={caption}
                            disabled={captionState === 'uncertain' || requireFreshInspection}
                            onChange={(event) => setCaption(event.currentTarget.value)}
                          />
                        </label>
                      )}
                      {notice('caption', captionState)}
                      <div className="flex flex-wrap items-center gap-2">
                        {captionReview ? (
                          captionState === 'uncertain' ? null : (
                            <Button
                              className="ui-control"
                              type="button"
                              disabled={actionBusy || requireFreshInspection}
                              onClick={saveCaption}
                            >
                              {m.realm_question_caption_save()}
                            </Button>
                          )
                        ) : (
                          <Button
                            className="ui-control"
                            type="button"
                            variant="outline"
                            disabled={actionBusy || requireFreshInspection || !captionValid || !captionDirty}
                            onClick={() => setCaptionReview(true)}
                          >
                            {m.rw_governance_review_caption()}
                          </Button>
                        )}
                        {captionReview && captionState !== 'uncertain' ? (
                          <Button
                            className="ui-control"
                            type="button"
                            variant="outline"
                            disabled={actionBusy || requireFreshInspection}
                            onClick={() => setCaptionReview(false)}
                          >
                            {m.access_review_edit()}
                          </Button>
                        ) : null}
                        <Button
                          className="ui-control"
                          type="button"
                          variant="ghost"
                          disabled={actionBusy || captionState === 'uncertain'}
                          onClick={() => {
                            setCaptionOpen(false);
                            setCaptionReview(false);
                            setCaption(page.selected!.question.label);
                            focusCaptionTriggerOnReturn.current = true;
                          }}
                        >
                          {m.container_lifecycle_cancel()}
                        </Button>
                      </div>
                    </div>
                  )}
                </section>
              ) : null}

              {page.selected.actions.lifecycle && onLifecycle ? (
                <section
                  className={lifecycleConfirm ? 'w-full min-w-0 space-y-3 border-t pt-4' : 'min-w-0'}
                  aria-labelledby={lifecycleConfirm ? 'realm-question-lifecycle-heading' : undefined}
                >
                  {lifecycleConfirm ? (
                    <>
                      <h2
                        ref={lifecycleHeading}
                        tabIndex={-1}
                        id="realm-question-lifecycle-heading"
                        className="scroll-mt-20 text-lg font-semibold"
                      >
                        {lifecycleConfirm === 'retire' ? m.realm_question_retire() : m.realm_question_restore()} ·{' '}
                        <bdi>{page.selected.question.label}</bdi>
                        {selectedPeers && (
                          <>
                            {' '}
                            <ResourceIdentifier
                              value={page.selected.question.id}
                              label={m.rating_population_source_question()}
                              peers={selectedPeers}
                            />
                          </>
                        )}
                      </h2>
                      {selectedMeaning}
                      <p>
                        {lifecycleConfirm === 'retire'
                          ? m.realm_question_confirm_retire_text()
                          : m.realm_question_confirm_restore_text()}
                      </p>
                    </>
                  ) : null}
                  {notice(lifecycleAction, lifecycleState)}
                  {lifecycleConfirm === null ? (
                    <Button
                      className="ui-control"
                      ref={lifecycleButton}
                      type="button"
                      variant="outline"
                      disabled={
                        createOpen ||
                        captionOpen ||
                        actionBusy ||
                        requireFreshInspection ||
                        lifecycleState === 'uncertain'
                      }
                      onClick={() => setLifecycleConfirm(lifecycleAction)}
                    >
                      {lifecycleAction === 'retire' ? m.realm_question_retire() : m.realm_question_restore()}
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {lifecycleState === 'uncertain' ? null : (
                        <Button
                          className="ui-control"
                          type="button"
                          variant={lifecycleConfirm === 'retire' ? 'destructive' : 'default'}
                          disabled={actionBusy || requireFreshInspection}
                          onClick={() => confirmLifecycle(lifecycleConfirm)}
                        >
                          {m.container_lifecycle_confirm()}
                        </Button>
                      )}
                      <Button
                        className="ui-control"
                        type="button"
                        variant="ghost"
                        disabled={actionBusy || lifecycleState === 'uncertain'}
                        onClick={() => {
                          focusLifecycleTriggerOnReturn.current = true;
                          setLifecycleConfirm(null);
                        }}
                      >
                        {m.container_lifecycle_cancel()}
                      </Button>
                    </div>
                  )}
                </section>
              ) : null}
            </div>
            {history || historyLoading ? (
              <section
                className="space-y-3 border-t border-border pt-5"
                aria-busy={historyLoading}
                aria-labelledby="realm-question-history-heading"
              >
                <h2
                  ref={onHistoryHeading}
                  tabIndex={-1}
                  id="realm-question-history-heading"
                  aria-describedby={selectedPeers ? 'realm-question-history-owner' : undefined}
                  className="scroll-mt-20 text-lg font-semibold"
                >
                  {m.realm_question_caption_history()}
                </h2>
                {selectedPeers && (
                  <p id="realm-question-history-owner" className="text-sm font-medium wrap-anywhere">
                    <bdi>{page.selected.question.label}</bdi>{' '}
                    <ResourceIdentifier
                      value={page.selected.question.id}
                      label={m.rating_population_source_question()}
                      peers={selectedPeers}
                    />
                  </p>
                )}
                {historyLoading ? <p role="status">{m.home_questions_loading()}</p> : null}
                {history?.state === 'ready' ? (
                  <>
                    {history.page.labels.length === 0 ? (
                      <p role="status" className="text-sm text-muted-foreground">
                        {history.page.next
                          ? m.realm_question_window_sparse()
                          : history.cursor !== null
                            ? m.realm_question_window_terminal()
                            : m.realm_question_history_empty()}
                      </p>
                    ) : (
                      <ol className="divide-y divide-border">
                        {history.page.labels.map((item) => (
                          <li key={item.labelRevision} className="py-3">
                            <p className="font-medium">
                              <bdi>{item.label}</bdi>
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {m.realm_question_management_caption_revision({ revision: String(item.labelRevision) })}
                              {' · '}
                              {item.at ? (
                                <time dateTime={item.at}>
                                  {new Date(item.at).toLocaleString(getLocale(), {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                  })}
                                </time>
                              ) : (
                                m.realm_question_time_unrecorded()
                              )}
                              {' · '}
                              {item.author ? (
                                <bdi>{captionAuthor(item.author)}</bdi>
                              ) : (
                                m.realm_question_author_unavailable()
                              )}
                              {item.author &&
                              (item.author.state === 'deleted' ||
                                (!item.author.handle && !item.author.displayName?.trim()) ||
                                authorPeers.has(item.author.id)) ? (
                                <>
                                  {' '}
                                  <ResourceIdentifier
                                    label={m.realm_question_author()}
                                    value={item.author.id}
                                    peers={authorPeers.get(item.author.id)}
                                  />
                                </>
                              ) : null}
                            </p>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="flex flex-wrap items-center gap-2 empty:hidden">
                      <QuestionPages
                        section={m.realm_question_caption_history()}
                        current={history.cursor}
                        offered={history.page.next}
                        trail={historyTrail}
                        disabled={historyBusy}
                        onMove={onHistoryPage}
                        nextLabel={m.realm_question_history_more()}
                      />
                      {history.page.labels.length > 0 ? (
                        <div className="ms-auto hidden min-w-0 @3xl:block">{backToDefinition}</div>
                      ) : null}
                    </div>
                  </>
                ) : null}
                {history?.state === 'stale-cursor' ? (
                  <div className="space-y-2" role="status">
                    <p>{m.realm_question_history_stale()}</p>
                    <Button className="ui-control" type="button" variant="outline" onClick={onRestartHistory}>
                      {m.realm_question_history_restart()}
                    </Button>
                  </div>
                ) : null}
                {history?.state === 'unavailable' ? (
                  <div className="space-y-2" role="status">
                    <p>{m.realm_question_history_unavailable()}</p>
                    <Button className="ui-control" type="button" variant="outline" onClick={onRetryHistory}>
                      {m.home_questions_retry()}
                    </Button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
        <section
          className={
            page.selected
              ? 'min-w-0 space-y-3 border-t pt-5 @3xl:border-s @3xl:border-t-0 @3xl:ps-6 @3xl:pt-0'
              : 'min-w-0 space-y-3'
          }
          aria-labelledby="realm-question-directory-heading"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2
              ref={(node) => {
                directoryHeading.current = node;
                onDirectoryHeading?.(node);
              }}
              tabIndex={-1}
              id="realm-question-directory-heading"
              className="scroll-mt-20 text-lg font-semibold"
            >
              {m.rwcriteria_active_questions()}
            </h2>
            {page.selected ? <div className="min-w-0 @3xl:hidden">{backToDefinition}</div> : null}
          </div>
          {page.directory.ratingQuestions.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              {page.directory.next
                ? m.realm_question_window_sparse()
                : address.cursor !== null
                  ? m.realm_question_window_terminal()
                  : m.home_questions_empty()}
            </p>
          ) : (
            <ul className="divide-y border-y">
              {page.directory.ratingQuestions.map((question) => (
                <li key={question.id}>
                  <Button
                    type="button"
                    aria-current={address.selectedQuestionId === question.id ? 'page' : undefined}
                    variant="ghost"
                    className="ui-navigation-row w-full justify-between whitespace-normal gap-3 rounded-md px-3 py-3 text-start"
                    onClick={() => onSelect(question.id)}
                  >
                    <span className="min-w-0 space-y-1">
                      <bdi className="block text-base font-medium">{question.label}</bdi>
                      {questionPeers.has(question.id) && question.meaning !== question.label && (
                        <bdi className="block text-sm font-normal leading-snug wrap-anywhere">
                          {meaningExcerpt(question.meaning)}
                        </bdi>
                      )}
                      <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-normal text-muted-foreground tabular-nums">
                        <span>
                          {grainLabel(question.grain)} · {question.scale.min}–{question.scale.max} ·{' '}
                          {m.realm_question_management_display_step({ step: String(question.scale.displayStep) })}
                        </span>
                        {questionPeers.has(question.id) && (
                          <code dir="ltr" className="min-w-0 text-xs wrap-anywhere">
                            {shortenIdentifier(question.id, questionPeers.get(question.id))}
                          </code>
                        )}
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2 empty:hidden">
            <QuestionPages
              section={m.rwcriteria_active_questions()}
              current={address.cursor}
              offered={page.directory.next}
              trail={directoryTrail}
              disabled={navigationBusy}
              onMove={onDirectoryPage}
              nextLabel={m.home_questions_next()}
            />
          </div>
        </section>
      </div>
    </article>
  );
}

export function QuestionManagementPage({
  initial,
  windows: retainedWindows,
  address,
  locale,
  navigate,
  onSelectQuestion,
  sessionObservation,
  isSessionObservationCurrent,
  addressKey,
  isAddressCurrent,
  focusTicket,
  isFocusTicketCurrent,
  consumeFocusTicket,
  consumeCreationFocus,
  captureFocusEpoch,
  acknowledgeFocus,
}: {
  initial: QuestionManagementVisit;
  windows?: QuestionManagementWindows;
  address: PageAddress | null;
  locale: string;
  navigate: (
    search: { selectedQuestionId?: string; cursor?: string },
    createdFocusEpoch?: number,
    replaceEmpty?: boolean,
  ) => void | Promise<unknown>;
  onSelectQuestion: (questionId: string) => void;
  sessionObservation: BrowserObservationSnapshot;
  isSessionObservationCurrent: () => boolean;
  addressKey: string;
  isAddressCurrent: () => boolean;
  focusTicket: QuestionManagementFocusTicket | null;
  isFocusTicketCurrent: (ticket: QuestionManagementFocusTicket) => boolean;
  consumeFocusTicket: (ticket: QuestionManagementFocusTicket) => boolean;
  consumeCreationFocus?: () => boolean;
  captureFocusEpoch: () => number;
  acknowledgeFocus: (questionId: string | null, focusEpoch: number, afterRead: number) => void;
}) {
  const session = useSession();
  const [read, setRead] = useState<QuestionManagementRead | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [sessionCurrent, setSessionCurrent] = useState<boolean | null>(null);
  const localWindows = useRef<QuestionManagementWindows | null>(null);
  if (
    !retainedWindows &&
    (localWindows.current?.source !== initial ||
      localWindows.current?.observation !== sessionObservation ||
      localWindows.current?.locale !== locale)
  ) {
    localWindows.current?.retire();
    localWindows.current = new QuestionManagementWindows(initial, sessionObservation, locale);
  }
  const windows = retainedWindows ?? localWindows.current!;
  const confirmMovement = useRef<OwnVotesDepartureControl | null>(null);
  const movementPending = useRef(false);
  const cancelDirectoryMovement = useRef<(() => void) | null>(null);
  const [navigationBusy, setNavigationBusy] = useState(false);
  const directoryHeading = useRef<HTMLHeadingElement>(null);
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const [historyPending, setHistoryPending] = useState(false);
  useLoadingFeedback(historyPending || navigationBusy || (busy && read?.state === 'ready'));
  const [historyRetry, setHistoryRetry] = useState(0);
  const [history, setHistory] = useState<QuestionManagementHistoryRead | undefined>();
  const [intents, setIntents] = useState<Partial<Record<QuestionManagementAction, QuestionManagementIntent>>>({});
  const [commandStates, setCommandStates] = useState<
    Partial<Record<QuestionManagementAction, QuestionManagementActionState>>
  >({});
  const [dirty, setDirty] = useState(false);
  const [requiresFreshInspection, setRequiresFreshInspection] = useState(false);
  const [postAcknowledgementRead, setPostAcknowledgementRead] = useState(false);
  const [inspectionKey, setInspectionKey] = useState(0);
  const generation = useRef(0);
  const admittedReadGeneration = useRef(0);
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const readRecovery = useRef<HTMLButtonElement>(null);
  const commandControllers = useRef(new Map<QuestionManagementAction, AbortController>());
  const visitRef = useRef<QuestionVisitLease | null>(null);
  let visit = visitRef.current;
  if (
    !visit ||
    visit.initial !== initial ||
    visit.addressKey !== addressKey ||
    visit.locale !== locale ||
    visit.observation !== sessionObservation ||
    visit.sessionState !== session.state ||
    visit.subject !== session.subject ||
    visit.csrfToken !== session.csrfToken
  ) {
    retireQuestionVisit(visit);
    visit = {
      active: true,
      mounted: false,
      initial,
      addressKey,
      locale,
      observation: sessionObservation,
      sessionState: session.state,
      subject: session.subject,
      csrfToken: session.csrfToken,
      controllers: new Set(),
    };
    visitRef.current = visit;
  }
  const owner = visit;
  // A failed conflict read withdraws the inspection. Keep only the editor input
  // until this same visit can mount the newly admitted question.
  useLayoutEffect(() => {
    if (!requiresFreshInspection || read?.state === 'denied') delete owner.draft;
  }, [owner, read, requiresFreshInspection]);
  const isVisitCurrent = (candidate: QuestionVisitLease = owner) => {
    const current =
      candidate.active &&
      candidate.mounted &&
      visitRef.current === candidate &&
      candidate.initial === initial &&
      candidate.addressKey === addressKey &&
      candidate.locale === locale &&
      candidate.observation === sessionObservation &&
      candidate.observation.state === 'signed-in' &&
      candidate.observation.observation.subject === session.subject &&
      candidate.sessionState === 'signed-in' &&
      candidate.subject === session.subject &&
      candidate.csrfToken === session.csrfToken &&
      isSessionObservationCurrent() &&
      isAddressCurrent() &&
      getLocale() === candidate.locale;
    if (!current) retireQuestionVisit(candidate);
    return current;
  };
  const isVisitAdmitted = (candidate: QuestionVisitLease = owner) => {
    const current =
      candidate.active &&
      visitRef.current === candidate &&
      candidate.initial === initial &&
      candidate.addressKey === addressKey &&
      candidate.locale === locale &&
      candidate.observation === sessionObservation &&
      candidate.observation.state === 'signed-in' &&
      candidate.observation.observation.subject === session.subject &&
      candidate.sessionState === 'signed-in' &&
      candidate.subject === session.subject &&
      candidate.csrfToken === session.csrfToken &&
      isSessionObservationCurrent() &&
      isAddressCurrent() &&
      getLocale() === candidate.locale;
    if (!current) retireQuestionVisit(candidate);
    return current;
  };

  useLayoutEffect(() => {
    if (owner.active) owner.mounted = true;
    return () => retireQuestionVisit(owner);
  }, [owner]);
  const intentRef = useRef(intents);
  const stateRef = useRef(commandStates);
  intentRef.current = intents;
  stateRef.current = commandStates;

  useEffect(() => {
    let alive = true;
    const candidate = owner;
    setSessionCurrent(null);
    if (
      session.state !== 'signed-in' ||
      !session.subject ||
      !session.csrfToken ||
      !initial.csrfEpisode ||
      sessionObservation.state !== 'signed-in'
    ) {
      setSessionCurrent(false);
      return () => {
        alive = false;
      };
    }
    void digest(session.csrfToken).then((episode) => {
      if (alive && isVisitCurrent(candidate))
        setSessionCurrent(
          session.subject === initial.viewer &&
            session.subject === sessionObservation.observation.subject &&
            episode === initial.csrfEpisode &&
            initial.locale === locale &&
            initial.state === 'preparing',
        );
    });
    return () => {
      alive = false;
    };
  }, [initial, locale, owner, session.csrfToken, session.state, session.subject, sessionObservation]);

  useEffect(() => {
    const candidate = owner;
    const readGeneration = ++generation.current;
    const controller = new AbortController();
    candidate.controllers.add(controller);
    if (!isVisitCurrent(candidate) || !address || initial.state !== 'preparing' || sessionCurrent !== true) {
      setRead(null);
      setBusy(false);
      controller.abort();
      candidate.controllers.delete(controller);
      return () => {
        controller.abort();
      };
    }
    setBusy(true);
    setRead((previous) =>
      previous?.state === 'ready' &&
      previous.realmId === initial.realmId &&
      previous.selectedQuestionId === address.selectedQuestionId &&
      previous.cursor === address.cursor &&
      previous.viewer === initial.viewer &&
      previous.credentialEpisode === initial.credentialEpisode &&
      previous.csrfEpisode === initial.csrfEpisode
        ? previous
        : null,
    );
    void readQuestionManagementForViewer({
      data: {
        address: { realmId: initial.realmId, ...address },
        visit: initial,
      },
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted || generation.current !== readGeneration || !isVisitCurrent(candidate)) return;
        admittedReadGeneration.current = readGeneration;
        if (result.state === 'ready' && result.page.viewer.accountId !== result.viewer) {
          setRead({ ...result, state: 'retired' });
          return;
        }
        setRead(result);
        if (result.state === 'ready') {
          windows.directory.accept(result.cursor);
          if (requiresFreshInspection) setRequiresFreshInspection(false);
          if (postAcknowledgementRead) {
            setDirty(false);
            setInspectionKey((value) => value + 1);
            setPostAcknowledgementRead(false);
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && generation.current === readGeneration && isVisitCurrent(candidate))
          setRead({
            realmId: initial.realmId,
            selectedQuestionId: initial.selectedQuestionId,
            cursor: initial.cursor,
            locale,
            viewer: initial.viewer,
            state: 'unavailable',
          });
      })
      .finally(() => {
        candidate.controllers.delete(controller);
        if (!controller.signal.aborted && generation.current === readGeneration && isVisitCurrent(candidate))
          setBusy(false);
      });
    return () => {
      controller.abort();
      candidate.controllers.delete(controller);
    };
  }, [address?.selectedQuestionId, address?.cursor, initial, locale, owner, retry, sessionCurrent]);

  useEffect(() => {
    if (
      busy ||
      retry !== 0 ||
      sessionCurrent === null ||
      (!read && initial.state !== 'unavailable') ||
      !isVisitCurrent(owner) ||
      !consumeCreationFocus?.()
    )
      return;
    if (read?.state === 'ready' && read.page.selected?.question.id !== address?.selectedQuestionId) return;
    const target = read?.state === 'ready' ? selectedHeading.current : readRecovery.current;
    if (target?.isConnected) target.focus();
  }, [address, busy, consumeCreationFocus, initial, owner, read, retry, sessionCurrent]);

  useEffect(() => {
    if (
      focusTicket &&
      address?.selectedQuestionId === focusTicket.questionId &&
      read?.state === 'ready' &&
      admittedReadGeneration.current >= focusTicket.afterRead &&
      isVisitCurrent(owner) &&
      isFocusTicketCurrent(focusTicket) &&
      selectedHeading.current?.isConnected
    ) {
      if (consumeFocusTicket(focusTicket)) selectedHeading.current.focus();
    }
  }, [address?.selectedQuestionId, focusTicket, read, consumeFocusTicket, isFocusTicketCurrent, owner]);

  const select = (questionId: string) => {
    if (isVisitCurrent()) onSelectQuestion(questionId);
  };
  const restart = () => {
    if (isVisitCurrent())
      navigate(address?.selectedQuestionId ? { selectedQuestionId: address.selectedQuestionId } : {});
  };
  const focusMovement = (region: 'directory' | 'history', keyboard: boolean) => {
    const epoch = captureFocusEpoch();
    windows.focus = keyboard ? { region, eligible: () => captureFocusEpoch() === epoch } : null;
  };
  const next = async (cursor: string | null, keyboard = false) => {
    if (movementPending.current || !isVisitCurrent()) return;
    movementPending.current = true;
    setNavigationBusy(true);
    focusMovement('directory', keyboard);
    const cancelled = new Promise<void>((resolve) => {
      cancelDirectoryMovement.current = resolve;
    });
    try {
      await Promise.race([
        cancelled,
        navigate({
          ...(address?.selectedQuestionId ? { selectedQuestionId: address.selectedQuestionId } : {}),
          ...(cursor === null ? {} : { cursor }),
        }),
      ]);
    } finally {
      cancelDirectoryMovement.current = null;
      movementPending.current = false;
      if (isVisitCurrent()) {
        windows.focus = null;
        setNavigationBusy(false);
      }
    }
  };
  const moveHistory = async (cursor: string | null, keyboard = false, restart = false) => {
    const candidate = owner;
    if (movementPending.current || historyPending || history?.state === 'loading' || !isVisitCurrent(candidate)) return;
    movementPending.current = true;
    setNavigationBusy(true);
    focusMovement('history', keyboard);
    try {
      const leave = await confirmMovement.current!.confirm();
      if (!leave || !isVisitCurrent(candidate)) {
        windows.focus = null;
        return;
      }
      if (restart) windows.history.target = { cursor };
      else if (!windows.history.stage(cursor)) return;
      if (dirty) {
        setDirty(false);
        setInspectionKey((value) => value + 1);
      }
      setHistoryRetry((value) => value + 1);
    } finally {
      movementPending.current = false;
      if (isVisitCurrent(candidate)) setNavigationBusy(false);
    }
  };

  useEffect(() => {
    const ticket = windows.focus;
    if (!ticket || !windows.active || !isVisitCurrent()) return;
    if (!ticket.eligible()) {
      windows.focus = null;
      return;
    }
    const ready =
      ticket.region === 'directory' ? read?.state === 'ready' : history?.state === 'ready' && !windows.history.target;
    const heading = ticket.region === 'directory' ? directoryHeading.current : historyHeading.current;
    if (ready && heading?.isConnected) {
      windows.focus = null;
      heading.focus();
    }
  }, [read, history, windows, owner]);

  const setActionState = (action: QuestionManagementAction, state: QuestionManagementActionState) =>
    setCommandStates((current) => ({ ...current, [action]: state }));
  const removeIntent = (action: QuestionManagementAction) =>
    setIntents((current) => {
      const next = { ...current };
      delete next[action];
      return next;
    });

  const runCommand = async (
    action: QuestionManagementAction,
    body: QuestionDefinitionInput | QuestionCaptionInput | QuestionLifecycleInput,
    retryOriginal = false,
  ) => {
    const candidate = owner;
    if (
      !isVisitCurrent(candidate) ||
      sessionCurrent !== true ||
      requiresFreshInspection ||
      postAcknowledgementRead ||
      !address
    )
      return;
    const currentRead = read;
    if (!currentRead || currentRead.state !== 'ready') return;
    const readGeneration = generation.current;
    if (stateRef.current[action] === 'sending') return;
    let intent = retryOriginal ? intentRef.current[action] : undefined;
    if (retryOriginal && (!intent || stateRef.current[action] !== 'uncertain')) return;
    if (!intent && intentRef.current[action]) return;
    const focusEpoch = captureFocusEpoch();
    const controller = new AbortController();
    commandControllers.current.get(action)?.abort();
    commandControllers.current.set(action, controller);
    candidate.controllers.add(controller);
    setActionState(action, 'sending');
    if (!intent) {
      try {
        intent = await captureQuestionManagementIntent({
          action,
          read: currentRead,
          visit: initial,
          locale,
          csrfToken: session.csrfToken!,
          body,
        });
      } catch (error) {
        candidate.controllers.delete(controller);
        if (commandControllers.current.get(action) === controller) commandControllers.current.delete(action);
        if (error instanceof TypeError && !controller.signal.aborted && isVisitCurrent(candidate)) {
          setActionState(action, 'stale');
          setRequiresFreshInspection(true);
          setRetry((value) => value + 1);
          return;
        }
        throw error;
      }
    }
    if (
      controller.signal.aborted ||
      commandControllers.current.get(action) !== controller ||
      generation.current !== readGeneration ||
      !isVisitCurrent(candidate)
    ) {
      candidate.controllers.delete(controller);
      if (commandControllers.current.get(action) === controller) commandControllers.current.delete(action);
      if (!controller.signal.aborted && isVisitCurrent(candidate)) {
        setActionState(action, 'stale');
        setRequiresFreshInspection(true);
      }
      return;
    }
    if (!questionManagementIntentMatchesPage(intent, currentRead.page)) {
      candidate.controllers.delete(controller);
      commandControllers.current.delete(action);
      setActionState(action, 'stale');
      setRequiresFreshInspection(true);
      setRetry((value) => value + 1);
      return;
    }
    if (!retryOriginal) setIntents((current) => ({ ...current, [action]: intent! }));
    let result: QuestionManagementCommandResult;
    try {
      result = await executeQuestionManagementIntent({
        data: { visit: initial, intent },
        signal: controller.signal,
        headers: { 'x-csrf-token': intent.csrfToken },
      });
    } catch {
      result = { kind: 'uncertain' };
    }
    if (
      controller.signal.aborted ||
      generation.current !== readGeneration ||
      commandControllers.current.get(action) !== controller ||
      !isVisitCurrent(candidate)
    ) {
      candidate.controllers.delete(controller);
      if (commandControllers.current.get(action) === controller) commandControllers.current.delete(action);
      if (!controller.signal.aborted && isVisitCurrent(candidate)) {
        setActionState(action, 'stale');
        setRequiresFreshInspection(true);
      }
      return;
    }
    commandControllers.current.delete(action);
    candidate.controllers.delete(controller);

    if (result.kind === 'acknowledged') {
      const finish = () => {
        removeIntent(action);
        setActionState(action, 'idle');
        setPostAcknowledgementRead(true);
      };
      windows.history = new QuestionWindow(null);
      if (action === 'create' && result.questionId) {
        // The router consults the mounted departure guard before navigation starts.
        // Commit this acknowledged review first so it cannot block its own selection.
        flushSync(finish);
        if (generation.current !== readGeneration || !isVisitCurrent(candidate)) return;
        navigate({ selectedQuestionId: result.questionId }, retryOriginal ? undefined : focusEpoch);
      } else {
        finish();
        acknowledgeFocus(address.selectedQuestionId, focusEpoch, generation.current + 1);
        setRetry((value) => value + 1);
      }
      return;
    }
    if (result.kind === 'uncertain') {
      setActionState(action, 'uncertain');
      return;
    }
    removeIntent(action);
    if (result.kind === 'denied') {
      setCommandStates({});
      setDirty(false);
      setRead({
        realmId: initial.realmId,
        ...address,
        locale,
        viewer: initial.viewer,
        state: 'denied',
      });
      return;
    }
    setActionState(action, result.kind);
    if (result.kind === 'stale') {
      if (intent.action === 'caption') candidate.draft = { questionId: intent.questionId, caption: intent.body.label };
      if (intent.action === 'create') candidate.draft = { definition: intent.body };
      setRequiresFreshInspection(true);
      windows.history = new QuestionWindow(null);
      setRetry((value) => value + 1);
    }
  };

  const onCreate = (body: QuestionDefinitionInput) => void runCommand('create', body);
  const onCaption = (body: QuestionCaptionInput) => void runCommand('caption', body);
  const onLifecycle = (action: 'retire' | 'restore', body: QuestionLifecycleInput) => void runCommand(action, body);
  const retryOriginal = (action: QuestionManagementAction) => {
    const intent = intentRef.current[action];
    if (intent) void runCommand(action, intent.body, true);
  };

  const selectedHistoryId = address?.selectedQuestionId ?? null;
  const sparse = useSparseNavigation({
    turn: windows.directory.sparse,
    cursor: address?.cursor ?? null,
    prior: windows.directory.trail.prior,
    next:
      address &&
      read?.state === 'ready' &&
      !read.page.directory.ratingQuestions.length &&
      (!selectedHistoryId || windows.directory.moved) &&
      !dirty &&
      !busy &&
      !owner.draft &&
      !navigationBusy &&
      !requiresFreshInspection &&
      !postAcknowledgementRead &&
      !Object.keys(intents).length
        ? read.page.directory.next
        : null,
    replace: (cursor) => {
      if (!isVisitCurrent() || movementPending.current) return;
      void navigate(
        { ...(selectedHistoryId ? { selectedQuestionId: selectedHistoryId } : {}), cursor },
        undefined,
        true,
      );
    },
  });
  useEffect(() => {
    const candidate = owner;
    const source = read;
    const historyGeneration = generation.current;
    const controller = new AbortController();
    candidate.controllers.add(controller);
    if (
      !selectedHistoryId ||
      sparse.pending ||
      sparse.cycle ||
      sessionCurrent !== true ||
      !source ||
      source.state !== 'ready' ||
      source.selectedQuestionId !== selectedHistoryId ||
      !isVisitCurrent(candidate)
    ) {
      setHistoryPending(false);
      setHistory(undefined);
      candidate.controllers.delete(controller);
      return () => controller.abort();
    }
    const cursor = windows.history.requested;
    setHistoryPending(true);
    setHistory((current) =>
      windows.history.target && current?.state === 'ready' && current.questionId === selectedHistoryId
        ? current
        : { state: 'loading', questionId: selectedHistoryId, cursor },
    );
    const current = () =>
      !controller.signal.aborted && generation.current === historyGeneration && isVisitCurrent(candidate);
    void readSparseWindows<QuestionManagementHistoryRead>({
      cursor,
      prior: windows.history.trail.prior,
      signal: controller.signal,
      current,
      read: async (address, signal) => {
        try {
          const result = await readQuestionManagementHistory({
            data: { visit: initial, questionId: selectedHistoryId, cursor: address },
            signal,
          });
          if (result.cursor === address && result.questionId === selectedHistoryId) return result;
        } catch {
          // Preserve the exact address that failed.
        }
        return { state: 'unavailable', questionId: selectedHistoryId, cursor: address };
      },
      next: (result) => (result.state === 'ready' && !result.page.labels.length ? result.page.next : null),
    })
      .then(({ value, cursor: last, reason }) => {
        if (!current()) return;
        setHistoryPending(false);
        if (reason === 'cycle') {
          setHistory({ state: 'stale-cursor', questionId: selectedHistoryId, cursor: last });
          return;
        }
        if (value.state === 'ready') {
          if (!windows.history.accept(cursor)) return;
          windows.history.current = last;
        } else if (last !== cursor) windows.history.target = { cursor: last };
        setHistory(value);
      })
      .catch(() => {
        if (current()) {
          setHistoryPending(false);
          setHistory({ state: 'unavailable', questionId: selectedHistoryId, cursor });
        }
      })
      .finally(() => {
        candidate.controllers.delete(controller);
      });
    return () => {
      controller.abort();
      candidate.controllers.delete(controller);
    };
  }, [historyRetry, initial, locale, owner, read, selectedHistoryId, sessionCurrent, sparse.pending, sparse.cycle]);

  const reportDirty = useCallback((value: boolean) => setDirty(value), []);

  if (!address || initial.state === 'invalid-address')
    return <QuestionManagementNotice role="alert" message={m.home_questions_invalid()} />;
  if (session.state === 'signed-out' || read?.state === 'signed-out' || initial.state === 'signed-out')
    return (
      <QuestionManagementNotice realmId={initial.realmId} message={m.rw_governance_ratings_sign_in()}>
        <GovernanceSignIn />
      </QuestionManagementNotice>
    );
  if (session.state === 'unknown' || sessionObservation.state === 'unknown')
    return (
      <QuestionManagementNotice realmId={initial.realmId} message={m.home_questions_loading()}>
        <GovernanceLoading />
      </QuestionManagementNotice>
    );
  if (
    !isVisitAdmitted() ||
    (initial.viewer !== null && initial.viewer !== session.subject) ||
    (sessionCurrent === false && initial.state !== 'unavailable') ||
    read?.state === 'retired'
  )
    return <QuestionManagementNotice realmId={initial.realmId} message={m.rw_governance_ratings_stale()} />;
  const keepDuringRequiredInspection = requiresFreshInspection && read?.state === 'ready';
  if (
    sparse.pending ||
    sessionCurrent === null ||
    (busy && !keepDuringRequiredInspection) ||
    (initial.state === 'preparing' && !read)
  )
    return (
      <QuestionManagementNotice realmId={initial.realmId} message={m.home_questions_loading()}>
        <GovernanceLoading />
      </QuestionManagementNotice>
    );
  if (sparse.cycle || initial.state === 'unavailable' || !read || read.state !== 'ready') {
    const staleCursor = sparse.cycle || read?.state === 'stale-cursor';
    const denied = read?.state === 'denied';
    return (
      <QuestionManagementNotice
        realmId={initial.realmId}
        message={
          staleCursor ? m.home_questions_restart() : denied ? m.home_questions_denied() : m.home_questions_unavailable()
        }
      >
        {staleCursor ? (
          <Button ref={readRecovery} className="ui-control" type="button" variant="outline" onClick={restart}>
            {m.home_questions_restart_action()}
          </Button>
        ) : (
          <Button
            ref={readRecovery}
            className="ui-control"
            type="button"
            variant="outline"
            onClick={() => {
              if (!isVisitCurrent()) return;
              if (initial.state === 'unavailable') {
                // No visit was prepared. Reopen this address instead of retrying a bound read.
                void navigate({
                  ...(address.selectedQuestionId && { selectedQuestionId: address.selectedQuestionId }),
                  ...(address.cursor && { cursor: address.cursor }),
                });
              } else setRetry((value) => value + 1);
            }}
          >
            {m.home_questions_retry()}
          </Button>
        )}
      </QuestionManagementNotice>
    );
  }

  const { page } = read;
  return (
    <>
      <QuestionManagementContent
        key={inspectionKey}
        {...(owner.draft ? { recoveredDraft: owner.draft } : {})}
        page={page}
        address={address}
        onSelect={select}
        onDirectoryPage={(cursor, keyboard) => void next(cursor, keyboard)}
        directoryTrail={windows.directory.trail}
        onDirectoryHeading={(node) => {
          directoryHeading.current = node;
        }}
        onHistoryHeading={(node) => {
          historyHeading.current = node;
        }}
        navigationBusy={navigationBusy}
        historyPending={historyPending}
        onSelectedHeading={(node) => {
          selectedHeading.current = node;
        }}
        onDirtyChange={reportDirty}
        onCreate={onCreate}
        onCaption={onCaption}
        onLifecycle={onLifecycle}
        onRetryOriginal={retryOriginal}
        commandStates={commandStates}
        {...(history === undefined ? {} : { history })}
        onHistoryPage={(cursor, keyboard) => void moveHistory(cursor, keyboard)}
        historyTrail={windows.history.trail}
        onRetryHistory={() => setHistoryRetry((value) => value + 1)}
        onRestartHistory={() => void moveHistory(null, false, true)}
        refreshingConflict={requiresFreshInspection}
        requireFreshInspection={requiresFreshInspection || postAcknowledgementRead}
      />
      <OwnVotesDeparture
        owner={owner}
        confirmMovement={confirmMovement}
        onStay={() => cancelDirectoryMovement.current?.()}
        dirty={dirty && !postAcknowledgementRead}
        locked={Object.values(commandStates).some((state) => state === 'sending' || state === 'uncertain')}
        isCurrent={() => sessionCurrent === true && initial.state === 'preparing' && isVisitCurrent()}
        // A caption movement that Leave admits keeps this visit; only a departure from the page retires it.
        onLeave={() => {
          setDirty(false);
          setInspectionKey((value) => value + 1);
        }}
      />
    </>
  );
}
