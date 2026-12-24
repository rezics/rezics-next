import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Clock3 } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { WriteFailure } from '../actions';
import { fullDateTime, timeText } from '../byline';
import {
  deadlineFromRetryAfter,
  remainingSeconds,
  SLOW_MODE_INTERVALS,
  waitUntilFromPolicy,
  type SlowModeChange,
  type SlowModeInterval,
  type SlowModePolicy,
  type SlowModeVisitOwner,
} from './contract';
import { rememberSlowModeRead, useSlowModePort, useSlowModeRead, type SlowModeVisit } from './caller';

const actionClass = 'ui-control shrink leading-snug';

function intervalLabel(seconds: SlowModeInterval): string {
  if (!seconds) return m.slow_mode_interval_off();
  // Preserve nonpreset precision. A 45-second or 90-second setting must not round to a minute.
  if (seconds % 60 !== 0) return m.slow_mode_interval_seconds({ seconds });
  const hours = seconds % 3600 === 0;
  return new Intl.NumberFormat(getLocale(), {
    style: 'unit',
    unit: hours ? 'hour' : 'minute',
    unitDisplay: 'long',
  }).format(seconds / (hours ? 3600 : 60));
}

type EligibilityProps = {
  boardId: string;
  refusal: WriteFailure | null;
  scopeKey?: string;
  credentialMode?: string;
  source?: SlowModeVisitOwner;
  selection?: SlowModeVisitOwner;
  advice?: import('../thread-page').ThreadPageObservation['slowMode'] | undefined;
};

export function SlowModeEligibility(props: EligibilityProps) {
  if ((props.source && !props.source.current()) || (props.selection && !props.selection.current())) return null;
  if (!props.advice) return <PointEligibility {...props} />;
  return (
    <EligibilityCopy refusal={props.refusal} policy={props.advice.state === 'current' ? props.advice : undefined} />
  );
}

function PointEligibility({ boardId, refusal, scopeKey, credentialMode, source, selection }: EligibilityProps) {
  const { visit, read, preparing, reload } = useSlowModeRead(boardId, scopeKey, credentialMode, source, selection);
  if (!visit) return null;
  return (
    <EligibilityCopy
      key={visit.id}
      refusal={refusal}
      policy={read?.kind === 'available' ? read.policy : undefined}
      {...(preparing ? {} : { reload })}
    />
  );
}

function EligibilityCopy({
  refusal,
  policy,
  reload,
}: {
  refusal: WriteFailure | null;
  policy: SlowModePolicy | undefined;
  reload?: () => void;
}) {
  // A refusal supplies one deadline for both labels, even if the page still carries older advice.
  const received = useRef({ refusal, at: Date.now() });
  if (received.current.refusal !== refusal) received.current = { refusal, at: Date.now() };
  const refused = refusal?.reason === 'rate-limited';
  const waitUntil = refused
    ? refusal.retryAfter === undefined
      ? null
      : deadlineFromRetryAfter(refusal.retryAfter, received.current.at)
    : policy
      ? waitUntilFromPolicy(policy, received.current.at)
      : null;
  const pending = !refused && policy?.admissionState === 'pending';
  const showInterval = policy && !policy.exempt && policy.intervalSeconds > 0;
  if (!pending && !showInterval && waitUntil === null) return null;
  return (
    <div
      className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]"
      data-slot="board-slow-mode"
      role="status"
    >
      {showInterval ? (
        <p className="flex min-w-0 items-center gap-1.5">
          <Clock3 aria-hidden="true" className="size-4 shrink-0" />
          {m.slow_mode_interval_label({ label: intervalLabel(policy.intervalSeconds) })}
        </p>
      ) : null}
      {pending ? <p>{m.slow_mode_preparing()}</p> : null}
      {waitUntil !== null ? <Cooldown key={waitUntil} waitUntil={waitUntil} pending={pending} /> : null}
      {reload && pending ? (
        <Button type="button" variant="outline" className={actionClass} onClick={reload}>
          {m.slow_mode_retry()}
        </Button>
      ) : null}
    </div>
  );
}

