import { MailCheck } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import type { MouseEventHandler } from 'react';
import { m } from '../paraglide/messages.js';

export function NoticeAcknowledgement({
  state,
  message,
  compact = false,
  describedBy,
  waiting = false,
  disabled = false,
  focusableWhilePending = false,
  onActivate,
}: {
  state: 'ready' | 'pending' | 'retry';
  compact?: boolean;
  message?: string | undefined;
  describedBy?: string;
  waiting?: boolean;
  disabled?: boolean;
  focusableWhilePending?: boolean;
  onActivate?: MouseEventHandler<HTMLButtonElement> | undefined;
}) {
  const label =
    state === 'pending'
      ? m.inbox_notice_marking_seen()
      : state === 'retry'
        ? m.inbox_notice_seen_retry()
        : m.inbox_notice_mark_seen();
  return (
    <div className="min-w-0 max-w-full space-y-2">
      {message ? (
        <p role="status" className="wrap-anywhere">
          {message}
        </p>
      ) : null}
      {waiting ? (
        <p role="status" className="wrap-anywhere">
          {m.settings_retry_wait()}
        </p>
      ) : null}
      <Button
        type="button"
        variant={compact && state === 'ready' ? 'ghost' : 'outline'}
        title={compact && state === 'ready' ? label : undefined}
        aria-describedby={describedBy}
        className={`h-auto min-h-11 min-w-11 max-w-full whitespace-normal wrap-anywhere ${compact && state === 'ready' ? 'px-0' : 'px-2'}`}
        data-inbox-notice-action="true"
        disabled={disabled || waiting || state === 'pending' || !onActivate}
        focusableWhenDisabled={focusableWhilePending && state === 'pending'}
        onClick={onActivate}
      >
        {compact && state === 'ready' ? (
          <>
            <MailCheck aria-hidden="true" className="size-5" />
            <span className="sr-only">{label}</span>
          </>
        ) : (
          label
        )}
      </Button>
    </div>
  );
}
