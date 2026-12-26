import type { Ref } from 'react';
import { AuthDepartureDialog } from './auth-departure-dialog';
import { AuthButton as Button } from './button';
import { authFocusClass } from './auth-task-view';
import type { ConsentNotice } from './consent-request-return';
import { m } from './paraglide/messages.js';

/** Generic notices never accept former account, client or permission details. */
export function ConsentRecoveryView({
  ref,
  earlier,
  notice,
  dismiss,
  explanation,
}: {
  ref: Ref<HTMLElement>;
  earlier?: boolean;
  notice: ConsentNotice;
  dismiss: (notice: ConsentNotice) => void;
  explanation: string;
}) {
  const { outcome } = notice;
  const title = earlier ? m.auth_consent_history_first() : m.auth_consent_history_latest();
  return (
    <section ref={ref} tabIndex={-1} aria-label={title} className={authFocusClass + ' grid min-w-0 gap-1 rounded-sm'}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="font-semibold">{title}</h2>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="px-0 underline underline-offset-4"
          aria-describedby={explanation}
          onClick={() => dismiss(notice)}
        >
          {earlier ? m.auth_consent_history_dismiss_first() : m.auth_consent_history_dismiss_latest()}
        </Button>
      </div>
      <p role="status" className="leading-relaxed">
        {outcome === 'unknown'
          ? m.auth_consent_history_unknown()
          : outcome === 'unattributed'
            ? m.auth_consent_history_unattributed()
            : outcome === 'acknowledged'
              ? m.auth_consent_history_acknowledged()
              : outcome === 'refused'
                ? m.auth_consent_history_refused()
                : m.auth_consent_declined()}
      </p>
    </section>
  );
}

export function ConsentDepartureView({
  open,
  stay,
  leave,
  focus,
}: {
  open: boolean;
  stay: () => void;
  leave: () => void;
  focus: () => void;
}) {
  return (
    <AuthDepartureDialog
      open={open}
      title={m.auth_consent_departure_heading()}
      description={m.auth_consent_departure_description()}
      onStay={stay}
      onLeave={leave}
      finalFocus={() => {
        focus();
        return false;
      }}
    />
  );
}
