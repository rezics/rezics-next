import { useLayoutEffect, useRef } from 'react';
import { AuthButton as Button } from './button';
import { AuthActions, AuthNotice, AuthTaskSection } from './auth-task-view';
import { m } from './paraglide/messages.js';
import type { LoginPhase, LoginReturnHistory } from './login-return';

/** Historical presentation deliberately has no command, destination or account props. */
export function LoginReturnView({ records, onDismiss }: { records: LoginReturnHistory; onDismiss: () => void }) {
  const status = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (records.length) status.current?.focus();
  }, [records]);
  if (!records.length) return null;
  const hasSaved = records.some((record) => record.method === 'saved');
  const title = hasSaved ? m.auth_security_target_return_heading() : m.auth_login_return_heading();
  const methods = {
    saved: m.auth_login_browser_accounts,
    social: m.auth_social_heading,
    autofill: m.auth_login_autofill,
    passkey: m.auth_login_passkey,
    authenticator: m.auth_factor_heading,
    password: m.auth_login_password,
  };
  const phases: Record<LoginPhase, () => string> = {
    options: m.auth_login_return_unsent,
    prompt: m.auth_login_return_prompt,
    dispatched: m.auth_login_uncertain,
    unknown: m.auth_login_uncertain,
    acknowledged: m.auth_login_return_acknowledged,
    refused: m.auth_login_return_refused,
    cancelled: m.auth_login_prompt_cancelled,
    'second-factor': m.auth_factor_challenge_interrupted,
  };
  return (
    <AuthTaskSection aria-label={title}>
      <AuthNotice ref={status} tabIndex={-1} role="status">
        <h2>{title}</h2>
        {records.map((record, index) => (
          <div key={index} className="grid gap-1 border-s-2 border-border ps-3">
            <p className="font-medium">{methods[record.method]()}</p>
            <p>
              {record.method === 'saved'
                ? m.auth_login_saved_unknown()
                : record.method === 'social' && record.phase === 'options'
                  ? m.auth_social_failure()
                  : phases[record.phase]()}
            </p>
          </div>
        ))}
        {records.some((record) => record.method !== 'saved') && <p>{m.auth_login_return_separate()}</p>}
      </AuthNotice>
      <AuthActions>
        <Button type="button" variant="outline" onClick={onDismiss}>
          {hasSaved ? m.auth_security_target_return_dismiss() : m.auth_login_return_dismiss()}
        </Button>
      </AuthActions>
      <p className="text-sm text-muted-foreground">
        {hasSaved ? m.auth_security_target_return_dismiss_help() : m.auth_login_return_dismiss_help()}
      </p>
    </AuthTaskSection>
  );
}
