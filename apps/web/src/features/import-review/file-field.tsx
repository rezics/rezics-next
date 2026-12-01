import { FileDropzone } from '@rezics/ui/file-dropzone';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, type ComponentProps } from 'react';
import { m } from '../../paraglide/messages.js';

export function ImportFileField({
  id,
  label,
  guidance,
  error,
  'aria-describedby': describedBy,
  ...inputProps
}: Omit<ComponentProps<'input'>, 'type' | 'className' | 'multiple' | 'aria-invalid'> & {
  label: string;
  guidance?: string;
  error?: string;
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const guidanceId = `${fieldId}-guidance`;
  const errorId = `${fieldId}-error`;
  return (
    <Field>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <FileDropzone
        {...inputProps}
        id={fieldId}
        aria-describedby={[describedBy, guidance && guidanceId, error && errorId].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        help={m.library_import_file_choose_or_drop()}
        dropErrors={{
          singleFile: m.library_import_file_drop_one(),
          unsupportedType: m.library_import_file_wrong_type(),
        }}
      />
      {guidance ? (
        <p id={guidanceId} className="text-sm text-muted-foreground">
          {guidance}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </Field>
  );
}
