import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { publicationReturnForPlace } from '../threads/publication-return';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { House, Inbox, LayoutGrid, Library, LogIn, MessagesSquare, Plus, UserPlus } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Menu } from '@rezics/ui/menu';
import { UnreadBadgeView, useInboxUnreadCount, type UnreadCount } from '../inbox';
import { useOperation } from '../kernel/exposure';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { websiteSignUpHref } from '../session/return-target';
import type { SessionState } from '../session/state';
import { NavigationEntries, NavigationLink } from './navigation-view';
import { navigationPathMatches, navigationPathname } from './navigation';
import { ShellPathLink } from './path-link';
import { useShellStyleNonce } from './csp-rendering/style-nonce';

type Session = SessionState | 'unknown';
export const phoneTabClass =
  'ui-touch-target relative flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-center text-xs leading-tight wrap-anywhere font-medium text-muted-foreground outline-none transition-colors duration-150 motion-reduce:transition-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30 aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground';
type CreationMenuState = {
  pathname: string;
  session: Session;
  /** Router-admitted public URL, including its query, without the fragment. */
  returnTo?: string;
};

/** Header and phone tabs share one menu policy, including session feedback and focus ownership. */
export function ShellCreationMenu({ trigger, ...state }: CreationMenuState & { trigger: ReactElement }) {
  return (
    <Menu title={m.shell_create()} closeOnNavigation trigger={trigger} content={<PhoneCreationLinks {...state} />} />
  );
}
export function PhoneCreationLinks({ pathname, session, returnTo }: CreationMenuState) {
  if (session === 'unknown')
    return (
      <p role="status" aria-busy="true" className="p-3 text-sm text-muted-foreground">
        {m.candidate_loading()}
      </p>
    );
  if (session !== 'signed-in')
    return (
      <div className="ui-menu-list grid min-w-0 gap-1">
        {session === 'unavailable' && (
          <p role="status" className="px-3 pt-3 text-sm text-muted-foreground">
            {m.shell_account_unavailable()}
          </p>
        )}
        <a className="ui-menu-row" href={shellSignInHref(pathname, returnTo)}>
          <LogIn aria-hidden="true" />
          <span className="min-w-0">{m.account_sign_in()}</span>
        </a>
        {session === 'signed-out' && returnTo && (
          <a className="ui-menu-row" href={websiteSignUpHref(returnTo)}>
            <UserPlus aria-hidden="true" />
            <span className="min-w-0">{m.account_action_create_account()}</span>
          </a>
        )}
      </div>
    );
  const locale = getLocale();
  const searchStr = returnTo?.includes('?') ? returnTo.slice(returnTo.indexOf('?')) : '';
  const discussionReturn = publicationReturnForPlace(returnTo, PAGE_GLOBAL_CONTEXT, locale) ?? `/${locale}/discussions`;
  return (
    <div className="ui-menu-list grid min-w-0 gap-1">
      <NavigationEntries context={{ locale, pathname, searchStr }} session={session} kind="creation">
        {(entry) => {
          if (entry.id === 'shell.global-discussion') {
            const search = { returnTo: discussionReturn };
            return (
              <NavigationLink
                entry={{ ...entry, href: `${entry.href}?${new URLSearchParams(search)}` }}
                locale={locale}
                clientRoute
                search={search}
                menu
              />
            );
          }
          return <NavigationLink entry={entry} locale={locale} clientRoute menu />;
        }}
      </NavigationEntries>
      <p className="hidden p-3 text-sm text-muted-foreground only:block">{m.shell_creation_unavailable()}</p>
    </div>
  );
}
// Production passes publicHref. The fallback supports standalone shell patterns with either pathname shape.
export function shellSignInHref(pathname: string, returnTo?: string): string {
  const locale = getLocale();
  const path = navigationPathname({ locale, pathname });
  const destination = returnTo ?? `/${locale}${path === '/' ? '' : path}`;
  return `/auth/sign-in?return_to=${encodeURIComponent(destination)}`;
}

/** Both responsive Inbox affordances share the localized destination and current-page policy. */
export function ShellInboxLink({
  pathname,
  ...anchor
}: Omit<ComponentProps<typeof ShellPathLink>, 'href' | 'path' | 'aria-current'> & {
  pathname: string;
}) {
  const locale = getLocale();
  return (
    <ShellPathLink
      {...anchor}
      path="/inbox"
      href={`/${locale}/inbox`}
      aria-current={navigationPathMatches({ locale, pathname }, '/inbox', 'prefix') ? 'page' : undefined}
    />
  );
}

