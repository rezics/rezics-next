import { useId, useLayoutEffect, useRef } from 'react';
import type { ConsentNotice, ConsentNotices } from './consent-request-return';
import { ConsentRecoveryView } from './consent-recovery-view';
import { m } from './paraglide/messages.js';

export function ConsentRequestReturnView({
  notices,
  dismiss,
  focusCurrent,
  historyFirst,
}: {
  notices: ConsentNotices;
  dismiss: (notice: ConsentNotice) => void;
  focusCurrent: () => void;
  historyFirst: boolean;
}) {
  const first = useRef<HTMLElement>(null);
  const latest = useRef<HTMLElement>(null);
  const previous = useRef(notices);
  const explanation = useId();
  useLayoutEffect(() => {
    if (previous.current === notices) return;
    const dismissed = (previous.current.first && !notices.first) || (previous.current.latest && !notices.latest);
    previous.current = notices;
    const remaining = latest.current ?? first.current;
    if (remaining && (dismissed || historyFirst)) remaining.focus();
    else focusCurrent();
  }, [notices, focusCurrent, historyFirst]);

  if (!notices.first && !notices.latest) return null;
  return (
    <div className="mt-5 grid min-w-0 gap-3 border-t pt-3 text-start text-sm wrap-anywhere">
      {notices.first ? (
        <ConsentRecoveryView ref={first} earlier notice={notices.first} dismiss={dismiss} explanation={explanation} />
      ) : null}
      {notices.latest ? (
        <ConsentRecoveryView ref={latest} notice={notices.latest} dismiss={dismiss} explanation={explanation} />
      ) : null}
      <p id={explanation} className="text-muted-foreground">
        {m.auth_consent_history_dismiss_explanation()}
      </p>
    </div>
  );
}
