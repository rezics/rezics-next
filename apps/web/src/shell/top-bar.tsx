import type { ReactNode } from 'react';
import { useLocation } from '@tanstack/react-router';
import { Bell, LogIn, MessageCircle, Plus } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { cn } from '@rezics/ui/utils';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { UnreadBadge, UnreadBadgeView, type UnreadCount } from '../inbox';
import { websiteSignUpHref } from '../session/return-target';
import { ShellCreationMenu, ShellInboxLink, shellSignInHref } from './phone-navigation';
import { navigationPathMatches, type NavigationSession } from './navigation';
import { ShellPathLink } from './path-link';
import { ShellSearch } from '../search/header-search/shell-search';
import { searchOverlayAt } from '../search/search-overlay-address';
import { useShellZoneHeader, ZoneHeaderBrand, ZoneHeaderTitle } from './zone-header';
import { useMessagingAdmission } from '../messaging/admission';

/** The full platform bar gives way to a compact Zone toolbar after its masthead passes. */
export function TopBar({
  skipNavigation,
  navigation,
  logo,
  search,
  actions,
}: Record<'skipNavigation' | 'navigation' | 'logo' | 'search' | 'actions', ReactNode>) {
  const zoneHeader = useShellZoneHeader();
  const zone = zoneHeader?.origin;
  const searchOpen = useLocation({ select: (location) => !!searchOverlayAt(location.publicHref) });
  const scrollState = zoneHeader?.state ?? 'normal';
  const state = searchOpen && scrollState === 'hidden' ? 'normal' : scrollState;
  const compactZone = state === 'replaced' ? zone : null;
  const hidden = state === 'hidden';
  return (
    <header
      ref={zoneHeader?.setHeader}
      data-shell-header
      data-zone-header-mode={zone?.mode}
      data-zone-header-state={state}
      inert={hidden}
      className={cn(
        'sticky top-0 z-40 border-b border-border/60 bg-background has-[[data-expanded=true]]:z-50 has-[[data-search-panel-closing=true]]:z-50',
        zone?.mode === 'auto-hide' && 'transition-transform duration-200 ease-out motion-reduce:transition-none',
        hidden && '-translate-y-full',
      )}
    >
      {skipNavigation}
      <div
        className={cn(
          'grid min-h-[calc(4rem-1px)] w-full items-center py-2',
          compactZone
            ? 'grid-cols-[minmax(0,1fr)_2.5rem_2.5rem_auto] gap-x-0.5 px-2 sm:grid-cols-[minmax(0,max-content)_minmax(0,1fr)_2.5rem_auto] sm:gap-x-2 sm:px-4 lg:gap-x-4'
            : 'grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 px-3 lg:grid-cols-[minmax(0,1fr)_clamp(18rem,calc(100%_-_42rem),40rem)_minmax(0,1fr)] lg:gap-x-4',
        )}
      >
        <div
          data-shell-header-leading
          className="col-start-1 row-start-1 flex min-h-11 min-w-0 items-center gap-1 sm:gap-2 lg:min-h-10"
        >
          <div className="size-11 shrink-0 md:hidden">{navigation}</div>
          {compactZone ? (
            <div
              data-shell-zone-header-identity
              className="flex min-w-0 items-center gap-1 sm:gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
            >
              <ZoneHeaderBrand
                artwork={compactZone.artwork}
                avatar={compactZone.avatar}
                mark={compactZone.mark}
                compact
              />
              <div className="min-w-0 max-w-48">
                <ZoneHeaderTitle home={compactZone.home} compact />
              </div>
            </div>
          ) : (
            logo
          )}
        </div>
        <div
          ref={zoneHeader?.setSlot}
          data-shell-zone-header-slot
          hidden={!compactZone}
          className="col-start-2 row-start-1 min-w-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
        />
        <div
          data-shell-header-search
          className={cn(
            'relative min-w-0',
            compactZone
              ? 'col-start-3 row-start-1 [&_.header-search-trigger]:size-10'
              : 'col-span-2 col-start-1 row-start-2 min-h-10 w-full lg:col-span-1 lg:col-start-2 lg:row-start-1 [&>[data-header-search]]:min-h-10',
          )}
        >
          {search ?? <ShellSearch compact={!!compactZone} />}
        </div>
        <div
          data-shell-header-actions
          className={cn(
            'row-start-1 flex min-w-0 flex-wrap items-center justify-end justify-self-end gap-1',
            compactZone
              ? 'col-start-4 max-w-[35vw]'
              : 'col-start-2 max-w-[calc(100vw-4.5rem)] md:max-w-80 lg:col-start-3',
          )}
        >
          {actions}
        </div>
      </div>
    </header>
  );
}

