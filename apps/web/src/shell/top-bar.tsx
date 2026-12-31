import { PlatformBar, platformSearchClass } from '@rezics/ui/platform-bar';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
import { useShellProduct } from './contextual-navigation';
import { ShellPathLink } from './path-link';
import { useHeaderSearchPreset } from '../search/header-search/preset';
import { ShellSearch } from '../search/header-search/shell-search';
import { useShellZoneHeader, ZoneHeaderBrand, ZoneHeaderTitle } from './zone-header';
import './top-bar.css';
import { useMessagingAdmission } from '../messaging/admission';

/** Reserve room for the scoped chip and editable text after the local menu has taken its share. */
function useCompactSearchWidth(compact: boolean) {
  const space = useRef<HTMLDivElement>(null);
  const [icon, setIcon] = useState(true);
  const restoreFocus = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const previous = restoreFocus.current;
    restoreFocus.current = null;
    if (!compact || !icon || !previous) return;
    const { activeElement, body } = previous.ownerDocument;
    if (activeElement === previous || activeElement === body) {
      space.current?.querySelector<HTMLButtonElement>('.header-search-trigger')?.focus({ preventScroll: true });
    }
  }, [compact, icon]);
  useLayoutEffect(() => {
    const slot = space.current;
    if (!compact || !slot) return;
    const resize = () => {
      const minimum = parseFloat(getComputedStyle(slot).fontSize) * 15;
      const collapse = slot.getBoundingClientRect().width < minimum;
      // Keep a focused icon until the reader moves on or opens the composer.
      if (!collapse && slot.querySelector('.header-search-trigger:focus')) return;
      const active = slot.ownerDocument.activeElement;
      if (collapse && slot.contains(active) && !slot.querySelector('[data-expanded="true"]')) {
        restoreFocus.current = active;
      }
      setIcon(collapse);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(slot);
    slot.addEventListener('focusout', resize);
    resize();
    return () => {
      observer.disconnect();
      slot.removeEventListener('focusout', resize);
    };
  }, [compact]);
  return { space, icon: compact && icon };
}

/** The same search mount serves the site, product workspaces and compact Zone toolbar. */
export function TopBar({
  documentSlot,
  skipNavigation,
  navigation,
  logo,
  search,
  actions,
}: Record<'skipNavigation' | 'navigation' | 'logo' | 'search' | 'actions', ReactNode> & { documentSlot?: ReactNode }) {
  const zoneHeader = useShellZoneHeader();
  const zone = zoneHeader?.origin;
  const state = zoneHeader?.state ?? 'normal';
  const compactZone = state === 'replaced' ? zone : null;
  const hidden = state === 'hidden';
  const product = useShellProduct();
  const compact = !!product || !!compactZone;
  // A list search is part of the task. A jump dialog also needs its input to survive dismissal.
  const list = useHeaderSearchPreset()?.list;
  const productList = !!product && !!list;
  const { space, icon } = useCompactSearchWidth(compact && !productList);
  const searchPresentation = compact ? (icon ? 'icon' : 'field') : 'responsive';
  return (
    <header
      ref={zoneHeader?.setHeader}
      data-shell-header
      data-product={product}
      data-product-list={productList || undefined}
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
      <PlatformBar
        compact={!!compactZone}
        leading={
          <>
            {navigation && (
              <div className="size-11 shrink-0 md:hidden md:has-[[data-section-global]]:block">
                {navigation}
              </div>
            )}
            {logo}
            {compactZone && (
              <div
                data-shell-zone-header-identity
                className="flex min-w-0 max-w-64 items-center gap-1 sm:gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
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
            )}
          </>
        }
        actions={actions}
        actionsClassName={
          compact
            ? '[&_[data-account-unavailable]]:max-w-[min(35vw,18rem)]'
            : zone
              ? 'max-w-[calc(100vw-7rem)]'
              : 'max-w-[calc(100vw-4.5rem)]'
        }
      >
        <div
          ref={zoneHeader?.setSlot}
          data-shell-zone-header-slot
          hidden={!compactZone}
          className="min-w-0 max-w-[calc(100%_-_2.75rem)] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
        />
        {documentSlot}
        <div
          data-shell-search-space
          ref={space}
          className={
            product
              ? cn(
                  'col-start-2 row-start-1 w-full min-w-0 max-w-lg justify-self-center',
                  productList && 'max-md:col-span-full max-md:row-start-2 max-md:max-w-none',
                )
              : compactZone
                ? 'ui-touch-target ms-auto min-w-10 max-w-lg flex-1'
                : 'contents'
          }
        >
          <div
            data-shell-header-search
            data-search-presentation={searchPresentation}
            className={cn(
              'relative min-h-10',
              icon ? 'ui-touch-target ms-auto w-10' : 'min-w-0 w-full',
              !compact && platformSearchClass,
            )}
          >
            {search ?? <ShellSearch presentation={searchPresentation} />}
          </div>
        </div>
      </PlatformBar>
    </header>
  );
}

