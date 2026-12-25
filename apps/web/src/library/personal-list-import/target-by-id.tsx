import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { CopyEditionPicker } from '../copy-edition-picker';

export function ImportTargetById({
  disabled,
  value,
  onChange,
  help,
  label,
  validId,
  inputMarker,
}: {
  disabled: boolean;
  value: string | null;
  onChange: (target: string | null) => void;
  help: string;
  label: string;
  validId: RegExp;
  inputMarker: `data-${string}`;
}) {
  const id = useId();
  const [searchVersion, resetSearch] = useState(0);
  const [typed, setTyped] = useState(value ?? '');
  const [picked, setPicked] = useState<EntityPickerSubject | null>(null);

  function assign(value: string) {
    const id = value.trim();
    setTyped(id);
    onChange(validId.test(id) ? id : null);
  }

  return (
    <div className="min-w-0 space-y-3">
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        {help}
      </p>
      <CopyEditionPicker
        key={searchVersion}
        label={m.library_import_target()}
        value={picked}
        disabled={disabled}
        onChange={(subject) => {
          setPicked(subject);
          assign(subject?.id ?? '');
        }}
      />
      <details>
        <LibraryDisclosureSummary className="py-2">{label}</LibraryDisclosureSummary>
        <Field>
          <FieldLabel htmlFor={id} className="sr-only">
            {label}
          </FieldLabel>
          <Input
            id={id}
            {...{ [inputMarker]: true }}
            aria-describedby={`${id}-help`}
            value={typed}
            disabled={disabled}
            onChange={(event) => {
              if (picked || !typed) resetSearch((version) => version + 1);
              setPicked(null);
              assign(event.target.value);
            }}
          />
        </Field>
      </details>
    </div>
  );
}
