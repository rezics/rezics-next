import { useEffect, useMemo, useState } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { hostedBookHref } from './address';
import type { HostedBookViewer } from './native-read';
import { readOpeningContents } from './opening-contents-read';

export function OpeningContents({
  catalogueId,
  revisionId,
  viewer,
  locale,
  isCurrent,
  hrefForRelease,
}: {
  hrefForRelease?: ((release: string) => string) | undefined;
  catalogueId: string;
  revisionId: string;
  viewer: HostedBookViewer;
  locale: Locale;
  isCurrent: () => boolean;
}) {
  const request = useMemo(
    () => ({ data: { catalogueId, revisionId, viewer, locale }, isCurrent }),
    [catalogueId, revisionId, viewer, locale, isCurrent],
  );
  const [link, setLink] = useState<{ request: typeof request; release: string }>();
  useEffect(() => {
    if (!request.isCurrent()) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readOpeningContents({ data: request.data, signal }).then(
      (release) => {
        if (release && !signal.aborted && request.isCurrent()) setLink({ request, release });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [request]);

  if (link?.request !== request || !isCurrent()) return null;
  return (
    <a
      href={
        hrefForRelease?.(link.release) ??
        hostedBookHref(catalogueId, locale, { view: 'contents', release: link.release })
      }
      className={buttonVariants({ variant: 'outline', className: 'h-auto min-h-11 max-w-full whitespace-normal' })}
      onClick={(event) => {
        if (!isCurrent()) event.preventDefault();
      }}
    >
      {m.book_reader_contents({}, { locale })}
    </a>
  );
}
