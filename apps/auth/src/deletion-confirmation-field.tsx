import type { ComponentProps } from 'react';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from './paraglide/messages.js';

type Props = Omit<ComponentProps<'input'>, 'autoComplete' | 'aria-invalid' | 'aria-describedby'> & {
  id: string;
  phrase: string;
  invalid: boolean;
  errorId: string;
  fieldId?: string;
};

/** The deletion workflow supplies the phrase, validation result and input lifetime. */
export function DeletionConfirmationField({ phrase, invalid, fieldId, errorId, ...input }: Props) {
  return (
    <Field id={fieldId} data-invalid={invalid}>
      <FieldLabel htmlFor={input.id}>{m.auth_account_delete_confirmation_prompt({ phrase })}</FieldLabel>
      <Input
        {...input}
        autoComplete="off"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
      />
      {invalid ? <FieldError id={errorId}>{m.auth_account_delete_confirmation_error()}</FieldError> : null}
    </Field>
  );
}
