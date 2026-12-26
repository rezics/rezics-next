import { IdentifierDetail } from '../../resource-identifier';
import { ShellPathLink } from '../../shell/path-link';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useContext, type ReactNode } from 'react';
import { TransferSteps } from '../transfer-steps';
import { ImportSourceContext } from './sources';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { importLibraryReturnHref } from '../showcase-import-return/navigation';
import { buttonVariants } from '@rezics/ui/shadcn/button';

/** Presentation only: providers retain their own admission, review and command custody. */
export function ImportJourney({
  stage,
  help,
  allowSourceChange = false,
}: {
  stage: string;
  help?: string;
  allowSourceChange?: boolean;
}) {
  const sources = useContext(ImportSourceContext);
  const index =
    stage === 'upload' || stage === 'cleanup'
      ? 0
      : stage === 'review'
        ? 1
        : stage === 'confirm' || stage === 'applying'
          ? 2
          : 3;
  return (
    <div className="min-w-0 space-y-2">
      <TransferSteps
        title={m.library_import_steps()}
        current={index}
        labels={[
          m.library_import_upload(),
          m.library_import_review(),
          m.library_import_confirm(),
          m.library_import_results(),
        ]}
      />
      {stage === 'upload' && allowSourceChange ? sources : null}
      {stage === 'upload' && help ? <p className="max-w-prose text-sm text-muted-foreground">{help}</p> : null}
      {stage === 'review' && !help ? (
        <p className="max-w-prose text-sm text-muted-foreground">{m.library_import_private_help()}</p>
      ) : null}
    </div>
  );
}

export function ReviewedChoices({ count }: { count: number }) {
  return (
    <p role="status" className="text-sm font-medium tabular-nums">
      {m.rw_portability_reviewed({ count })}
    </p>
  );
}

export function ImportUploadPanel({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <FormSection className="max-w-3xl">
      <FormFields className="sm:grid-cols-1">{children}</FormFields>
      <FormActions className="border-0 pt-0">{action}</FormActions>
    </FormSection>
  );
}

export function ImportDetails({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <NativeDisclosure label={title ?? m.library_import_evidence()}>
      <div className="space-y-3">{children}</div>
    </NativeDisclosure>
  );
}

export function RetainedUploadDetails({
  value,
  label = m.library_anilist_retained_id(),
  children,
}: {
  value: string;
  label?: string;
  children?: ReactNode;
}) {
  return (
    <ImportDetails title={m.library_import_retained()}>
      <p>{m.library_import_reopen_help()}</p>
      <dl>
        <IdentifierDetail label={label} value={value} />
      </dl>
      {children}
    </ImportDetails>
  );
}

type LabelRecord = { id: string; revision?: number };

function labelReference(title: string, record: LabelRecord) {
  const label =
    record.revision === undefined ? title : title + ' · ' + m.changes_revision({ revision: record.revision });
  return <IdentifierDetail label={label} value={record.id} />;
}

/** Label creation and assignment may settle independently. Show only the records returned. */
export function ImportLabelReferences({
  label,
  assignment,
  children,
}: {
  label?: LabelRecord | null | undefined;
  assignment?: LabelRecord | null | undefined;
  children?: ReactNode;
}) {
  if (!label && !assignment) return null;
  return (
    <ImportDetails>
      <dl className="space-y-2">
        {children}
        {label && labelReference(m.library_anilist_labels_native_label(), label)}
        {assignment && labelReference(m.library_anilist_labels_assignment(), assignment)}
      </dl>
    </ImportDetails>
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

export { ImportTarget } from './catalogue-target';

export function ImportEmpty({ results = false }: { results?: boolean }) {
  return (
    <p role="status" className="py-3 text-muted-foreground">
      {results ? m.library_import_no_results() : m.library_import_empty()}
    </p>
  );
}

export function ImportReturn({ currentLibrary = false }: { currentLibrary?: boolean }) {
  return (
    <ShellPathLink
      className={buttonVariants({
        variant: 'link',
        className: 'ui-control shrink',
      })}
      path={currentLibrary ? undefined : '/library'}
      href={currentLibrary ? importLibraryReturnHref(getLocale()) : `/${getLocale()}/library`}
    >
      {m.library_anilist_return_library()}
    </ShellPathLink>
  );
}
