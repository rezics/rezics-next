import type { MouseEvent } from 'react';
import { AuthButton as Button, authLinkClass } from './button';
import { AuthTask, AuthNotice, AuthTaskSection, authFocusClass } from './auth-task-view';
import { ErrorAlert } from './alert';
import { m } from './paraglide/messages.js';
import type { RecoveryReturnSummary } from './recovery-return';

export function RecoveryHistory({ summary }: { summary: RecoveryReturnSummary }) {
  return (
    <AuthNotice role="status">
      {summary.start ? (
        <p>{summary.start === 'acknowledged' ? m.auth_recovery_start_success() : m.auth_recovery_start_unknown()}</p>
      ) : null}
      {summary.complete ? (
        <p>
          {summary.complete === 'acknowledged'
            ? m.auth_recovery_return_complete_acknowledged()
            : m.auth_recovery_return_complete_unknown()}
        </p>
      ) : null}
    </AuthNotice>
  );
}

export function RecoveryReturnView({
  signInHref,
  summary,
  status,
  retry,
  retrying,
  freshPending,
  fresh,
}: {
  signInHref: string;
  summary: RecoveryReturnSummary;
  status: 'loading' | 'unavailable' | 'ready';
  retry: (event: MouseEvent<HTMLElement>) => void;
  retrying: boolean;
  freshPending: boolean;
  fresh: (event: MouseEvent<HTMLElement>) => void;
}) {
  return (
    <AuthTask>
      <AuthTaskSection aria-busy={status === 'loading'}>
        <h2 className={authFocusClass} id="recovery-return-heading" tabIndex={-1}>
          {m.auth_recovery_return_heading()}
        </h2>
        <RecoveryHistory summary={summary} />
        <p className="text-sm leading-relaxed">{m.auth_recovery_return_credentials_cleared()}</p>
        {status === 'loading' ? <p role="status">{m.auth_recovery_advice_loading()}</p> : null}
        {status === 'unavailable' ? <ErrorAlert>{m.auth_failure_unavailable()}</ErrorAlert> : null}
        {status === 'unavailable' || retrying ? (
          <Button type="button" aria-disabled={retrying} aria-busy={retrying} onClick={retry}>
            {m.auth_login_retry()}
          </Button>
        ) : null}
        {status === 'ready' ? (
          <p className="text-sm text-pretty text-muted-foreground">{m.auth_recovery_return_advice()}</p>
        ) : null}
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <a className={authLinkClass(status === 'ready' ? 'default' : 'outline', 'min-h-11')} href={signInHref}>
            {m.auth_login_heading()}
          </a>
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={status !== 'ready' && !freshPending}
            aria-disabled={freshPending}
            aria-busy={freshPending}
            onClick={fresh}
          >
            {m.auth_recovery_new_link()}
          </Button>
        </div>
      </AuthTaskSection>
    </AuthTask>
  );
}
