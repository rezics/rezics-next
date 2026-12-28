import { buttonVariants } from '@rezics/ui/shadcn/button';
import { libraryShelfType, shelfHref } from '../../library/settings-adapter';
import { m } from '../../paraglide/messages.js';

export const bookLinkClass = buttonVariants({
  variant: 'link',
  className: 'ui-control h-auto max-w-full justify-start whitespace-normal wrap-anywhere',
});

/** The destination owns sign-in and every private read. */
export function BookShelfLink({
  locale,
  type,
  label,
  language,
  subjectId,
}: {
  locale: string;
  type: string;
  label?: string;
  language?: string | null;
  subjectId?: string | undefined;
}) {
  if (!libraryShelfType(type)) return null;
  const options = { locale: locale as never };
  return (
    <>
      {subjectId && (type === 'schema:Book' || type === 'bf:Instance') && (
        <a className={bookLinkClass} href={`/${locale}/library/books?subjectId=${subjectId}`}>
          {m.library_books_versions({}, options)}
        </a>
      )}
      <a className={bookLinkClass} href={shelfHref(locale, { type })}>
        {label ? (
          <bdi className="underline underline-offset-4" lang={language ?? undefined}>
            {label}
          </bdi>
        ) : null}
        <span className={label ? 'sr-only' : undefined}>{m.books_catalogue_shelf({}, options)}</span>
      </a>
    </>
  );
}
