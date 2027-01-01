import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';

/** Keep this mounted for one requested window, including its in-flight reads. Only a fresh reply permits another. */
export function SearchProgress({
  receipt,
  progress,
  read,
  onStop,
  limit,
  delay = 150,
  suspended = false,
  mode,
  locale,
}: {
  receipt: unknown;
  progress?: ReactNode;
  read: () => void;
  onStop?: () => void;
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
  const wait = typeof delay === 'number' ? delay : delay(checks.count);
  useVisibleRead(receipt, watching && !pending && !suspended ? wait : null, () => {
    setChecks({ ...checks, count: checks.count + 1, sent: receipt });
    read();
  });
  const options: { locale: (typeof locales)[number] } | undefined =
    locale === undefined ? undefined : { locale: locales.find((tag) => tag === locale) ?? 'en' };
  return (
    <>
      {watching && progress}
      <Button
        type="button"
        variant="outline"
        className="ui-control h-auto whitespace-normal"
        onClick={() => {
          setChecks({ ...checks, mode, count: 0, stopped: watching });
          if (watching) onStop?.();
        }}
      >
        {watching ? m.search_collection_check_stop({}, options) : m.search_collection_check_start({}, options)}
      </Button>
    </>
  );
}
