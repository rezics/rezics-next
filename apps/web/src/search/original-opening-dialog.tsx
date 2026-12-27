import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpenTextIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { openingDiscoveryCopy } from '../books/opening-discovery-copy';
import { hostedOpeningHref } from '../books/reader/address';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { titleCopy } from '../studio/manuscript-title-copy';
import type { OpeningMatches } from './original-openings';

export function OriginalOpeningDialog({ title, locale }: { title: string; locale: Locale }) {
  const copy = openingDiscoveryCopy[locale];
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<OpeningMatches | null>();
  const [cursor, setCursor] = useState<string>();
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (open && page !== undefined && cursor) results.current?.focus();
  }, [open, page, cursor]);

  async function load(after?: string) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setCursor(after);
    setPage(undefined);
    const result = await readWithin(
      async (signal) => {
        const { findOriginalOpenings } = await import('./original-openings');
        return findOriginalOpenings({ data: { title, cursor: after }, signal });
      },
      controller.signal,
      8000,
    ).catch(() => null);
    if (!controller.signal.aborted) setPage(result);
  }

  const peers = page?.items.map((item) => item.catalogueId) ?? [];
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        aria-haspopup="dialog"
        variant="link"
        className="ui-touch-target h-auto max-w-full justify-start px-0 text-start whitespace-normal"
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        <BookOpenTextIcon data-icon="inline-start" />
        {copy.find}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) request.current?.abort();
          setOpen(next);
        }}
        finalFocus={() => trigger.current ?? false}
        title={copy.find}
        description={copy.scope}
        closeLabel={m.post_sections_close({}, { locale })}
      >
        <div
          ref={results}
          tabIndex={-1}
          className="grid min-w-0 gap-3"
          aria-live="polite"
          aria-busy={page === undefined}
        >
          {page?.items.length ? (
            <ul className="divide-y">
              {page.items.map(({ catalogueId, title: label }) => (
                <li
                  className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
                  key={catalogueId}
                >
                  <div className="grid min-w-0 gap-1">
                    <bdi className="font-medium wrap-anywhere">{label}</bdi>
                    <ResourceIdentifier
                      value={catalogueId}
                      peers={peers}
                      label={titleCopy[locale].bookId}
                      locale={locale}
                    />
                  </div>
                  <a
                    className="ui-touch-target inline-flex items-center text-sm font-medium text-primary underline underline-offset-4"
                    href={hostedOpeningHref(catalogueId, locale)}
                  >
                    {copy.read}
                    <span className="sr-only">
                      {' '}
                      · {label} · {shortenIdentifier(catalogueId, peers)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <bdi className="font-medium wrap-anywhere">{title}</bdi>
              <p className="text-sm text-muted-foreground">
                {page === undefined ? m.candidate_loading({}, { locale }) : page ? copy.empty : copy.failed}
              </p>
            </>
          )}
          {cursor && page !== undefined ? (
            <Button variant="outline" type="button" className="ui-control w-fit" onClick={() => void load()}>
              {m.av_first_page({}, { locale })}
            </Button>
          ) : null}
          {page === null || page?.nextCursor ? (
            <Button
              variant="outline"
              type="button"
              className="ui-control w-fit"
              onClick={() => void load(page?.nextCursor ?? cursor)}
            >
              {page ? m.prq_next({}, { locale }) : m.search_facet_retry({}, { locale })}
            </Button>
          ) : null}
        </div>
      </ResponsiveDialog>
    </>
  );
}
