import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, ListVideo, Star } from 'lucide-react';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import type { SubjectRead } from '@rezics/client';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../../../media/cover-src';
import { MediaSequence, type SequenceItem } from '../../../media/sequence';
import { selectSequenceLink } from '../../../media/sequence-navigation';
import { m } from '../../../paraglide/messages.js';
import { firstCursorPage, nextCursorPage, type CursorPage } from '../../../search/visited-pages';
import { useSequencePanel } from '../../../video/sequence-panel';
import type { PageLink } from '../../pages/shared';
import { episodeType, seasonType, wholeScreenNumber } from '../screen-episode-membership.ts';
import { useScreenReadingApplication } from '../screen-reading-application';
import {
  SCREEN_EPISODE_CURSOR,
  SCREEN_EPISODE_VISIT_LIMIT,
  screenEpisodeSubjectHref,
  type ScreenEpisodeOrigin,
} from './navigation';
import type { ParentWindow, ScreenParent } from './parent';
import type { EpisodeWindow, NearbyEpisode } from './read';

const control =
  'ui-touch-target min-h-10 inline-flex max-w-full items-center gap-1.5 text-sm font-medium wrap-anywhere hover:underline underline-offset-4';
type Subject = Pick<SubjectRead['subject'], 'id' | 'type'>;

/** Only opaque addresses outlive a page turn. The profile reader owns the single current body. */
export function useEpisodePages(scope: string, address: string, origin: ParentWindow | undefined) {
  const initial = () => ({ scope, address, pages: firstCursorPage(origin?.cursor), target: origin });
  const [trail, setTrail] = useState(initial);
  const cursor = trail.pages.at(-1)?.cursor;
  if (scope !== trail.scope || address !== trail.address) {
    const samePage = scope === trail.scope && origin && origin.id === trail.target?.id && origin.cursor === cursor;
    setTrail(samePage ? { ...initial(), pages: trail.pages } : initial());
  }
  return {
    target: trail.target,
    browsing: cursor !== origin?.cursor,
    pages: trail.pages,
    reset() {
      setTrail(initial());
    },
    move(parent: ScreenParent, pages: CursorPage[]) {
      const cursor = pages.at(-1)?.cursor;
      setTrail({
        scope,
        address,
        pages: pages.slice(-SCREEN_EPISODE_VISIT_LIMIT),
        target: { id: parent.id, membershipId: parent.membershipId, ...(cursor ? { cursor } : {}) },
      });
    },
  };
}

type Paging = ReturnType<typeof useEpisodePages>;

function EpisodePager({
  paging,
  parent,
  page,
  locale,
  pending,
  retry,
}: {
  paging: Paging;
  parent: ScreenParent;
  page: EpisodeWindow | undefined;
  locale: string;
  pending: boolean;
  retry: (() => void) | undefined;
}) {
  const { pages } = paging;
  const cursor = pages.at(-1)?.cursor;
  const next = page?.next ? nextCursorPage(pages, page.next) : undefined;
  const o = { locale: locale as never };
  const previous = pages.length > 1;
  return (
    <div
      className="flex shrink-0 items-center justify-between gap-3 border-t px-4 text-sm empty:hidden"
      onClickCapture={(event) => {
        // The page button may disappear after a successful move.
        event.currentTarget.closest<HTMLElement>('[data-watch-panel]')?.focus({ preventScroll: true });
      }}
    >
      {cursor && (
        <button
          type="button"
          className={control}
          onClick={() => paging.move(parent, previous ? pages.slice(0, -1) : firstCursorPage())}
        >
          {previous ? m.screen_episode_reader_previous({}, o) : m.screen_episode_reader_start({}, o)}
        </button>
      )}
      {pending && !page && (
        <span role="status" className="py-3">
          {m.candidate_loading({}, o)}
        </span>
      )}
      {!pending && !page && retry && (
        <button type="button" className={control} onClick={retry}>
          {m.status_retry({}, o)}
        </button>
      )}
      {next ? (
        <button type="button" className={control + ' ms-auto'} onClick={() => paging.move(parent, next)}>
          {m.screen_episode_reader_continue({}, o)}
        </button>
      ) : page?.next ? (
        <span role="status">{m.screen_episode_reader_cycle({}, o)}</span>
      ) : null}
    </div>
  );
}

