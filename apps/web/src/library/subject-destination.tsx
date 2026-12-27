import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { classifySubjectInput } from '../subject/pasted-reference';
import { CopyEditionPicker } from './copy-edition-picker';
import { ImportTarget } from './personal-list-import/catalogue-target';

/** A pasted address can identify a candidate for preflight. A title can only search, never choose for the owner. */
export function SubjectDestination({
  disabled,
  value,
  help,
  label = m.library_copy_edition(),
  inputMarker,
  onChange,
  required = false,
  name = 'subjectId',
}: {
  value: string;
  label?: string;
  disabled: boolean;
  help?: string | undefined;
  name?: string;
  inputMarker?: `data-${string}` | undefined;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const [picked, setPicked] = useState<EntityPickerSubject | null>(null);
  const current = picked?.id === value ? picked : null;
  return (
    <div className="min-w-0 space-y-2">
      {help && <p className="text-sm text-muted-foreground">{help}</p>}
      <CopyEditionPicker
        label={label}
        value={current}
        inputMarker={inputMarker}
        required={required}
        valid={!!value}
        disabled={disabled}
        onQuery={(query) => {
          setPicked(null);
          const lookup = classifySubjectInput(query, window.location.origin);
          // Older archive and import candidates can use a different UUID version.
          const exact = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
          const candidate =
            lookup.kind === 'exact' ? lookup.subjectId : exact.test(query.trim()) ? query.trim().toLowerCase() : '';
          onChange(candidate);
          return !!candidate;
        }}
        onChange={(subject) => {
          setPicked(subject);
          onChange(subject?.id ?? '');
        }}
      />
      {required && <input type="hidden" name={name} value={value} disabled={disabled} />}
      {required && !current && value && <ImportTarget target={value} />}
    </div>
  );
}