export function PhoneNavigationView({
  pathname,
  library,
  session,
  returnTo,
  unread,
  failed,
  account,
}: {
  pathname: string;
  library: boolean;
  session: Session;
  returnTo?: string;
  unread?: UnreadCount | undefined;
  failed?: boolean;
  account: ReactNode;
}) {
  const locale = getLocale();
  const nonce = useShellStyleNonce();
  const navigationContext = { locale, pathname };
  const signedInSession = session === 'signed-in';
  return (
    <nav
      data-phone-navigation
      aria-label={m.shell_phone_tabs()}
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-stretch gap-0.5 border-t border-border/60 bg-background/95 px-1 pt-1 pb-[max(.25rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden"
    >
      <ShellPathLink
        className={phoneTabClass}
        path="/"
        href={`/${locale}`}
        aria-current={navigationPathMatches(navigationContext, '/', 'exact') ? 'page' : undefined}
      >
        <House aria-hidden="true" className="size-4 shrink-0" />
        <span>{m.nav_home()}</span>
      </ShellPathLink>
      {signedInSession && library ? (
        <ShellPathLink
          className={phoneTabClass}
          path="/library"
          href={`/${locale}/library`}
          aria-current={navigationPathMatches(navigationContext, '/library', 'prefix') ? 'page' : undefined}
        >
          <Library aria-hidden="true" className="size-4 shrink-0" />
          <span>{m.nav_library()}</span>
        </ShellPathLink>
      ) : (
        <ShellPathLink
          className={phoneTabClass}
          path="/discover"
          href={`/${locale}/discover`}
          aria-current={navigationPathMatches(navigationContext, '/discover', 'exact') ? 'page' : undefined}
        >
          <LayoutGrid aria-hidden="true" className="size-4 shrink-0" />
          <span>{m.library_browse()}</span>
        </ShellPathLink>
      )}
      <ShellCreationMenu
        pathname={pathname}
        session={session}
        {...(returnTo ? { returnTo } : {})}
        trigger={
          <Button
            type="button"
            data-phone-create
            variant="ghost"
            className={`${phoneTabClass} h-auto shrink whitespace-normal`}
          >
            <span className="grid size-6 place-items-center rounded-md bg-primary text-primary-foreground">
              <Plus aria-hidden="true" className="size-4 shrink-0" />
            </span>
            <span>{m.shell_create()}</span>
          </Button>
        }
      />
      {signedInSession ? (
        <ShellInboxLink className={phoneTabClass} pathname={pathname}>
          <span className="relative">
            <Inbox aria-hidden="true" className="size-4 shrink-0" />
            <span className="absolute -end-4 -top-2">
              <UnreadBadgeView data={unread} failed={failed ?? false} />
            </span>
          </span>
          <span>{m.nav_inbox()}</span>
        </ShellInboxLink>
      ) : (
        <ShellPathLink
          className={phoneTabClass}
          path="/discussions"
          href={`/${locale}/discussions`}
          aria-current={navigationPathMatches(navigationContext, '/discussions', 'prefix') ? 'page' : undefined}
        >
          <MessagesSquare aria-hidden="true" className="size-4 shrink-0" />
          <span>{m.board_directory_discussion()}</span>
        </ShellPathLink>
      )}
      {!signedInSession && (
        <a data-phone-inbox-fallback className={`${phoneTabClass} hidden`} href={`/${locale}/inbox`}>
          <Inbox aria-hidden="true" className="size-4 shrink-0" />
          <span>{m.nav_inbox()}</span>
        </a>
      )}
      <div data-phone-you-js className="contents">
        {account}
      </div>
      <a data-phone-you-fallback className={`${phoneTabClass} hidden`} href={`/${locale}/settings`}>
        {m.shell_you()}
      </a>
      <noscript>
        <style nonce={nonce}>
          {
            '[data-phone-you-js],[data-phone-create]{display:none!important}[data-phone-you-fallback],[data-phone-inbox-fallback]{display:flex!important}'
          }
        </style>
      </noscript>
    </nav>
  );
}
export function PhoneNavigation({
  session,
  pathname,
  returnTo,
  account,
}: {
  session: Session;
  pathname: string;
  returnTo: string;
  account: ReactNode;
}) {
  const library = useOperation('library_entry.list');
  const unread = useInboxUnreadCount();
  return (
    <PhoneNavigationView
      pathname={pathname}
      library={session === 'signed-in' && library}
      session={session}
      returnTo={returnTo}
      unread={unread.data}
      failed={unread.isError}
      account={account}
    />
  );
}
