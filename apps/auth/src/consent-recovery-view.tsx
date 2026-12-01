import { AuthDepartureDialog } from './auth-departure-dialog';
import { AuthButton as Button } from './button';
import { AuthActions, AuthNotice, AuthTaskSection } from './auth-task-view';
import type { ConsentOutcome } from './consent-request-return';
import { m } from './paraglide/messages.js';

/** Generic notices never accept former account, client or permission details. */
export function ConsentRecoveryView({ outcome, dismiss }: { outcome: ConsentOutcome; dismiss: () => void }) {
  return (
    <AuthTaskSection>
      <AuthNotice role="status">
        {outcome === 'unknown'
          ? m.auth_consent_history_unknown()
          : outcome === 'unattributed'
            ? m.auth_consent_history_unattributed()
            : outcome === 'acknowledged'
              ? m.auth_consent_history_acknowledged()
              : outcome === 'refused'
                ? m.auth_consent_history_refused()
                : m.auth_consent_declined()}
      </AuthNotice>
      <p className="text-sm leading-relaxed text-muted-foreground">{m.auth_consent_history_dismiss_explanation()}</p>
      <AuthActions>
        <Button type="button" variant="outline" onClick={dismiss}>
          {m.auth_consent_history_dismiss()}
        </Button>
      </AuthActions>
    </AuthTaskSection>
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
