import type { ComponentProps } from 'react';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from './paraglide/messages.js';
import { PasswordInput } from './password-input';

type CredentialInput = Omit<ComponentProps<'input'>, 'type' | 'required' | 'aria-invalid' | 'aria-describedby'> & {
  id: string;
};

type Props = {
  email: CredentialInput;
  password: Omit<CredentialInput, 'autoComplete'>;
  emailError?: string;
  passwordError?: string;
};

/** Current-password entry used by sign-in and operation-specific authentication. */
export function PasswordSignInFields({ email, password, emailError, passwordError }: Props) {
  const emailErrorId = `${email.id}-error`;
  const passwordErrorId = `${password.id}-error`;
  return (
    <>
      <Field data-invalid={emailError === undefined ? undefined : Boolean(emailError)}>
        <FieldLabel htmlFor={email.id}>{m.auth_login_email()}</FieldLabel>
        <Input
          {...email}
          type="email"
          autoComplete={email.autoComplete ?? 'username'}
          required
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? emailErrorId : undefined}
        />
        {emailError ? <FieldError id={emailErrorId}>{emailError}</FieldError> : null}
      </Field>
      <Field data-invalid={passwordError === undefined ? undefined : Boolean(passwordError)}>
        <FieldLabel htmlFor={password.id}>{m.auth_login_password()}</FieldLabel>
        <PasswordInput
          {...password}
          autoComplete="current-password"
          required
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError ? passwordErrorId : undefined}
        />
        {passwordError ? <FieldError id={passwordErrorId}>{passwordError}</FieldError> : null}
      </Field>
    </>
  );
}
