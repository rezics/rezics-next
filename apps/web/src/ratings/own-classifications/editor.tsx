import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ClassificationAnswer, ClassificationFields, ConfirmClassificationWithdrawal } from '../classification-ballot';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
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

export type ClassificationReceipt = Exclude<ClassificationCommandResult['kind'], 'uncertain'>;
export type ClassificationReceipts = {
  previous: ClassificationReceipt | undefined;
  record: (result: ClassificationReceipt, request: ClassificationIntent['body']) => void;
};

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
  receipts,
  locale,
}: {
  row: OwnClassification;
  commands: ClassificationCommands;
  isCurrent: () => boolean;
  refresh: () => Promise<unknown>;
  onProtection: (locked: boolean) => void;
  receipts: ClassificationReceipts;
  locale: string;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const [assessment, setAssessment] = useState(row.own.assessment);
  const [falsePositive, setFalsePositive] = useState(row.own.falsePositive);
  const [feedback, setFeedback] = useState<ClassificationCommandResult['kind'] | null>(receipts.previous ?? null);
  const [review, setReview] = useState<ClassificationReview | null>(null);
  const [activity, setActivity] = useState<'sending' | 'checking' | null>(null);
  const busy = activity !== null;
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
  const locked = busy || original.current !== null || feedback !== null;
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
    setActivity('sending');
    setConfirm(false);
    let result: ClassificationCommandResult;
    try {
      result = await commands.send(intent, abort.current.signal);
    } catch {
      result = { kind: 'uncertain' };
    }
    if (!current()) return;
    pending.current = false;
    setActivity(null);
    if (result.kind !== 'uncertain') receipts.record(result.kind, intent.body);
    setFeedback(result.kind);
  }

  const observing = (feedback === 'acknowledged' || feedback === 'stale') && original.current !== null;
  useVisibleRead(original.current, observing ? 0 : null, () => {
    if (current()) void refresh();
  });

  async function inspectCurrent() {
    const intent = original.current;
    if (!current() || pending.current || !intent || !intent.readback || commands.csrfToken() !== intent.csrfToken)
      return;
    setReview(null);
    pending.current = true;
    setActivity('checking');
    let result: ClassificationReview;
    try {
      result = await commands.review(intent, abort.current.signal);
    } catch {
      result = { kind: 'unavailable' };
    }
    if (!current()) return;
    pending.current = false;
    setActivity(null);
    setReview(result);
    // Reviewing current state never settles or replaces an unknown original command.
  }

  return (
    <div className="min-w-0 space-y-3">
      {commands.departure?.(dirty, busy || feedback === 'uncertain', current, () => {
        abort.current.abort();
        commands.retire?.();
      })}
      {setAllowed && !confirm && !locked ? (
        <ClassificationFields
          locale={options.locale}
          saved={row.own}
          value={{ assessment, falsePositive }}
          disabled={!isCurrent()}
          onVote={(value) => current() && setAssessment(value)}
          onFlag={(value) => current() && setFalsePositive(value)}
          onSave={() => void send('PUT')}
          onDiscard={() => {
            if (current()) {
              setAssessment(row.own.assessment);
              setFalsePositive(row.own.falsePositive);
            }
          }}
        />
      ) : null}
      {clearAllowed && !locked && !dirty && !confirm ? (
        <Button className="ui-control" ref={withdraw} variant="outline" onClick={() => current() && setConfirm(true)}>
          {m.subject_classification_assessment_withdraw({}, options)}
        </Button>
      ) : null}
      {confirm && clearAllowed && !dirty && current() ? (
        <ConfirmClassificationWithdrawal
          locale={options.locale}
          confirm={() => void send('DELETE')}
          cancel={() => {
            if (current()) {
              restoreWithdrawal.current = true;
              setConfirm(false);
            }
          }}
        />
      ) : null}
      {original.current && (
        <ClassificationAnswer kind="request" value={original.current.body} locale={options.locale} />
      )}
      {busy && (
        <p role="status">
          {activity === 'sending'
            ? m.subject_classification_assessment_sending({}, options)
            : m.subject_classification_assessment_preparing({}, options)}
        </p>
      )}
      {feedback && !busy ? (
        <p ref={resultStatus} tabIndex={-1} role="status">
          {feedback === 'uncertain'
            ? m.subject_classification_assessment_uncertain({}, options)
            : feedback === 'acknowledged'
              ? m.own_classifications_acknowledged({}, options)
              : feedback === 'stale'
                ? m.own_classifications_changed({}, options)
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
          {review.kind === 'current' ? (
            <ClassificationAnswer kind="latest" value={review.own} locale={options.locale} />
          ) : (
            <p>
              {m.own_classifications_latest({}, options)} ·{' '}
              {m.subject_classification_assessment_unavailable({}, options)}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{m.own_classifications_readback_separate({}, options)}</p>
        </div>
      ) : null}
      {feedback && feedback !== 'uncertain' && !observing ? (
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
