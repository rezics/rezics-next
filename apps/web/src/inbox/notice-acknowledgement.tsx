import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';

export function NoticeAcknowledgement({
  state,
  message,
  waiting = false,
  disabled = false,
  onActivate,
}: {
  state: 'ready' | 'pending' | 'retry';
  message?: string | undefined;
  waiting?: boolean;
  disabled?: boolean;
  onActivate?: (() => void) | undefined;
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
        variant="outline"
        className="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
        data-inbox-notice-action="true"
        disabled={disabled || waiting || state === 'pending' || !onActivate}
        onClick={onActivate}
      >
        {label}
      </Button>
    </div>
  );
}
