import type { ReactNode } from 'react';
import { Bell, LogIn, Plus } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { cn } from '@rezics/ui/utils';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { UnreadBadge, UnreadBadgeView, type UnreadCount } from '../inbox';
import { LanguageControl, ThemeControl } from './appearance-controls';
import { ShellCreationMenu, shellSignInHref, useShellCreationActions } from './phone-navigation';
import { navigationPathMatches, type NavigationSession } from './navigation';
import { ShellSearch } from '../search/header-search/shell-search';
import { useShellZoneHeader, ZoneHeaderArtwork, ZoneHeaderTitle } from './zone-header';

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
  const state = zoneHeader?.state ?? 'normal';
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
        'sticky top-0 z-40 border-b border-border/60 bg-background has-[[data-expanded=true]]:z-50',
        !compactZone && 'min-h-16',
        zone?.mode === 'auto-hide' && 'transition-transform duration-200 ease-out motion-reduce:transition-none',
        hidden && '-translate-y-full',
      )}
    >
      {skipNavigation}
      <div
        className={cn(
          'grid w-full items-center',
          compactZone
            ? 'grid-cols-[minmax(0,1fr)_auto] gap-x-1 px-2 py-1 sm:gap-x-3 lg:grid-cols-[auto_minmax(0,1fr)_auto] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-200'
            : 'grid-cols-[auto_minmax(0,1fr)] auto-rows-[minmax(2.75rem,auto)] gap-x-2 gap-y-1 px-3 py-2 lg:grid-cols-[minmax(0,1fr)_clamp(18rem,calc(100%_-_50rem),40rem)_minmax(0,1fr)] lg:gap-x-4',
        )}
      >
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-1 sm:gap-2">
          <div className="size-11 shrink-0 md:hidden">{navigation}</div>
          {logo}
          {compactZone && (
            <>
              <ZoneHeaderArtwork src={compactZone.artwork} compact />
              <div className="min-w-0 lg:max-w-48">
                <ZoneHeaderTitle home={compactZone.home} compact />
              </div>
            </>
          )}
        </div>
        {compactZone && (
          <div
            ref={zoneHeader?.setSlot}
            data-shell-zone-header-slot
            className="col-span-2 col-start-1 row-start-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1"
          />
        )}
        <div
          className={
            compactZone
              ? 'col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-1 lg:col-start-3'
              : 'contents'
          }
        >
          <div
            data-shell-header-search
            className={cn(
              'relative min-w-0',
              compactZone
                ? 'w-7 shrink-0'
                : 'col-span-2 row-start-2 w-full lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:mx-auto lg:max-w-160',
            )}
          >
            {search ?? <ShellSearch compact={!!compactZone} />}
          </div>
          <div
            data-shell-header-actions
            className={cn(
              'flex min-w-0 flex-wrap items-center justify-end gap-1 lg:max-w-104',
              compactZone
                ? 'max-[25rem]:[&_[data-shell-sign-in]]:px-1.5 max-[25rem]:[&_[data-shell-sign-in]>span]:hidden'
                : 'col-start-2 row-start-1 lg:col-start-3',
            )}
          >
            {actions}
          </div>
        </div>
      </div>
    </header>
  );
}

export function NotificationsLink({ pathname, badge }: { pathname: string; badge: ReactNode }) {
  const locale = getLocale();
  return (
    <a
      href={`/${locale}/inbox`}
      aria-current={navigationPathMatches({ locale, pathname }, '/inbox', 'prefix') ? 'page' : undefined}
      className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative')}
    >
      <Bell aria-hidden="true" />
      <span className="sr-only">{m.settings_notifications_heading()}</span>
      <span className="absolute -end-1 -top-1">{badge}</span>
    </a>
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
  const compact = zoneHeader?.state === 'replaced';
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
            {!compact && (
              <span className="hidden max-w-32 wrap-anywhere whitespace-normal xl:inline">{m.shell_create()}</span>
            )}
          </Button>
        }
      />
      {session === 'signed-in' ? (
        <>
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
        <div data-session-pending role="status" aria-busy="true" className="flex items-center gap-1">
          <span className="sr-only">{m.candidate_loading()}</span>
          <Skeleton aria-hidden className="size-7 rounded-md motion-reduce:animate-none" />
          <Skeleton aria-hidden className="hidden size-7 rounded-md motion-reduce:animate-none md:block" />
        </div>
      ) : (
        <UnavailableAccountAction signIn={signIn} />
      )}
    </>
  );
}
