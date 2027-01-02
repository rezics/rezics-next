import { createContext, useContext, type ReactElement } from 'react';
import { CircleHelp } from 'lucide-react';
import { initials } from '@rezics/ui/avatar-initials';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { DiscoverySpotlight } from '../../discovery/discovery-spotlight';
import { DiscoveryCard } from '../../discovery/discovery-card';
import { SearchProgress } from '../../search/search-window/progress';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { PublicResultWindow } from '../../search/public-result-window';
import { realmChoiceReferences } from '../realm-place';
import type { RealmDiscoverySectionProps } from './index';
import { RealmListingStatus } from './listing-status';

/** The routed directory already names the active order in its controls. Embedded results need a visible heading. */
export const DirectoryPresentation = createContext<
  { kind: 'discovery'; zoneId: string | undefined } | { kind: 'catalogue' } | null
>(null);

function DirectorySkeleton() {
  return (
    <div aria-hidden="true" className="divide-y divide-border">
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex items-start gap-3 py-5 sm:gap-4">
          <Skeleton className="size-11 shrink-0 rounded-full motion-reduce:animate-none" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-2/5 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-4/5 motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Public presentation only. Placements own loading, replacement, cross-page deduplication and manual retry. */
export function RealmDiscoverySection({
  sort,
  state,
  locale,
  pending = false,
  retry = false,
  restart = false,
  cursor,
  onFirst,
  onNext,
  onRetry,
  renderActions,
}: RealmDiscoverySectionProps): ReactElement {
  const presentation = useContext(DirectoryPresentation);
  const directory = !!presentation;
  useLoadingFeedback(
    directory && (pending || state.kind === 'loading'),
    state.kind === 'loading' ? 'cover' : 'activity',
  );
  const language = locales.find((value) => value === locale) ?? 'en';
  const options = { locale: language };
  const scanning = state.kind === 'ready' && !state.realms.length && !!state.next && !!onNext && !retry;
  const title =
    sort === 'all'
      ? m.realm_directory_all({}, options)
      : sort === 'popular'
        ? m.realm_discovery_popular({}, options)
        : m.realm_discovery_trending({}, options);
  const period =
    sort === 'popular' ? m.realm_discovery_popular_window({}, options) : m.realm_discovery_trending_window({}, options);
  const terminalEmpty = sort === 'all' ? m.realm_directory_empty : m.realm_discovery_empty;
  const retryLabel = restart ? m.discovery_restart_action({}, options) : m.realm_discovery_retry({}, options);
  const realms = state.kind === 'ready' ? state.realms : [];
  const references = realmChoiceReferences(realms, language);
  const rows = realms.map((realm) => {
    const reference = references.get(realm.realmId);
    const href = `/${language}/realms/${encodeURIComponent(realm.realmId)}`;
    return (
      <DiscoveryCard
        key={realm.realmId}
        layout="row"
        kindLabel={m.library_following_kind_realm({}, options)}
        {...(directory && {
          className:
            'items-start py-4 sm:py-5 [&_[data-content-item-slot=preview]]:mt-1 [&_[data-content-item-slot=preview]_p]:line-clamp-3 [&_[data-content-item-slot=preview]_p]:text-sm/6',
        })}
        title={{ text: realm.name }}
        {...(reference && { reference })}
        titleDataSlot="realm-discovery-title"
        href={href}
        metadata={<RealmListingStatus visibility={realm.visibility} joinPolicy={realm.joinPolicy} locale={language} />}
        actions={realm.visibility === 'public' ? renderActions?.(realm, href) : undefined}
        introduction={{ text: realm.description }}
        avatar={{
          initials: initials(realm.name),
          fallbackDataSlot: 'realm-discovery-initials',
          ...(realm.avatar && {
            image: {
              media: realm.avatar.id,
              width: realm.avatar.width,
              height: realm.avatar.height,
              variants: realm.avatar.variants,
              placeholder: realm.avatar.placeholder,
              focalPoint: realm.avatar.focalPoint,
            },
          }),
        }}
      />
    );
  });
  return (
    <section
      data-slot="realm-discovery"
      data-sort={sort}
      tabIndex={-1}
      aria-label={title}
      aria-busy={pending || state.kind === 'loading'}
      className="min-w-0 space-y-3 wrap-anywhere text-foreground"
    >
      <header className={directory && sort === 'all' ? 'sr-only' : 'flex items-center gap-1'}>
        <h2 className={directory ? 'sr-only' : 'text-base font-semibold'}>{title}</h2>
        {directory && sort !== 'all' ? <p className="text-sm leading-relaxed text-muted-foreground">{period}</p> : null}
        {sort === 'all' ? null : (
          <Popover key={sort}>
            <PopoverTrigger
              aria-label={m.board_feed_order_help({}, options)}
              openOnHover
              render={<Button type="button" variant="ghost" size="icon-sm" className="ui-touch-target" />}
            >
              <CircleHelp aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent align="start" className="max-w-[calc(100vw-2rem)]">
              <PopoverTitle>{title}</PopoverTitle>
              <PopoverDescription>{directory ? m.realm_directory_ranked({}, options) : period}</PopoverDescription>
            </PopoverContent>
          </Popover>
        )}
      </header>
      {state.kind === 'ready' ? (
        <>
          {scanning && onNext ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
              <SearchProgress
                key={sort}
                receipt={state.next}
                progress={m.realm_discovery_loading({}, options)}
                limit={32}
                suspended={pending}
                locale={language}
                read={onNext}
              />
            </div>
          ) : (
            !(retry && !state.realms.length) && (
              <PublicResultWindow
                locale={language}
                state={
                  state.realms.length
                    ? {
                        kind: 'results',
                        rows:
                          presentation?.kind === 'discovery' ? (
                            <DiscoverySpotlight
                              kind="realms"
                              locale={language}
                              zoneId={presentation.zoneId}
                              items={rows}
                            />
                          ) : (
                            <ul className={directory ? 'divide-y divide-border border-y border-border' : 'space-y-1'}>
                              {rows}
                            </ul>
                          ),
                      }
                    : {
                        kind: state.next === null ? 'empty' : 'sparse',
                        title:
                          state.next === null ? terminalEmpty({}, options) : m.realm_discovery_page_empty({}, options),
                      }
                }
              />
            )
          )}
          {!retry && !scanning && ((state.next && onNext) || (cursor && onFirst)) ? (
            <div data-realm-page-action={state.next && onNext ? 'next' : 'first'}>
              <VisitedPageNavigation
                section={title}
                current={cursor}
                offered={onNext ? state.next : null}
                locale={language}
                busy={pending}
                onSelect={(target) => (target ? onNext?.() : onFirst?.())}
              />
            </div>
          ) : null}
          {!scanning && (pending || retry) ? (
            <p role="status" className="text-sm text-muted-foreground">
              {pending ? m.realm_discovery_loading({}, options) : m.realm_discovery_unavailable({}, options)}
            </p>
          ) : null}
          {retry && !pending && onRetry ? (
            <Button className="ui-control" data-realm-page-action variant="outline" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
        </>
      ) : (
        <div className={directory ? 'space-y-3 border-t border-border py-6' : 'space-y-3'}>
          {directory && state.kind === 'loading' ? <DirectorySkeleton /> : null}
          <p
            role="status"
            className={directory && state.kind === 'loading' ? 'sr-only' : 'text-sm text-muted-foreground'}
          >
            {state.kind === 'loading'
              ? m.realm_discovery_loading({}, options)
              : state.kind === 'closed'
                ? m.realm_discovery_closed({}, options)
                : m.realm_discovery_unavailable({}, options)}
          </p>
          {(state.kind === 'unavailable' || state.kind === 'restart') && onRetry ? (
            <Button className="ui-control" data-realm-page-action variant="outline" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
