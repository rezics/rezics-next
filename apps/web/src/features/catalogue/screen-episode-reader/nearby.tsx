import { ArrowLeft, ListVideo, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../paraglide/messages.js';
import type { PageLink } from '../../pages/shared';
import { episodeType, seasonType, wholeScreenNumber } from '../screen-episode-membership.ts';
import { useScreenReadingApplication } from '../screen-reading-application';
import { screenEpisodeSubjectHref, type ScreenEpisodeOrigin } from './navigation';
import type { ScreenParent } from './parent';
import type { NearbyEpisode } from './read';

const control =
  'ui-touch-target inline-flex max-w-full items-center gap-1.5 text-sm font-medium wrap-anywhere hover:underline underline-offset-4';
const previewLimit = 5;

/** The full parent reader owns continuation and disclosure. A preview never infers a neighbour across windows. */
function nearbyEpisodes(
  parent: ScreenParent,
  id: string,
  read: NearbyEpisode[] | undefined,
  readerSpoilerLevel: number,
) {
  if (!read) return [];
  const entries = read.filter((entry) => entry.spoilerLevel <= readerSpoilerLevel);
  const current = entries.findIndex((entry) => entry.id === id && entry.membershipId === parent.membershipId);
  if (current < 0 || entries.length < 2) return [];
  const first = Math.max(0, Math.min(current - Math.floor(previewLimit / 2), entries.length - previewLimit));
  return entries.slice(first, first + previewLimit);
}

export function ScreenParentNavigation({
  id,
  type,
  parent,
  origin,
  returnHref,
  back,
  nearby,
  locale,
  readerSpoilerLevel,
  link: Link,
}: {
  id: string;
  type: string;
  parent: ScreenParent;
  origin: ScreenEpisodeOrigin;
  returnHref: string | undefined;
  back: ReactNode;
  nearby: NearbyEpisode[] | undefined;
  locale: string;
  readerSpoilerLevel: number;
  link: PageLink;
}) {
  const { subjectHref, visitReturn } = useScreenReadingApplication();
  const o = { locale: locale as never };
  const season = parent.type === seasonType;
  const title = season ? m.screen_episode_reader_episodes_title({}, o) : m.screen_episode_reader_title({}, o);
  const parentHref = subjectHref({ id: parent.id, label: parent.label.text }, locale).href;
  const source = new URLSearchParams(origin.searchStr);
  const scope = new URLSearchParams();
  for (const key of ['realm', 'context']) {
    const value = source.get(key);
    if (value) scope.set(key, value);
  }
  const query = scope.size ? '?' + scope.toString() : '';
  const list = new URL(returnHref ?? parentHref + query, 'https://rezics.invalid');
  const parentOrigin = { pathname: list.pathname, searchStr: list.search };
  const entries = nearbyEpisodes(parent, id, nearby, readerSpoilerLevel);
  const kind = type === episodeType ? m.screen_episode_reader_episode({}, o) : m.screen_episode_reader_season({}, o);
  const numbered = (position: string) =>
    wholeScreenNumber.test(position) ? m.screen_episode_reader_numbered({ kind, position }, o) : position;
  return (
    <nav data-slot="episode-navigation" aria-label={title} className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-5">
        <h2 className="min-w-0 max-w-full text-lg font-semibold leading-snug tracking-tight wrap-anywhere sm:text-xl">
          <Link
            className="ui-touch-target inline-flex max-w-full items-center underline-offset-4 hover:underline"
            href={parentHref + query}
            lang={parent.label.lang}
          >
            {parent.label.text}
          </Link>
          {!entries.length && parent.position && (
            <span className="ms-2 text-sm font-normal tracking-normal text-muted-foreground">
              <bdi>{numbered(parent.position)}</bdi>
            </span>
          )}
        </h2>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 md:gap-x-6">
          {back ? (
            <span className="inline-flex max-w-full items-center gap-1.5">
              <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              {back}
            </span>
          ) : (
            <Link href={parentHref + query + '#screen-episode-list'} className={control}>
              <ListVideo aria-hidden className="size-4 shrink-0" />
              {title}
            </Link>
          )}
          <Link href={parentHref + '/reviews' + query} className={control}>
            <Star className="size-4 shrink-0" aria-hidden />
            {season ? m.screen_episode_reader_season_ratings({}, o) : m.screen_episode_reader_series_ratings({}, o)}
          </Link>
        </div>
      </div>
      {entries.length > 0 && (
        <ul className="grid min-w-0 gap-2 sm:flex sm:flex-wrap">
          {entries.map((entry) => {
            const selected = entry.membershipId === parent.membershipId;
            const label = entry.title || kind;
            const itemClass = cn(
              'flex min-h-11 w-full min-w-0 items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm wrap-anywhere sm:h-full sm:flex-col sm:items-start',
              selected
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
            );
            const content = (
              <>
                {entry.position && (
                  <bdi className="max-w-full shrink-0 font-medium tabular-nums max-sm:max-w-[40%]">
                    {numbered(entry.position)}
                  </bdi>
                )}
                {entry.title && (
                  <span className="line-clamp-2 min-w-0 max-w-full text-start" lang={entry.language}>
                    {entry.title}
                  </span>
                )}
              </>
            );
            return (
              <li key={entry.membershipId} className="min-w-0 sm:max-w-72 sm:flex-1 sm:basis-28">
                {selected ? (
                  <span aria-current="page" className={itemClass}>
                    {content}
                  </span>
                ) : (
                  <Link
                    href={screenEpisodeSubjectHref(entry, label, locale, parentOrigin, { subjectHref, visitReturn })}
                    className={itemClass}
                  >
                    {content}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
