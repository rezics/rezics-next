import { useEffect, useMemo, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { hostedBookHref } from './address';
import type { HostedBookViewer } from './native-read';
import { readOpeningContents, type OpeningContentsResult } from './opening-contents-read';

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
  const [attempt, setAttempt] = useState(0);
  const [observation, setObservation] = useState<{
    request: typeof request;
    result: OpeningContentsResult;
    attempt: number;
  }>();
  useEffect(() => {
    if (!request.isCurrent()) return;
    const controller = new AbortController();
    const { signal } = controller;
    function accept(result: OpeningContentsResult) {
      if (!signal.aborted && request.isCurrent()) setObservation({ request, result, attempt });
    }
    void readOpeningContents({ data: request.data, signal }).then(accept, () => accept({ unavailable: true }));
    return () => controller.abort();
  }, [request, attempt]);

  if (observation?.request !== request || !observation.result || !isCurrent()) return null;
  const link = observation.result;
  if ('unavailable' in link) {
    const pending = observation.attempt !== attempt;
    return (
      <div className="grid justify-items-start gap-2" aria-busy={pending}>
        <p role="status" className="text-sm text-muted-foreground">
          {m.studio_book_outline_unavailable({}, { locale })}
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 max-w-full whitespace-normal"
          disabled={pending}
          onClick={() => {
            if (request.isCurrent()) setAttempt(attempt + 1);
          }}
        >
          {m.arc_opening_retry_contents({}, { locale })}
        </Button>
      </div>
    );
  }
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
