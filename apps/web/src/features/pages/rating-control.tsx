import type { RecordAudience } from '../../library/record-audience';
import { Button } from '@rezics/ui/shadcn/button';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { RatingRecoveryView, type RatingAnswerRecovery } from '../../ratings/answer-recovery';
import { RatingConflictView, ratingDraftKey, type RatingConflict } from './rating-conflict';
import { NoScriptForm, RatingControlView, type RatingControlState } from './rating-control-view';
import type { QuestionBoundRatingInput, SubjectRatingFormHint } from './rating-actions';
import { CoverRating } from './cover-rating';
import { isStarRating } from './book-rating-stars';
import { sessionQueryKey, type BrowserSession } from '../../session';
import {
  personalScoreWriteCommand,
  personalScoreWriteNotice,
  type PersonalScoreWriteCommand,
  type PersonalScoreWriteResult,
} from '../../library/score-write';
import { readSubjectRatings, subjectOwnRatingQuery, subjectRatingQuery } from './subject-queries';
import {
  QUESTION,
  displayRating,
  validRatingUnits,
  type RatingQuestion,
  type SubjectOwnRating,
} from './subject-ratings';
import type { OwnRatingRetry, SubjectPersonalLease } from './subject-personal-reader';

export { RatingControlView, type RatingControlState } from './rating-control-view';

export type RatingWriteInput = Readonly<{
  audience?: RecordAudience;
  expectedRevision?: number | null;
  units: number | null;
  idempotencyKey: string;
  expectedReader: string;
}>;
export type RatingWrite = (input: RatingWriteInput) => Promise<PersonalScoreWriteResult | boolean>;

export type RatingWriteFailure = { uncertain: boolean; stale?: boolean };

function writeOutcome(result: PersonalScoreWriteResult | boolean): PersonalScoreWriteResult {
  if (result === true) return 'successful';
  if (result === false) return 'rejected';
  return result;
}

function ratingNotice(locale: string, result: PersonalScoreWriteResult) {
  const options = { locale: locale as never };
  if (result === 'uncertain') return m.subject_rating_control_uncertain({}, options);
  if (result === 'stale') return m.subject_rating_control_stale({}, options);
  return m.subject_rating_control_error({}, options);
}

function formResultFailure(locale: string, result: SubjectRatingFormHint | undefined, legacyFailure: boolean) {
  if (result === undefined) return legacyFailure ? ratingNotice(locale, 'rejected') : null;
  return result === 'successful' ? null : ratingNotice(locale, result);
}

export async function applyOptimisticRatingChange(input: {
  queryClient: ReturnType<typeof useQueryClient>;
  subjectId: string;
  locale: string;
  binding: SubjectPersonalLease;
  units: number | null;
  write: RatingWrite;
  request?: RatingWriteInput;
  onFailure: (result: RatingWriteFailure) => void;
  pendingCommand?: PersonalScoreWriteCommand | null;
}): Promise<boolean> {
  const { queryClient, subjectId, locale, binding, units, write, onFailure } = input;
  if (!binding.isCurrent() || binding.subjectId !== subjectId || binding.locale !== locale) return false;
  const ownQueryOptions = subjectOwnRatingQuery(subjectId, locale, binding.scope);
  const ownKey = ownQueryOptions.queryKey;
  const before = queryClient.getQueryData<SubjectOwnRating>(ownKey);
  // The control can preview an in-flight choice. Public-facing summaries must wait for confirmation.
  const audience = input.request?.audience ?? (before?.kind === 'ready' ? before.audience : undefined);
  const accepted: SubjectOwnRating = {
    reader: binding.reader,
    kind: 'ready',
    units,
    ...(units !== null && audience ? { audience } : {}),
  };
  const optimistic: SubjectOwnRating = { ...accepted, provisional: true };
  const operation = binding.beginRatingWrite(before, optimistic);
  if (!operation || !binding.isCurrent()) return false;
  queryClient.setQueryData(ownKey, optimistic);
  const request = input.request ?? {
    units,
    idempotencyKey: personalScoreWriteCommand(input.pendingCommand ?? null, units).key,
    expectedReader: binding.reader,
  };

  let outcome: PersonalScoreWriteResult = 'uncertain';
  try {
    outcome = writeOutcome(await write(request));
  } catch {
    if (binding.isCurrent()) {
      operation.preserveUncertainty(optimistic);
      onFailure({ uncertain: true });
    }
    return false;
  }
  if (!binding.isCurrent()) return false;
  if (outcome === 'successful') {
    const current = operation.ownsCache();
    operation.commit(accepted);
    if (current && binding.isCurrent()) queryClient.setQueryData(ownKey, accepted);
    if (binding.isCurrent()) {
      // Refresh the authoritative audience and revision for subsequent edits.
      if (current && input.request?.audience) void queryClient.invalidateQueries({ queryKey: ownKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: ['personal-library-current'] });
      void queryClient.invalidateQueries({ queryKey: ['own-votes'] });
      void queryClient.invalidateQueries({ queryKey: ['work-rating-sources', binding.reader, subjectId] });
      void queryClient.invalidateQueries({ queryKey: ['collection-page'] });
      // Public figures publish asynchronously; refresh them in the background after the vote succeeds.
      void queryClient.invalidateQueries({ queryKey: subjectRatingQuery(subjectId, locale).queryKey }).catch(() => {});
    }
    return true;
  }
  if (outcome === 'uncertain') {
    operation.preserveUncertainty(optimistic);
    onFailure({ uncertain: true });
    return false;
  }
  const rollback = operation.rollback({ reader: binding.reader, kind: 'unavailable' });
  if (rollback) queryClient.setQueryData(ownKey, rollback);
  onFailure(outcome === 'stale' ? { uncertain: false, stale: true } : { uncertain: false });
  return false;
}

