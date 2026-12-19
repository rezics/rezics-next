import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { cn } from '@rezics/ui/utils';
import { recentBrowserHref, recentHistoryDestination } from './recent-replay';
import { locales } from '../paraglide/runtime.js';
import { CurrentTrendingSearches } from './trending-section';
import { ChevronRight, Clock, UserRound, X } from 'lucide-react';
import { useCallback, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { RecentEntry, RecentHistory } from './recent-history';
import { SearchRealmDiscoverySection, type SearchRealmDiscoveryLoader } from './realm-discovery-section';
import { useHistoryRemovalFocus } from './history-removal-focus';
import { useHistoryRetryFocus } from './history-retry-focus';

export type SearchRealmDiscovery = { id: string; name: string; description: string; href: string; avatar?: string };
/** Legacy caller shape retained for compatibility. Realm arrays cannot establish native discovery authority. */
export type SearchDiscovery = {
  popularRealms?: readonly SearchRealmDiscovery[];
  trendingQueries?: readonly string[];
  trendingRealms?: readonly SearchRealmDiscovery[];
};
const rowClass = cn(
  buttonVariants({ variant: 'ghost' }),
  'h-auto min-w-0 flex-1 justify-start gap-3 rounded-xl px-3 py-1 whitespace-normal text-start',
);
export function RecentPanel({
  expanded = true,
  history,
  recent,
  onSelect,
  loadRealmDiscovery,
  onQuery,
  language = 'en',
  global = true,
  query = '',
}: {
  expanded?: boolean;
  language?: string;
  global?: boolean;
  query?: string;
  history?: RecentHistory | undefined;
  recent?: React.ReactNode;
  onSelect?: ((entry: RecentEntry) => void) | undefined;
  discovery?: SearchDiscovery | undefined;
  loadRealmDiscovery?: SearchRealmDiscoveryLoader | undefined;
  onQuery?: ((query: string) => void) | undefined;
}) {
  const [shown, setShown] = useState(expanded);
  const [all, setAll] = useState(false);
  const entries = history?.entries ?? [];
  const visibleEntries = entries.slice(0, all ? 32 : 5);
  const [announcement, setAnnouncement] = useState('');
  const announce = useCallback((message: string) => setAnnouncement(message), []);
  const focusCandidates = entries.slice(0, (all ? 32 : 5) + 1);
  const focus = useHistoryRemovalFocus(entries, focusCandidates, announce, history?.owner);
  const retry = useHistoryRetryFocus(
    focus.regionRef,
    history?.owner,
    history?.sync === 'pending' && !history.failure,
    history?.failure ?? history?.sync,
  );
  const options = { locale: language as never };
  const status =
    history?.failure === 'conflict'
      ? m.search_history_conflict({}, options)
      : history?.failure === 'unavailable'
        ? m.search_history_offline({}, options)
        : history?.persistence === 'unavailable'
          ? m.shell_account_unavailable({}, options)
          : history?.sync === 'pending'
            ? m.header_search_history_pending({}, options)
            : undefined;
  // Keep rendered discovery through the exit animation. A chunk arriving during dismissal cannot start it.
  if (expanded && !shown) setShown(true);
  if (!shown) return null;
  return (
    <div data-search-discovery className="p-1">
      {recent ?? (
        <section
          ref={focus.regionRef}
          tabIndex={-1}
          aria-label={all ? m.header_search_history({}, options) : m.header_search_recent({}, options)}
          className="space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 ps-3">
            <h2 className="font-semibold wrap-anywhere">
              {all ? m.header_search_history({}, options) : m.header_search_recent({}, options)}
            </h2>
            {all && (
              <a
                href={`/${locales.find((locale) => locale === language) ?? 'en'}/search/history`}
                className={buttonVariants({ variant: 'link', size: 'sm', className: 'ui-touch-target' })}
              >
                {m.search_history_manage({}, options)}
              </a>
            )}
            <Button
              type="button"
              variant="ghost"
              className="ui-touch-target h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere"
              aria-expanded={all}
              onClick={() => setAll(!all)}
            >
              {all ? m.header_search_recent({}, options) : m.header_search_history({}, options)}
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          {status && <p className="px-3 text-xs text-muted-foreground">{status}</p>}
          {history?.failure && history.retry && (
            <Button
              ref={retry.reloadRef}
              type="button"
              variant="ghost"
              size="sm"
              className="ui-touch-target"
              onClick={(event) => {
                retry.requestReloadFocus(event.currentTarget);
                history.retry?.();
              }}
            >
              {m.search_history_reload({}, options)}
            </Button>
          )}
          {entries.length ? (
            <ul ref={focus.listRef}>
              {visibleEntries.map((entry, index) => {
                const name = entry.query || entry.scope?.name || '';
                const destination = recentHistoryDestination(entry, locales);
                const scoped = Boolean(entry.scope);
                const Tag = scoped && destination ? 'a' : 'button';
                const href = scoped && destination ? recentBrowserHref(language, destination) : undefined;
                return (
                  <li key={entry.id} className="flex items-center gap-1">
                    <Tag
                      type={Tag === 'button' ? 'button' : undefined}
                      href={href}
                      disabled={Tag === 'button' && scoped}
                      className={cn(rowClass, entry.query && entry.scope ? 'min-h-14' : 'ui-touch-target min-h-9')}
                      onClick={(event) => {
                        if (history?.owner && !history.owner()) {
                          event.preventDefault();
                          return;
                        }
                        if (
                          entry.scope &&
                          destination &&
                          entry.query &&
                          onSelect &&
                          event.button === 0 &&
                          !event.ctrlKey &&
                          !event.metaKey &&
                          !event.shiftKey &&
                          !event.altKey
                        ) {
                          event.preventDefault();
                          onSelect({ ...entry, scope: { ...entry.scope, searchAction: `/${language}${destination}` } });
                        } else if (scoped && destination)
                          history?.remember(entry.query, entry.scope, entry.languages, entry.syntax);
                        else if (!scoped) onSelect?.(entry);
                      }}
                    >
                      {entry.scope ? (
                        <Avatar aria-hidden="true" className="size-9">
                          {entry.scope.image && <AvatarImage alt="" src={entry.scope.image} />}
                          <AvatarFallback>
                            <UserRound className="size-4" />
                          </AvatarFallback>
                        </Avatar>
                      ) : (
                        <Clock aria-hidden="true" className="mx-2 shrink-0 text-muted-foreground" />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate">
                          {entry.query || entry.scope?.name || m.search_history_unavailable({}, options)}
                        </span>
                        {entry.query && entry.scope ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {entry.scope.name || m.search_history_unavailable({}, options)}
                          </span>
                        ) : null}
                      </span>
                    </Tag>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="ui-touch-target"
                      aria-label={m.header_search_remove_recent({ name }, options)}
                      data-history-action=""
                      data-history-id={entry.id}
                      onClick={(event) => {
                        focus.requestRemove(
                          entry.id,
                          index,
                          event.currentTarget,
                          m.search_history_management_removed({ name }, options),
                        );
                        history?.remove(entry.id);
                      }}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : status ? null : (
            <p className="px-3 py-4 text-sm text-muted-foreground">{m.header_search_recent_empty({}, options)}</p>
          )}
          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
        </section>
      )}
      {global ? <CurrentTrendingSearches language={language} onSelect={onQuery} /> : null}
      {global ? (
        <div className="px-3 pt-5">
          <SearchRealmDiscoverySection
            key={JSON.stringify([language, query])}
            locale={language}
            load={loadRealmDiscovery}
          />
        </div>
      ) : null}
    </div>
  );
}
