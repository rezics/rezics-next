import type { ReactNode } from 'react';
import { Bell, LogIn, Plus } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { cn } from '@rezics/ui/utils';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { UnreadBadge, UnreadBadgeView } from '../inbox/unread-badge';
import type { UnreadCount } from '../inbox/inbox-read';
import { LanguageControl, ThemeControl } from './appearance-controls';
import { ShellCreationMenu, shellSignInHref, useShellCreationActions } from './phone-navigation';
import { navigationPathMatches, type NavigationSession } from './navigation';

/** Search has its own compact row; labels and recovery can grow without taking its width. */
export function TopBar({
  navigation,
  logo,
  search,
  actions,
}: Record<'navigation' | 'logo' | 'search' | 'actions', ReactNode>) {
  return (
    <header
      data-shell-header
      className="sticky top-0 z-40 min-h-16 border-b border-border/60 bg-background has-[[data-expanded=true]]:z-50"
    >
      <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] auto-rows-[minmax(2.75rem,auto)] items-center gap-x-2 gap-y-1 px-3 py-2 lg:grid-cols-[minmax(0,1fr)_clamp(18rem,calc(100%_-_50rem),40rem)_minmax(0,1fr)] lg:gap-x-4">
        <div className="flex min-w-0 items-center gap-1">
          <div className="size-11 shrink-0 md:hidden">{navigation}</div>
          {logo}
        </div>
        <div
          data-shell-header-search
          className="col-span-2 row-start-2 min-w-0 w-full lg:col-span-1 lg:col-start-2 lg:row-start-1"
        >
          {search}
        </div>
        <div
          data-shell-header-actions
          className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center justify-end gap-1 lg:col-start-3"
        >
          {actions}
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
            <LanguageControl />
            <ThemeControl />
          </div>
          <a
            href={signIn}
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
            <a href={`/${getLocale()}/settings`} className={buttonVariants({ variant: 'ghost' })}>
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
