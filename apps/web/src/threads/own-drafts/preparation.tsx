import { useLayoutEffect, useRef } from 'react';
import { SearchProgress } from '../../search/search-window/progress';
import { m } from '../../paraglide/messages.js';
import type { OwnDraftLocale } from './model';

// Locator repair runs once a minute. An incomplete reply permits one more check.
const delays = [2000, 5000, 12000, 22000, 30000];

export function DraftPreparation({
  locale,
  receipt,
  refresh,
  suspended = false,
}: {
  locale: OwnDraftLocale;
  receipt: object;
  refresh: (signal: AbortSignal) => void;
  suspended?: boolean;
}) {
  const active = useRef<AbortController | null>(null);
  const cancel = () => {
    active.current?.abort();
    active.current = null;
  };
  useLayoutEffect(() => cancel, [receipt, suspended]);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p role="status">{m.own_drafts_preparing({}, { locale })}</p>
      <SearchProgress
        locale={locale}
        receipt={receipt}
        limit={delays.length}
        delay={(count) => delays[count] ?? 0}
        suspended={suspended}
        onStop={cancel}
        read={() => {
          cancel();
          active.current = new AbortController();
          refresh(active.current.signal);
        }}
      />
    </div>
  );
}
