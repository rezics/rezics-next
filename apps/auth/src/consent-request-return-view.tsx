import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { ConsentNotice, ConsentNotices } from './consent-request-return';
import { ConsentRecoveryView } from './consent-recovery-view';
import { m } from './paraglide/messages.js';

export function ConsentRequestReturnView({
  notices,
  dismiss,
  current,
}: {
  notices: ConsentNotices;
  dismiss: (notice: ConsentNotice) => void;
  current: RefObject<HTMLDivElement | null>;
}) {
  const first = useRef<HTMLElement>(null);
  const latest = useRef<HTMLElement>(null);
  const previous = useRef(notices);
  useLayoutEffect(() => {
    // A fresh document has no historical assertion and keeps ordinary review focus.
    const dismissedFirst = previous.current.first && !notices.first;
    if (previous.current !== notices || notices.first) {
      const leadWithHistory = dismissedFirst || notices.first || notices.latest?.outcome === 'refused';
      (leadWithHistory ? (latest.current ?? first.current ?? current.current) : current.current)?.focus();
    }
    previous.current = notices;
  }, [notices, current]);
  return (
    <>
      {notices.first ? (
        <section ref={first} tabIndex={-1} aria-label={m.auth_consent_history_first()} className="auth-login-form">
          <h2 className="font-semibold">{m.auth_consent_history_first()}</h2>
          <ConsentRecoveryView outcome={notices.first.outcome} dismiss={() => dismiss(notices.first!)} />
        </section>
      ) : null}
      {notices.latest ? (
        <section ref={latest} tabIndex={-1} aria-label={m.auth_consent_history_latest()} className="auth-login-form">
          <h2 className="font-semibold">{m.auth_consent_history_latest()}</h2>
          <ConsentRecoveryView outcome={notices.latest.outcome} dismiss={() => dismiss(notices.latest!)} />
        </section>
      ) : null}
    </>
  );
}
