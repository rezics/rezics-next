import { useSyncExternalStore } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { hostedBookHref } from '../books/reader/address';
import { sameExact, type ExactDocument, type PublicationRecord } from './contract';
import { HostedBookReaderLink } from '../books/reader/link';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import type { HostedReleaseReaderBinding } from './hosted-release-reader-link';
import { PublicationIndexStatus } from './publication-index-status';

/** The destination always performs ordinary reader admission; this action conveys only exact coordinates. */
export function HostedReleaseReaderLink({
  binding,
  publication,
  selected,
  locale = getLocale(),
}: {
  binding: HostedReleaseReaderBinding;
  publication?: PublicationRecord | null;
  selected?: ExactDocument | undefined;
  locale?: Locale;
}) {
  const address = useSyncExternalStore(binding.subscribe, binding.snapshot, binding.snapshot);
  if (!address) return null;
  const entries =
    publication?.state === 'published' && publication.revision === address.releaseRevisionId ? publication.entries : [];
  const chapter = entries.find(({ document }) => selected && sameExact(document, selected)) ?? entries[0];
  return (
    <div className="studio-stack">
      <div className="studio-action-row">
        <HostedBookReaderLink {...address} locale={locale} target="_blank">
          {m.studio_hosted_view_published_book({}, { locale })}
          <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
        </HostedBookReaderLink>
        {chapter?.occurrenceId ? (
          <a
            className={buttonVariants({
              variant: 'outline',
              className: 'h-auto min-h-10 max-w-full whitespace-normal text-start wrap-anywhere',
            })}
            href={hostedBookHref(address.catalogueId, locale, {
              release: address.releaseRevisionId,
              occurrence: chapter.occurrenceId,
              view: 'chapter',
              ...(chapter.bodyLanguage ? { bodyLanguage: chapter.bodyLanguage } : {}),
              bodyPost: chapter.document.postId,
              bodyRevision: chapter.document.revisionId,
              bodySha256: chapter.document.sha256,
            })}
            target="_blank"
            rel="noopener"
          >
            {m.rw_studio_read_chapter({ title: chapter.title }, { locale })}
            <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
          </a>
        ) : null}
      </div>
      <PublicationIndexStatus locale={locale} />
    </div>
  );
}
