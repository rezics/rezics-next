import { useId, useLayoutEffect, useRef, useState, type ContextType } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useOperationAdmission } from '../../kernel/exposure';
import { audienceLabel } from '../../library/record-audience';
import { m } from '../../paraglide/messages.js';
import { RatingRecoveryView, type RatingAnswerRecovery } from '../../ratings/answer-recovery';
import { RatingConflictView, ratingDraftKey, type RatingConflict } from '../../ratings/rating-conflict';
import { voteDisplayNumber } from '../../ratings/question-contract';
import { activeRealmQuestion, type ReleaseRatingType } from '../../ratings/work-sources-config';
import { ResourceIdentifier } from '../../resource-identifier';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { RatingControlView } from './rating-control';
import type { SubjectPersonalLease } from './subject-personal-reader';
import { ADVANCED_RATINGS } from './subject-community-navigation';
import type { RatingControlContext } from './rating-control-context';
import type { WorkRatingSource } from './work-rating-sources';
import { workQuestionVote, type WorkQuestionRequest, type WorkQuestionResult } from './work-question-vote';

export type PanelOperation = 'idle' | 'writing' | 'unresolved';
type Props = {
  source: WorkRatingSource;
  title: string;
  population: string;
  selection?: {
    onLock?: (locked: boolean) => void;
    refresh?: () => void;
    changed?: () => void;
    panel?: (operation: PanelOperation) => void;
  };
  release?: { type: ReleaseRatingType; onLock: (locked: boolean) => void; refresh: () => void };
};
type Answer = { units: number; revision: number; audience: 'public' | 'private' } | { units: null };
const triggerStyle = 'ui-control h-auto min-h-11 max-w-full whitespace-normal text-start wrap-anywhere';

/** An invitation or a directory selection opens one exact question, independently of the overall vote. */
export function WorkQuestionAnswer({
  control,
  ...props
}: Props & {
  control: NonNullable<ContextType<typeof RatingControlContext>>;
}) {
  const admission = useOperationAdmission('rating.vote_get');
  const session = useSession();
  const { id, question, figure } = props.source;
  const { binding, locale } = control;
  if (
    figure.population !== id ||
    props.source.answerTarget !== control.subjectId ||
    !activeRealmQuestion(question, id, props.release ? 'release' : 'work')
  )
    return null;
  if (session.state === 'signed-out' && control.session === 'signed-out') {
    const destination = props.selection?.panel
      ? control.returnTo.split('#')[0] + '#' + ADVANCED_RATINGS
      : control.returnTo;
    return (
      <a
        href={websiteSignInHref(destination)}
        className={buttonVariants({ variant: 'outline', className: triggerStyle })}
      >
        {m.work_rating_sign_in({}, { locale: locale as never })}
        <span className="sr-only">
          {' '}
          · {question.label} · {props.population}
        </span>
      </a>
    );
  }
  // GET, PUT and DELETE share the personal_library gate. Native rating:vote checks each actual operand.
  if (
    admission !== 'available' ||
    control.session !== 'signed-in' ||
    !binding?.isCurrent() ||
    session.state !== 'signed-in' ||
    session.subject !== binding.reader ||
    !session.csrfToken ||
    binding.subjectId !== control.subjectId ||
    binding.locale !== locale
  )
    return null;
  return (
    <AnswerEditor
      key={JSON.stringify([binding.key, props.release?.type, id, ratingDraftKey(question)])}
      {...props}
      binding={binding}
      credential={session.csrfToken}
      returnTo={control.returnTo}
    />
  );
}

