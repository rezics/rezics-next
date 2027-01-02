import { IdentifierDetail } from '../../resource-identifier';
import { RatingRecoveryView, type RatingAnswerRecovery } from '../answer-recovery';
import { voteDisplayScale } from '../question-contract';
import { ResourceDetails } from '../../resource-details';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { audienceLabel, RecordAudienceField, type RecordAudience } from '../../library/record-audience';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import type { OwnVoteEntry } from './types';
import { m } from '../../paraglide/messages.js';
import { ownVoteReviewComparison, ownVoteScale, ownVoteSubjectLabel, ownVoteValue } from './presentation';
import { isAdmittedVoteAction, ownVoteControls, validOwnVoteUnits, type OwnVoteIntent } from './intent';
import { OwnVoteQuestion, OwnVoteSubject, type OwnVoteReferences } from './question';

type Answer = Pick<OwnVoteEntry['own'], 'units' | 'audience'>;

export type OwnVoteFeedback =
  | { kind: 'saving' | 'clearing' | 'reviewing' }
  | { kind: 'saved'; previous?: Answer }
  | { kind: 'cleared' | 'rejected' | 'readback-unavailable' }
  | { kind: 'review-missing'; refused?: boolean }
  | { kind: 'review-current'; value: number; refused?: boolean }
  | { kind: 'conflict'; failed?: boolean; departed?: Answer | null }
  | { kind: 'uncertain'; body: OwnVoteIntent['body']; reading: RatingAnswerRecovery };

