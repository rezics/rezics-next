import { ArrowDownRight } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { feedPostByline } from './card-attribution';
import { feedCardLabel } from './card-presentation';
import { homeFeedDestination, homeFeedTitle, homeSubjectTitleLanguage } from './home-feed-destination';
import type { FeedItem } from '../pages/home-feed-read';

/** Jump to the actual row. Never persist an item ID or a private title in the URL or browser history. */
export function HomePageOutline({
  items,
  inactive,
  boundary,
  locale,
}: {
  items: readonly FeedItem[];
  inactive?: boolean;
  boundary: RefObject<HTMLElement | null>;
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const heading = m.rw_home_further_down({}, options);
  const entries = items
    .slice(1)
    .filter((item) => homeFeedDestination(item, locale))
    .slice(0, 5);
  if (entries.length < 2) return null;
  return (
    <nav aria-label={heading} inert={inactive} data-home-outline className="hidden @min-[40rem]/community-feed:block">
      <h2 className="flex min-h-11 items-center px-3 text-sm font-semibold">{heading}</h2>
      <ul className="grid min-w-0 gap-1">
        {entries.map((item) => {
          const title = homeFeedTitle(item, locale);
          const language = homeSubjectTitleLanguage(item);
          return (
            <li key={item.id} className="min-w-0">
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-full min-w-0 justify-between gap-2 rounded-md px-3 py-2 text-start whitespace-normal"
                onClick={() => {
                  const rows = boundary.current?.querySelectorAll<HTMLElement>('[data-feed-id]');
                  const row = rows && Array.from(rows).find((row) => row.dataset.feedId === item.id);
                  row?.querySelector<HTMLElement>('[data-slot="list-row-link"]')?.focus({ preventScroll: true });
                  row?.scrollIntoView?.({ block: 'start' });
                }}
              >
                <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                  <span className="text-xs font-normal text-muted-foreground">
                    {item.source === 'continue'
                      ? m.home_continue_heading({}, options)
                      : (feedPostByline(item, locale) ?? feedCardLabel(item, locale))}
                  </span>
                  <bdi className="line-clamp-2 leading-snug" lang={language}>
                    {title}
                  </bdi>
                </span>
                <ArrowDownRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
