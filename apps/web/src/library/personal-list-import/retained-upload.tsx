import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { ImportAction } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { ImportDetails } from './presentation';

export function ImportRetainedUpload({
  label,
  action,
  disabled,
  onOpen,
}: {
  label: string;
  action: string;
  disabled?: boolean;
  onOpen: (handle: string) => void;
}) {
  const id = useId();
  const [handle, setHandle] = useState('');
  return (
    <ImportDetails title={m.library_import_retained()}>
      <p>{m.library_import_reopen_help()}</p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled && handle && event.currentTarget.reportValidity()) onOpen(handle);
        }}
      >
        <Field>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Input
            id={id}
            className="w-full min-w-0"
            value={handle}
            required
            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
            autoComplete="off"
            disabled={disabled}
            onChange={(event) => setHandle(event.currentTarget.value)}
          />
        </Field>
        <ImportAction type="submit" disabled={disabled || !handle}>
          {action}
        </ImportAction>
      </form>
    </ImportDetails>
  );
}