export function NotificationsLink({ pathname, badge }: { pathname: string; badge: ReactNode }) {
  return (
    <ShellInboxLink pathname={pathname} className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative')}>
      <Bell aria-hidden="true" />
      <span className="sr-only">{m.settings_notifications_heading()}</span>
      <span className="absolute -end-1 -top-1">{badge}</span>
    </ShellInboxLink>
  );
}

export function MessagesLink({ pathname, className }: { pathname: string; className?: string }) {
  const admission = useMessagingAdmission();
  if (admission !== 'available') return null;
  const locale = getLocale();
  const label = m.nav_messages();
  return (
    <ShellPathLink
      path="/messages"
      href={`/${locale}/messages`}
      aria-current={navigationPathMatches({ locale, pathname }, '/messages', 'prefix') ? 'page' : undefined}
      aria-label={label}
      title={label}
      className={className ?? buttonVariants({ variant: 'ghost', size: 'icon' })}
    >
      <MessageCircle aria-hidden="true" />
      {className && label}
    </ShellPathLink>
  );
}

/** A failed session stays visible at every width, alongside its real recovery anchor. */
export function UnavailableAccountAction({ signIn }: { signIn: string }) {
  return (
    <div data-account-unavailable className="flex min-w-0 flex-1 items-center justify-end gap-2">
      <span role="status" className="min-w-0 max-w-44 text-xs leading-snug wrap-anywhere text-muted-foreground">
        {m.shell_account_unavailable()}
      </span>
      <a
        href={signIn}
        aria-label={m.account_sign_in()}
        title={m.account_sign_in()}
        className={cn(buttonVariants({ variant: 'outline' }), 'h-auto min-h-7 max-w-48 shrink-0 whitespace-normal')}
      >
        <LogIn aria-hidden="true" />
        <span className="hidden sm:inline">{m.account_sign_in()}</span>
      </a>
    </div>
  );
}

export function ShellTopActions({
  session,
  pathname,
  returnTo,
  account,
  unread,
  notifications,
}: {
  session: NavigationSession;
  pathname: string;
  returnTo: string;
  account: ReactNode;
  unread?: UnreadCount;
  notifications?: ReactNode;
}) {
  const compact = useShellZoneHeader()?.state === 'replaced';
  const signIn = shellSignInHref(pathname, returnTo);
  return (
    <>
      {session === 'signed-in' ? (
        <>
          {!compact && (
            <ShellCreationMenu
              pathname={pathname}
              session={session}
              returnTo={returnTo}
              trigger={
                <Button className="min-h-9 max-w-40 rounded-full" aria-label={m.shell_create()}>
                  <Plus aria-hidden="true" />
                  <span className="hidden min-w-0 truncate xl:inline">{m.shell_create()}</span>
                </Button>
              }
            />
          )}
          {!compact && <MessagesLink pathname={pathname} />}
          {notifications ?? (
            <NotificationsLink
              pathname={pathname}
              badge={unread ? <UnreadBadgeView data={unread} /> : <UnreadBadge />}
            />
          )}
          <div data-session-slot>{account}</div>
        </>
      ) : session === 'signed-out' ? (
        <div data-session-slot className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          {!compact && (
            <a
              href={websiteSignUpHref(returnTo)}
              data-shell-sign-up
              className={cn(buttonVariants({ variant: 'secondary' }), 'min-h-9 rounded-full max-sm:px-2.5')}
            >
              {m.shell_sign_up()}
            </a>
          )}
          <a
            href={signIn}
            aria-label={m.account_sign_in()}
            data-shell-sign-in
            className={cn(buttonVariants(), 'min-h-9 rounded-full max-sm:px-2.5', compact && 'max-sm:hidden')}
          >
            {m.account_sign_in()}
          </a>
          {account}
        </div>
      ) : session === 'unknown' ? (
        <>
          <div
            data-session-pending
            role="status"
            aria-busy="true"
            className="flex items-center gap-1 [@media(scripting:none)]:hidden"
          >
            <span className="sr-only">{m.candidate_loading()}</span>
            <Skeleton aria-hidden className="size-7 rounded-md motion-reduce:animate-none" />
            <Skeleton aria-hidden className="hidden size-7 rounded-md motion-reduce:animate-none md:block" />
          </div>
          <noscript>
            <a
              href={`/${getLocale()}/settings`}
              className={cn(
                buttonVariants({ variant: 'ghost' }),
                'hidden md:inline-flex [@media(display-mode:standalone)]:inline-flex [[data-standalone]_&]:inline-flex',
              )}
            >
              {m.account_menu()}
            </a>
          </noscript>
        </>
      ) : (
        <UnavailableAccountAction signIn={signIn} />
      )}
    </>
  );
}
