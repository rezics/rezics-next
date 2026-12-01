import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { economyHref, type EconomyDestination } from './address';
import type { EconomyAdmission } from './native';

type VisiblePage = 'wallet' | 'spot' | 'items' | 'prediction' | 'auctions';

export function EconomyFrame({
  current,
  locale,
  admission,
  children,
}: {
  current: VisiblePage;
  locale: string;
  admission?: EconomyAdmission;
  children: ReactNode;
}) {
  const heading = {
    wallet: m.economy_wallet,
    spot: m.economy_spot,
    items: m.economy_items,
    prediction: m.economy_prediction,
    auctions: m.economy_auctions,
  }[current]();
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 pb-12 sm:px-6">
      {admission && (
        <nav aria-label={m.economy_navigation()} className="flex flex-wrap gap-2">
          {admission.wallet && (
            <PageLink current={current === 'wallet'} href={economyHref(locale, { kind: 'wallet', search: {} })}>
              {m.economy_wallet()}
            </PageLink>
          )}
          {admission.spot && (
            <PageLink current={current === 'spot'} href={economyHref(locale, { kind: 'market', search: {} })}>
              {m.economy_spot()}
            </PageLink>
          )}
          {admission.items && (
            <PageLink
              current={current === 'items'}
              href={economyHref(locale, { kind: 'market', search: { panel: 'items' } })}
            >
              {m.economy_items()}
            </PageLink>
          )}
          {admission.auctions && (
            <PageLink
              current={current === 'auctions'}
              href={economyHref(locale, { kind: 'market', search: { panel: 'auctions' } })}
            >
              {m.economy_auctions()}
            </PageLink>
          )}
        </nav>
      )}
      <PageHeading>{heading}</PageHeading>
      {children}
    </div>
  );
}

function PageLink({ current, href, children }: { current: boolean; href: string; children: ReactNode }) {
  return (
    <a
      className={buttonVariants({ size: 'sm', variant: current ? 'secondary' : 'ghost' })}
      href={href}
      aria-current={current ? 'page' : undefined}
    >
      {children}
    </a>
  );
}

export function EconomyLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="wrap-anywhere text-accent-foreground underline! underline-offset-4" href={href}>
      {children}
    </a>
  );
}

export function EconomySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function EconomyFacts({ entries }: { entries: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
      {entries.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="wrap-anywhere tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EconomyTime({
  time,
  locale,
  timeZone,
  timeStyle = 'short',
}: {
  time: string;
  locale: string;
  timeZone?: string;
  timeStyle?: 'short' | 'medium';
}) {
  return (
    <time dateTime={time}>
      {new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle,
        ...(timeZone ? { timeZone } : {}),
      }).format(new Date(time))}
    </time>
  );
}

export function EconomyNotice({
  kind,
  retry,
  restart,
}: {
  kind: 'loading' | 'denied' | 'missing' | 'unavailable';
  retry?: (() => void) | undefined;
  restart?: string;
}) {
  const message = {
    loading: m.economy_loading,
    denied: m.economy_denied,
    missing: m.economy_missing,
    unavailable: m.economy_unavailable,
  }[kind]();
  return (
    <div
      className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground sm:p-5"
      role={kind === 'loading' ? 'status' : 'alert'}
    >
      <p>{message}</p>
      {kind === 'unavailable' && retry && (
        <Button size="sm" variant="outline" onClick={retry}>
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
  if (!first && !next) return null;
  const suffix = section ? `#${section.id}` : '';
  const links = (
    <>
      {first && <EconomyLink href={economyHref(locale, first) + suffix}>{m.economy_first_page()}</EconomyLink>}
      {next && <EconomyLink href={economyHref(locale, next) + suffix}>{m.economy_next_page()}</EconomyLink>}
    </>
  );
  const className = 'flex flex-wrap gap-x-5 gap-y-2 py-2 text-sm';
  return section ? (
    <nav aria-label={section.title} className={className}>
      {links}
    </nav>
  ) : (
    <div className={className}>{links}</div>
  );
}
