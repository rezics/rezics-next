import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { CircleHelp } from 'lucide-react';
import { ContentItem } from '@rezics/ui/content-item';
import { MediaImage } from '@rezics/ui/media-image';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { initials } from '../../threads/initials';
import type { RealmDiscoverySectionProps } from './index';

function RankingHelp({ label, description }: { label: string; description: string }) {
  const id = useId();
  const container = useRef<HTMLSpanElement>(null);
  const [mode, setMode] = useState<'hover' | 'focus' | 'pinned' | null>(null);
  const open = mode !== null;
  useEffect(() => {
    const document = container.current?.ownerDocument;
    if (!open || !document) return;
    const dismissOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setMode(null);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Close the explanation before the surrounding search dialog.
      event.preventDefault();
      event.stopPropagation();
      setMode(null);
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape, true);
    };
  }, [open]);

  return (
    <span
      ref={container}
      className="inline-flex"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setMode((current) => current ?? 'hover');
      }}
      onPointerLeave={() => setMode((current) => (current === 'hover' ? null : current))}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setMode('focus');
        }}
        onBlur={() => setMode(null)}
        onClick={() => setMode((current) => (current === 'pinned' ? null : 'pinned'))}
        className="inline-grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-11"
      >
        <CircleHelp aria-hidden="true" className="size-3.5" />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute start-0 top-full z-10 w-max max-w-[min(100%,20rem)] rounded-md bg-foreground px-3 py-2 text-xs leading-relaxed text-background shadow-md"
        >
          {description}
        </span>
      )}
    </span>
  );
}

/** Public presentation only. Placements own loading, replacement, cross-page deduplication and manual retry. */
export function RealmDiscoverySection({
  sort,
  state,
  locale,
  compact = false,
  pending = false,
  retry = false,
  restart = false,
  onNext,
  onRetry,
}: RealmDiscoverySectionProps): ReactElement {
  const language = locales.find((value) => value === locale) ?? 'en';
  const options = { locale: language };
  const title =
    sort === 'all'
      ? m.realm_directory_all({}, options)
      : sort === 'popular'
        ? m.realm_discovery_popular({}, options)
        : m.realm_discovery_trending({}, options);
  const terminalEmpty = sort === 'all' ? m.realm_directory_empty : m.realm_discovery_empty;
  const avatarSize = compact ? 'size-8' : 'size-11';
  const description =
    sort === 'all'
      ? null
      : sort === 'popular'
        ? m.realm_discovery_popular_window({}, options)
        : m.realm_discovery_trending_window({}, options);
  const retryLabel = restart ? m.discovery_restart_action({}, options) : m.realm_discovery_retry({}, options);
  return (
    <section
      data-slot="realm-discovery"
      data-sort={sort}
      tabIndex={-1}
      aria-label={title}
      aria-busy={pending || state.kind === 'loading'}
      className="min-w-0 space-y-3 text-foreground"
    >
      <header className={compact ? 'relative flex items-center gap-1' : 'space-y-1'}>
        <h2 className={compact ? 'text-[13px] font-medium text-muted-foreground' : 'text-base font-semibold'}>
          {title}
        </h2>
        {description === null ? null : compact ? (
          <RankingHelp label={m.realm_discovery_ranking_help({ title }, options)} description={description} />
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
        )}
      </header>
      {state.kind === 'ready' ? (
        <>
          {state.realms.length > 0 ? (
            <ul className="space-y-1">
              {state.realms.map((realm) => (
                <ContentItem
                  key={realm.realmId}
                  title={realm.name}
                  titleDataSlot="realm-discovery-title"
                  headingLevel={3}
                  href={`/${language}/realms/${encodeURIComponent(realm.realmId)}`}
                  className={cn(
                    'items-center',
                    compact &&
                      'min-h-11 gap-3 py-1.5 sm:gap-3 sm:py-1.5 [&>[data-slot=list-row-link]]:inset-0 [&_[data-slot=realm-discovery-title]]:text-sm [&_[data-slot=realm-discovery-title]]:font-normal [&_[data-content-item-slot=preview]]:mt-0.5',
                    compact && realm.description && 'min-h-14',
                  )}
                  visual={
                    realm.avatar ? (
                      <MediaImage
                        media={realm.avatar.id}
                        width={realm.avatar.width}
                        height={realm.avatar.height}
                        variants={realm.avatar.variants}
                        placeholder={realm.avatar.placeholder}
                        src={({ media, format, width }) => coverSrc(media, format, width)}
                        alt={initials(realm.name)}
                        aria-hidden="true"
                        sizes={compact ? '32px' : '44px'}
                        frame={1}
                        className={cn(avatarSize, 'shrink-0 rounded-full [&_img]:[object-position:inherit]')}
                        style={{
                          objectPosition: realm.avatar.focalPoint
                            ? `${realm.avatar.focalPoint.x * 100}% ${realm.avatar.focalPoint.y * 100}%`
                            : undefined,
                        }}
                      />
                    ) : (
                      <span
                        data-slot="realm-discovery-initials"
                        aria-hidden="true"
                        className={cn(
                          avatarSize,
                          'grid shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold text-muted-foreground',
                        )}
                      >
                        {initials(realm.name)}
                      </span>
                    )
                  }
                  preview={
                    realm.description ? (
                      <p className="line-clamp-1 text-xs text-muted-foreground">{realm.description}</p>
                    ) : undefined
                  }
                />
              ))}
            </ul>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {state.next === null ? terminalEmpty({}, options) : m.realm_discovery_page_empty({}, options)}
            </p>
          )}
          {state.next !== null && onNext && !retry ? (
            <Button data-realm-page-action variant="outline" disabled={pending} onClick={onNext}>
              {m.realm_discovery_continue({}, options)}
            </Button>
          ) : null}
          {pending || retry ? (
            <p role="status" className="text-sm text-muted-foreground">
              {pending ? m.realm_discovery_loading({}, options) : m.realm_discovery_unavailable({}, options)}
            </p>
          ) : null}
          {retry && !pending && onRetry ? (
            <Button data-realm-page-action variant="outline" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
          {state.realms.map((realm) =>
            realm.avatar?.credit ? (
              <p key={realm.realmId} className="text-xs text-muted-foreground">
                {realm.name}: © {realm.avatar.credit.rightsHolder} ·{' '}
                <a href={realm.avatar.credit.via.url} rel="noopener noreferrer nofollow" className="underline">
                  {realm.avatar.credit.via.name}
                </a>{' '}
                · {realm.avatar.credit.license}
              </p>
            ) : null,
          )}
        </>
      ) : (
        <div className="space-y-3">
          <p role="status" className="text-sm text-muted-foreground">
            {state.kind === 'loading'
              ? m.realm_discovery_loading({}, options)
              : state.kind === 'closed'
                ? m.realm_discovery_closed({}, options)
                : m.realm_discovery_unavailable({}, options)}
          </p>
          {(state.kind === 'unavailable' || state.kind === 'restart') && onRetry ? (
            <Button data-realm-page-action variant="outline" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