export function ScreenParentNavigation({
  subject,
  parent,
  origin,
  returnHref,
  back,
  nearby,
  paging,
  pending,
  retry,
  locale,
  readerSpoilerLevel,
  suitability,
  discussion,
  link: Link,
}: {
  subject: Subject;
  parent: ScreenParent;
  origin: ScreenEpisodeOrigin;
  returnHref: string | undefined;
  back: ReactNode;
  nearby: EpisodeWindow | undefined;
  paging: Paging | undefined;
  pending: boolean;
  retry: (() => void) | undefined;
  locale: string;
  readerSpoilerLevel: number;
  suitability: 'blur' | 'show';
  discussion: ReactNode;
  link: PageLink;
}) {
  const hrefs = useScreenReadingApplication();
  const router = useRouter({ warn: false });
  const o = { locale: locale as never };
  const season = parent.type === seasonType;
  const title = season ? m.screen_episode_reader_episodes_title({}, o) : m.screen_episode_reader_title({}, o);
  const parentHref = hrefs.subjectHref({ id: parent.id, label: parent.label.text }, locale).href;
  const source = new URLSearchParams(origin.searchStr);
  const scope = new URLSearchParams();
  for (const key of ['realm', 'context']) {
    const value = source.get(key);
    if (value) scope.set(key, value);
  }
  const query = scope.size ? '?' + scope.toString() : '';
  const list = new URL(returnHref ?? parentHref + query, 'https://rezics.invalid');
  const visible = (entry: NearbyEpisode) => entry.spoilerLevel <= readerSpoilerLevel;
  const selected = (entry: NearbyEpisode) => entry.id === subject.id && entry.membershipId === parent.membershipId;
  const entries = nearby?.entries.filter(visible) ?? [];
  const canBrowse = !!(
    (pending && subject.type === episodeType) ||
    paging?.browsing ||
    (nearby && (entries.length > 1 || nearby.next || nearby.cursor || (entries.length && !entries.some(selected))))
  );
  const panel = useSequencePanel(canBrowse ? title : undefined, locale);
  useLayoutEffect(() => {
    if (!panel.open && paging?.browsing) paging.reset();
  }, [panel.open, paging]);
  if (nearby?.cursor) list.searchParams.set(SCREEN_EPISODE_CURSOR, nearby.cursor);
  else list.searchParams.delete(SCREEN_EPISODE_CURSOR);
  const parentOrigin = { pathname: list.pathname, searchStr: list.search };
  const kind =
    subject.type === episodeType ? m.screen_episode_reader_episode({}, o) : m.screen_episode_reader_season({}, o);
  const numbered = (position: string) =>
    wholeScreenNumber.test(position) ? m.screen_episode_reader_numbered({ kind, position }, o) : position;
  function episode(entry: NearbyEpisode): SequenceItem {
    const label = entry.title || kind;
    return {
      key: entry.membershipId,
      current: selected(entry) ? 'page' : undefined,
      title: entry.title && <span lang={entry.language}>{entry.title}</span>,
      marker: entry.position && numbered(entry.position),
      thumbnail: entry.cover && (
        <Cover
          subject={{ id: entry.id, title: label, types: [episodeType] }}
          cover={entry.cover}
          size="fill"
          ratio="16:9"
          src={coverSrc}
          suitability={suitability}
          decorative
          labels={{
            reveal: m.subject_cover_reveal({}, o),
            withheld: m.subject_cover_withheld({}, o),
            credit: m.subject_cover_credit({}, o),
            via: m.subject_cover_via({}, o),
          }}
        />
      ),
      action: {
        href: screenEpisodeSubjectHref(entry, label, locale, parentOrigin, hrefs),
        onClick(event) {
          if (router) selectSequenceLink(router, event, selected(entry));
        },
      },
    };
  }
  const strip = canBrowse && !panel.open && entries.some(selected);
  const sequence = (
    <MediaSequence
      key={nearby?.cursor ?? ''}
      label={title}
      locale={locale}
      items={entries}
      strategy={episode}
      strip={!panel.open}
      visible={panel.visible}
      slot={panel.open ? 'episode-list' : 'episode-strip'}
    />
  );
  return (
    <>
      <nav data-slot="episode-navigation" aria-label={title} className="min-w-0 space-y-2">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 md:flex md:flex-wrap">
          <h2 className="inline-flex min-w-0 max-w-full items-center gap-x-3 text-lg font-semibold leading-snug tracking-tight sm:text-xl">
            {canBrowse && !panel.open && <span className="shrink-0">{title}</span>}
            <Link
              className="inline-flex min-w-0 min-h-10 items-center text-sm font-medium tracking-normal text-muted-foreground underline-offset-4 hover:underline"
              href={parentHref + query}
              lang={parent.label.lang}
            >
              <span className="truncate">{parent.label.text}</span>
            </Link>
            {!strip && parent.position && (
              <bdi className="shrink-0 text-sm font-normal tracking-normal text-muted-foreground">
                {numbered(parent.position)}
              </bdi>
            )}
          </h2>
          <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-4 text-muted-foreground md:ms-auto md:gap-x-6">
            {back ? (
              <span className="inline-flex max-w-full items-center gap-1.5">
                <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                {back}
              </span>
            ) : (
              !canBrowse && (
                <Link href={parentHref + query + '#screen-episode-list'} className={control}>
                  <ListVideo aria-hidden className="size-4 shrink-0" />
                  {title}
                </Link>
              )
            )}
            <Link href={parentHref + '/reviews' + query} className={control}>
              <Star className="size-4 shrink-0" aria-hidden />
              {season ? m.screen_episode_reader_season_ratings({}, o) : m.screen_episode_reader_series_ratings({}, o)}
            </Link>
          </div>
          {panel.trigger}
        </div>
        {strip && sequence}
      </nav>
      <div
        className={
          panel.inline
            ? 'grid min-w-0 items-start gap-6 @min-[48rem]/watch:grid-cols-[minmax(0,1fr)_clamp(19rem,31cqi,24rem)]'
            : 'contents'
        }
      >
        {panel.render(
          <>
            {entries.length
              ? sequence
              : nearby && (
                  <p role="status" className="flex-1 px-4 py-3 text-sm text-muted-foreground">
                    {m.screen_episode_reader_withheld({}, o)}
                  </p>
                )}
            {paging && (
              <EpisodePager
                paging={paging}
                parent={parent}
                page={nearby}
                locale={locale}
                pending={pending}
                retry={retry}
              />
            )}
          </>,
        )}
        {discussion && (
          <div className="min-w-0 @min-[48rem]/watch:col-start-1 @min-[48rem]/watch:row-start-1">{discussion}</div>
        )}
      </div>
    </>
  );
}