function boundRatingCommand(
  subjectId: string,
  units: number | null,
  originatingBinding: SubjectPersonalLease,
  question: RatingQuestion,
  idempotencyKey: string,
  expectedCredential: string,
  audience?: RecordAudience,
  expectedRevision?: number | null,
): QuestionBoundRatingInput {
  return Object.freeze({
    subjectId,
    units,
    ...(audience && units !== null ? { audience } : {}),
    ...(expectedRevision === undefined ? {} : { expectedRevision }),
    idempotencyKey,
    expectedReader: originatingBinding.reader,
    expectedCredential,
    question: Object.freeze({
      id: question.id,
      revision: question.revision,
      grain: question.grain,
      meaning: question.meaning ?? question.canonicalLabel ?? question.label,
      scale: Object.freeze({ ...question.scale }),
    }),
  });
}

type PendingRatingCommand = Readonly<{
  request: QuestionBoundRatingInput;
  question: RatingQuestion;
  // An unchanged audience may be omitted from a write while the saved revision is unavailable.
  selectedAudience: RecordAudience | undefined;
  sender: RatingWrite;
  binding: SubjectPersonalLease;
}>;

type SubjectRatingControlProps = {
  subjectId: string;
  locale: string;
  returnTo: string;
  session: 'unknown' | 'unavailable' | 'signed-out' | 'signed-in';
  own: SubjectOwnRating | undefined;
  ownRatingRetry?: OwnRatingRetry | undefined;
  binding?: SubjectPersonalLease;
  initialResult?: SubjectRatingFormHint;
  initialFailure?: boolean;
  hideQuestionLabel?: boolean;
  inDialog?: boolean;
  /** An enclosing menu dialog owns the trigger and restores focus on completion. */
  onDialogComplete?: (() => void) | undefined;
  write?: RatingWrite;
  /** Embedded in the review writer. Only revision-checked saves are offered here. */
  reviewComposer?: { isEditable: () => boolean; onPendingChange: (pending: boolean) => void };
} & (
  | { question: RatingQuestion; render?: never }
  // Keep the surrounding page mounted while a shared question is loading or retrying.
  | { question: RatingQuestion | undefined; render: (control: ReactNode, overall?: number) => ReactNode }
);

export function SubjectRatingControl(props: SubjectRatingControlProps) {
  // Question and answer observations can change within a reader's lifetime. Only that lifetime owns private intent.
  const owner = useRef({ binding: props.binding, incarnation: 0 });
  if (owner.current.binding !== props.binding)
    owner.current = { binding: props.binding, incarnation: owner.current.incarnation + 1 };
  const lifetime = JSON.stringify([
    props.binding?.key,
    owner.current.incarnation,
    props.subjectId,
    props.locale,
    props.session,
  ]);
  return <MountedSubjectRatingControl key={lifetime} {...props} />;
}

