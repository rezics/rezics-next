import { pickText } from '@rezics/composition';
import { FormActions } from '@rezics/ui/form-layout';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { catalogueEntries } from './catalogue-entry';
import type { InitialSubject } from './create-subject';

/** Keep the submitted name available even when the public reader cannot open yet. */
export function CreatedSubjectIdentity({
  id,
  item,
  locale,
  typeLabel,
}: {
  id: string;
  item?: InitialSubject;
  locale: string;
  typeLabel?: string;
}) {
  const name = pickText(item?.labels ?? {}, locale);
  const summary = pickText(item?.descriptions ?? {}, locale);
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-3 wrap-anywhere">
      {name.text && (
        <p className="text-lg font-semibold">
          <bdi lang={name.lang ?? undefined}>{name.text}</bdi>
          {typeLabel && (
            <>
              {' '}
              <span className="ms-1 text-sm font-normal text-muted-foreground">{typeLabel}</span>
            </>
          )}
        </p>
      )}
      {summary.text && (
        <p lang={summary.lang ?? undefined} dir="auto" className="max-w-prose text-pretty">
          {summary.text}
        </p>
      )}
      <ResourceIdentifier
        value={id}
        label={m.specialist_identity_subject_id({}, { locale: locale as never })}
        locale={locale}
      />
    </div>
  );
}

/** Only standalone creation visits return to the directory. Bound visits keep their own source and handoff. */
export function CatalogueCreatePage({
  locale,
  children,
  contextual = false,
}: {
  locale: string;
  children: ReactNode;
  contextual?: boolean;
}) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl wrap-anywhere">
      {!contextual && (
        <a
          href={catalogueEntries.create({ locale }).href}
          className="inline-flex ui-touch-target min-h-9 max-w-full items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          {m.rw_catalogue_choices({}, { locale: locale as never })}
        </a>
      )}
      {children}
    </div>
  );
}

/** The individual creator still owns review readiness, final confirmation and exact-command retry. */
export function CreateSubjectActions({
  children,
  name,
  detail,
}: {
  children: ReactNode;
  name?: string | undefined;
  detail?: ReactNode;
}) {
  return (
    <FormActions className="gap-x-6 gap-y-3 pb-4 [&>button]:w-full sm:[&>button]:w-auto">
      {(name?.trim() || detail) && (
        <div className="min-w-0 grow basis-full wrap-anywhere sm:basis-56">
          {name?.trim() && (
            <p className="font-semibold">
              <bdi>{name.trim()}</bdi>
            </p>
          )}
          {detail && <div className="text-sm text-muted-foreground">{detail}</div>}
        </div>
      )}
      {children}
    </FormActions>
  );
}
