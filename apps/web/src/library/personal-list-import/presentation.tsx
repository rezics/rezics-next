import { FileDropzone } from '@rezics/ui/file-dropzone';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { importLibraryReturnHref } from '../showcase-import-return/navigation';
import { buttonVariants } from '@rezics/ui/shadcn/button';

/** Presentation only: providers retain their own admission, review and command custody. */
export function ImportJourney({ stage, help }: { stage: string; help?: string }) {
  const index = stage === 'upload' || stage === 'cleanup' ? 0 : stage === 'review' ? 1 : stage === 'confirm' ? 2 : 3;
  const steps = [
    m.library_import_upload(),
    m.library_import_review(),
    m.library_import_confirm(),
    m.library_import_results(),
  ];
  return (
    <div className="min-w-0 space-y-3">
      <ol className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-4" aria-label={m.library_import_steps()}>
        {steps.map((label, step) => (
          <li
            key={step}
            aria-current={index === step ? 'step' : undefined}
            className={`flex min-w-0 items-start gap-2 border-t-2 pt-2 ${index === step ? 'border-primary font-semibold text-foreground' : 'border-border text-muted-foreground'}`}
          >
            <span
              aria-hidden="true"
              className={`grid size-5 shrink-0 place-items-center rounded-full text-xs tabular-nums ${index === step ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
            >
              {step + 1}
            </span>
            <span className="min-w-0 leading-5 [overflow-wrap:anywhere]">{label}</span>
          </li>
        ))}
      </ol>
      <p className="max-w-prose text-sm text-muted-foreground">{help ?? m.library_import_private_help()}</p>
    </div>
  );
}

export function ImportUploadPanel({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <FormSection>
      <FormFields className="sm:grid-cols-1">{children}</FormFields>
      <FormActions>{action}</FormActions>
    </FormSection>
  );
}

export function ImportFileField({
  label,
  guidance,
  readFailed,
  'aria-describedby': describedBy,
  ...inputProps
}: Omit<ComponentProps<'input'>, 'id' | 'type' | 'className' | 'multiple' | 'aria-invalid'> & {
  label: string;
  guidance: string;
  readFailed?: boolean;
}) {
  const id = useId();
  const guidanceId = `${id}-guidance`;
  const errorId = `${id}-read-error`;
  return (
    <Field>
      <FieldLabel htmlFor={id} className="items-center">
        {label}
      </FieldLabel>
      <FileDropzone
        {...inputProps}
        id={id}
        aria-describedby={[describedBy, guidanceId, readFailed && errorId].filter(Boolean).join(' ')}
        aria-invalid={readFailed || undefined}
        help={m.library_import_file_choose_or_drop()}
        dropErrors={{
          singleFile: m.library_import_file_drop_one(),
          unsupportedType: m.library_import_file_wrong_type(),
        }}
      />
      <p id={guidanceId} className="text-sm text-muted-foreground">
        {guidance}
      </p>
      {readFailed ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {m.library_vndb_file_read_error()}
        </p>
      ) : null}
    </Field>
  );
}

export function ImportDetails({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <NativeDisclosure label={title ?? m.library_import_evidence()}>
      <div className="space-y-3">{children}</div>
    </NativeDisclosure>
  );
}

export function ImportChoice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="h-auto min-w-0 space-y-3 border-t pt-4 [overflow-wrap:anywhere]">
      <h4 className="font-semibold">{title}</h4>
      {children}
    </section>
  );
}

export function ImportTarget({ target }: { target: string | null | undefined }) {
  return (
    <p className="h-auto text-sm [overflow-wrap:anywhere]" data-import-chosen-target>
      <span className="font-medium">{m.library_import_target()}: </span>
      {target ?? m.library_import_unmatched()}
    </p>
  );
}

export function ImportEmpty({ results = false }: { results?: boolean }) {
  return (
    <p role="status" className="rounded-md border border-dashed p-5 text-muted-foreground">
      {results ? m.library_import_no_results() : m.library_import_empty()}
    </p>
  );
}

export function ImportReturn() {
  return (
    <a className={buttonVariants({ variant: 'link' })} href={importLibraryReturnHref(getLocale())}>
      {m.library_anilist_return_library()}
    </a>
  );
}
