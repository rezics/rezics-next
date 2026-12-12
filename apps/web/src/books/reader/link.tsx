import type { ReactNode } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { bookWorkReturn, hostedBookHref, hostedBookSubjectHref } from './address';

/** Catalogue and Studio share the same reader destination; a draft revision is never a public read selector. */
export function HostedBookReaderLink({
  catalogueId,
  subjectId,
  releaseRevisionId,
  locale = getLocale(),
  children,
  target,
}: {
  catalogueId: string;
  subjectId?: string;
  releaseRevisionId?: string;
  locale?: Locale;
  children?: ReactNode;
  /** Studio keeps its private working document mounted while opening the public reader. */
  target?: '_blank';
}) {
  return (
    <a
      href={hostedBookHref(catalogueId, locale, { release: releaseRevisionId, subject: subjectId })}
      target={target}
      rel={target === '_blank' ? 'noopener' : undefined}
      className={buttonVariants({ variant: 'outline', className: 'whitespace-normal text-start' })}
    >
      {children ?? m.book_reader_contents({}, { locale })}
    </a>
  );
}

/** Subject hosts need no inferred catalogue identity or private Progress association. */
export function HostedBookSubjectReaderLink({
  subjectId,
  locale = getLocale(),
  workReturn,
}: {
  subjectId: string;
  locale?: string;
  workReturn?: string | undefined;
}) {
  return (
    <a
      href={hostedBookSubjectHref(subjectId, locale as Locale, undefined, bookWorkReturn(workReturn, locale as Locale))}
      className={buttonVariants({
        variant: 'outline',
        className: 'h-auto min-h-11 max-w-full py-2 whitespace-normal wrap-anywhere',
      })}
    >
      {m.book_reader_open_books({}, { locale: locale as Locale })}
    </a>
  );
}
