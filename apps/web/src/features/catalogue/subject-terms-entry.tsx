import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueEntries } from './catalogue-entry';
import { termsGlobalVisitHref, type TermsPublicVisit } from './terms-public-visit';
import { m } from '../../paraglide/messages.js';

export function SubjectTermsEntry({
  id,
  label,
  locale,
  origin,
  publicHref,
  className,
}: {
  id: string;
  label: string;
  locale: string;
  origin?: Parameters<typeof catalogueEntries.terms>[0]['origin'];
  /** Use the caller's exact public Subject base when it supplies one. */
  publicHref?: string | undefined;
  className?: string;
}) {
  const entry = catalogueEntries.terms({ id, label, locale, ...(origin ? { origin } : {}) });
  return (
    <a
      href={publicHref === undefined || origin ? entry.href : `${publicHref}/terms`}
      className={
        className ??
        cn(
          buttonVariants({ variant: 'outline', size: 'sm' }),
          'h-auto min-h-6 max-w-full shrink whitespace-normal text-center [overflow-wrap:anywhere]',
        )
      }
    >
      {entry.label}
    </a>
  );
}

export function SubjectTermsPublicVisitNotice({
  visit,
  id,
  slug,
  locale,
  showGeneralReturn,
}: {
  visit: Exclude<TermsPublicVisit, { kind: 'legacy' }>;
  id: string;
  slug: string;
  locale: string;
  showGeneralReturn: boolean;
}) {
  if (visit.kind === 'invalid') {
    return (
      <section className="mx-auto w-full max-w-4xl space-y-3 px-6 py-6" role="alert">
        <p>{m.subject_terms_public_invalid({}, { locale: locale as never })}</p>
      </section>
    );
  }
  const returnHref = visit.kind === 'origin' ? visit.origin.returnHref : visit.returnHref;
  const freshHref =
    visit.kind === 'origin'
      ? termsGlobalVisitHref(
          `/${locale}/subjects/${encodeURIComponent(id)}/${encodeURIComponent(slug)}/terms`,
          id,
          locale,
          visit.origin.returnHref,
          visit.via,
        )
      : undefined;
  return (
    <section className="mx-auto w-full max-w-4xl space-y-3 px-6 py-6" role="status">
      <p>{m.subject_terms_public_unsupported({}, { locale: locale as never })}</p>
      <nav
        className="flex flex-wrap gap-3"
        aria-label={m.subject_terms_public_navigation({}, { locale: locale as never })}
      >
        {showGeneralReturn && (
          <a href={returnHref} className="text-primary underline underline-offset-4">
            {m.subject_terms_public_return({}, { locale: locale as never })}
          </a>
        )}
        {freshHref && (
          <a href={freshHref} className="text-primary underline underline-offset-4">
            {m.subject_terms_public_fresh_global({}, { locale: locale as never })}
          </a>
        )}
      </nav>
    </section>
  );
}
