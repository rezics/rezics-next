import type { ReactNode } from 'react';
import { useLocation } from '@tanstack/react-router';
import { Bell, LogIn, MessageCircle, Plus } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { cn } from '@rezics/ui/utils';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { UnreadBadge, UnreadBadgeView, type UnreadCount } from '../inbox';
import { LanguageControl, ThemeControl } from './appearance-controls';
import { ShellCreationMenu, ShellInboxLink, shellSignInHref, useShellCreationActions } from './phone-navigation';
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
      <div className="grid min-h-[calc(4rem-1px)] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-2 lg:grid-cols-[minmax(0,1fr)_clamp(18rem,calc(100%_-_50rem),40rem)_minmax(0,1fr)] lg:gap-x-4">
        <div className="contents lg:col-start-1 lg:row-start-1 lg:flex lg:min-w-0 lg:items-center lg:gap-2">
          <div
            data-shell-header-leading
            className="col-start-1 row-start-1 flex min-h-11 min-w-0 items-center gap-1 sm:gap-2 lg:min-h-10 lg:max-w-[62%]"
          >
            <div className="size-11 shrink-0 md:hidden">{navigation}</div>
            {logo}
            {compactZone && (
              <div
                data-shell-zone-header-identity
                className="flex min-w-0 items-center gap-1 sm:gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-150"
              >
                <ZoneHeaderBrand
                  artwork={compactZone.artwork}
                  avatar={compactZone.avatar}
                  mark={compactZone.mark}
                  compact
                />
                <div className="min-w-0 lg:max-w-36">
                  <ZoneHeaderTitle home={compactZone.home} compact />
                </div>
              </div>
            )}
          </div>
          <div
            ref={zoneHeader?.setSlot}
            data-shell-zone-header-slot
            hidden={!compactZone}
            className="col-start-1 row-start-2 min-w-0 lg:flex-1 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-150"
          />
        </div>
        <div
          data-shell-header-search
          className={cn(
            'relative col-span-2 col-start-1 row-start-2 min-h-10 w-full min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1 [&>[data-header-search]]:min-h-10',
            compactZone &&
              'max-lg:col-span-1 max-lg:col-start-2 max-lg:w-11 max-lg:justify-self-end max-lg:[&_.header-search-trigger]:justify-center max-lg:[&_.header-search-trigger_span]:sr-only max-lg:[&_.header-search-trigger_kbd]:hidden',
          )}
        >
          {search ?? <ShellSearch />}
        </div>
        <div
          data-shell-header-actions
          className="col-start-2 row-start-1 flex min-w-0 max-w-104 flex-wrap items-center justify-end justify-self-end gap-1 lg:col-start-3 max-[22.5rem]:[&_[data-shell-sign-in]]:px-1.5 max-[22.5rem]:[&_[data-shell-sign-in]>span]:hidden"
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

function MessagesLink({ pathname }: { pathname: string }) {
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
      className={buttonVariants({ variant: 'ghost', size: 'icon' })}
    >
      <MessageCircle aria-hidden="true" />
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
  const actions = useShellCreationActions(session);
  const zoneHeader = useShellZoneHeader();
  const signIn = shellSignInHref(pathname, returnTo);
  return (
    <>
      <ShellCreationMenu
        actions={actions}
        pathname={pathname}
        session={session}
        returnTo={returnTo}
        trigger={
          <Button className="h-auto min-h-7 max-w-48 shrink-0 whitespace-normal" aria-label={m.shell_create()}>
            <Plus aria-hidden="true" />
            <span className="hidden max-w-32 wrap-anywhere whitespace-normal xl:inline">{m.shell_create()}</span>
          </Button>
        }
      />
      {session === 'signed-in' ? (
        <>
          <MessagesLink pathname={pathname} />
          {notifications ?? (
            <NotificationsLink
              pathname={pathname}
              badge={unread ? <UnreadBadgeView data={unread} /> : <UnreadBadge />}
            />
          )}
          <div
            className="hidden md:block [@media(display-mode:standalone)]:block [[data-standalone]_&]:block"
            data-session-slot
          >
            {account}
          </div>
        </>
      ) : session === 'signed-out' ? (
        <>
          <div className="hidden min-w-0 flex-wrap items-center justify-end gap-1 md:flex [@media(display-mode:standalone)]:flex [[data-standalone]_&]:flex">
            <LanguageControl compact={!!zoneHeader?.origin} />
            <ThemeControl />
          </div>
          <a
            href={signIn}
            aria-label={m.account_sign_in()}
            data-shell-sign-in
            className={cn(buttonVariants({ variant: 'outline' }), 'h-auto min-h-7 max-w-48 whitespace-normal')}
          >
            <LogIn aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere whitespace-normal">{m.account_sign_in()}</span>
          </a>
        </>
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
