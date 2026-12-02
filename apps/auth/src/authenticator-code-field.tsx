import { useId, type Ref } from 'react';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@rezics/ui/shadcn/input-otp';
import { m } from './paraglide/messages.js';

export type AuthenticatorMethod = 'totp' | 'backup_code';

export function AuthenticatorCodeField({
  method = 'totp',
  value,
  onChange,
  disabled,
  error,
  inputRef,
}: {
  method?: AuthenticatorMethod;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const backup = method === 'backup_code';
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{backup ? m.auth_factor_backup_code() : m.auth_factor_code()}</FieldLabel>
      {backup ? (
        <Input
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={64}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
      ) : (
        <InputOTP
          ref={inputRef}
          id={id}
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={6}
          pattern="[0-9]*"
          value={value}
          onChange={onChange}
          disabled={disabled}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        >
          <InputOTPGroup>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <InputOTPSlot key={index} index={index} />
            ))}
          </InputOTPGroup>
        </InputOTP>
      )}
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </Field>
  );
}