export function OwnVoteEditor({
  entry,
  references,
  describedBy,
  locale,
  editing,
  dirty,
  draft,
  audience,
  onAudience,
  locked,
  busy,
  canRetry,
  feedback,
  onEdit,
  onDraft,
  onSave,
  onCancel,
  onClear,
  onRetry,
  onReview,
}: {
  entry: OwnVoteEntry;
  references: OwnVoteReferences;
  describedBy: string;
  locale: string;
  editing: boolean;
  dirty: boolean;
  draft: string;
  audience: RecordAudience;
  onAudience: (value: RecordAudience) => void;
  locked: boolean;
  busy: boolean;
  canRetry: boolean;
  feedback: OwnVoteFeedback | null;
  onEdit: (answer: Answer) => void;
  onDraft: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onClear: (trigger: HTMLElement) => void;
  onRetry: () => void;
  onReview: () => void;
}) {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const cancelClear = useRef<HTMLButtonElement>(null);
  const { editable, canClear } = ownVoteControls(entry);
  const previous = feedback?.kind === 'saved' ? feedback.previous : undefined;
  const id = useId();
  const helpId = `${id}-scale`;
  const field = useRef<HTMLInputElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const clear = useRef<HTMLButtonElement>(null);
  const check = useRef<HTMLParagraphElement>(null);
  const wasEditing = useRef(false);
  const conflict = feedback?.kind === 'conflict';
  const recovering = feedback?.kind === 'uncertain' || conflict;
  const wasRecovering = useRef(false);
  useLayoutEffect(() => {
    if (editing && !wasEditing.current) field.current?.focus();
    const destination = editing ? field.current : (edit.current ?? clear.current);
    if (conflict && !wasRecovering.current) check.current?.focus();
    if (
      (wasEditing.current || wasRecovering.current) &&
      destination &&
      destination.ownerDocument.activeElement === destination.ownerDocument.body
    )
      destination.focus();
    wasEditing.current = editing;
    wasRecovering.current = recovering;
  }, [editing, recovering, conflict]);
  const comparison =
    !busy &&
    (!feedback ||
      feedback.kind === 'saved' ||
      feedback.kind === 'review-current' ||
      (feedback.kind === 'uncertain' &&
        feedback.reading.kind === 'ready' &&
        feedback.reading.units === entry.own.units &&
        feedback.reading.audience === entry.own.audience))
      ? ownVoteReviewComparison(entry, locale)
      : null;
  const scale = voteDisplayScale(entry.question);
  const validDraft = draft !== '' && validOwnVoteUnits(scale.units(Number(draft)), entry.question.scale);

  return (
    <section
      className="min-w-0 space-y-3 border-s-2 border-primary py-1 ps-4 sm:ps-5"
      aria-label={m.library_my_ratings_value()}
      aria-describedby={describedBy}
      data-slot="own-vote-editor"
      aria-busy={busy}
    >
      {entry.actions.state === 'clear_only' && canClear ? (
        <p role="status">{m.library_my_ratings_target_changed()}</p>
      ) : null}
      {entry.actions.state === 'retired' && canClear ? <p role="status">{m.library_my_ratings_retired()}</p> : null}
      {entry.actions.state === 'unavailable' && entry.actions.reason === 'merged_source' ? (
        <p role="status">{m.library_my_ratings_merged()}</p>
      ) : null}
      {entry.actions.state === 'unavailable' && entry.actions.reason === 'identity_pending' ? (
        <p role="status">{m.library_my_ratings_identity_pending()}</p>
      ) : null}
      {!editable && !canClear && (entry.actions.state !== 'unavailable' || entry.actions.reason === 'read_only') ? (
        <p role="status">{m.library_my_ratings_read_only()}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <ResourceDetails label={m.library_my_ratings_original_key()} locale={locale} className="text-sm">
          <dl className="space-y-3" data-slot="own-vote-original-pair">
            <IdentifierDetail label={m.home_card_kind_subject()} value={entry.targetId} locale={locale} />
            <IdentifierDetail label={m.rating_population_source_question()} value={entry.questionId} locale={locale} />
            {entry.question.realmId && (
              <IdentifierDetail label={m.realm_resource_label()} value={entry.question.realmId} locale={locale} />
            )}
          </dl>
          {!editing || !editable || recovering ? (
            <p className="text-sm text-muted-foreground">{ownVoteScale(entry, locale)}</p>
          ) : null}
          {comparison ? <p className="text-sm tabular-nums">{comparison}</p> : null}
        </ResourceDetails>
        {canClear && !recovering ? (
          <Button
            ref={clear}
            aria-describedby={describedBy}
            className="ui-control"
            variant="outline"
            disabled={locked || busy || editing}
            onClick={() => setConfirmingClear(true)}
          >
            {m.library_my_ratings_clear()}
          </Button>
        ) : null}
      </div>
      {editable && !recovering ? (
        <Button
          aria-describedby={describedBy}
          ref={edit}
          data-own-vote-edit=""
          variant="outline"
          className="ui-control w-full justify-start"
          aria-expanded={editing}
          disabled={locked || busy || editing}
          onClick={() => onEdit(entry.own)}
        >
          {m.library_my_ratings_edit()}
        </Button>
      ) : null}
      {feedback?.kind === 'conflict' ? (
        <div className="space-y-2">
          <p ref={check} tabIndex={-1} role="status">
            {m.rating_conflict_notice()}
          </p>
          {editing && (
            <p className="text-sm font-medium tabular-nums">
              {m.library_my_ratings_unsaved()} · {draft} · {audienceLabel(audience)}
            </p>
          )}
          {feedback.departed !== undefined ? (
            <>
              <p>
                {feedback.departed ? (
                  <>
                    {m.library_my_ratings_review_current({
                      value: new Intl.NumberFormat(locale).format(scale.value(feedback.departed.units)),
                    })}{' '}
                    · {audienceLabel(feedback.departed.audience)}
                  </>
                ) : (
                  m.library_my_ratings_review_missing()
                )}
              </p>
              <Button type="button" className="ui-control" variant="outline" onClick={onCancel}>
                {m.library_my_ratings_cancel()}
              </Button>
            </>
          ) : feedback.failed ? (
            <>
              <p role="alert">{m.subject_rating_control_unavailable()}</p>
              <Button type="button" className="ui-control" disabled={busy} onClick={onReview}>
                {m.library_my_ratings_review_original()}
              </Button>
            </>
          ) : (
            <p role="status">{m.library_my_ratings_reviewing()}</p>
          )}
        </div>
      ) : feedback?.kind === 'uncertain' ? (
        <RatingRecoveryView
          original={{
            question: { id: entry.question.id, scale: entry.question.scale },
            ...(feedback.body ?? { units: null }),
          }}
          locale={locale}
          pending={busy}
          reading={feedback.reading}
          onRetry={canRetry ? onRetry : undefined}
          onRead={onReview}
        />
      ) : editing && editable ? (
        <form
          className="flex min-w-0 flex-wrap items-end gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (dirty && validDraft && !locked && !busy) onSave();
          }}
        >
          <p id={helpId} className="w-full text-sm text-muted-foreground">
            {ownVoteScale(entry, locale)}
          </p>
          {dirty && !locked ? (
            <p role="status" className="w-full text-sm font-medium">
              {m.library_my_ratings_unsaved()}
            </p>
          ) : null}
          <label className="grid gap-1 text-sm font-medium">
            {m.library_my_ratings_value()}
            <Input
              ref={field}
              className="w-32 max-w-full text-lg tabular-nums"
              type="number"
              inputMode={Number.isInteger(scale.displayStep) ? 'numeric' : 'decimal'}
              min={scale.min}
              max={scale.max}
              step={scale.displayStep}
              value={draft}
              disabled={locked || busy}
              aria-invalid={!validDraft}
              aria-describedby={describedBy + ' ' + (validDraft ? helpId : helpId + ' ' + id + '-error')}
              onChange={(event) => onDraft(event.currentTarget.value)}
            />
          </label>
          <div className="grid gap-1 text-sm font-medium">
            {m.rating_visibility()}
            <RecordAudienceField
              label={m.rating_visibility()}
              value={audience}
              onChange={onAudience}
              disabled={locked || busy}
            />
          </div>
          <p className="w-full text-sm text-muted-foreground">{m.library_my_ratings_visibility_help()}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              disabled={locked || busy || !dirty || !validDraft}
              type="submit"
              aria-describedby={describedBy}
            >
              {audience === 'public' ? m.subject_rating_control_save_public() : m.library_my_ratings_save()}
            </Button>
            <Button className="ui-control" variant="outline" disabled={locked || busy} type="button" onClick={onCancel}>
              {m.library_my_ratings_cancel()}
            </Button>
          </div>
          {!validDraft ? (
            <p id={id + '-error'} role="alert" className="w-full text-sm text-destructive">
              {m.library_my_ratings_choose_value()}
            </p>
          ) : null}
        </form>
      ) : null}

      {feedback &&
      feedback.kind !== 'uncertain' &&
      feedback.kind !== 'conflict' &&
      !(editing && feedback.kind === 'saved') ? (
        <Feedback feedback={feedback} locale={locale} />
      ) : null}
      {previous && editable && !editing && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <p id={id + '-previous'} className="tabular-nums">
            <span className="text-muted-foreground">{m.library_my_ratings_before_edit()} </span>
            {ownVoteValue(entry, locale, previous.units)} · {audienceLabel(previous.audience)}
          </p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            aria-describedby={describedBy + ' ' + id + '-previous'}
            disabled={locked || busy}
            onClick={() => onEdit(previous)}
          >
            {m.library_my_ratings_use_previous()}
          </Button>
        </div>
      )}
      {feedback?.kind === 'readback-unavailable' && isAdmittedVoteAction(entry, entry.actions, 'GET') ? (
        <Button className="ui-control" variant="outline" disabled={busy} onClick={onReview}>
          {m.library_my_ratings_review_original()}
        </Button>
      ) : null}

      <AlertDialog open={confirmingClear && canClear} onOpenChange={setConfirmingClear}>
        <AlertDialogContent initialFocus={cancelClear} className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>{m.library_my_ratings_confirm_clear_title()}</AlertDialogTitle>
            <AlertDialogDescription className="w-full text-start" id={id + '-clear'}>
              <span className="block font-semibold text-foreground wrap-anywhere">
                <OwnVoteSubject entry={entry} references={references} locale={locale} expanded>
                  <bdi lang={entry.subject.label?.language}>{ownVoteSubjectLabel(entry, locale)}</bdi>
                </OwnVoteSubject>
              </span>
              <span className="mb-2 block wrap-anywhere">
                <OwnVoteQuestion entry={entry} references={references} locale={locale} expanded />
                <span className="block">
                  {ownVoteValue(entry, locale)} · {audienceLabel(entry.own.audience)}
                </span>
              </span>
              {m.library_my_ratings_confirm_clear_text()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancelClear} className="ui-control">
              {m.action_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              aria-describedby={id + '-clear'}
              className="ui-control"
              onClick={(event) => {
                event.preventDefault();
                setConfirmingClear(false);
                onClear(event.currentTarget);
              }}
            >
              {m.library_my_ratings_confirm_clear()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function Feedback({
  feedback,
  locale,
}: {
  feedback: Exclude<OwnVoteFeedback, { kind: 'uncertain' | 'conflict' }>;
  locale: string;
}) {
  const value = 'value' in feedback ? new Intl.NumberFormat(locale).format(feedback.value) : undefined;
  const message = (() => {
    switch (feedback.kind) {
      case 'saving':
        return m.library_my_ratings_saving();
      case 'clearing':
        return m.library_my_ratings_clearing();
      case 'reviewing':
        return m.library_my_ratings_reviewing();
      case 'saved':
        return m.library_my_ratings_saved();
      case 'cleared':
        return m.library_my_ratings_cleared();
      case 'rejected':
        return m.library_my_ratings_rejected();
      case 'readback-unavailable':
        return m.library_my_ratings_readback_unavailable();
      case 'review-missing':
        return m.library_my_ratings_review_missing();
      case 'review-current':
        return m.library_my_ratings_review_current({ value: value ?? '' });
    }
  })();
  const alert = feedback.kind === 'rejected' || feedback.kind === 'readback-unavailable';
  return (
    <>
      {feedback.kind === 'review-current' && feedback.refused && <p role="status">{m.rating_conflict_notice()}</p>}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </>
  );
}