function Cooldown({ waitUntil, pending }: { waitUntil: number; pending: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (Date.now() >= waitUntil) {
      setNow(Date.now());
      return;
    }
    const timer = window.setInterval(() => {
      const next = Date.now();
      setNow(next);
      if (next >= waitUntil) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waitUntil]);
  if (now >= waitUntil) return pending ? null : <p>{m.slow_mode_wait_elapsed()}</p>;
  const seconds = remainingSeconds(waitUntil, now);
  const iso = new Date(waitUntil).toISOString();
  const time = new Intl.DateTimeFormat(getLocale(), {
    ...(new Date(waitUntil).toDateString() === new Date(now).toDateString() ? {} : { dateStyle: 'short' }),
    timeStyle: 'medium',
  }).format(waitUntil);
  return (
    <>
      <p role="timer" aria-live="off" className="font-medium tabular-nums text-foreground">
        {seconds < 60 ? m.slow_mode_remaining({ seconds }) : timeText(iso, new Date(now).toISOString(), getLocale())}
      </p>
      {pending ? null : (
        <time dateTime={iso} title={fullDateTime(iso, getLocale())}>
          {m.slow_mode_next_at({ time })}
        </time>
      )}
      <p className="basis-full">{m.slow_mode_guidance()}</p>
    </>
  );
}

export function SlowModeSetting({
  boardId,
  scopeKey,
  credentialMode,
  source,
  onApplied,
}: {
  boardId: string;
  scopeKey?: string;
  credentialMode?: string;
  source?: SlowModeVisitOwner;
  onApplied?: () => void;
}) {
  const { visit, read, preparing, reload } = useSlowModeRead(boardId, scopeKey, credentialMode, source);
  if (!visit) return null;
  if (read?.kind === 'denied') return null;
  if (read?.kind === 'available' && !read.policy.canChange) return null;
  return (
    <SlowModeSettingForm
      key={visit.id}
      visit={visit}
      read={read}
      preparing={preparing}
      reload={reload}
      {...(onApplied ? { onApplied } : {})}
    />
  );
}

function SlowModeSettingForm({
  visit,
  read,
  preparing,
  reload,
  onApplied,
}: {
  visit: SlowModeVisit;
  read: import('./contract').SlowModeRead | undefined;
  preparing: boolean;
  reload: () => void;
  onApplied?: () => void;
}) {
  const ids = useId();
  const client = useQueryClient();
  const port = useSlowModePort();
  const [draft, setDraft] = useState<SlowModeInterval | null>(null);
  const [outcome, setOutcome] = useState<SlowModeChange | null>(null);
  const [pending, setPending] = useState(false);
  const needsReview = outcome?.kind === 'conflict';
  const sending = useRef(false);
  const commandKey = useRef(crypto.randomUUID());
  const exact = useRef<{
    interval: SlowModeInterval;
    key: string;
    sender: typeof port.change;
    subject: string;
    csrfToken: string;
    credentialMode: string;
    scopeKey: string;
  } | null>(null);
  const policy = read?.kind === 'available' ? read.policy : undefined;
  const selected = draft ?? policy?.intervalSeconds ?? 0;
  const busy = pending || preparing || needsReview || outcome?.kind === 'unknown';
  // Keep a nonpreset current policy selectable without offering unvalidated free text.
  const intervals = [...new Set<number>([...SLOW_MODE_INTERVALS, ...(policy ? [policy.intervalSeconds] : [])])];

  async function save(retry = false) {
    if (
      !visit.current() ||
      pending ||
      sending.current ||
      preparing ||
      !policy?.canChange ||
      needsReview ||
      outcome?.kind === 'denied' ||
      retry !== (outcome?.kind === 'unknown')
    )
      return;
    const command = retry
      ? exact.current
      : {
          interval: selected,
          key: commandKey.current,
          sender: port.change.bind(port),
          subject: visit.subject,
          csrfToken: visit.csrfToken,
          credentialMode: visit.credentialMode,
          scopeKey: visit.scopeKey,
        };
    if (!command) return;
    if (!retry) exact.current = command;
    sending.current = true;
    setPending(true);
    setOutcome(null);
    const owner = visit.controller.signal;
    try {
      const result = await command.sender({
        boardId: visit.boardId,
        intervalSeconds: command.interval,
        idempotencyKey: command.key,
        subject: command.subject,
        csrfToken: command.csrfToken,
        credentialMode: command.credentialMode,
        scopeKey: command.scopeKey,
        signal: owner,
      });
      if (!visit.current(owner)) return;
      setOutcome(result);
      if (result.kind === 'applied') {
        commandKey.current = crypto.randomUUID();
        exact.current = null;
        setDraft(null);
        rememberSlowModeRead(client, visit, { kind: 'available', policy: result.policy });
        onApplied?.();
      } else if (result.kind !== 'unknown') {
        commandKey.current = crypto.randomUUID();
        exact.current = null;
      }
    } catch {
      if (!visit.current(owner)) return;
      setOutcome({ kind: 'unknown' });
    } finally {
      sending.current = false;
      if (visit.current(owner)) setPending(false);
    }
  }

  if (outcome?.kind === 'denied') return <p role="alert">{m.slow_mode_denied()}</p>;

  return (
    <section
      className="min-w-0 space-y-3 border-t border-border pt-5 [overflow-wrap:anywhere]"
      data-slot="board-slow-mode-setting"
    >
      {preparing ? (
        <p role="status">{m.slow_mode_preparing()}</p>
      ) : read?.kind === 'unavailable' || !read ? (
        <div className="space-y-2" role="status">
          <p>{m.slow_mode_unavailable()}</p>
          <Button type="button" variant="outline" className={actionClass} onClick={reload}>
            {m.slow_mode_retry()}
          </Button>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <FieldSet className="gap-2" disabled={busy}>
            <FieldLegend id={`${ids}-legend`} variant="label">
              {m.slow_mode_setting_legend()}
            </FieldLegend>
            <p className="text-sm text-muted-foreground">{m.slow_mode_setting_help()}</p>
            <RadioGroup
              disabled={busy}
              value={String(selected)}
              onValueChange={(value) => {
                const next = Number(value);
                if (busy || !intervals.includes(next)) return;
                setOutcome(null);
                setDraft(next);
              }}
              aria-labelledby={`${ids}-legend`}
            >
              {intervals.map((interval) => (
                <Field key={interval} orientation="horizontal" className="items-center">
                  <RadioGroupItem id={`${ids}-${interval}`} value={String(interval)} />
                  <FieldLabel htmlFor={`${ids}-${interval}`} className="items-center">
                    {intervalLabel(interval)}
                  </FieldLabel>
                </Field>
              ))}
            </RadioGroup>
          </FieldSet>
          {outcome?.kind === 'unavailable' ? <p role="alert">{m.slow_mode_unavailable()}</p> : null}
          {outcome?.kind === 'conflict' ? <p role="alert">{m.slow_mode_conflict()}</p> : null}
          {outcome?.kind === 'unknown' ? <p role="alert">{m.slow_mode_unknown()}</p> : null}
          {outcome?.kind === 'applied' ? <p role="status">{m.slow_mode_saved()}</p> : null}
          {outcome?.kind === 'conflict' ? (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              onClick={() => {
                setDraft(null);
                setOutcome(null);
                reload();
              }}
            >
              {m.slow_mode_review()}
            </Button>
          ) : outcome?.kind === 'unknown' ? (
            <Button type="button" className={actionClass} disabled={pending} onClick={() => void save(true)}>
              {m.slow_mode_resend()}
            </Button>
          ) : (
            <Button type="submit" className={actionClass} disabled={busy}>
              {m.slow_mode_apply()}
            </Button>
          )}
        </form>
      )}
    </section>
  );
}
