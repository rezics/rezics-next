import * as SharedSelect from '@rezics/ui/shadcn/select';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { OwnVotesDepartureControl } from '../own-votes/departure';
import { captureClassificationIntent, classificationActionAllowed, type ClassificationIntent } from './intent';
import type {
  ClassificationCommandResult,
  ClassificationReview,
  OwnClassification,
  OwnClassificationsRead,
} from './types';

export type ClassificationCommands = {
  read: Extract<OwnClassificationsRead, { state: 'ready' }>;
  retire?: () => void;
  confirmMovement?: { current: OwnVotesDepartureControl['confirm'] | null };
  csrfToken: () => string | null;
  send: (intent: ClassificationIntent, signal: AbortSignal) => Promise<ClassificationCommandResult>;
  review: (intent: ClassificationIntent, signal: AbortSignal) => Promise<ClassificationReview>;
  departure?: (dirty: boolean, locked: boolean, current: () => boolean, retire: () => void) => ReactNode;
};

/** One selected exact slot owns its draft, immutable request and independent current readback. */
export function ClassificationEditor({
  row,
  commands,
  isCurrent,
  refresh,
  onProtection,
  locale,
}: {
  row: OwnClassification;
  commands: ClassificationCommands;
  isCurrent: () => boolean;
  refresh: () => Promise<unknown>;
  onProtection: (locked: boolean) => void;
  locale: string;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const fieldId = useId();
  const [assessment, setAssessment] = useState(row.own.assessment);
  const [falsePositive, setFalsePositive] = useState(row.own.falsePositive);
  const [feedback, setFeedback] = useState<ClassificationCommandResult['kind'] | null>(null);
  const [review, setReview] = useState<ClassificationReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const resultStatus = useRef<HTMLParagraphElement>(null);
  const withdraw = useRef<HTMLButtonElement>(null);
  const restoreWithdrawal = useRef(false);
  useEffect(() => {
    if (restoreWithdrawal.current && !confirm) {
      restoreWithdrawal.current = false;
      withdraw.current?.focus();
    }
  }, [confirm]);
  useEffect(() => {
    const status = resultStatus.current;
    if (status && status.ownerDocument.activeElement === status.ownerDocument.body) status.focus();
  }, [feedback]);
  const original = useRef<ClassificationIntent | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  const abort = useRef(new AbortController());
  const current = () => {
    if (!mounted.current || abort.current.signal.aborted || !isCurrent()) {
      abort.current.abort();
      return false;
    }
    return true;
  };
  const dirty = feedback === null && (assessment !== row.own.assessment || falsePositive !== row.own.falsePositive);
  const locked = busy || original.current !== null;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current.abort();
      original.current = null;
      onProtection(false);
    };
  }, []);
  useEffect(() => {
    onProtection(dirty || busy || feedback === 'uncertain');
  }, [dirty, busy, feedback]);
  const setAllowed = classificationActionAllowed(row, 'PUT');
  const clearAllowed = classificationActionAllowed(row, 'DELETE');

  async function send(method: 'PUT' | 'DELETE', retry = false) {
    if (!current() || pending.current || (!retry && original.current)) return;
    const csrf = commands.csrfToken();
    if (!csrf) return;
    let intent = original.current;
    if (!retry) {
      try {
        intent = captureClassificationIntent(
          commands.read,
          row,
          method,
          csrf,
          method === 'PUT' ? { assessment, falsePositive } : null,
        );
      } catch {
        return;
      }
      original.current = intent;
    }
    if (!intent || intent.csrfToken !== csrf) return;
    setReview(null);
    pending.current = true;
    setBusy(true);
    setConfirm(false);
    let result: ClassificationCommandResult;
    try {
      result = await commands.send(intent, abort.current.signal);
    } catch {
      result = { kind: 'uncertain' };
    }
    if (!current()) return;
    pending.current = false;
    setBusy(false);
    setFeedback(result.kind);
  }

  async function inspectCurrent() {
    const intent = original.current;
    if (!current() || pending.current || !intent || !intent.readback || commands.csrfToken() !== intent.csrfToken)
      return;
    setReview(null);
    pending.current = true;
    setBusy(true);
    let result: ClassificationReview;
    try {
      result = await commands.review(intent, abort.current.signal);
    } catch {
      result = { kind: 'unavailable' };
    }
    if (!current()) return;
    pending.current = false;
    setBusy(false);
    setReview(result);
    // Reviewing current state never settles or replaces an unknown original command.
  }

  return (
    <div className="min-w-0 space-y-3">
      {commands.departure?.(dirty, busy || feedback === 'uncertain', current, () => {
        abort.current.abort();
        commands.retire?.();
      })}
      {setAllowed && !confirm && !feedback ? (
        <fieldset disabled={locked || !isCurrent()} className="min-w-0 max-w-xl space-y-3">
          <legend id={fieldId} className="pb-2 font-medium">
            {m.subject_classification_assessment_select({}, options)}
          </legend>
          <div className="min-w-0">
            <SharedSelect.Select
              value={assessment}
              items={[
                { value: 'support', label: m.subject_classification_assessment_support({}, options) },
                { value: 'oppose', label: m.subject_classification_assessment_oppose({}, options) },
              ]}
              onValueChange={(value) =>
                value !== null && current() && setAssessment(value === 'oppose' ? 'oppose' : 'support')
              }
            >
              <SharedSelect.SelectTrigger
                aria-labelledby={fieldId}
                disabled={locked || !isCurrent()}
                className="min-h-11 w-full max-w-full sm:min-h-9"
              >
                <SharedSelect.SelectValue />
              </SharedSelect.SelectTrigger>
              <SharedSelect.SelectContent>
                <SharedSelect.SelectGroup>
                  <SharedSelect.SelectItem value="support">
                    {m.subject_classification_assessment_support({}, options)}
                  </SharedSelect.SelectItem>
                  <SharedSelect.SelectItem value="oppose">
                    {m.subject_classification_assessment_oppose({}, options)}
                  </SharedSelect.SelectItem>
                </SharedSelect.SelectGroup>
              </SharedSelect.SelectContent>
            </SharedSelect.Select>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <Checkbox
              checked={falsePositive}
              onCheckedChange={(checked) => current() && setFalsePositive(checked === true)}
            />
            {m.subject_classification_assessment_lie({}, options)}
          </label>
          {dirty ? (
            <p role="status" className="text-sm font-medium">
              {m.library_my_ratings_unsaved({}, options)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button className="ui-control" disabled={!dirty} onClick={() => void send('PUT')}>
              {m.subject_classification_assessment_change({}, options)}
            </Button>
            {dirty ? (
              <Button
                className="ui-control"
                variant="outline"
                onClick={() => {
                  if (current()) {
                    setAssessment(row.own.assessment);
                    setFalsePositive(row.own.falsePositive);
                  }
                }}
              >
                {m.library_my_ratings_cancel({}, options)}
              </Button>
            ) : null}
          </div>
        </fieldset>
      ) : null}
      {clearAllowed && !locked && !dirty && !confirm ? (
        <Button className="ui-control" ref={withdraw} variant="outline" onClick={() => current() && setConfirm(true)}>
          {m.subject_classification_assessment_withdraw({}, options)}
        </Button>
      ) : null}
      {confirm && clearAllowed && !dirty && current() ? (
        <div
          role="group"
          aria-label={m.subject_classification_assessment_withdraw({}, options)}
          className="flex flex-wrap items-center gap-2"
        >
          <p className="w-full">{m.own_classifications_confirm_withdraw({}, options)}</p>
          <Button className="ui-control" variant="destructive" onClick={() => void send('DELETE')}>
            {m.library_my_ratings_confirm_clear({}, options)}
          </Button>
          <Button
            autoFocus
            className="ui-control"
            variant="outline"
            onClick={() => {
              if (current()) {
                restoreWithdrawal.current = true;
                setConfirm(false);
              }
            }}
          >
            {m.action_cancel({}, options)}
          </Button>
        </div>
      ) : null}
      {feedback ? (
        <p ref={resultStatus} tabIndex={-1} role="status">
          {feedback === 'uncertain'
            ? m.subject_classification_assessment_uncertain({}, options)
            : feedback === 'acknowledged'
              ? m.own_classifications_acknowledged({}, options)
              : feedback === 'stale'
                ? m.subject_classification_assessment_conflict({}, options)
                : feedback === 'unavailable'
                  ? m.subject_classification_assessment_unavailable({}, options)
                  : m.subject_classification_assessment_denied({}, options)}
        </p>
      ) : null}
      {feedback === 'uncertain' ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button className="ui-control" disabled={busy} onClick={() => void send(original.current!.method, true)}>
            {m.subject_classification_assessment_retry({}, options)}
          </Button>
          {original.current?.readback ? (
            <Button className="ui-control" disabled={busy} onClick={() => void inspectCurrent()}>
              {m.own_classifications_readback({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {review ? (
        <div role="status" className="space-y-1 border-s-2 border-primary ps-3">
          <h3 className="font-medium">{m.own_classifications_latest({}, options)}</h3>
          <p className="text-sm text-muted-foreground">{m.own_classifications_readback_separate({}, options)}</p>
          <p>
            {review.kind === 'unavailable'
              ? m.subject_classification_assessment_unavailable({}, options)
              : !review.own.hasBallot
                ? m.subject_classification_assessment_absent({}, options)
                : review.own.assessment === 'support'
                  ? m.subject_classification_assessment_own_support({}, options)
                  : m.subject_classification_assessment_own_oppose({}, options)}
          </p>
          {review.kind === 'current' && review.own.hasBallot && review.own.falsePositive ? (
            <p>{m.subject_classification_assessment_own_lie({}, options)}</p>
          ) : null}
        </div>
      ) : null}
      {feedback && feedback !== 'uncertain' ? (
        <Button className="ui-control" onClick={() => current() && void refresh()}>
          {m.own_classifications_refresh({}, options)}
        </Button>
      ) : null}
      {!setAllowed && !clearAllowed && row.actions.state === 'editable' ? (
        <p>{m.own_classifications_read_only({}, options)}</p>
      ) : null}
    </div>
  );
}
