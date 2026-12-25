import { ResourceIdentifier } from '../resource-identifier';
import { BookOpen } from 'lucide-react';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { PublicCredit } from '../identity/public-credit';
import { getLocale } from '../paraglide/runtime.js';
import { benefitReaderHref, type CapturedBenefit } from './benefit';

export function BenefitReader({
  benefit,
  active,
  locale,
  onOpenReader,
}: {
  benefit: CapturedBenefit;
  active: boolean;
  locale: string;
  onOpenReader?: ((editionId: string, href: string) => boolean) | undefined;
}) {
  if (benefit.kind !== 'mapped') return null;
  const href = benefitReaderHref(benefit, active, locale);
  if (!href) return null;
  return (
    <div className="min-w-0 space-y-2">
      <a
        href={href}
        className={buttonVariants({
          className: 'ui-control w-full text-center sm:w-fit',
        })}
        onClick={(event) => {
          if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            event.currentTarget.target === '_blank'
          )
            return;
          if (onOpenReader?.(benefit.terms.benefit.resource.id, href)) event.preventDefault();
        }}
      >
        <BookOpen aria-hidden="true" />
        {m.benefit_open_reader()}
      </a>
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.benefit_reader_notice()}</p>
    </div>
  );
}

/** Captured purchase terms are independent of the reader's current availability decision. */
export function BenefitDetails({
  benefit,
  creatorName,
  creatorHandle,
}: {
  benefit: CapturedBenefit;
  creatorName?: string | undefined;
  creatorHandle?: string | null | undefined;
}) {
  if (benefit.kind !== 'mapped')
    return (
      <Alert>
        <AlertDescription>
          {benefit.kind === 'unknown' ? m.benefit_details_unknown() : m.benefit_terms_unavailable()}
        </AlertDescription>
      </Alert>
    );
  const terms = benefit.terms;
  const post = terms.delivery === 'eligible-post-revisions';
  const heading = post ? m.benefit_post_heading() : m.benefit_heading();
  return (
    <section className="min-w-0 space-y-3 border-t pt-5 wrap-anywhere" aria-label={heading}>
      <h2 className="text-lg font-semibold tracking-tight">{heading}</h2>
      <p className="max-w-prose text-sm leading-relaxed">{post ? m.benefit_post_scope() : m.benefit_fixed_version()}</p>
      <dl className="grid min-w-0 grid-cols-[fit-content(35%)_minmax(0,1fr)] gap-x-5 gap-y-2 text-sm leading-relaxed [&>dt]:text-muted-foreground">
        <dt>{m.benefit_acquisition_label()}</dt>
        <dd>{m.benefit_acquisition()}</dd>
        <dt>{m.benefit_creator()}</dt>
        <dd>
          {creatorName ? (
            <PublicCredit name={creatorName} handle={creatorHandle} locale={getLocale()} />
          ) : (
            m.benefit_creator_unavailable()
          )}
        </dd>
        {!post && (
          <>
            <dt>{m.benefit_licence()}</dt>
            <dd>{terms.source.licence}</dd>
          </>
        )}
        <dt>{post ? m.benefit_post_id() : m.creator_edition_details_edition_id()}</dt>
        <dd>
          <ResourceIdentifier value={terms.benefit.resource.id} />
        </dd>
      </dl>
    </section>
  );
}
