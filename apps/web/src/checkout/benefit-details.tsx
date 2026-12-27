import { lazy, Suspense } from 'react';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { BookOpen } from 'lucide-react';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { PublicCredit } from '../identity/public-credit';
import { getLocale } from '../paraglide/runtime.js';
import { benefitReaderHref, type CapturedBenefit } from './benefit';

const PostHistory = lazy(async () => ({ default: (await import('../threads/post-history')).PostHistory }));

export function BenefitReference({ benefit }: { benefit: CapturedBenefit }) {
  if (benefit.kind !== 'mapped') return null;
  const { terms } = benefit;
  const post = terms.delivery === 'eligible-post-revisions';
  return (
    <>
      <IdentifierDetail
        label={post ? m.benefit_post_id() : m.creator_edition_details_edition_id()}
        value={terms.benefit.resource.id}
      />
      <div>
        <dt className="text-muted-foreground">{m.access_identity_route()}</dt>
        <dd className="mt-1 tabular-nums">{terms.benefit.resource.route}</dd>
      </div>
      {!post && (
        <>
          <IdentifierDetail label={m.creator_edition_details_revision_id()} value={terms.benefit.version.revisionId} />
          <IdentifierDetail label={m.content_edition_digest()} value={terms.benefit.version.sha256} />
        </>
      )}
    </>
  );
}

export function BenefitReader({
  viewerId,
  benefit,
  active,
  locale,
  onOpenReader,
}: {
  benefit: CapturedBenefit;
  active: boolean;
  viewerId?: string | null | undefined;
  locale: string;
  onOpenReader?: ((editionId: string, href: string) => boolean) | undefined;
}) {
  if (!active || benefit.kind !== 'mapped') return null;
  if (benefit.terms.delivery === 'eligible-post-revisions') {
    // The sale names a Post. Only Content can disclose versions to the current reader.
    if (!viewerId) return null;
    return (
      <Suspense fallback={<p role="status">{m.thread_history_loading()}</p>}>
        <PostHistory postId={benefit.terms.benefit.resource.id} viewerId={viewerId} readAuthority={benefit.terms} />
      </Suspense>
    );
  }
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
  review = false,
}: {
  benefit: CapturedBenefit;
  creatorName?: string | undefined;
  review?: boolean;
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
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-lg font-semibold tracking-tight">{heading}</h2>
        <ResourceIdentifier
          label={post ? m.benefit_post_id() : m.creator_edition_details_edition_id()}
          value={terms.benefit.resource.id}
        />
      </div>
      <p className="max-w-prose text-sm leading-relaxed">{post ? m.benefit_post_scope() : m.benefit_fixed_version()}</p>
      {(!review || !post) && (
        <dl className="grid min-w-0 grid-cols-[fit-content(35%)_minmax(0,1fr)] gap-x-5 gap-y-2 text-sm leading-relaxed [&>dt]:text-muted-foreground">
          {!review && (
            <>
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
            </>
          )}
          {!post && (
            <>
              <dt>{review ? m.content_edition_licence() : m.benefit_licence()}</dt>
              <dd>{terms.source.licence}</dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
