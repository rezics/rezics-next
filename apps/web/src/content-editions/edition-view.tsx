import { BuyerLink } from '../checkout/buyer-link';
import { EditionTechnicalDetails } from './edition-identity';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { DocumentBody } from '../document-body';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { subjectHref } from '../subject/subject-href';
import type { ContentEditionState } from './edition-model';
import { NativeDocumentImage } from '../threads/document-media';

export type ContentEditionReturnOrigin = {
  kind: 'order' | 'entitlement';
  href: string;
};

/** A fixed document reader has no shadcn equivalent; controls and document typography retain their shared owners. */
export function ContentEditionReader({
  editionId,
  page,
  onRetry,
  retrying = false,
  returnOrigin,
}: {
  editionId: string;
  page: ContentEditionState;
  onRetry?: () => void;
  retrying?: boolean;
  returnOrigin?: ContentEditionReturnOrigin | undefined;
}) {
  const locale = getLocale();
  if (page.state === 'published' && (page.metadata.editionId !== editionId || page.metadata.state !== 'published'))
    page = { state: 'version-mismatch', status: 502 };
  const published = page.state === 'published' ? page : null;
  const subject = published?.subject?.id === published?.metadata.targetSubjectId ? published?.subject : null;
  const creator = published?.creator?.id === published?.metadata.creatorAccountId ? published?.creator : null;
  const images = new Map(
    published?.media.kind === 'ready' ? published.media.images.map((image) => [image.id, image]) : [],
  );
  const recoverable = page.state === 'unavailable' && page.reason !== 'not-published';
  const retryable = recoverable || page.state === 'version-mismatch';
  const signIn = page.state === 'refused' && page.status === 401;
  const retry =
    retryable && onRetry ? (
      <Button
        className="ui-control"
        type="button"
        variant={recoverable ? 'default' : 'outline'}
        disabled={retrying}
        onClick={onRetry}
      >
        {m.content_edition_retry()}
      </Button>
    ) : null;
  const returnHref = returnOrigin?.href ?? `/${locale}/orders`;
  const returnLabel = returnOrigin
    ? returnOrigin.kind === 'order'
      ? m.content_edition_return_order()
      : m.content_edition_return_entitlement()
    : m.content_edition_purchases();
  return (
    <article
      className="mx-auto w-full max-w-[42rem] px-5 pb-[max(4rem,env(safe-area-inset-bottom))] text-foreground wrap-anywhere sm:px-8"
      aria-busy={page.state === 'loading' || retrying}
    >
      {published || page.state === 'loading' ? (
        <div className="sticky top-0 z-10 flex min-h-14 items-center justify-between gap-3 border-b bg-background pt-[env(safe-area-inset-top)]">
          <BuyerLink back href={returnHref}>
            {returnLabel}
          </BuyerLink>
          {published && <EditionTechnicalDetails edition={published.metadata} reader />}
        </div>
      ) : null}
      <header className="space-y-3 pt-[max(1.75rem,env(safe-area-inset-top))] pb-6 sm:pt-12 sm:pb-8">
        <PageHeading className="font-serif leading-tight">
          {subject?.label ? (
            <a
              href={subjectHref(subject, locale).href}
              title={m.content_edition_subject()}
              className="hover:text-muted-foreground"
            >
              <bdi>{subject.label}</bdi>
            </a>
          ) : (
            m.content_edition_heading()
          )}
        </PageHeading>
        {creator?.name && (
          <p className="text-sm text-muted-foreground">{m.content_edition_creator({ name: creator.name })}</p>
        )}
      </header>
      {page.state === 'loading' ? (
        <div className="space-y-4">
          <p role="status" className="text-sm text-muted-foreground">
            {m.content_edition_loading()}
          </p>
          <div aria-hidden="true" className="space-y-3">
            <Skeleton className="h-4 w-full motion-reduce:animate-none" />
            <Skeleton className="h-4 w-11/12 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
          </div>
        </div>
      ) : null}
      {page.state === 'unavailable' ? (
        <p role="status">
          {page.reason === 'not-published' ? m.content_edition_not_published() : m.content_edition_unavailable()}
        </p>
      ) : null}
      {page.state === 'refused' ? <p role="status">{m.content_edition_refused()}</p> : null}
      {page.state === 'withdrawn' ? <p role="status">{m.content_edition_withdrawn()}</p> : null}
      {page.state === 'version-mismatch' ? <p role="alert">{m.content_edition_version_mismatch()}</p> : null}
      {page.state !== 'published' && page.state !== 'loading' ? (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {signIn ? (
            <a
              className={buttonVariants({ className: 'ui-control' })}
              href={`/auth/sign-in?return_to=${encodeURIComponent(`/${locale}/editions/${encodeURIComponent(editionId)}`)}`}
            >
              {m.content_edition_sign_in()}
            </a>
          ) : null}
          {recoverable ? retry : null}
          <a
            href={returnHref}
            className={buttonVariants({ variant: signIn || (recoverable && onRetry) ? 'outline' : 'default' })}
          >
            {returnLabel}
          </a>
          {page.state === 'version-mismatch' ? retry : null}
        </div>
      ) : null}
      {published ? (
        <DocumentBody
          linkedVideos
          className="max-w-none [&_a]:scroll-mt-20 [&_[id]]:scroll-mt-20"
          document={published.body}
          locale={locale}
          renderImage={(occurrence) => (
            <NativeDocumentImage
              image={images.get(occurrence.mediaId) ?? null}
              occurrence={occurrence}
              alt={occurrence.alt}
              locale={locale}
            />
          )}
        />
      ) : null}
    </article>
  );
}
