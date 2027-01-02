import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useMemo, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';

export const preparationDelay = (checks: number) => 1000 * 2 ** Math.min(3, checks);

/** Keep this mounted for one requested window, including its in-flight reads. Only a fresh reply permits another. */
export function SearchProgress({
  receipt,
  progress,
  retryAt,
  describedBy,
  read,
  onStop,
  canRead,
  buttonRef,
  target,
  limit,
  delay = 150,
  suspended = false,
  mode,
  locale,
}: {
  receipt: unknown;
  progress?: ReactNode;
  retryAt?: number | undefined;
  describedBy?: string | undefined;
  read: () => void;
  onStop?: () => void;
  canRead?: () => boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  target?: HTMLElement | null;
  limit: number;
  delay?: number | ((checks: number) => number);
  suspended?: boolean;
  mode?: string;
  locale?: string | undefined;
}) {
  const [checks, setChecks] = useState<{ mode: string | undefined; count: number; sent?: unknown; stopped: boolean }>({
    mode,
    count: 0,
    stopped: false,
  });
  const pending = 'sent' in checks && checks.sent === receipt;
  const watching = !checks.stopped && checks.mode === mode && (checks.count < limit || pending);
  const remaining = useMemo(() => (retryAt ? Math.max(0, retryAt - Date.now()) : 0), [retryAt, receipt]);
  const wait = Math.max(remaining, typeof delay === 'number' ? delay : delay(checks.count));
  useVisibleRead(receipt, watching && !pending && !suspended ? wait : null, () => {
    if (canRead && !canRead()) return;
    setChecks({ ...checks, count: checks.count + 1, sent: receipt });
    read();
  });
  const options: { locale: (typeof locales)[number] } | undefined =
    locale === undefined ? undefined : { locale: locales.find((tag) => tag === locale) ?? 'en' };
  const controls = (
    <>
      {watching && progress}
      <Button
        ref={buttonRef}
        type="button"
        variant="outline"
        aria-describedby={describedBy}
        className="ui-control h-auto whitespace-normal"
        onClick={() => {
          // A cancelled request needs the same receipt again. Without cancellation, wait for its reply.
          setChecks({ mode, count: 0, stopped: watching, ...(pending && !onStop ? { sent: receipt } : {}) });
          if (watching) onStop?.();
        }}
      >
        {watching ? m.search_collection_check_stop({}, options) : m.search_collection_check_start({}, options)}
      </Button>
    </>
  );
  return target ? createPortal(controls, target) : controls;
}
