import { ProgressRow } from '@rezics/ui/progress-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ChevronDown, Clapperboard, Trash2 } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { videoTime } from '../../video/links';
import { useRecordVisit } from '../record-visit';
import { savedVideoHref } from './video-position-link';
import { positionLabel } from './video-position-sync';
import { usePositionOwner, useVideoPositions, type PositionOwner } from './video-position-state';
import { videoPositionCopy } from './video-position-copy';

const pageSize = 6;

export function ContinueVideos({ linked }: { linked: boolean }) {
  const owner = usePositionOwner('continue-videos');
  return owner ? <Videos key={owner.key} owner={owner} linked={linked} /> : null;
}

function Videos({ linked, owner }: { linked: boolean; owner: PositionOwner }) {
  const t = videoPositionCopy[getLocale()];
  const visit = useRecordVisit();
  const [expanded, setExpanded] = useState(linked || !!visit.returnTo.current);
  return (
    <section id="video-positions" className="min-w-0 scroll-mt-20 border-b pb-3">
      <h2>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="group flex min-h-11 w-full items-center gap-2 rounded-sm text-start text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Clapperboard className="size-5 text-primary" aria-hidden />
          {t.videos}
          <ChevronDown className="ms-auto size-4 group-aria-expanded:rotate-180" aria-hidden />
        </button>
      </h2>
      {expanded && <VideoDirectory owner={owner} visit={visit} />}
    </section>
  );
}

function VideoDirectory({ owner, visit }: { owner: PositionOwner; visit: ReturnType<typeof useRecordVisit> }) {
  const locale = getLocale();
  const t = videoPositionCopy[locale];
  const state = useVideoPositions(owner);
  const [query, setQuery] = useState(visit.returnTo.current?.filter ?? '');
  const [requested, setPage] = useState(visit.initialOffset + 1);
  const region = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => {
    const search = query.trim().normalize('NFKC').toLocaleLowerCase(locale);
    return (state.items ?? [])
      .filter(({ row }) => row.title.normalize('NFKC').toLocaleLowerCase(locale).includes(search))
      .sort((a, b) => b.row.savedAt - a.row.savedAt || a.id.localeCompare(b.id));
  }, [state.items, query, locale]);
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const returning = visit.returnTo.current;
  const index = returning ? matches.findIndex(({ id }) => id === returning.id) : -1;
  const page = index >= 0 ? Math.floor(index / pageSize) + 1 : Math.min(requested, pages);
  const visible = matches.slice((page - 1) * pageSize, page * pageSize);
  const namesakes = useMemo(
    () =>
      identityPeers(
        matches,
        ({ row }) => row.timelineId,
        ({ row }) => [row.title],
      ),
    [matches],
  );

  useLayoutEffect(() => {
    if (!state.items || !region.current) return;
    if (requested !== page) setPage(page);
    if (!returning) return;
    visit.returnTo.current = null;
    if (document.activeElement !== document.body && document.activeElement?.id !== 'main-content') return;
    const link = region.current.querySelector<HTMLAnchorElement>('a[data-video-id="' + returning.id + '"]');
    (link ?? region.current).focus({ preventScroll: true });
    (link ?? region.current).scrollIntoView({ block: 'nearest' });
  }, [state.items, returning, visit.returnTo, requested, page]);

  return (
    <div
      ref={region}
      tabIndex={-1}
      className="min-w-0 space-y-2 rounded-sm text-sm focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {((state.items?.length ?? 0) > pageSize || query) && (
          <Input
            type="search"
            aria-label={t.filter}
            placeholder={t.filter}
            autoComplete="off"
            className="ui-control max-w-sm"
            value={query}
            maxLength={160}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        )}
        {state.sync}
      </div>
      {state.feedback}
      {state.items && !matches.length && (
        <p className="text-muted-foreground">{state.items.length ? t.noMatch : t.empty}</p>
      )}
      {visible.length > 0 && (
        <ul className="divide-y">
          {visible.map((item, index) => {
            const { id, row } = item;
            const peers = namesakes.get(row.timelineId);
            const name = positionLabel(row, peers);
            return (
              <li key={id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5">
                <a
                  className="grid min-w-0 items-center gap-x-6 gap-y-1 rounded-sm py-1 text-start focus-visible:outline-2 focus-visible:outline-ring md:grid-cols-[minmax(0,1fr)_minmax(16rem,35%)]"
                  data-video-id={id}
                  href={savedVideoHref(row, locale)}
                  aria-label={name}
                  onClick={(event) => {
                    if (!owner.scope.current()) return event.preventDefault();
                    visit.remember(event, { id, index, filter: query }, page - 1);
                  }}
                >
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <bdi className="font-medium text-destination underline-offset-4 hover:underline wrap-anywhere">
                      {row.title}
                    </bdi>
                    {peers && (
                      <span className="text-xs text-muted-foreground">
                        {t.cut} <bdi>{shortenIdentifier(row.timelineId, peers)}</bdi>
                      </span>
                    )}
                  </span>
                  <ProgressRow
                    value={row.positionMs / row.durationMs}
                    label={videoTime(row.positionMs) + ' / ' + videoTime(row.durationMs)}
                  />
                </a>
                <Button
                  type="button"
                  aria-label={t.clear + ' · ' + name}
                  title={t.clear}
                  variant="ghost"
                  size="icon-sm"
                  className="ui-touch-target text-muted-foreground"
                  disabled={state.busy}
                  onClick={(event) => state.clear(event.currentTarget, item, peers)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <CataloguePageNavigation
        page={page}
        pages={pages}
        onPageChange={setPage}
        labels={{
          navigation: t.videos,
          previous: m.library_continue_previous_window(),
          next: m.library_next_page(),
          page: (page) => m.library_window_number({ page }),
        }}
      />
    </div>
  );
}