export function NotificationsLink({ pathname, badge }: { pathname: string; badge: ReactNode }) {
  return (
    <ShellInboxLink
      pathname={pathname}
      className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'ui-touch-target relative')}
    >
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
      className={className ?? buttonVariants({ variant: 'ghost', size: 'icon', className: 'ui-touch-target' })}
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
        className={cn(buttonVariants({ variant: 'outline' }), 'ui-control max-w-48 max-sm:w-9 max-sm:p-0')}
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
  const product = useShellProduct();
  const compact = useShellZoneHeader()?.state === 'replaced' || !!product;
  const signIn = shellSignInHref(pathname, returnTo);
  return (
    <>
      {!product && (session === 'signed-in' || session === 'signed-out') ? (
        <div data-tab-action className={compact ? 'hidden md:contents' : 'contents'}>
          <ShellCreationMenu
            pathname={pathname}
            session={session}
            returnTo={returnTo}
            trigger={
              <Button className="ui-control max-w-40 max-xl:w-9 max-xl:p-0" aria-label={m.shell_create()}>
                <Plus aria-hidden="true" />
                <span className="hidden min-w-0 xl:inline">{m.shell_create()}</span>
              </Button>
            }
          />
        </div>
      ) : null}
      {session === 'signed-in' ? (
        <>
          {!compact && <MessagesLink pathname={pathname} />}
          <div data-tab-action className="contents">
            {notifications ?? (
              <NotificationsLink
                pathname={pathname}
                badge={unread ? <UnreadBadgeView data={unread} /> : <UnreadBadge />}
              />
            )}
            <div data-session-slot className="flex">
              {account}
            </div>
          </div>
        </>
      ) : session === 'signed-out' ? (
        <div data-session-slot className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          {!compact && (
            <a
              href={websiteSignUpHref(returnTo)}
              data-tab-action
              data-shell-sign-up
              className={cn(buttonVariants({ variant: 'secondary' }), 'ui-control max-sm:px-2.5')}
            >
              {m.shell_sign_up()}
            </a>
          )}
          <a
            href={signIn}
            aria-label={m.account_sign_in()}
            title={m.account_sign_in()}
            data-shell-sign-in
            className={cn(buttonVariants(), 'ui-control max-w-full max-sm:px-2.5', compact && 'max-md:w-9 max-md:p-0')}
          >
            <LogIn aria-hidden="true" className={compact ? 'md:hidden' : 'hidden'} />
            <span className={cn('min-w-0 wrap-anywhere whitespace-normal', compact && 'hidden md:inline')}>
              {m.account_sign_in()}
            </span>
          </a>
          <div data-tab-action className="contents">
            {account}
          </div>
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
            <Skeleton aria-hidden className="ui-touch-target size-9 rounded-full motion-reduce:animate-none" />
            <Skeleton
              aria-hidden
              className="ui-touch-target hidden size-9 rounded-full motion-reduce:animate-none md:block"
            />
          </div>
          <noscript>
            <a
              href={`/${getLocale()}/settings`}
              className={cn(
                buttonVariants({ variant: 'ghost' }),
                'ui-control hidden md:inline-flex [@media(display-mode:standalone)]:inline-flex [[data-standalone]_&]:inline-flex',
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
