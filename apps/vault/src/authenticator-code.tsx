import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Content } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { codes, items, text } from './messages';
import { observeLifecycle, useClient } from './ui';

// All visible accounts share one wall clock tick. Timers may pause in the
// background, so sample the clock again on resume instead of decrementing.
const listeners = new Set<() => void>();
let stop: (() => void) | undefined;
const seconds = () => Math.floor(Date.now() / 1000);
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    const events = new AbortController();
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      for (const notify of listeners) notify();
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    }
    function pause() {
      window.clearTimeout(timer);
    }
    tick();
    observeLifecycle(events.signal, pause, tick);
    stop = () => {
      pause();
      events.abort();
    };
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) stop?.();
  };
}

function Countdown({ remaining, period }: { remaining: number; period: number }) {
  const urgent = remaining <= 5;
  return (
    <span role="timer" aria-label={codes.expires(remaining)} className={cn('vault-countdown', urgent && 'text-brand')}>
      <svg
        className="absolute inset-0 size-full -rotate-90"
        viewBox="0 0 40 40"
        fill="none"
        strokeWidth="3"
        aria-hidden="true"
      >
        <circle cx="20" cy="20" r="17" stroke="currentColor" opacity="0.13" />
        <circle
          cx="20"
          cy="20"
          r="17"
          stroke="currentColor"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset={100 - (remaining * 100) / period}
        />
      </svg>
      <span aria-hidden="true" className="px-1 text-xs font-bold tabular-nums text-foreground">
        {remaining < 1000 ? remaining : Math.ceil(remaining / 60) < 100 ? Math.ceil(remaining / 60) + 'm' : '…'}
      </span>
    </span>
  );
}

export function AuthenticatorCode({ value, account }: { value: Content; account?: string }) {
  const client = useClient();
  const id = useId();
  const now = useSyncExternalStore(subscribe, seconds);
  const period = value.otp?.period || 30;
  const step = Math.floor(now / period);
  const [result, setResult] = useState<{ step: number; source: Content; code?: string }>();
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    let active = true;
    setFeedback('');
    void client.otp(value).then(
      (code) => {
        if (active && Math.floor(seconds() / period) === step) setResult({ step, source: value, code });
      },
      () => {
        if (active) setResult({ step, source: value });
      },
    );
    return () => {
      active = false;
    };
  }, [client, value, period, step, attempt]);
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 2000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const current = result?.step === step && result.source === value ? result : undefined;
  const code = current?.code;
  const label = text.copy(items.code) + (account ? ' · ' + account : '');
  const remaining = period - (now % period);
  async function copy() {
    // A delayed background tick must never put the expired code on the clipboard.
    if (!code || Math.floor(seconds() / period) !== step || client.snapshot().locked) return;
    try {
      await navigator.clipboard.writeText(code);
      if (Math.floor(seconds() / period) === step) setFeedback(text.copied);
    } catch {
      setFeedback(text.copyError);
    }
  }
  if (current && !code) {
    return (
      <div className="flex min-h-14 items-center justify-between gap-2">
        <span className="text-destructive">{codes.failed}</span>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setResult(undefined);
            setAttempt((n) => n + 1);
          }}
        >
          {text.retry}
        </Button>
      </div>
    );
  }
  return (
    <div className="vault-code relative flex min-w-0 items-center gap-2">
      <Countdown remaining={remaining} period={period} />
      <Button
        type="button"
        variant="ghost"
        className="h-14 min-w-0 flex-1 justify-between gap-1 rounded-xl px-2"
        disabled={!code}
        aria-label={label}
        aria-describedby={id}
        title={label}
        onClick={() => void copy()}
      >
        <strong id={id} dir="ltr" className="vault-digits font-mono font-semibold tabular-nums">
          {code ? (
            <>
              {code.slice(0, code.length / 2)}
              <span className="ml-[0.4em]">{code.slice(code.length / 2)}</span>
            </>
          ) : (
            '—'
          )}
        </strong>
        {feedback === text.copied ? <Check className="size-5" /> : <Copy className="size-5 text-muted-foreground" />}
      </Button>
      <span
        role="status"
        className={
          feedback === text.copyError ? 'absolute inset-x-0 bottom-0 text-right text-xs text-destructive' : 'sr-only'
        }
      >
        {feedback}
      </span>
    </div>
  );
}
