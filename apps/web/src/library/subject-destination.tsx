import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { CopyEditionPicker } from './copy-edition-picker';
import { ImportTarget } from './personal-list-import/catalogue-target';

const pattern = '[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}';
const valid = new RegExp('^' + pattern + '$');

/** Only a deliberate selection or an exact current ID is a destination. Never seed it from archive evidence. */
export function SubjectDestination({
  disabled,
  value,
  help,
  label,
  inputMarker,
  onChange,
  required = false,
}: {
  value: string;
  label: string;
  disabled: boolean;
  help?: string;
  inputMarker?: `data-${string}`;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const id = useId();
  const [searchVersion, resetSearch] = useState(0);
  const [picked, setPicked] = useState<EntityPickerSubject | null>(null);

  return (
    <div className="min-w-0 space-y-3">
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        {help ?? m.library_copy_edition()}
      </p>
      <CopyEditionPicker
        key={searchVersion}
        label={help ? m.library_import_target() : m.library_copy_edition()}
        value={picked}
        disabled={disabled}
        onChange={(subject) => {
          setPicked(subject);
          onChange(subject?.id ?? '');
        }}
      />
      <details open={required && !picked}>
        <LibraryDisclosureSummary className="py-2">{label}</LibraryDisclosureSummary>
        <Field>
          <FieldLabel htmlFor={id} className="sr-only">
            {label}
          </FieldLabel>
          <Input
            id={id}
            autoComplete="off"
            {...(inputMarker ? { [inputMarker]: true } : {})}
            {...(required ? { name: 'subjectId', required: true, pattern } : {})}
            aria-describedby={`${id}-help`}
            value={value}
            disabled={disabled}
            onChange={(event) => {
              if (picked || !value) resetSearch((version) => version + 1);
              setPicked(null);
              onChange(event.target.value.trim());
            }}
          />
        </Field>
      </details>
      {required && !picked && valid.test(value) ? <ImportTarget target={value} /> : null}
    </div>
  );
}
