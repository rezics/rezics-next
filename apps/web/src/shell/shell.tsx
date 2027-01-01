import { WishPolling } from '../library/wish-alerts/poll';
import { FeedBrowsingMenu } from './feed-browsing-menu';
import { WithinMain } from './page-content';
import { StaffWorkspace } from '../staff/workspace';
import { staffRoute } from '../staff/address';
import { siteNavigation } from './site-navigation';
import { AppearanceControls, AppearancePreferenceSync } from './appearance-controls';
import './detail-layout.css';
import { ProductHeader } from './product-header';
import { DocumentBarHost, DocumentBarSlot } from './document-bar';
import { TopBar, ShellTopActions, MessagesLink } from './top-bar';
import { SideNav, SideNavProvider, useSideNavCommunities } from './side-nav';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { phoneTabClass, shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { PhoneNavigation, shellSignInHref } from './phone-navigation';
import { useOperation, useOperationAdmission } from '../kernel/exposure';
import { EconomyAccountMenuLink } from '../economy/account-menu-link';
import { subjectHref } from '../subject/subject-href';
import { cn } from '@rezics/ui/utils';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { readMenuIdentity, type MenuIdentity } from './account-menu-identity';
import { Toaster } from '@rezics/ui/toaster';
import { Menu } from '@rezics/ui/menu';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarInset,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from '@rezics/ui/shadcn/sidebar';
import { Link, useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import {
  lazy,
  Suspense,
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { PageHeading } from './page-heading';
import { downloadLocalBlob } from './local-download';
import { HeaderSearchFilterProvider } from '../search/header-search/filter-region';
import { HeaderSearchPresetProvider } from '../search/header-search/preset';
import { isRealmDirectoryReturnEntry } from '../search/realm-directory-return';
import { beginHistoryReturnFocus, rememberHistoryReturnFocus, restoreHistoryReturnFocus } from './history-return-focus';
import { createInboxShellPort, hasArrivedInboxReturn, InboxShellProvider } from '../inbox';
import { createSettingsShellPort, SettingsShellProvider } from '../settings/adapters/shell';
import {
  Bookmark,
  CalendarCheck,
  Ellipsis,
  UserPlus,
  Folders,
  Footprints,
  Link2,
  Globe,
  Library,
  ArrowRightLeft,
  LogIn,
  LogOut,
  Menu as MenuIcon,
  Settings,
  Wrench,
  ChevronDown,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import type { SessionEnv } from '../session/client.ts';
import { NavigationEntries, NavigationLink, NavigationProvider } from './navigation-view';
import { ShellPathLink } from './path-link';
import {
  navigationPathMatches,
  navigationPathname,
  type NavigationContribution,
  type NavigationSession,
  type NavigationVisit,
} from './navigation';
import { FeatureSlotsProvider } from './feature-slots';
import { ReadingToolsProvider, ReadingToolsSlot } from './reading-tools';
import type { SubjectPurchaseRegions } from '../features/pages/subject-slots';
import { useSession } from '../session/query';
import { websiteAccountSwitchHref, websiteEntryReturn, websiteSignUpHref } from '../session/return-target';
import manropeFontUrl from '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url';
import { resolveAccountSecurity } from './account-menu-security';
import { PhoneNavigationClearance } from './phone-navigation-clearance';
import { ShellZoneHeaderProvider, useShellZoneHeader } from './zone-header';
import { ShellStyleNonceProvider, useShellStyleNonce } from './csp-rendering/style-nonce';
import {
  ShellContextNavigationOutlet,
  ShellContextNavigationProvider,
  useShellContextNavigationMenuScope,
  useShellPhoneNavigation,
  useShellProduct,
  useShellWorkspaceNavigation,
  useSeparateSectionNavigation,
} from './contextual-navigation';
type ShellSession = NavigationSession;

/** Hidden until the first Tab press; the sr-only utilities reveal it on focus. */
const skipLink = cn(
  'sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-9999 focus:h-7 focus:rounded-md focus:bg-primary',
  'focus:px-2 focus:text-xs focus:text-primary-foreground! focus:no-underline!',
  // The offset keeps the ring visible against the primary fill.
  'focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background focus:outline-none',
);
const readAuthIssuer = createServerFn({ method: 'GET' }).handler(async () => {
  const { env } = await import('cloudflare:workers');
  return (env as Partial<SessionEnv>).AUTH_ISSUER ?? '';
});

// False on the server and while the page hydrates, true afterwards. Controls that need script stay disabled until then.
const noSubscription = () => () => {};
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

function Logo() {
  const zone = useShellZoneHeader()?.origin;
  return (
    <Link
      to="/"
      aria-label="REZICS"
      className={cn(
        'ui-touch-target size-9 shrink-0 items-center justify-center rounded-sm md:flex',
        zone ? 'flex' : 'hidden [@media(display-mode:standalone)]:flex [[data-standalone]_&]:flex',
      )}
    >
      <RezicsMark />
    </Link>
  );
}

function GlobalNavigationLinks({
  visit,
  session,
  surface,
}: {
  visit: NavigationVisit;
  session: ShellSession;
  surface: 'desktop' | 'phone' | 'script-free';
}) {
  const router = useRouter();
  const scriptFree = surface === 'script-free';
  const links = (placement: 'global-sidebar' | 'utilities') => (
    <NavigationEntries context={visit} session={session} placement={placement} desktop={surface !== 'phone'}>
      {(entry) => (
        <SidebarMenuItem>
          <NavigationLink entry={entry} locale={visit.locale} clientRoute={!scriptFree} />
        </SidebarMenuItem>
      )}
    </NavigationEntries>
  );
  return (
    <>
      <SidebarMenu
        data-shell-primary-links
        className={scriptFree ? 'flex-row flex-wrap' : undefined}
        onClickCapture={(event) => {
          if (scriptFree || !navigationPathMatches(visit, '/', 'exact')) return;
          const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
          if (link) rememberHistoryReturnFocus(router, 'home-navigation', event, undefined, { link, key: link.href });
        }}
      >
        {links('global-sidebar')}
      </SidebarMenu>
      <details
        className="group/utilities has-[a[aria-current=page]]:[&>summary]:font-semibold has-[a[aria-current=page]]:[&:not([open])>summary]:bg-sidebar-accent"
        data-shell-utilities
      >
        <NativeDisclosureSummary className={shellNavigationLinkClass}>
          <Ellipsis aria-hidden className="size-4" />
          {m.disclosure_more()}
          <ChevronDown aria-hidden className="ms-auto size-4 -rotate-90 group-open/utilities:rotate-0" />
        </NativeDisclosureSummary>
        <SidebarMenu className="ps-2">{links('utilities')}</SidebarMenu>
      </details>
      {scriptFree && <SideNav items={[]} pathname={visit.pathname} showFollowing={false} />}
    </>
  );
}

function NavigationColumn({ visit, session }: { visit: NavigationVisit; session: ShellSession }) {
  const communities = useSideNavCommunities();
  const { open, toggleSidebar, isMobile } = useSidebar();
  const hydrated = useHydrated();
  if (isMobile) return null;
  return (
    <div
      data-shell-desktop-navigation
      data-shell-rail-ready={hydrated || undefined}
      className="hidden min-w-8 shrink-0 [overflow-anchor:none] md:block"
    >
      <div
        data-shell-rail-divider
        data-collapsed={!open || undefined}
        className="fixed start-(--sidebar-width) top-(--shell-rail-top) bottom-0 z-20 -ms-px w-px bg-black/20 dark:bg-white/25 transition-[inset-inline-start,top] duration-200 ease-out data-collapsed:start-8 motion-reduce:transition-none"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ui-touch-target absolute start-0 top-5 -translate-x-1/2 rounded-full border-0 bg-transparent! disabled:opacity-100 pointer-coarse:-mt-1.5"
          data-shell-rail-toggle
          disabled={!hydrated}
          aria-expanded={open}
          aria-controls="shell-navigation"
          aria-label={open ? m.shell_collapse_navigation() : m.shell_expand_navigation()}
          onClick={toggleSidebar}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-black/50 bg-background shadow-[0_1px_2px_rgb(0_0_0/0.25)] group-hover/button:border-black dark:border-white/50 dark:group-hover/button:border-white">
            <MenuIcon aria-hidden="true" />
          </span>
        </Button>
      </div>
      <Sidebar
        collapsible="offcanvas"
        className="border-0! top-(--shell-rail-top)! h-[calc(100svh-var(--shell-rail-top))]! transition-[left,right,top] duration-200 ease-out motion-reduce:transition-none"
        data-shell-rail-panel
      >
        <nav
          id="shell-navigation"
          aria-label={m.shell_navigation()}
          aria-hidden={!open || undefined}
          inert={!open}
          className="flex h-full min-h-0 flex-col"
        >
          <SidebarContent className="overflow-y-auto!">
            <SidebarGroup>
              {open && (
                <ShellContextNavigationOutlet
                  primary={<GlobalNavigationLinks visit={visit} session={session} surface="desktop" />}
                  following={communities}
                />
              )}
            </SidebarGroup>
          </SidebarContent>
        </nav>
      </Sidebar>
    </div>
  );
}
function ScriptFreeNavigation({ visit, session }: { visit: NavigationVisit; session: ShellSession }) {
  const nonce = useShellStyleNonce();
  return (
    <noscript>
      <nav aria-label={m.shell_navigation()} className="border-b border-border/60 px-3 py-2 md:hidden">
        <GlobalNavigationLinks visit={visit} session={session} surface="script-free" />
      </nav>
      <style nonce={nonce}>{'[data-open-navigation]{display:none!important}'}</style>
    </noscript>
  );
}
export function NavigationToggle({
  visit,
  session,
  navigationAddress,
}: {
  visit: NavigationVisit;
  session: ShellSession;
  navigationAddress?: string | undefined;
}) {
  const hydrated = useHydrated();
  const navigationScope = useShellContextNavigationMenuScope();
  const navigationOpener = useShellPhoneNavigation();
  const { separate } = useSeparateSectionNavigation();
  const communities = useSideNavCommunities();
  const navigation = (
    <nav aria-label={m.shell_navigation()} className="grid gap-3">
      {separate ? (
        <>
          <GlobalNavigationLinks visit={visit} session={session} surface="phone" />
          {communities}
        </>
      ) : (
        <ShellContextNavigationOutlet
          primary={<GlobalNavigationLinks visit={visit} session={session} surface="phone" />}
          following={communities}
        />
      )}
    </nav>
  );
  return (
    <Menu
      title={m.shell_navigation()}
      closeOnNavigation
      navigationAddress={navigationAddress}
      navigationScope={navigationScope}
      sheetSide="left"
      navigationOpener={separate ? undefined : navigationOpener}
      content={navigation}
      trigger={
        <Button
          className={cn('ui-touch-target relative', !separate && 'md:hidden')}
          variant="ghost"
          size="icon"
          data-open-navigation
          data-section-global={separate || undefined}
          disabled={!hydrated}
          aria-label={m.shell_open_navigation()}
        >
          <MenuIcon aria-hidden="true" className="size-5" />
        </Button>
      }
    />
  );
}
function AccountTools({ visit, placement }: { visit: NavigationVisit; placement: 'library-tools' | 'account-tools' }) {
  const library = placement === 'library-tools';
  const Icon = library ? Library : Wrench;
  return (
    <details className="group/tools min-w-0 has-[div:empty]:hidden">
      <NativeDisclosureSummary className="ui-menu-row">
        <Icon aria-hidden="true" />
        {library ? m.shell_library_tools() : m.shell_account_tools()}
        <ChevronDown aria-hidden="true" className="ms-auto group-open/tools:rotate-180" />
      </NativeDisclosureSummary>
      <div className="ms-3 grid gap-1 border-s ps-1">
        <NavigationEntries context={visit} session="signed-in" placement={placement}>
          {(entry) => <NavigationLink entry={entry} locale={visit.locale} clientRoute menu />}
        </NavigationEntries>
        {!library && (
          <Link to="/platform/staff" className="ui-menu-row">
            <ShieldCheck aria-hidden="true" />
            {m.staff_tools_title()}
          </Link>
        )}
      </div>
    </details>
  );
}

// The account slot is reserved while the browser reads its private session.
export function AccountMenu({
  session,
  csrfToken,
  phone = false,
  readIssuer = readAuthIssuer,
  readIdentity = readMenuIdentity,
}: {
  session: ShellSession;
  csrfToken: string | null;
  phone?: boolean;
  readIssuer?: () => Promise<string>;
  readIdentity?: () => Promise<MenuIdentity | null>;
}) {
  const location = useLocation();
  const returnTo = websiteEntryReturn(location.publicHref);
  const signInHref = shellSignInHref(location.pathname, returnTo);
  const product = useShellProduct();
  const compactZone = useShellZoneHeader()?.state === 'replaced';
  const { subject } = useSession();
  const locale = getLocale();
  const lifecycle = useMemo(() => ({}), [session, subject, csrfToken, readIssuer]);
  const [security, setSecurity] = useState<{ lifecycle: object; href: string | null } | null>(null);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [account, setAccount] = useState<{ lifecycle: object; value: MenuIdentity } | null>(null);
  const identity = account?.lifecycle === lifecycle && account.value.id === subject ? account.value : null;
  const handle = identity?.handle ? '@' + identity.handle : null;
  const name = identity?.name || handle;
  useEffect(() => {
    if (!menuOpen || session !== 'signed-in' || !subject) return;
    let current = true;
    void readIdentity()
      .catch(() => null)
      .then((value) => {
        if (current) setAccount(value?.id === subject ? { lifecycle, value } : null);
      });
    return () => {
      current = false;
    };
  }, [menuOpen, session, subject, lifecycle, readIdentity]);
  // Hide the previous destination during the transition render, before effect cleanup runs.
  const securitySettingsHref = session === 'signed-in' && security?.lifecycle === lifecycle ? security.href : null;
  const canOpenLibrary = useOperation('library_entry.list');
  const canOpenCollections = useOperation('collection.list');
  const canOpenFollowing = useOperation('follow.list');
  const canOpenFavorites = useOperation('content_favorite.list');
  useEffect(() => {
    if (session !== 'signed-in' || !menuOpen || security?.lifecycle === lifecycle) return;
    return resolveAccountSecurity(readIssuer, (href) => setSecurity({ lifecycle, href }));
  }, [session, lifecycle, readIssuer, menuOpen, security]);
  const settingsLink = (
    <ShellPathLink path="/settings" href={`/${locale}/settings`} className="ui-menu-row">
      <Settings aria-hidden="true" />
      {m.settings_heading()}
    </ShellPathLink>
  );
  const settings = (
    <div className="mt-1 space-y-1 border-t border-border pt-1">
      {session !== 'signed-in' && settingsLink}
      {session === 'signed-in' && <ReadingToolsSlot />}
      <AppearanceControls accountTrigger={accountTrigger} />
      <FeedBrowsingMenu />
    </div>
  );
  const trigger = phone ? (
    <Button
      id="phone-account-menu-button"
      ref={accountTrigger}
      aria-controls={session === 'signed-in' ? 'phone-account-menu' : undefined}
      aria-label={m.shell_you()}
      aria-describedby={session === 'signed-in' ? undefined : 'phone-account-state'}
      type="button"
      variant="ghost"
      className={`${phoneTabClass} h-auto shrink whitespace-normal`}
      aria-current={
        navigationPathMatches({ locale, pathname: location.pathname }, '/settings', 'prefix') ||
        navigationPathMatches({ locale, pathname: location.pathname }, '/accounts', 'prefix') ||
        navigationPathMatches({ locale, pathname: location.pathname }, '/check-in', 'exact') ||
        (canOpenFavorites && navigationPathMatches({ locale, pathname: location.pathname }, '/favorites', 'exact'))
          ? 'page'
          : undefined
      }
    >
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-md bg-muted">
        <UserRound className="size-4" />
      </span>
      <span>{m.shell_you()}</span>
      {session !== 'signed-in' && (
        <span id="phone-account-state" className="sr-only">
          {session === 'signed-out'
            ? m.account_sign_in()
            : session === 'unknown'
              ? m.candidate_loading()
              : m.shell_account_unavailable()}
        </span>
      )}
    </Button>
  ) : undefined;
  if (session === 'unknown' || session === 'unavailable')
    return phone ? (
      <Menu
        title={m.shell_you()}
        closeOnNavigation
        navigationAddress={location.publicHref}
        trigger={trigger!}
        content={
          <div className="ui-menu-list space-y-4">
            <p role="status" aria-busy={session === 'unknown' || undefined}>
              {session === 'unknown' ? m.candidate_loading() : m.shell_account_unavailable()}
            </p>
            {session === 'unavailable' && (
              <a href={signInHref} className="ui-menu-row">
                <LogIn aria-hidden="true" />
                {m.account_sign_in()}
              </a>
            )}
            {settings}
          </div>
        }
      />
    ) : null;
  if (session === 'signed-in') {
    return (
      <Menu
        title={phone ? m.shell_you() : m.account_menu()}
        closeOnNavigation
        navigationAddress={location.publicHref}
        onOpenChange={setMenuOpen}
        trigger={
          trigger ?? (
            <Button
              id="account-menu-button"
              ref={accountTrigger}
              className="ui-touch-target"
              variant="ghost"
              size="icon"
              aria-label={m.account_menu()}
              aria-controls="account-menu"
            >
              <AccountAvatar accountId={subject ?? null} size="default">
                <UserRound className="size-4" />
              </AccountAvatar>
            </Button>
          )
        }
        content={
          <div
            id={phone ? 'phone-account-menu' : 'account-menu'}
            role="group"
            aria-labelledby={phone ? 'phone-account-menu-button' : 'account-menu-button'}
            className="ui-menu-list grid min-w-0 gap-1 md:w-[23rem] md:max-w-full"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b pb-2">
              {identity && name ? (
                <div className="flex min-w-0 flex-[1_0_min(100%,10.5rem)] items-center gap-3 ps-2">
                  <AccountAvatar accountId={identity.id}>
                    {initials(identity.name || identity.handle || name)}
                  </AccountAvatar>
                  <div className="grid min-w-0 gap-0.5 wrap-anywhere text-start">
                    <bdi className="text-base font-semibold">{name}</bdi>
                    {handle && handle !== name ? (
                      <bdi dir="ltr" className="text-sm text-muted-foreground">
                        {handle}
                      </bdi>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <a
                href={websiteAccountSwitchHref(location.publicHref)}
                className={cn('ui-menu-row', identity && 'w-fit! max-w-full shrink-0')}
              >
                <ArrowRightLeft aria-hidden="true" />
                {m.account_switch()}
              </a>
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-1">
              <a href={`/${locale}/settings#profile`} className="ui-menu-row">
                <UserRound aria-hidden="true" />
                {m.settings_profile_heading()}
              </a>
              {settingsLink}
              <ShellPathLink path="/accounts" href={`/${locale}/accounts`} className="ui-menu-row">
                <Users aria-hidden="true" />
                {m.av_accounts()}
              </ShellPathLink>
              {securitySettingsHref ? (
                <a href={securitySettingsHref} data-account-security-settings className="ui-menu-row">
                  <ShieldCheck aria-hidden="true" />
                  {m.account_security_settings()}
                </a>
              ) : security?.lifecycle === lifecycle ? (
                <span
                  role="link"
                  aria-disabled="true"
                  data-account-security-settings
                  className="ui-menu-row text-muted-foreground"
                >
                  <ShieldCheck aria-hidden="true" />
                  {m.account_security_unavailable()}
                </span>
              ) : (
                <span role="status" aria-busy="true" className="ui-menu-row text-muted-foreground">
                  <ShieldCheck aria-hidden="true" />
                  {m.account_security_settings()}
                  <span className="sr-only">{m.candidate_loading()}</span>
                </span>
              )}
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-1 border-y border-border py-1">
              {(compactZone || product) && <MessagesLink pathname={location.pathname} className="ui-menu-row" />}
              <NavigationEntries
                context={{ locale, pathname: location.pathname }}
                session={session}
                placement="account-work"
              >
                {(entry) => <NavigationLink entry={entry} locale={locale} clientRoute menu />}
              </NavigationEntries>
              {canOpenLibrary ? (
                <ShellPathLink path="/library" href={`/${locale}/library`} className="ui-menu-row">
                  <Library aria-hidden="true" />
                  {m.library_nav_library()}
                </ShellPathLink>
              ) : null}
              {canOpenCollections ? (
                <ShellPathLink
                  path="/library/collections"
                  href={`/${locale}/library/collections`}
                  className="ui-menu-row"
                >
                  <Folders aria-hidden="true" />
                  {m.library_nav_collections()}
                </ShellPathLink>
              ) : null}
              {canOpenFollowing ? (
                <ShellPathLink path="/library/following" href={`/${locale}/library/following`} className="ui-menu-row">
                  <Users aria-hidden="true" />
                  {m.library_nav_following()}
                </ShellPathLink>
              ) : null}
              {canOpenFavorites ? (
                <ShellPathLink path="/favorites" href={`/${locale}/favorites`} className="ui-menu-row">
                  <Bookmark aria-hidden="true" />
                  {m.favorites_heading()}
                </ShellPathLink>
              ) : null}
              {menuOpen && <EconomyAccountMenuLink className="ui-menu-row" />}
              <Link to="/check-in" className="ui-menu-row">
                <CalendarCheck aria-hidden="true" />
                {m.checkin_title()}
              </Link>
              <Link to="/my/paths" className="ui-menu-row">
                <Link2 aria-hidden="true" />
                {m.paths_heading()}
              </Link>
              <Link to="/my/footprints" className="ui-menu-row">
                <Footprints aria-hidden="true" />
                {m.footprint_title()}
              </Link>
              <Link to="/realms" className="ui-menu-row">
                <Globe aria-hidden="true" />
                {m.realms_heading()}
              </Link>
            </div>
            <AccountTools visit={{ locale, pathname: location.pathname }} placement="library-tools" />
            <AccountTools visit={{ locale, pathname: location.pathname }} placement="account-tools" />
            {settings}
            <form method="post" action="/auth/sign-out" className="m-0">
              <input type="hidden" name="csrf_token" value={csrfToken ?? ''} />
              <button type="submit" className="ui-menu-row">
                <LogOut aria-hidden="true" />
                {m.account_sign_out()}
              </button>
            </form>
          </div>
        }
      />
    );
  }
  return (
    <Menu
      title={phone ? m.shell_you() : m.account_menu()}
      closeOnNavigation
      navigationAddress={location.publicHref}
      trigger={
        trigger ?? (
          <Button
            data-shell-guest-menu
            ref={accountTrigger}
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            aria-label={m.account_menu()}
          >
            <Ellipsis aria-hidden="true" />
          </Button>
        )
      }
      content={
        <div role="group" aria-label={m.account_menu()} className="ui-menu-list grid min-w-0 gap-1">
          <a href={signInHref} className="ui-menu-row">
            <LogIn aria-hidden="true" />
            {m.account_sign_in()}
          </a>
          <a href={websiteSignUpHref(returnTo)} className="ui-menu-row">
            <UserPlus aria-hidden="true" />
            {m.shell_sign_up()}
          </a>
          {settings}
        </div>
      }
    />
  );
}
export type AppShellProps = {
  children: React.ReactNode;
  navigation?: readonly NavigationContribution[];
  subjectPurchase?: SubjectPurchaseRegions;
  search?: React.ReactNode;
  communities?: React.ReactNode;
  notifications?: React.ReactNode;
};
const inboxShell = createInboxShellPort();
const settingsShell = createSettingsShellPort({
  downloadLocalBlob,
  AppearanceControls,
  PageHeading,
  subjectHref: (subject, locale) => ({ href: subjectHref(subject, locale).href }),
  useOperation: (operation) => useOperation(operation),
  useOperationAdmission: (operation) => useOperationAdmission(operation),
});
export const boundSettingsShellPort = settingsShell;

export function AppShell({
  children,
  navigation = siteNavigation,
  subjectPurchase,
  search,
  communities,
  notifications,
}: AppShellProps) {
  return (
    <SettingsShellProvider port={settingsShell}>
      <InboxShellProvider port={inboxShell}>
        <NavigationProvider contributions={navigation}>
          <FeatureSlotsProvider {...(subjectPurchase ? { subjectPurchase } : {})}>
            <Toaster closeLabel={m.shell_dismiss_notification()} viewportLabel={m.settings_notifications_heading()}>
              <AppearancePreferenceSync />
              <ShellContextNavigationProvider>
                <SideNavProvider communities={communities}>
                  <HeaderSearchPresetProvider>
                    <ShellZoneHeaderProvider>
                      <ReadingToolsProvider>
                        <ShellContent search={search} notifications={notifications}>
                          {children}
                        </ShellContent>
                      </ReadingToolsProvider>
                    </ShellZoneHeaderProvider>
                  </HeaderSearchPresetProvider>
                </SideNavProvider>
              </ShellContextNavigationProvider>
            </Toaster>
          </FeatureSlotsProvider>
        </NavigationProvider>
      </InboxShellProvider>
    </SettingsShellProvider>
  );
}
const StaffHeader = lazy(() => import('../staff/header'));

function ShellContent({
  children,
  search,
  notifications,
}: Pick<AppShellProps, 'children' | 'search' | 'notifications'>) {
  const { state: session, csrfToken } = useSession();
  const location = useLocation();
  const visit = { locale: getLocale(), pathname: location.pathname, searchStr: location.searchStr };
  const router = useRouter();
  const product = useShellProduct();
  const workspace = useShellWorkspaceNavigation();
  const showNavigation = !product || workspace;
  const [documentBar, setDocumentBar] = useState<HTMLDivElement | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(false);
  useLayoutEffect(() => {
    setRailCollapsed(document.documentElement.dataset.nav === 'collapsed');
  }, []);
  useEffect(() => {
    let previous = router.state.location.pathname;
    let directoryReturnKey: string | undefined;
    let historyReturn: ReturnType<typeof beginHistoryReturnFocus>;
    const before = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      if (!historyReturn?.awaitingRealm(toLocation)) {
        historyReturn?.dispose();
        historyReturn = beginHistoryReturnFocus(router, toLocation, document);
      }
      directoryReturnKey = isRealmDirectoryReturnEntry(router, toLocation) ? toLocation.state.__TSR_key : undefined;
    });
    const resolved = router.subscribe('onResolved', () => {
      const current = router.state.location;
      const main = document.getElementById('main-content');
      // The phone drawer closes on navigation. Return to its opener when the rail is hidden.
      restoreHistoryReturnFocus(
        router,
        'home-navigation',
        document.body,
        undefined,
        (href) =>
          [...document.querySelectorAll<HTMLAnchorElement>('[data-shell-primary-links] a[href]')].find(
            (link) => link.href === href && link.getClientRects().length,
          ) ??
          [...document.querySelectorAll<HTMLElement>('[data-open-navigation], [data-shell-rail-toggle]')].find(
            (button) => button.getClientRects().length,
          ),
      );
      const keepReturnFocus = historyReturn?.preservesFocus(current);
      // Query and fragment changes keep the initiating control's focus.
      if (current.pathname !== previous && !current.hash && !hasArrivedInboxReturn(router)) {
        const active = document.activeElement;
        const keepHeaderFocus =
          directoryReturnKey !== undefined &&
          directoryReturnKey === current.state.__TSR_key &&
          active?.closest('[data-shell-header]');
        if (main && !main.contains(active) && !keepHeaderFocus && !keepReturnFocus) main.focus({ preventScroll: true });
      }
      directoryReturnKey = undefined;
      previous = current.pathname;
    });
    return () => {
      historyReturn?.dispose();
      before();
      resolved();
    };
  }, [router]);
  const setCollapsed = (value: boolean) => {
    if (value && document.getElementById('shell-navigation')?.contains(document.activeElement)) {
      document.querySelector<HTMLButtonElement>('[data-shell-rail-toggle]')?.focus({ preventScroll: true });
    }
    setRailCollapsed(value);
    if (value) document.documentElement.dataset.nav = 'collapsed';
    else delete document.documentElement.dataset.nav;
    document.cookie = `rezics_nav=${value ? 'collapsed' : 'expanded'}; Max-Age=31536000; Path=/; SameSite=Lax`;
  };
  // The previous outlet can stay mounted while the next location loads.
  const { path, reading } = useRouterState({
    select: (state) => {
      const match = state.matches.at(-1);
      const path = navigationPathname({ locale: visit.locale, pathname: match?.pathname ?? visit.pathname });
      const search = match?.search as Record<string, unknown> | undefined;
      const chapter =
        search?.view === 'chapter' ||
        search?.view === 'opening' ||
        (search?.view === undefined && Boolean(search?.occurrence));
      const reading =
        (match?.routeId === '/editions/$id' && (match.status === 'pending' || match.status === 'success')) ||
        (chapter && /^\/books\/[^/]+\/read\/?$/.test(path)) ||
        (match?.status === 'success' && /^\/books\/[^/]+\/play\/?$/.test(path));
      return { path, reading };
    },
  });
  // Use the displayed match for both parts. The next address can arrive before its outlet.
  if (reading) {
    return (
      <ShellStyleNonceProvider nonce={router.options.ssr?.nonce}>
        <main
          id="main-content"
          tabIndex={-1}
          className="min-h-dvh min-w-0 outline-none [--bottom-nav-height:0px] [--shell-header-height:0px]"
        >
          <WithinMain value>{children}</WithinMain>
        </main>
      </ShellStyleNonceProvider>
    );
  }
  const staff = staffRoute(path);
  const layout = (
    <ShellStyleNonceProvider nonce={router.options.ssr?.nonce}>
      <PhoneNavigationClearance tabs={!product}>
        <HeaderSearchFilterProvider>
          {session === 'signed-in' && <WishPolling locale={visit.locale} />}
          <SidebarProvider
            style={{ '--sidebar-width': '17rem' } as CSSProperties}
            className="flex-col [--shell-rail-top:var(--shell-header-height)] [--sidebar:var(--background)] [--sidebar-foreground:var(--foreground)] [--sidebar-accent:var(--accent)] [--sidebar-accent-foreground:var(--accent-foreground)] has-[>[data-zone-header-state=hidden]]:[--shell-rail-top:0px]"
            open={!railCollapsed}
            onOpenChange={(open) => {
              if (showNavigation) setCollapsed(!open);
              // The sidebar writes its own cookie after this call; the shell keeps one preference in rezics_nav.
              setTimeout(() => {
                document.cookie = 'sidebar_state=; Max-Age=0; Path=/';
              });
            }}
          >
            <link rel="preload" href={manropeFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
            <TopBar
              documentSlot={
                product === 'studio' && <DocumentBarSlot target={setDocumentBar} navigation={showNavigation} />
              }
              skipNavigation={
                <a href="#main-content" className={skipLink}>
                  {m.shell_skip_to_content()}
                </a>
              }
              navigation={
                showNavigation && (
                  <NavigationToggle visit={visit} session={session} navigationAddress={location.publicHref} />
                )
              }
              logo={
                product ? (
                  <ProductHeader product={product} locale={visit.locale} address={location.publicHref} />
                ) : (
                  <Logo />
                )
              }
              search={
                search ??
                (staff ? (
                  <Suspense fallback={<div className="h-10" />}>
                    <StaffHeader route={staff} />
                  </Suspense>
                ) : undefined)
              }
              actions={
                <ShellTopActions
                  notifications={notifications}
                  session={session}
                  pathname={location.pathname}
                  returnTo={websiteEntryReturn(location.publicHref)}
                  account={<AccountMenu session={session} csrfToken={csrfToken} />}
                />
              }
            />
            {!product && <ScriptFreeNavigation visit={visit} session={session} />}
            <div className="flex min-w-0 flex-1">
              {showNavigation && <NavigationColumn visit={visit} session={session} />}
              <SidebarInset
                id="main-content"
                tabIndex={-1}
                className={cn(
                  'min-w-0 scroll-mt-[calc(var(--shell-header-height)+1rem)] px-3 pb-[calc(max(var(--bottom-nav-height),env(safe-area-inset-bottom,0px))+1rem)] outline-none md:px-6 md:pb-6',
                  path !== '/' && !/^\/feeds\/[^/]+\/?$/.test(path) && 'pt-4 md:pt-6',
                )}
              >
                <div
                  data-shell-page
                  className={cn(
                    'mx-auto w-full min-w-0',
                    staff || navigationPathMatches(visit, '/studio', 'prefix')
                      ? 'max-w-[92rem]'
                      : navigationPathMatches(visit, '/search', 'exact') ||
                          navigationPathMatches(visit, '/library', 'exact')
                        ? 'max-w-7xl'
                        : 'max-w-5xl',
                  )}
                >
                  <DocumentBarHost.Provider value={documentBar}>
                    <WithinMain value>{children}</WithinMain>
                  </DocumentBarHost.Provider>
                </div>
              </SidebarInset>
            </div>
            {!product && (
              <PhoneNavigation
                session={session}
                pathname={location.pathname}
                returnTo={websiteEntryReturn(location.publicHref)}
                account={<AccountMenu session={session} csrfToken={csrfToken} phone />}
              />
            )}
          </SidebarProvider>
        </HeaderSearchFilterProvider>
      </PhoneNavigationClearance>
    </ShellStyleNonceProvider>
  );
  return staff ? (
    <StaffWorkspace key={visit.locale} landing={staff === 'staff'}>
      {layout}
    </StaffWorkspace>
  ) : (
    layout
  );
}

export function HomePage() {
  return <PageHeading>{m.nav_home()}</PageHeading>;
}
