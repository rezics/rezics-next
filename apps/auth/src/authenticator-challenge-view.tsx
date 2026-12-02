import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { AuthenticatorCodeField, type AuthenticatorMethod } from './authenticator-code-field';
import { AuthButton as Button } from './button';
import { AuthActions, AuthTaskSection } from './auth-task-view';
import { ErrorAlert } from './alert';
import { m } from './paraglide/messages.js';

export function AuthenticatorChallengeView({
  pending,
  message,
  onSubmit,
  onCancel,
}: {
  pending: boolean;
  message: string;
  onSubmit: (method: AuthenticatorMethod, code: string) => void;
  onCancel: () => void;
}) {
  const [method, setMethod] = useState<AuthenticatorMethod>('totp');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const code = useRef<HTMLInputElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    code.current?.focus();
  }, [method]);
  useLayoutEffect(() => {
    if (message) alert.current?.focus();
  }, [message]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const proof = value.trim();
    if (method === 'totp' ? !/^\d{6}$/.test(proof) : !proof) {
      setError(method === 'totp' ? m.auth_factor_code_required() : m.auth_form_required());
      code.current?.focus();
      return;
    }
    setValue('');
    setError('');
    onSubmit(method, proof);
  }

  return (
    <AuthTaskSection data-auth-factor-challenge aria-busy={pending} aria-label={m.auth_factor_challenge_heading()}>
      <h2 className="text-base font-medium">{m.auth_factor_challenge_heading()}</h2>
      <p>{method === 'totp' ? m.auth_factor_challenge_description() : m.auth_factor_backup_description()}</p>
      {message ? (
        <ErrorAlert ref={alert} tabIndex={-1}>
          {message}
        </ErrorAlert>
      ) : null}
      <form className="grid min-w-0 gap-4" noValidate onSubmit={submit}>
        <AuthenticatorCodeField
          method={method}
          value={value}
          onChange={(next) => {
            setValue(next);
            setError('');
          }}
          error={error}
          disabled={pending}
          inputRef={code}
        />
        <AuthActions>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {m.auth_factor_verify()}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              setValue('');
              setError('');
              setMethod(method === 'totp' ? 'backup_code' : 'totp');
            }}
          >
            {method === 'totp' ? m.auth_factor_use_backup() : m.auth_factor_use_authenticator()}
          </Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>
            {m.auth_inventory_cancel()}
          </Button>
        </AuthActions>
      </form>
    </AuthTaskSection>
  );
}
