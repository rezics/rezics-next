import { useRouter } from '@tanstack/react-router';
import { createContext, useContext } from 'react';
import { type identifierPreview, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { economyHref, type EconomyDestination } from './address';
import type { EconomyAdmission } from './native';

export type EconomyPreview = ReturnType<typeof identifierPreview>;
declare module '@tanstack/react-router' {
  interface HistoryState {
    economyPreview?: EconomyPreview;
  }
}

/** A display hint for one exact reference. Navigation never carries the rest of a private page. */
export const EconomyPreviewContext = createContext<EconomyPreview | undefined>(undefined);

type VisiblePage = 'giveaways' | 'inventory' | 'wallet' | 'spot' | 'items' | 'prediction' | 'auctions';

export function EconomyFrame({
  current,
  locale,
  admission,
  selected,
  refresh,
  refreshing,
  preview,
  children,
}: {
  current: VisiblePage;
  locale: string;
  admission?: EconomyAdmission;
  selected?: boolean;
  refresh?: () => void;
  refreshing?: boolean;
  preview?: EconomyPreview | undefined;
  children: ReactNode;
}) {
  const labels = {
    giveaways: m.giveaway_title,
    inventory: m.economy_inventory,
    wallet: m.economy_wallet,
    spot: m.economy_spot,
    items: m.economy_items,
    prediction: m.economy_prediction,
    auctions: m.economy_auctions,
  };
  const admitted = (['giveaways', 'inventory', 'wallet', 'spot', 'items', 'auctions'] as const).filter(
    (page) => admission?.[page],
  );
  const pages = admitted.filter((page) => page !== current || selected);
  return (
    <article className="@container mx-auto w-full min-w-0 max-w-6xl space-y-6 pb-12 wrap-anywhere">
      <header className="space-y-3">
        {admission && (
          <a
            className="inline-flex ui-control items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline"
            href={`/${locale}/settings#account`}
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            {m.payment_methods_back()}
          </a>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading>{labels[current]()}</PageHeading>
          {refresh && (
            <Button
              className="ui-control-sm"
              size="sm"
              variant="outline"
              type="button"
              onClick={refresh}
              aria-disabled={refreshing}
              aria-busy={refreshing}
            >
              <RefreshCw aria-hidden="true" className={refreshing ? 'motion-safe:animate-spin' : ''} />
              {m.economy_refresh()}
            </Button>
          )}
        </div>
        {pages.length > 0 && (
          <nav aria-label={m.economy_navigation()} className="flex flex-wrap gap-x-5 text-sm font-medium">
            {pages.map((page) => (
              <a
                key={page}
                className="inline-flex ui-control items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
                href={economyHref(
                  locale,
                  page === 'wallet' || page === 'inventory' || page === 'giveaways'
                    ? { kind: page, search: {} }
                    : { kind: 'market', search: page === 'spot' ? {} : { panel: page } },
                )}
              >
                {current === page && <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />}
                {current === page ? m.economy_overview({ page: labels[page]() }) : labels[page]()}
              </a>
            ))}
          </nav>
        )}
      </header>
      <EconomyPreviewContext value={preview}>{children}</EconomyPreviewContext>
    </article>
  );
}

export function EconomyLink({
  href,
  children,
  current,
  preview,
  className,
}: {
  href: string;
  children: ReactNode;
  current?: boolean;
  preview?: EconomyPreview | undefined;
  className?: string;
}) {
  const router = useRouter({ warn: false });
  return (
    <a
      aria-current={current ? 'page' : undefined}
      className={
        className ??
        'ui-touch-target inline-flex items-center wrap-anywhere font-medium underline! decoration-muted-foreground underline-offset-4 hover:decoration-current aria-[current=page]:font-bold aria-[current=page]:decoration-2'
      }
      href={href}
      onClick={(event) => {
        if (
          !router ||
          !preview ||
          preview.text === shortenIdentifier(preview.value) ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        void router.navigate({ href, state: { economyPreview: preview } });
      }}
    >
      {children}
    </a>
  );
}

export function EconomyDirectory({
  id,
  title,
  actions,
  children,
}: {
  id: string;
  title: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="@container/ledger min-w-0 scroll-mt-[var(--shell-header-height,0px)]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b pb-2">
        <h2
          id={id}
          data-economy-heading
          tabIndex={-1}
          className="scroll-mt-[var(--shell-header-height,0px)] py-1 wrap-anywhere text-lg font-semibold tracking-tight"
        >
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function EconomySection({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section
      aria-label={title}
      className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-3 border-t pt-4"
    >
      <h2
        id={id}
        data-economy-heading={id ? true : undefined}
        tabIndex={id ? -1 : undefined}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-lg font-semibold tracking-tight"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

export function EconomyFacts({ entries }: { entries: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-2 text-sm">
      {entries.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="min-w-0 text-end wrap-anywhere font-medium tabular-nums [&_code]:text-xs">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function economyTimeText(
  time: string,
  locale: string,
  timeZone?: string,
  timeStyle: 'short' | 'medium' = 'short',
) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle,
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(time));
}

export function EconomyTime({
  time,
  locale,
  timeZone,
  timeStyle,
}: {
  time: string;
  locale: string;
  timeZone?: string;
  timeStyle?: 'short' | 'medium';
}) {
  return <time dateTime={time}>{economyTimeText(time, locale, timeZone, timeStyle)}</time>;
}

export function EconomyNotice({
  kind,
  retry,
  restart,
  message,
}: {
  kind: 'loading' | 'denied' | 'missing' | 'unavailable';
  retry?: (() => void) | undefined;
  restart?: string;
  message?: string | undefined;
}) {
  const label = {
    loading: m.economy_loading,
    denied: m.economy_denied,
    missing: m.economy_missing,
    unavailable: m.economy_unavailable,
  }[kind]();
  return (
    <div className="space-y-3" role={kind === 'loading' ? 'status' : 'alert'}>
      <p>{message ?? label}</p>
      {kind === 'loading' && (
        <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-12 rounded-md bg-muted" />
          ))}
        </div>
      )}
      {kind === 'unavailable' && retry && (
        <Button className="ui-control-sm" size="sm" variant="outline" onClick={retry}>
          {m.economy_retry()}
        </Button>
      )}
      {kind === 'missing' && restart && <EconomyLink href={restart}>{m.economy_first_page()}</EconomyLink>}
    </div>
  );
}

export function PageMoves({
  locale,
  first,
  next,
  section,
}: {
  locale: string;
  first?: EconomyDestination | undefined;
  next?: EconomyDestination | undefined;
  section?: { id: string; title: string } | undefined;
}) {
  const preview = useContext(EconomyPreviewContext);
  const selection = (destination: EconomyDestination) =>
    destination.kind === 'market' && destination.search.item === preview?.value ? preview : undefined;
  if (!first && !next) return null;
  const suffix = section ? `#${section.id}` : '';
  const links = (
    <>
      {first && (
        <EconomyLink href={economyHref(locale, first) + suffix} preview={selection(first)}>
          {m.economy_first_page()}
        </EconomyLink>
      )}
      {next && (
        <EconomyLink href={economyHref(locale, next) + suffix} preview={selection(next)}>
          {m.economy_next_page()}
        </EconomyLink>
      )}
    </>
  );
  const className = 'flex flex-wrap gap-x-5 gap-y-2 py-2 text-sm [&_a]:inline-flex [&_a]:min-h-8 [&_a]:items-center';
  return section ? (
    <nav aria-label={section.title} className={className}>
      {links}
    </nav>
  ) : (
    <div className={className}>{links}</div>
  );
}
