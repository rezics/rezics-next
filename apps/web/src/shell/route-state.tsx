import { useEffect, useRef, type ReactNode } from 'react';
import { CircleAlert, House, LockKeyhole, RotateCw, Search, SearchX } from 'lucide-react';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia } from '@rezics/ui/shadcn/empty';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { PageHeading } from './page-heading';

export type RouteStateKind = 'missing' | 'closed' | 'error' | 'unavailable';
export const routeStateControl = 'h-auto min-h-11 max-w-full whitespace-normal break-words text-center';

/** Route content uses the shared Empty slots; AppShell owns main, skip navigation and providers. */
export function RouteState({
  kind = 'error',
  heading,
  message,
  onRetry,
  retrying = false,
  retryFailed = false,
  recovery,
  retryDisabled = false,
  retryHref,
  returnHref,
  signInHref,
  locale: suppliedLocale,
}: {
  kind?: RouteStateKind;
  locale?: Locale;
  heading?: string;
  message?: string;
  onRetry?: (() => void) | undefined;
  retryHref?: string;
  returnHref?: string;
  signInHref?: string;
  retrying?: boolean | undefined;
  retryFailed?: boolean;
  recovery?: ReactNode;
  retryDisabled?: boolean;
}) {
  const locale = suppliedLocale ?? getLocale();
  const Icon = kind === 'closed' ? LockKeyhole : kind === 'missing' ? SearchX : CircleAlert;
  const title =
    heading ??
    (kind === 'closed'
      ? m.platform_closed_heading({}, { locale })
      : kind === 'missing'
        ? m.not_found_heading({}, { locale })
        : kind === 'unavailable'
          ? m.dependency_unavailable_heading({}, { locale })
          : m.error_heading({}, { locale }));
  const description =
    message ??
    (kind === 'closed'
      ? m.platform_closed_message({}, { locale })
      : kind === 'missing'
        ? m.not_found_message({}, { locale })
        : kind === 'unavailable'
          ? m.dependency_unavailable_message({}, { locale })
          : m.route_error_description({}, { locale }));
  const home = `/${locale}`;
  const search = `${home}/search`;
  const previous = returnHref !== home && returnHref !== search ? returnHref : undefined;
  const hasRetry = Boolean(retryHref || onRetry);
  const primary = hasRetry
    ? 'retry'
    : signInHref
      ? 'sign-in'
      : previous
        ? 'return'
        : kind === 'missing'
          ? 'search'
          : 'home';
  const action = (name: 'sign-in' | 'return' | 'home' | 'search') =>
    cn(buttonVariants({ variant: primary === name ? 'default' : 'outline' }), routeStateControl);
  const retry = useRef<HTMLButtonElement>(null);
  // A retry can replace the outlet. Never take focus back from another destination.
  useEffect(() => {
    const main = document.getElementById('main-content');
    const active = document.activeElement;
    if (active !== document.body && active !== main) return;
    if (retryFailed && retry.current && !retry.current.disabled) retry.current.focus({ preventScroll: true });
    else if (active === document.body) main?.focus({ preventScroll: true });
  }, [retryFailed, retrying]);
  return (
    <section data-route-state={kind} className="mx-auto w-full min-w-0 py-4 md:py-10">
      <Empty className="rounded-none p-0 md:min-h-72 md:p-6">
        <EmptyHeader className="max-w-xl gap-2">
          <EmptyMedia variant="icon">
            <Icon aria-hidden="true" />
          </EmptyMedia>
          <PageHeading className="max-w-full break-words text-2xl sm:text-3xl">{title}</PageHeading>
          {description && description !== title && (!retryFailed || message) && (
            <EmptyDescription className="max-w-prose break-words text-base leading-6">{description}</EmptyDescription>
          )}
        </EmptyHeader>
        <EmptyContent className="max-w-xl gap-2">
          {recovery ? (
            <p data-route-recovery className="max-w-prose break-words text-sm text-muted-foreground">
              {recovery}
            </p>
          ) : null}
          <p
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className={retryFailed && !retrying ? 'text-sm text-muted-foreground' : 'sr-only'}
          >
            {retrying ? m.status_retrying({}, { locale }) : retryFailed ? m.route_retry_failed({}, { locale }) : ''}
          </p>
          <div
            className={cn(
              'mt-2 flex w-full flex-wrap justify-center gap-2',
              signInHref && hasRetry && !previous && 'max-sm:grid max-sm:grid-cols-2',
            )}
          >
            {retryHref ? (
              <a
                data-slot="button"
                data-dependency-retry=""
                aria-disabled={retryDisabled || retrying ? 'true' : undefined}
                tabIndex={retryDisabled || retrying ? -1 : undefined}
                hidden={retryDisabled || retrying || undefined}
                className={cn(buttonVariants({ variant: 'default' }), routeStateControl)}
                href={retryHref}
              >
                <RotateCw aria-hidden="true" />
                {m.status_retry({}, { locale })}
              </a>
            ) : null}
            {onRetry ? (
              <Button
                ref={retry}
                data-route-retry
                className={routeStateControl}
                onClick={onRetry}
                disabled={retrying || retryDisabled}
                aria-busy={retrying}
              >
                <RotateCw
                  aria-hidden="true"
                  className={retrying ? 'motion-safe:animate-spin motion-reduce:animate-none' : undefined}
                />
                {retrying ? m.status_retrying({}, { locale }) : m.status_retry({}, { locale })}
              </Button>
            ) : null}
            {signInHref ? (
              <a data-slot="button" data-session-sign-in="" className={action('sign-in')} href={signInHref}>
                {m.account_sign_in({}, { locale })}
              </a>
            ) : null}
            {previous ? (
              <a data-slot="button" className={action('return')} href={previous}>
                {m.dependency_unavailable_return({}, { locale })}
              </a>
            ) : null}
            <a data-slot="button" className={action('home')} href={home}>
              <House aria-hidden="true" />
              {m.status_home({}, { locale })}
            </a>
            <a data-slot="button" className={action('search')} href={search}>
              <Search aria-hidden="true" />
              {m.status_search({}, { locale })}
            </a>
          </div>
        </EmptyContent>
      </Empty>
    </section>
  );
}

export function NotFoundPage() {
  return <RouteState kind="missing" />;
}

export function ErrorPage({
  onRetry,
  retrying,
}: { onRetry?: (() => void) | undefined; retrying?: boolean | undefined } = {}) {
  return <RouteState heading={m.error_heading()} message={m.error_message()} onRetry={onRetry} retrying={retrying} />;
}