function MountedSubjectRatingControl({
  question,
  subjectId,
  locale,
  returnTo,
  session,
  own,
  ownRatingRetry,
  binding,
  initialResult,
  initialFailure = false,
  hideQuestionLabel = false,
  inDialog = false,
  onDialogComplete,
  write,
  reviewComposer,
  render,
}: SubjectRatingControlProps) {
  const queryClient = useQueryClient();
  const mounted = useRef(true);
  const pendingCommand = useRef<PendingRatingCommand | null>(null);
  const activePending = useRef<object | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pendingCommand.current = null;
      if (activePending.current instanceof AbortController) activePending.current.abort();
      activePending.current = null;
    };
  }, []);
  const [pending, setPending] = useState(false);
  const onPendingChange = reviewComposer?.onPendingChange;
  useLayoutEffect(() => {
    onPendingChange?.(pending);
    return () => onPendingChange?.(false);
  }, [pending, onPendingChange]);
  const [savedCount, setSavedCount] = useState(0);
  const complete = () => {
    setSavedCount((count) => count + 1);
    onDialogComplete?.();
  };
  const [failure, setFailure] = useState<string | null>(formResultFailure(locale, initialResult, initialFailure));
  useEffect(() => {
    setFailure(formResultFailure(locale, initialResult, initialFailure));
  }, [initialFailure, initialResult, locale]);
  const [retryable, setRetryable] = useState(false);
  const [reading, setReading] = useState<RatingAnswerRecovery>({ kind: 'idle' });
  const [conflict, setConflict] = useState<RatingConflict & { revision?: number | null }>();
  if (!question) return render?.(null) ?? null;
  const state: RatingControlState =
    session === 'unknown'
      ? { kind: 'unknown' }
      : session === 'unavailable'
        ? { kind: 'unavailable' }
        : session === 'signed-out'
          ? { kind: 'signed-out' }
          : !binding ||
              !binding.isCurrent() ||
              binding.subjectId !== subjectId ||
              binding.locale !== locale ||
              own === undefined ||
              own.reader !== binding.reader
            ? { kind: 'unknown' }
            : own.kind === 'unavailable'
              ? { kind: 'unavailable' }
              : { kind: 'ready', units: own.units, ...(own.audience ? { audience: own.audience } : {}) };

  const draftKey = ratingDraftKey(question);
  const checked =
    conflict?.reading === 'ready' &&
    own?.kind === 'ready' &&
    !own.provisional &&
    conflict.revision === (own.units === null ? null : own.revision) &&
    ratingDraftKey(conflict.question) === draftKey;

  const change = (units: number | null, audience?: RecordAudience) => {
    // Resolve the original command before a new rating can replace its recovery receipt.
    if (!binding?.isCurrent() || !mounted.current || activePending.current || retryable) return;
    const command = personalScoreWriteCommand(null, units);
    const expectedCredential = queryClient.getQueryData<BrowserSession>(sessionQueryKey)?.csrfToken ?? '';
    if (own?.kind !== 'ready' || state.kind !== 'ready') return;
    if (conflict) {
      if (!checked) return;
      setConflict(undefined);
    }
    if (
      reviewComposer &&
      (!reviewComposer.isEditable() || units === null || own.provisional || (own.units !== null && !own.revision))
    )
      return;
    const request = boundRatingCommand(
      subjectId,
      units,
      binding,
      question,
      command.key,
      expectedCredential,
      own.units !== null && own.audience === audience && own.revision === undefined ? undefined : audience,
      own.units === null ? null : own.revision,
    );
    // Capture the sender as well as the envelope: neither lazy loading nor later props may replace this request.
    const sender: RatingWrite =
      write ??
      (async () => {
        const { changeQuestionBoundRating } = await import('./rating-actions');
        if (!mounted.current || !binding.isCurrent()) return 'rejected';
        return changeQuestionBoundRating({
          data: request,
          headers: { 'X-CSRF-Token': request.expectedCredential },
        });
      });
    const original = Object.freeze({ request, question, sender, binding, selectedAudience: audience });
    pendingCommand.current = original;
    setRetryable(false);
    setReading({ kind: 'idle' });
    void dispatch(original);
  };

  const dispatch = async (original: PendingRatingCommand) => {
    if (
      !mounted.current ||
      !original.binding.isCurrent() ||
      activePending.current ||
      pendingCommand.current !== original ||
      (reviewComposer && !reviewComposer.isEditable())
    )
      return;
    const attempt = {};
    const isCurrent = () =>
      mounted.current &&
      original.binding.isCurrent() &&
      pendingCommand.current === original &&
      activePending.current === attempt;
    activePending.current = attempt;
    setPending(true);
    setFailure(null);
    try {
      const saved = await applyOptimisticRatingChange({
        queryClient,
        subjectId: original.request.subjectId,
        locale,
        binding: { ...original.binding, isCurrent },
        units: original.request.units,
        request: original.request,
        write: original.sender,
        onFailure: (result) => {
          if (!isCurrent()) return;
          const outcome = result.stale ? 'stale' : result.uncertain ? 'uncertain' : 'rejected';
          if (reviewComposer && result.stale) {
            void queryClient.invalidateQueries({
              queryKey: subjectOwnRatingQuery(subjectId, locale, original.binding.scope).queryKey,
            });
            void queryClient.invalidateQueries({
              queryKey: subjectRatingQuery(subjectId, locale, 'question').queryKey,
            });
          } else if (result.stale && original.request.question.id === QUESTION) {
            setConflict({
              question: original.question,
              draft: { units: original.request.units, audience: original.selectedAudience },
              reading: 'idle',
            });
          }
          const notice = personalScoreWriteNotice(outcome);
          setRetryable(notice === 'uncertain');
          if (notice !== 'uncertain') pendingCommand.current = null;
          setFailure(
            result.stale && !reviewComposer && original.request.question.id === QUESTION
              ? null
              : ratingNotice(locale, outcome),
          );
        },
      });
      if (saved && isCurrent()) {
        complete();
        pendingCommand.current = null;
        setRetryable(false);
      }
    } finally {
      if (mounted.current && original.binding.isCurrent() && activePending.current === attempt) {
        activePending.current = null;
        setPending(false);
      }
    }
  };

  const readCurrentAnswer = async (original: PendingRatingCommand) => {
    if (
      !mounted.current ||
      !original.binding.isCurrent() ||
      activePending.current ||
      pendingCommand.current !== original
    )
      return;
    const attempt = {};
    activePending.current = attempt;
    const isCurrent = () =>
      mounted.current &&
      original.binding.isCurrent() &&
      pendingCommand.current === original &&
      activePending.current === attempt;
    setReading({ kind: 'loading' });
    try {
      const result = await queryClient.fetchQuery(
        subjectOwnRatingQuery(original.request.subjectId, locale, original.binding.scope),
      );
      if (!isCurrent()) return;
      setReading(result.kind === 'ready' && !result.provisional ? result : { kind: 'unavailable' });
    } catch {
      if (isCurrent()) setReading({ kind: 'unavailable' });
    } finally {
      if (mounted.current && original.binding.isCurrent() && activePending.current === attempt)
        activePending.current = null;
    }
  };

  async function reloadConflict() {
    if (!conflict || !binding?.isCurrent() || !mounted.current || activePending.current) return;
    const attempt = new AbortController();
    const revision = binding.scope.getWriteRevision?.();
    const live = () => mounted.current && binding.isCurrent() && activePending.current === attempt;
    activePending.current = attempt;
    setConflict({ ...conflict, reading: 'loading' });
    try {
      // Keep the last usable public question mounted if either independent read fails.
      const [sources, answer] = await Promise.all([
        readSubjectRatings({ data: { id: subjectId, locale, source: 'question' }, signal: attempt.signal }),
        queryClient.fetchQuery(subjectOwnRatingQuery(subjectId, locale, binding.scope)),
      ]);
      if (!live()) return;
      const fresh = sources.question.kind === 'ready' ? sources.question.value : undefined;
      if (
        !fresh ||
        fresh.id !== conflict.question.id ||
        fresh.grain !== conflict.question.grain ||
        fresh.lifecycle?.state === 'retired' ||
        revision !== binding.scope.getWriteRevision?.() ||
        answer.kind !== 'ready' ||
        answer.provisional ||
        answer.reader !== binding.reader ||
        (answer.units !== null &&
          (!answer.revision || !answer.audience || !validRatingUnits(answer.units, fresh.scale)))
      ) {
        setConflict({ ...conflict, reading: 'failed' });
        return;
      }
      queryClient.setQueryData(subjectRatingQuery(subjectId, locale, 'question').queryKey, sources);
      setConflict({
        ...conflict,
        reading: ratingDraftKey(conflict.question) === ratingDraftKey(fresh) ? 'ready' : 'changed',
        revision: answer.units === null ? null : answer.revision!,
      });
    } catch {
      if (live()) setConflict({ ...conflict, reading: 'failed' });
    } finally {
      if (activePending.current === attempt) activePending.current = null;
    }
  }

  const original = retryable ? pendingCommand.current : null;
  const recovering = original !== null || !!conflict;
  const score =
    state.kind === 'ready' &&
    state.units !== null &&
    isStarRating(question) &&
    validRatingUnits(state.units, question.scale)
      ? displayRating(state.units, question.scale)
      : undefined;
  const control = (
    <CoverRating
      score={score}
      saved={savedCount}
      {...(binding && !reviewComposer && binding.subjectId === subjectId && binding.locale === locale && { binding })}
      inDialog={inDialog}
      state={state}
      question={question}
      locale={locale}
      returnTo={returnTo}
      pending={pending}
      recovering={recovering}
      failure={failure}
      fallback={
        reviewComposer ? null : (
          <NoScriptForm
            question={question}
            subjectId={subjectId}
            returnTo={returnTo}
            locale={locale}
            value={state.kind === 'ready' ? state.units : null}
            hideQuestionLabel={hideQuestionLabel}
          />
        )
      }
    >
      <div className="min-w-0 space-y-3">
        {conflict ? (
          <RatingConflictView
            conflict={conflict}
            updatedQuestion={question}
            current={checked && state.kind === 'ready' ? state : undefined}
            locale={locale}
            onRead={() => void reloadConflict()}
            onKeep={() => {
              setConflict(undefined);
              if (checked) complete();
            }}
            onSave={() => change(conflict.draft.units, conflict.draft.audience)}
          />
        ) : (
          <RatingControlView
            key={draftKey}
            question={question}
            hideQuestionLabel={hideQuestionLabel}
            inDialog={inDialog || !!onDialogComplete}
            nativeFallback={!reviewComposer && !onDialogComplete}
            allowClear={!reviewComposer}
            failure={original ? null : failure}
            locale={locale}
            onClear={() => change(null)}
            onSet={change}
            pending={
              pending ||
              reading.kind === 'loading' ||
              (!!reviewComposer && !original && own?.kind === 'ready' && own.units !== null && !own.revision)
            }
            preserveDraft={retryable}
            recovering={original !== null}
            returnTo={returnTo}
            state={state}
            subjectId={subjectId}
          />
        )}
        {!original && !conflict && state.kind === 'unavailable' && session === 'signed-in' && ownRatingRetry && (
          <Button
            className="ui-control-sm mx-auto flex"
            type="button"
            size="sm"
            variant="outline"
            disabled={pending || ownRatingRetry.pending}
            onClick={ownRatingRetry.retry}
          >
            {ownRatingRetry.pending
              ? m.subject_rating_control_reading({}, { locale: locale as never })
              : m.subject_section_retry({}, { locale: locale as never })}
          </Button>
        )}
        {original && (
          <RatingRecoveryView
            original={{
              question: original.request.question,
              units: original.request.units,
              audience: original.selectedAudience,
            }}
            currentScale={question.scale}
            locale={locale}
            pending={pending}
            reading={reading}
            onRetry={() => void dispatch(original)}
            onRead={() => void readCurrentAnswer(original)}
          />
        )}
      </div>
    </CoverRating>
  );
  if (!render) return control;
  // Overview must never report an optimistic, uncertain or conflicting cover edit as saved.
  return render(control, !pending && !recovering && own?.kind === 'ready' && !own.provisional ? score : undefined);
}
