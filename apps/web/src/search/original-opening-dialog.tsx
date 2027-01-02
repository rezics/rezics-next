import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpenTextIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { bookIdLabel } from '../books/book-id-label';
import { hostedOpeningHref } from '../books/reader/address';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { openingDiscoveryCopy } from './original-opening-copy';
import type { OpeningMatches, OpeningPreview } from './original-openings';
import { VisitedPageNavigation } from './visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from './visited-pages';

type Match = OpeningMatches['items'][number];

function OpeningExcerpt({
  result,
  locale,
  onRefresh,
}: {
  result: OpeningPreview | undefined;
  locale: Locale;
  onRefresh: () => void;
}) {
  const copy = openingDiscoveryCopy[locale];
  if (result === undefined) return <p>{m.candidate_loading({}, { locale })}</p>;
  if (result === null) {
    return (
      <>
        <p>{copy.previewFailed}</p>
        <Button type="button" variant="outline" size="sm" className="ui-control" onClick={onRefresh}>
          {copy.find}
        </Button>
      </>
    );
  }
  if (!result.text) return <p>{copy.previewEmpty}</p>;
  return (
    <>
      <p dir="auto">
        {result.text}
        {!result.complete && '…'}
      </p>
      <p className="text-xs text-muted-foreground">
        {m.own_drafts_licence({}, { locale })} · <bdi>{result.licence}</bdi>
      </p>
    </>
  );
}

export function OriginalOpeningDialog({ title, locale }: { title: string; locale: Locale }) {
  const copy = openingDiscoveryCopy[locale];
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<OpeningMatches | null>();
  const [history, setHistory] = useState(() => firstCursorPage());
  const [pending, setPending] = useState(false);
  const cursor = history.at(-1)?.cursor;
  const [preview, setPreview] = useState<{ item: Match; result?: OpeningPreview }>();
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const leave = () => {
      request.current?.abort();
      setPreview(undefined);
      setOpen(false);
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      request.current?.abort();
    };
  }, []);
  useLayoutEffect(() => {
    if (open && !pending && page !== undefined) results.current?.focus();
  }, [open, page, pending]);

  async function load(pages: CursorPage[]) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPreview(undefined);
    const after = pages.at(-1)?.cursor;
    setPending(true);
    const result = await readWithin(
      async (signal) => {
        const { findOriginalOpenings } = await import('./original-openings');
        return findOriginalOpenings({ data: { title, cursor: after }, signal });
      },
      controller.signal,
      8000,
    ).catch(() => null);
    if (!controller.signal.aborted) {
      setHistory(pages);
      setPage(result);
      setPending(false);
    }
  }

  async function showPreview(item: Match) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPreview({ item });
    const result = await readWithin(
      async (signal) => {
        const { previewOriginalOpening } = await import('./original-openings');
        signal.throwIfAborted();
        return previewOriginalOpening({ data: { title, cursor, item }, signal });
      },
      controller.signal,
      8000,
    ).catch(() => null);
    if (!controller.signal.aborted) setPreview({ item, result });
  }

  const peers = page?.items.map((item) => item.catalogueId) ?? [];
  const compare = peers.length > 1 || !!cursor || !!page?.nextCursor;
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
          setPage(undefined);
          void load(firstCursorPage());
        }}
      >
        <BookOpenTextIcon data-icon="inline-start" />
        {copy.find}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            request.current?.abort();
            setPreview(undefined);
          }
          setOpen(next);
        }}
        finalFocus={() => trigger.current ?? false}
        title={copy.find}
        description={copy.scope}
        closeLabel={m.post_sections_close({}, { locale })}
      >
        <div ref={results} tabIndex={-1} className="grid min-w-0 gap-3" aria-live="polite" aria-busy={pending}>
          {page?.items.length ? (
            <ul className="divide-y" inert={pending}>
              {page.items.map((item) => {
                const { catalogueId, title: label } = item;
                const selected = preview?.item === item ? preview : undefined;
                const name = label + ' · ' + shortenIdentifier(catalogueId, peers);
                return (
                  <li
                    className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
                    key={catalogueId}
                  >
                    <div className="grid min-w-0 gap-1">
                      <bdi className="font-medium wrap-anywhere">{label}</bdi>
                      <ResourceIdentifier
                        value={catalogueId}
                        peers={peers}
                        label={bookIdLabel[locale]}
                        locale={locale}
                      />
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      {compare && (
                        <Dialog
                          open={!!selected}
                          onOpenChange={(next) => {
                            if (next) void showPreview(item);
                            else if (selected) {
                              request.current?.abort();
                              setPreview(undefined);
                            }
                          }}
                        >
                          <DialogTrigger
                            render={
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="ui-control"
                                aria-label={copy.preview + ' · ' + name}
                              />
                            }
                          >
                            {copy.preview}
                          </DialogTrigger>
                          <DialogContent className="gap-3 sm:max-w-xl">
                            <DialogTitle>
                              {copy.preview} · <bdi>{name}</bdi>
                            </DialogTitle>
                            <OpeningExcerpt result={selected?.result} locale={locale} onRefresh={() => void load()} />
                            <a
                              className="ui-touch-target inline-flex items-center font-medium text-primary underline"
                              href={hostedOpeningHref(catalogueId, locale)}
                            >
                              {copy.read}
                            </a>
                          </DialogContent>
                        </Dialog>
                      )}
                      <a
                        className="ui-touch-target inline-flex items-center text-sm font-medium text-primary underline underline-offset-4"
                        href={hostedOpeningHref(catalogueId, locale)}
                      >
                        {copy.read}
                        <span className="sr-only"> · {name}</span>
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <>
              <bdi className="font-medium wrap-anywhere">{title}</bdi>
              <p className="text-sm text-muted-foreground">
                {page === undefined ? m.candidate_loading({}, { locale }) : page ? copy.empty : copy.failed}
              </p>
            </>
          )}
          {page !== undefined && (
            <VisitedPageNavigation
              {...cursorPageNavigation(history, page?.nextCursor, (pages) => void load(pages))}
              section={copy.find}
              locale={locale}
              busy={pending}
            />
          )}
          {page === null && (
            <Button
              variant="outline"
              type="button"
              className="ui-control w-fit"
              disabled={pending}
              onClick={() => void load(history)}
            >
              {m.search_facet_retry({}, { locale })}
            </Button>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