function AnswerEditor({
  release,
  selection,
  source,
  title,
  population,
  binding,
  credential,
  returnTo,
}: Props & {
  binding: SubjectPersonalLease;
  credential: string;
  returnTo: string;
}) {
  const { question } = source;
  const { locale, subjectId } = binding;
  const options = { locale: locale as never };
  const display = voteDisplayNumber(locale, question);
  const client = useQueryClient();
  const savedId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const cancelClear = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController | null>(null);
  const panel = selection?.panel;
  const [open, setOpen] = useState(!!panel);
  const initialEntry = useRef(!!panel);
  const wasOpen = useRef(false);
  const [answer, setAnswer] = useState<Answer>();
  const [operation, setOperation] = useState<'read' | 'write' | null>(panel ? 'read' : null);
  const pending = operation !== null;
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [original, setOriginal] = useState<WorkQuestionRequest>();
  const [conflict, setConflict] = useState<RatingConflict>();
  const [reading, setReading] = useState<RatingAnswerRecovery>({ kind: 'idle' });
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    if (!panel) return;
    panel(operation === 'write' || (original && pending) ? 'writing' : original ? 'unresolved' : 'idle');
    return () => panel('idle');
  }, [operation, original, pending, panel]);
  useLayoutEffect(() => {
    if (panel && wasOpen.current && !open) trigger.current?.focus();
    wasOpen.current = open;
  }, [panel, open]);
  const lock = release?.onLock ?? selection?.onLock;
  useLayoutEffect(() => {
    lock?.(pending || !!original);
    return () => lock?.(false);
  }, [lock, pending, original]);
  useLayoutEffect(() => {
    if (confirm) cancelClear.current?.focus();
  }, [confirm]);
  const address: WorkQuestionRequest = {
    ...(release ? { releaseType: release.type } : {}),
    ...(source.assigned ? { assigned: true } : {}),
    subjectId,
    questionId: question.id,
    meaning: question.meaning ?? question.canonicalLabel ?? question.label,
    realmId: source.id,
    revision: question.revision,
    lifecycleRevision: question.lifecycle!.revision,
    scale: { ...question.scale },
    expectedReader: binding.reader,
    expectedCredential: credential,
  };

  function openEditor() {
    setOpen(true);
    if (!original && !pending && !conflict) void send(address);
  }

  // The selected question already owns a panel. Only that exact selection may read the private answer.
  useLayoutEffect(() => {
    if (!initialEntry.current) return;
    const frame = requestAnimationFrame(() => {
      if (initialEntry.current && binding.isCurrent()) void send(address);
      initialEntry.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function refreshSource() {
    if (release) release.refresh();
    else if (selection?.refresh) selection.refresh();
    else void client.invalidateQueries({ queryKey: ['work-rating-sources', binding.reader, subjectId] });
  }

  function save(units: number, audience: 'public' | 'private') {
    if (!answer) return;
    void send({
      ...address,
      change: {
        units,
        audience,
        key: crypto.randomUUID(),
        expectedRevision: answer.units === null ? null : answer.revision,
      },
    });
  }

  async function send(request: WorkQuestionRequest) {
    if (active.current || !binding.isCurrent()) return;
    const controller = new AbortController();
    active.current = controller;
    const { change } = request;
    if (conflict) setConflict(change ? undefined : { ...conflict, reading: 'loading' });
    const checking = !change && !!original;
    if (checking) setReading({ kind: 'loading' });
    else setReading({ kind: 'idle' });
    setOperation(change ? 'write' : 'read');
    setNotice(null);
    setConfirm(false);
    let result: WorkQuestionResult;
    try {
      result = await workQuestionVote({
        data: request,
        headers: { 'X-CSRF-Token': request.expectedCredential },
        signal: controller.signal,
      });
    } catch {
      result = { kind: change ? 'uncertain' : 'unavailable' };
    }
    if (controller.signal.aborted || !binding.isCurrent()) return;
    active.current = null;
    setOperation(null);
    const read = 'answer' in result ? result.answer : undefined;
    const current: Answer | undefined =
      read?.kind === 'current'
        ? read
        : read?.kind === 'missing' || read?.kind === 'cleared'
          ? { units: null }
          : undefined;
    if (checking) {
      // This observation cannot settle an uncertain request, even if its score matches.
      setReading(current ? { ...current, kind: 'ready' } : { kind: 'unavailable' });
      return;
    }
    // A changed definition can stop an original-command retry before it reaches the vote service.
    // It says nothing about delivery of the earlier request.
    if (result.kind === 'uncertain' || (original && (result.kind === 'unavailable' || result.kind === 'stale'))) {
      setOriginal(request);
      return;
    }
    setOriginal(undefined);
    setAnswer(current);
    if (!change && conflict) {
      // The read revalidates the exact question, scale, Realm and target before reading the vote.
      setConflict({ ...conflict, reading: current ? 'ready' : result.kind === 'stale' ? 'changed' : 'failed' });
      return;
    }
    if (change && result.kind === 'stale') {
      setConflict({
        question,
        draft: change.units === null ? { units: null } : { units: change.units, audience: change.audience },
        reading: 'idle',
      });
      return;
    }
    if (result.kind === 'acknowledged') {
      void client.invalidateQueries({ queryKey: ['own-votes', binding.reader] });
      refreshSource();
      if (!current) setNotice(m.library_my_ratings_readback_unavailable({}, options));
      else if (
        change &&
        change.units === current.units &&
        (change.units === null || (current.units !== null && change.audience === current.audience))
      ) {
        setOpen(false);
        setNotice(current.units === null ? m.library_my_ratings_cleared({}, options) : null);
      } else {
        setNotice(
          current.units === null
            ? m.library_my_ratings_review_missing({}, options)
            : m.library_my_ratings_review_current(
                { value: display.value(current.units) + ' / ' + display.max },
                options,
              ),
        );
      }
    } else if (!current) {
      setNotice(
        result.kind === 'stale'
          ? m.subject_rating_control_stale({}, options)
          : result.kind === 'rejected'
            ? m.library_my_ratings_rejected({}, options)
            : m.subject_rating_control_unavailable({}, options),
      );
    }
  }

  const saved =
    answer && answer.units !== null
      ? m.work_rating_saved({ score: display.value(answer.units) + ' / ' + display.max }, options) +
        ' · ' +
        audienceLabel(answer.audience, options)
      : null;
  const attempted = original?.change;
  const showSaved = !release && !!saved && !original && !conflict && operation !== 'write';
  function actionLabel() {
    if (operation === 'write') return m.subject_rating_control_saving({}, options);
    if (original) return m.subject_rating_control_uncertain({}, options);
    if (conflict) return m.rating_conflict_review({}, options);
    if (showSaved) return m.work_rating_edit({}, options);
    if (!release && !answer) return m.work_rating_open({}, options);
    return saved ?? m.work_rating_answer({}, options);
  }
  const editor = open && (
    <div className="min-w-0 space-y-3 pb-2 wrap-anywhere">
      {release && (
        <ResourceIdentifier label={m.draft_preview_subject_id({}, options)} value={subjectId} locale={locale} />
      )}
      {!panel && !conflict && question.meaning && question.meaning !== question.label && (
        <p className="text-sm text-muted-foreground">{question.meaning}</p>
      )}
      {!release && !attempted && !conflict && !confirm && (
        <p className="text-sm">{m.work_rating_separate({}, options)}</p>
      )}
      {attempted && original ? (
        <RatingRecoveryView
          original={{
            question: { id: question.id, scale: original.scale },
            units: attempted.units,
            ...(attempted.units !== null ? { audience: attempted.audience } : {}),
          }}
          reading={reading}
          pending={pending}
          locale={locale}
          onRead={() => void send(address)}
          onRetry={() => void send(original)}
        />
      ) : conflict ? (
        <RatingConflictView
          conflict={conflict}
          current={answer}
          locale={locale}
          onRead={() => void send(address)}
          onKeep={() => {
            setOpen(false);
            setConflict(undefined);
            if (conflict.reading === 'changed') (selection?.changed ?? refreshSource)();
          }}
          onSave={() => {
            if (conflict.draft.units === null) {
              setConflict(undefined);
              setConfirm(true);
            } else if (conflict.draft.audience) save(conflict.draft.units, conflict.draft.audience);
          }}
        />
      ) : confirm && answer && answer.units !== null ? (
        <div className="space-y-3">
          <p className="font-medium">{m.library_my_ratings_confirm_clear_title({}, options)}</p>
          <p>{saved}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              ref={cancelClear}
              variant="outline"
              type="button"
              className="ui-control"
              onClick={() => setConfirm(false)}
            >
              {m.action_cancel({}, options)}
            </Button>
            <Button
              type="button"
              className="ui-control"
              onClick={() =>
                void send({
                  ...address,
                  change: { key: crypto.randomUUID(), units: null, expectedRevision: answer.revision },
                })
              }
            >
              {m.library_my_ratings_confirm_clear({}, options)}
            </Button>
          </div>
        </div>
      ) : !answer || operation === 'read' ? (
        <div className="space-y-3">
          <p role="status">{pending ? m.subject_rating_control_reading({}, options) : notice}</p>
          {!pending && (
            <Button type="button" variant="outline" onClick={() => void send(address)}>
              {m.library_my_ratings_review_original({}, options)}
            </Button>
          )}
        </div>
      ) : (
        <RatingControlView
          question={question}
          subjectId={subjectId}
          locale={locale}
          returnTo={returnTo}
          inDialog
          discrete
          nativeFallback={false}
          hideQuestionLabel
          state={{ ...answer, kind: 'ready' }}
          pending={pending}
          failure={notice}
          onSet={save}
          onClear={() => setConfirm(true)}
        />
      )}
    </div>
  );
  function cancel() {
    setOpen(false);
    setConfirm(false);
  }
  return (
    <div
      className={panel && open ? 'min-w-0 space-y-2' : 'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2'}
      data-slot="work-question-answer"
    >
      {showSaved && !(panel && open) && (
        <p id={savedId} className="text-sm font-medium tabular-nums" role="status">
          {saved}
        </p>
      )}
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className={triggerStyle}
        hidden={!!panel && open}
        aria-expanded={panel ? undefined : open}
        aria-haspopup={panel ? undefined : 'dialog'}
        aria-describedby={showSaved && !(panel && open) ? savedId : undefined}
        onClick={openEditor}
      >
        {actionLabel()}
        <span className="sr-only">
          {' '}
          · {question.label} · {population}
        </span>
      </Button>
      {!open && notice && (
        <p role="status" className="w-full text-sm">
          {notice}
        </p>
      )}
      {panel ? (
        open && (
          <div
            onKeyDownCapture={(event) => {
              if (event.key !== 'Escape' || pending || original || conflict) return;
              event.stopPropagation();
              event.preventDefault();
              cancel();
            }}
          >
            {editor}
            {!pending && !original && !conflict && !confirm && (
              <Button type="button" variant="ghost" className="ui-control -ms-3" onClick={cancel}>
                {m.action_cancel({}, options)}
              </Button>
            )}
          </div>
        )
      ) : (
        <ResponsiveDialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            setConfirm(false);
          }}
          finalFocus={() => trigger.current ?? false}
          title={question.label}
          description={title + ' · ' + population}
          closeLabel={m.library_entry_reading_close({}, options)}
          className="sm:max-w-md"
        >
          {editor}
        </ResponsiveDialog>
      )}
    </div>
  );
}
