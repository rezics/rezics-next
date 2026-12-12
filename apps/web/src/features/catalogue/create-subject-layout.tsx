import { FormActions } from '@rezics/ui/form-layout';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { catalogueEntries } from './catalogue-entry';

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
          className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
    <FormActions className="gap-x-6 gap-y-3 pb-4 [&>button]:h-auto [&>button]:min-h-11 [&>button]:w-full [&>button]:max-w-full [&>button]:whitespace-normal [&>button]:wrap-anywhere sm:[&>button]:w-auto">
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
