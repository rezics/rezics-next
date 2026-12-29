import { pathManagerHref } from '../../paths/address';
import { operatorOpeningFragment, operatorCreationFragment } from '@rezics/auth-contract';
import { ResourceIdentifier } from '../../resource-identifier';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Menu } from '@rezics/ui/menu';
import { Input } from '@rezics/ui/shadcn/input';
import {
  ArrowLeft,
  ArrowRight,
  UserRound,
  Users,
  BadgeCheck,
  Bot,
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleHelp,
  CodeXml,
  Link2,
  Trash2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { reviewHref, verificationHref } from '../../account-verification/links';
import { ContentItem, ContentItemHeading } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Tombstone } from '@rezics/ui/tombstone';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { usePageFind } from '../../search/header-search/page-find';
import { PageHeading } from '../../shell/page-heading';
import { AccountStaffLinks } from '../staff-navigation/links';
import { managedAccountHref } from './auth-navigation';
import type { WindowNavigation } from './window-route';
import { WindowControls } from './window-controls';
import {
  readCursors,
  issuerPage,
  type Cursors,
  type Detail,
  type Identity,
  type Inventory,
  type ManagementSearch,
  type Page,
} from './data';

const linkClass =
  'inline-flex ui-control min-h-11 items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const actionClass = cn(
  buttonVariants({ variant: 'outline' }),
  'ui-control min-h-11 max-w-full whitespace-normal text-start wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
);
const actionGroupClass = 'flex flex-wrap gap-2';
const badgeClass = 'h-auto min-h-5 max-w-full whitespace-normal wrap-anywhere text-start';
const retryClass = 'ui-control min-h-11 text-start';
function withCoordinates(path: string, cursors: ManagementSearch) {
  const query = new URLSearchParams(cursors).toString();
  return query ? `${path}?${query}` : path;
}

export function managementHref(account: Identity, directory?: Cursors) {
  const path = `/${getLocale()}/${account.kind === 'organization' ? 'organizations' : 'accounts'}/${encodeURIComponent(account.id)}`;
  return withCoordinates(
    path,
    readCursors({
      fromOrganizations: directory?.organizationsCursor,
      fromOperators: directory?.operatorsCursor,
    }),
  );
}

function directoryCursors(cursors: ManagementSearch) {
  return readCursors({
    organizationsCursor: cursors.fromOrganizations,
    operatorsCursor: cursors.fromOperators,
  });
}

function directoryHref(cursors: ManagementSearch) {
  return withCoordinates(`/${getLocale()}/accounts`, directoryCursors(cursors));
}

function name(account: Identity) {
  if (account.displayName) return account.displayName;
  if (account.handle) return `@${account.handle}`;
  return account.kind === 'organization' ? m.managed_unnamed_organization() : m.managed_unnamed();
}
function publicProfileHref(handle: string) {
  return `/${getLocale()}/@${encodeURIComponent(handle)}`;
}

function detailAction(account: Identity) {
  return account.displayName && account.handle
    ? m.acctdirectory_details({ handle: `@${account.handle}` })
    : m.rw_account_details();
}

function DetailAction({ label }: { label: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 text-sm font-medium text-primary wrap-anywhere">
      {label}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
    </span>
  );
}

function ProfileLink({ handle }: { handle: string }) {
  return (
    <a
      className={cn(linkClass, 'gap-2 text-sm font-medium text-foreground no-underline hover:underline')}
      href={publicProfileHref(handle)}
      aria-label={`${m.acctdirectory_profile()} · @${handle}`}
    >
      <UserRound aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      {m.acctdirectory_profile()}
    </a>
  );
}

function IdentityAvatar({ account, personal = false }: { account: Identity; personal?: boolean }) {
  return (
    <AccountAvatar accountId={account.id} organization={account.kind === 'organization'} size={personal ? 'xl' : 'lg'}>
      {account.kind === 'organization' && !account.displayName && !account.handle ? (
        <Building2 aria-hidden="true" className="size-5" />
      ) : (
        initials(account.displayName || account.handle || '')
      )}
    </AccountAvatar>
  );
}

function directoryIdentifiers(page: Inventory) {
  return page.organizations.state === 'ready'
    ? page.organizations.items.flatMap(({ account, navigation }) =>
        navigation?.state === 'admitted' && !account.handle ? [account.id] : [],
      )
    : [];
}

function ManagementIdentityRow({
  claimSubject,
  account,
  state,
  href,
  onOpen,
  showHandle = true,
  viewer = false,
  notice,
  management = false,
  directoryRow,
  peers,
}: {
  claimSubject?: string | undefined;
  peers?: readonly string[];
  account: Identity | null;
  state: string;
  href?: string | undefined;
  onOpen?: ((event: MouseEvent<HTMLElement>) => void) | undefined;
  showHandle?: boolean;
  viewer?: boolean;
  notice?: string | undefined;
  management?: boolean;
  directoryRow?: string | undefined;
}) {
  const identity = account && !showHandle ? { ...account, handle: null } : account;
  const title = identity ? name(identity) : m.managed_missing_title();
  const action = management && href && identity ? detailAction(identity) : null;
  const handle = identity?.handle;
  const organizationId = action && identity?.kind === 'organization' && !handle ? identity.id : null;

  return (
    <ContentItem
      {...(href ? { href } : {})}
      {...(action
        ? {
            primaryLinkLabel: [title, organizationId && shortenIdentifier(organizationId, peers), action]
              .filter(Boolean)
              .join(' · '),
            primaryLinkDataSlot: 'management',
          }
        : {})}
      onClick={action ? onOpen : undefined}
      data-directory-row={directoryRow}
      tabIndex={directoryRow && !action ? -1 : undefined}
      className={cn(
        'min-h-14 [&_[data-content-item-slot=state]]:pointer-events-none',
        directoryRow && 'focus-within:bg-muted/60 focus:outline-2 focus:outline-offset-2 focus:outline-ring',
      )}
      headingLevel={3}
      railPlacement={management && !organizationId ? 'responsive' : 'beside'}
      visual={
        identity ? (
          <IdentityAvatar account={identity} />
        ) : (
          <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
            <CircleHelp aria-hidden="true" className="size-5" />
          </span>
        )
      }
      title={title}
      metadata={
        action ? (
          <>
            {organizationId ? (
              <ResourceIdentifier value={organizationId} peers={peers} label={m.acctdirectory_organization_id()} />
            ) : (
              <DetailAction label={action} />
            )}
          </>
        ) : viewer || (handle && identity?.displayName) ? (
          <>
            {handle && identity?.displayName && <p>@{handle}</p>}
            {viewer && <span className="font-semibold text-foreground">{m.shell_you()}</span>}
          </>
        ) : null
      }
      preview={notice && <p className="max-w-prose text-muted-foreground">{notice}</p>}
      state={
        <Badge variant="secondary" className={badgeClass}>
          {state}
        </Badge>
      }
      trailing={
        organizationId && <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
      }
      actions={
        management &&
        (claimSubject && identity && href ? (
          <a className={linkClass} href={verificationHref(identity.id, claimSubject)}>
            {m.settings_verification_submit()}
          </a>
        ) : (
          handle && <ProfileLink handle={handle} />
        ))
      }
    />
  );
}

function Frame({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <article
      className={cn(
        '@container mx-auto w-full min-w-0 space-y-5 pb-8 wrap-anywhere sm:space-y-6',
        !action && 'max-w-4xl',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeading>{title}</PageHeading>
        {action}
      </div>
      {children}
    </article>
  );
}
function Failure({ page, retry }: { page: Exclude<Page<unknown>, { state: 'ready' }>; retry: () => void }) {
  const title =
    page.state === 'denied'
      ? m.managed_denied_title()
      : page.state === 'preparing'
        ? m.managed_preparing_title()
        : page.state === 'missing'
          ? m.managed_missing_title()
          : page.state === 'signed-out'
            ? m.managed_sign_in_title()
            : m.managed_unavailable_title();
  const text =
    page.state === 'denied'
      ? m.managed_denied_text()
      : page.state === 'preparing'
        ? m.managed_preparing_text()
        : page.state === 'missing'
          ? m.managed_missing_text()
          : page.state === 'signed-out'
            ? m.managed_sign_in_text()
            : m.managed_unavailable_text();
  return (
    <Alert>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{text}</p>
        {page.state === 'signed-out' ? (
          <a className={linkClass} href={`/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/accounts`)}`}>
            {m.managed_sign_in_title()}
          </a>
        ) : (
          <Button className={retryClass} variant="outline" onClick={retry}>
            {m.managed_refresh()}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
function Operator({ account }: { account: Identity | null }) {
  return account ? (
    <div className="flex min-w-0 flex-col items-start gap-1">
      {account.handle ? (
        <a className={`${linkClass} text-base font-semibold`} href={publicProfileHref(account.handle)}>
          {name(account)}
        </a>
      ) : (
        <p className="font-medium">{name(account)}</p>
      )}
      {account.handle && account.displayName && <p className="text-sm text-muted-foreground">@{account.handle}</p>}
    </div>
  ) : (
    <Tombstone shape="row" labels={{ unavailable: m.managed_missing_title() }} />
  );
}
const regionClass =
  'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function DirectoryFinder({ page, lists }: { page: Inventory; lists: RefObject<HTMLDivElement | null> }) {
  const input = useRef<HTMLInputElement>(null);
  const status = useId();
  const [find, setFind] = useState({ page, text: '', index: 0 });
  const result = useRef<HTMLDivElement>(null);
  const submitted = useRef(false);
  const organizations = page.organizations.state === 'ready' ? page.organizations.items : [];
  // Positions identify occurrences within this read, including the same identity in both lists.
  const entries = [
    ...organizations.map((item, index) => ({
      row: `organization-${index}`,
      exactId: item.navigation?.state === 'admitted' ? item.account.id : null,
      organizationId: item.navigation?.state === 'admitted' && !item.account.handle ? item.account.id : null,
      section: m.managed_organizations_title(),
      role: item.role === 'owner' ? m.managed_owner() : m.managed_member(),
      account: item.navigation?.state === 'concealed' ? null : item.account,
    })),
    ...page.responsibilities.items.map((item, index) => ({
      row: `operator-${index}`,
      exactId: item.navigation?.state === 'admitted' ? item.account?.id : null,
      organizationId: null,
      section: m.managed_operated_title(),
      role: item.state === 'current' ? m.acctdirectory_operated_by_you() : m.managed_reconciling(),
      account: item.navigation?.state === 'concealed' ? null : item.account,
    })),
  ];
  const enabled = entries.some(
    ({ account, organizationId }) => account?.displayName || account?.handle || organizationId,
  );
  const placeholder = entries.some((item) => item.organizationId) ? m.acctdirectory_query_id() : m.rwacclocate_query();
  const inHeader = usePageFind({
    enabled,
    label: placeholder,
    query: find.page === page ? find.text : '',
    onSubmit(text) {
      submitted.current = Boolean(text.trim());
      setFind({ page, text, index: 0 });
    },
  });
  const locale = getLocale();
  const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase(locale);
  const peers = directoryIdentifiers(page);
  const query = fold(find.text.trim());
  const matches = query
    ? entries.filter(({ account, organizationId, exactId }) => {
        if (exactId && fold(exactId) === query) return true;
        if (
          organizationId &&
          (fold(organizationId).includes(query) || fold(shortenIdentifier(organizationId, peers)).includes(query))
        )
          return true;
        if (!account) return false;
        if (account.handle && fold(`@${account.handle}`).includes(query)) return true;
        return !!account.displayName && fold(account.displayName).includes(query);
      })
    : [];
  const match = matches[find.index];
  const move = (step: number) => {
    if (matches.length > 1) setFind({ ...find, index: (find.index + step + matches.length) % matches.length });
  };
  const jump = () => {
    if (!match) return;
    const row = lists.current?.querySelector<HTMLElement>(`[data-directory-row="${match.row}"]`);
    if (!row) return;
    const target = row.querySelector<HTMLAnchorElement>('a[data-content-item-link="management"]') ?? row;
    target.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'center' });
  };
  useLayoutEffect(() => {
    if (!submitted.current || !inHeader || find.page !== page) return;
    submitted.current = false;
    if (matches.length === 1) jump();
    else {
      result.current?.focus({ preventScroll: true });
      result.current?.scrollIntoView({ block: 'center' });
    }
  });
  if (find.page !== page) {
    submitted.current = false;
    setFind({ page, text: '', index: 0 });
    return null;
  }
  if (!enabled || (inHeader ? !query : entries.length < 5)) return null;
  const clear = () => {
    setFind({ page, text: '', index: 0 });
    input.current?.focus();
  };
  const iconClass = 'ui-touch-target shrink-0';
  return (
    <div
      ref={result}
      tabIndex={-1}
      role={inHeader ? 'region' : 'search'}
      aria-label={m.rwacclocate_scope()}
      className="min-w-0 space-y-2 focus-visible:outline-ring"
    >
      {!inHeader && (
        <>
          <label className="block text-sm font-medium" htmlFor={`${status}-input`}>
            {m.rwacclocate_scope()}
          </label>
          <div className="flex min-w-0 items-center gap-1">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                ref={input}
                id={`${status}-input`}
                type="search"
                aria-describedby={status}
                placeholder={placeholder}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                className="ps-9 [&::-webkit-search-cancel-button]:hidden"
                value={find.text}
                onChange={(event) => setFind({ page, text: event.currentTarget.value, index: 0 })}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
                  if (event.key === 'Enter') jump();
                  else if (event.key === 'Escape' && find.text) clear();
                  else if (event.key === 'ArrowDown' && matches.length > 1) move(1);
                  else if (event.key === 'ArrowUp' && matches.length > 1) move(-1);
                  else return;
                  event.preventDefault();
                }}
              />
            </div>
            {find.text && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={iconClass}
                aria-label={m.profile_activity_search_clear()}
                onClick={clear}
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
        </>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <div id={status} role="status" aria-atomic="true" className="min-w-0 flex-1 basis-48 text-sm wrap-anywhere">
          {match?.account ? (
            <>
              <p className="text-muted-foreground">
                {m.reader_find_position({ position: find.index + 1, count: matches.length })} · {match.section} ·{' '}
                {match.role}
              </p>
              <bdi className="font-medium">{name(match.account)}</bdi>
              {match.organizationId && (
                <code dir="ltr" className="block text-xs">
                  {shortenIdentifier(match.organizationId, peers)}
                </code>
              )}
              {match.account.displayName && match.account.handle && <bdi> @{match.account.handle}</bdi>}
            </>
          ) : query ? (
            m.rw_access_no_matches()
          ) : null}
        </div>
        {match && (
          <div className="flex max-w-full items-center gap-1">
            {matches.length > 1 &&
              ([-1, 1] as const).map((step) => {
                const label = step < 0 ? m.reader_find_previous() : m.reader_find_next();
                const Icon = step < 0 ? ChevronUp : ChevronDown;
                return (
                  <Button
                    key={step}
                    type="button"
                    variant="outline"
                    size="icon"
                    className={iconClass}
                    aria-label={label}
                    title={label}
                    onClick={() => move(step)}
                  >
                    <Icon aria-hidden />
                  </Button>
                );
              })}
            <Button type="button" className={cn(retryClass, 'min-w-0 shrink')} onClick={jump}>
              {m.rwacclocate_jump()}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Responsibilities({
  organization = false,
  createHref,
  directory,
  page,
  cursors,
  navigation,
}: {
  directory?: boolean;
  organization?: boolean;
  createHref?: string | undefined;
  page: Inventory['responsibilities'] | NonNullable<Detail['responsibilities']>;
  cursors: ManagementSearch;
  navigation?: WindowNavigation | undefined;
}) {
  return (
    <ContentSection
      role="region"
      aria-label={m.managed_operated_title()}
      tabIndex={-1}
      data-management-feed="operatorsCursor"
      className={regionClass}
    >
      <ContentSectionHeader className="flex items-center justify-between flex-wrap gap-x-4">
        <ContentSectionTitle>
          <ContentItemHeading level={2} className="flex items-center gap-2 text-lg font-semibold">
            <Bot aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            {m.managed_operated_title()}
          </ContentItemHeading>
        </ContentSectionTitle>
        {createHref && (
          <a className={quietLink} href={createHref} referrerPolicy="no-referrer">
            {m.managed_create_automation()}
          </a>
        )}
      </ContentSectionHeader>
      <ContentSectionBody className="space-y-4">
        <WindowControls navigation={navigation} cursor={page.next} field="operatorsCursor" cursors={cursors} />
        {page.items.length ? (
          <ul className="divide-y px-1">
            {page.items.map((item, index) => (
              <ManagementIdentityRow
                key={item.reservationId}
                directoryRow={directory ? `operator-${index}` : undefined}
                management
                notice={item.state === 'reconciling' ? m.rw_account_pending() : m.rw_account_hold()}
                account={item.account}
                href={
                  item.account && item.state === 'current' && item.navigation?.state === 'admitted'
                    ? managementHref(item.account, directory ? cursors : directoryCursors(cursors))
                    : undefined
                }
                onOpen={(event) =>
                  navigation?.follow?.(
                    event,
                    directory
                      ? { section: 'operatorsCursor', accountId: item.accountId, reservationId: item.reservationId }
                      : undefined,
                  )
                }
                showHandle={item.navigation?.state !== 'concealed'}
                state={
                  item.state === 'current'
                    ? organization
                      ? m.acctdirectory_operated_by_org()
                      : m.acctdirectory_operated_by_you()
                    : m.managed_reconciling()
                }
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            {page.next ? m.settings_managed_no_responsibilities_page() : m.managed_no_responsibilities()}
          </p>
        )}
        {page.items.length > 4 && (
          <WindowControls footer navigation={navigation} cursor={page.next} field="operatorsCursor" cursors={cursors} />
        )}
      </ContentSectionBody>
    </ContentSection>
  );
}
export function ManagedAccountsPage({
  reviewer,
  page,
  cursors = {},
  retry,
  navigation,
}: {
  reviewer?: (() => boolean) | undefined;
  page: Page<Inventory>;
  cursors?: Cursors & { claimSubject?: string };
  retry: (event?: MouseEvent<HTMLElement>) => void;
  navigation?: WindowNavigation | undefined;
}) {
  const lists = useRef<HTMLDivElement>(null);
  if (page.state !== 'ready')
    return (
      <Frame title={m.managed_title()}>
        <Failure page={page} retry={retry} />
        {page.state !== 'signed-out' &&
          (['organizationsCursor', 'operatorsCursor'] as const)
            .filter((field) => cursors[field])
            .map((field) => (
              <WindowControls key={field} cursor={null} field={field} cursors={cursors} navigation={navigation} />
            ))}
      </Frame>
    );
  const create = page.organizationsAvailable === true ? issuerPage(page.issuer, '/organizations/new') : null;
  const account = page.value.viewer.account;
  const peers = directoryIdentifiers(page.value);
  const personalAction = detailAction(account);
  const identityLink = cn(linkClass, 'gap-2 rounded-sm text-sm font-medium no-underline hover:underline');
  return (
    <Frame
      title={m.managed_title()}
      action={
        <Button className={retryClass} variant="ghost" onClick={retry}>
          <RefreshCw aria-hidden="true" />
          {m.managed_refresh()}
        </Button>
      }
    >
      {cursors.claimSubject && (
        <p>
          {m.agentclaim_choose()} · <ResourceIdentifier value={cursors.claimSubject} />
        </p>
      )}
      <div
        ref={navigation?.directory}
        className={cn(
          'grid min-w-0 items-start gap-5 border-t border-border pt-5 @4xl:grid-cols-[16rem_minmax(0,1fr)] @4xl:gap-9 @4xl:pt-7',
          'max-md:[&_:is(a,button,[data-management-feed])]:scroll-mb-[calc(5rem+env(safe-area-inset-bottom))]',
        )}
      >
        <section
          data-management-personal=""
          aria-label={m.managed_your_account()}
          tabIndex={-1}
          className={cn(regionClass, 'grid min-w-0 gap-3 @4xl:gap-5')}
        >
          <ContentItemHeading
            level={2}
            className="sr-only @4xl:not-sr-only @4xl:flex @4xl:min-h-11 @4xl:items-center @4xl:text-lg @4xl:font-semibold"
          >
            {m.managed_your_account()}
          </ContentItemHeading>
          <div className="flex min-w-0 items-start gap-3">
            <IdentityAvatar account={account} personal />
            <a
              href={managementHref(account, cursors)}
              aria-label={[name(account), personalAction].join(' · ')}
              data-content-item-link="management"
              onClick={(event) => navigation?.follow?.(event, { section: 'personal' })}
              className={cn(
                linkClass,
                'min-w-0 flex-col items-start rounded-md text-foreground no-underline hover:bg-muted',
              )}
            >
              <span className="text-lg font-semibold @4xl:text-xl">{name(account)}</span>
              <DetailAction label={personalAction} />
            </a>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-1 @4xl:grid-cols-1">
            {account.handle && <ProfileLink handle={account.handle} />}
            <a className={identityLink} href={`/${getLocale()}/settings#profile`}>
              <Pencil aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              {m.managed_actions_profile()}
            </a>
            <a className={identityLink} href={`/${getLocale()}/settings#account`}>
              <Settings aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              {m.settings_heading()}
            </a>
            <a className={identityLink} href={verificationHref(account.id, cursors.claimSubject)}>
              <BadgeCheck aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              {cursors.claimSubject ? m.settings_verification_submit() : m.agentclaim_title()}
            </a>
          </div>
          {reviewer && (
            <div className="border-t border-border pt-3">
              <a
                className={cn(linkClass, 'gap-2 text-sm font-medium')}
                href={reviewHref()}
                onClick={(event) => {
                  if (!reviewer()) event.preventDefault();
                }}
              >
                <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
                {m.av_review_title()}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              </a>
            </div>
          )}
        </section>
        <div ref={lists} className="min-w-0 space-y-6 @4xl:border-s @4xl:border-border @4xl:ps-9">
          <DirectoryFinder
            key={JSON.stringify([getLocale(), account.id, cursors.organizationsCursor, cursors.operatorsCursor])}
            page={page.value}
            lists={lists}
          />
          <ContentSection
            role="region"
            aria-label={m.managed_organizations_title()}
            tabIndex={-1}
            data-management-feed="organizationsCursor"
            className={cn(regionClass, '@4xl:border-t-0 @4xl:pt-0')}
          >
            <ContentSectionHeader className="flex flex-wrap items-center justify-between gap-x-2">
              <ContentSectionTitle>
                <ContentItemHeading level={2} className="flex items-center gap-2 text-lg font-semibold">
                  <Building2 aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                  {m.managed_organizations_title()}
                </ContentItemHeading>
              </ContentSectionTitle>
              {create && (
                <a className={cn(linkClass, 'gap-1 text-sm font-medium no-underline hover:underline')} href={create}>
                  <Plus aria-hidden="true" className="size-4 shrink-0" />
                  {m.managed_create_organization()}
                </a>
              )}
            </ContentSectionHeader>
            <ContentSectionBody className="space-y-4">
              <WindowControls
                navigation={navigation}
                cursor={page.value.organizations.next}
                field="organizationsCursor"
                cursors={cursors}
              />
              {page.value.organizations.items.some(({ navigation }) => navigation?.state !== 'admitted') && (
                <p className="max-w-prose text-sm text-muted-foreground">{m.managed_membership_text()}</p>
              )}
              {page.value.organizations.state === 'preparing' ? (
                <p role="status">{m.managed_preparing_text()}</p>
              ) : page.value.organizations.items.length ? (
                <ul className="divide-y px-1">
                  {page.value.organizations.items.map(({ account, role, navigation: access }, index) => (
                    <ManagementIdentityRow
                      key={account.id}
                      peers={peers}
                      claimSubject={access?.state === 'admitted' ? cursors.claimSubject : undefined}
                      directoryRow={`organization-${index}`}
                      account={account}
                      management
                      href={access?.state === 'admitted' ? managementHref(account, cursors) : undefined}
                      onOpen={(event) => navigation?.follow?.(event, { section: 'organizationsCursor' })}
                      showHandle={access?.state !== 'concealed'}
                      state={role === 'owner' ? m.managed_owner() : m.managed_member()}
                    />
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">
                  {page.value.organizations.next ? m.managed_no_current_page() : m.managed_no_organizations()}
                </p>
              )}
              {page.value.organizations.items.length > 4 && (
                <WindowControls
                  footer
                  navigation={navigation}
                  cursor={page.value.organizations.next}
                  field="organizationsCursor"
                  cursors={cursors}
                />
              )}
            </ContentSectionBody>
          </ContentSection>
          <Responsibilities directory page={page.value.responsibilities} cursors={cursors} navigation={navigation} />
          <AutomationEntries issuer={page.issuer} />
        </div>
      </div>
    </Frame>
  );
}
const quietLink = cn(linkClass, 'gap-2 text-sm font-medium no-underline hover:underline');

function ManagementNavigation({
  cursors,
  navigation,
  retry,
}: {
  cursors: ManagementSearch;
  navigation: WindowNavigation | undefined;
  retry: () => void;
}) {
  return (
    <nav aria-label={m.managed_title()} className="flex flex-wrap items-center justify-between gap-x-3">
      <a href={directoryHref(cursors)} className={cn(quietLink, 'text-muted-foreground')} onClick={navigation?.follow}>
        <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
        {m.managed_back()}
      </a>
      <Button variant="ghost" className={retryClass} onClick={retry}>
        <RefreshCw aria-hidden="true" />
        {m.managed_refresh()}
      </Button>
    </nav>
  );
}

export function AccountManagementPage({
  page,
  organizationViewerId,
  cursors = {},
  retry,
  navigation,
}: {
  page: Page<Detail>;
  organizationViewerId?: string | undefined;
  cursors?: ManagementSearch;
  retry: () => void;
  navigation?: WindowNavigation | undefined;
}) {
  if (page.state !== 'ready')
    return (
      <Frame title={m.managed_detail_title()}>
        {page.state !== 'signed-out' && (
          <a href={directoryHref(cursors)} className={actionClass} onClick={navigation?.follow}>
            {m.managed_back()}
          </a>
        )}
        <Failure page={page} retry={retry} />
        {page.state !== 'signed-out' &&
          (['operatorsCursor', 'membersCursor'] as const)
            .filter((field) => cursors[field])
            .map((field) => (
              <WindowControls key={field} cursor={null} field={field} cursors={cursors} navigation={navigation} />
            ))}
      </Frame>
    );
  const value = page.value;
  if (value.account.kind === 'organization')
    return (
      <OrganizationManagement
        page={page}
        viewerId={organizationViewerId}
        cursors={cursors}
        navigation={navigation}
        retry={retry}
      />
    );
  const actions = page.authNavigation?.accountId === value.account.id ? page.authNavigation.actions : undefined;
  const links = (['rename', 'transfer'] as const).flatMap((name) => {
    const action = actions?.[name];
    if (action?.state !== 'available') return [];
    return [
      <a key={name} className={actionClass} href={action.href}>
        {name === 'rename' ? m.managed_actions_rename() : m.managed_actions_transfer()}
      </a>,
    ];
  });
  const opening = issuerPage(page.issuer, '/automated/open');
  const selection =
    !value.self && value.operator && value.operator.id === value.relation?.operatorAccountId
      ? operatorOpeningFragment(value.account.id, value.operator.id)
      : null;
  const deletion = value.self ? issuerPage(page.issuer, '/account/delete') : null;
  return (
    <article className="@container mx-auto min-w-0 max-w-4xl space-y-5 pb-8 wrap-anywhere">
      <header className="space-y-3">
        <ManagementNavigation cursors={cursors} navigation={navigation} retry={retry} />
        <div data-slot="account-management-identity" className="flex min-w-0 items-start gap-3 @lg:gap-4">
          <IdentityAvatar account={value.account} />
          <div className="min-w-0 flex-1">
            <PageHeading className="text-2xl sm:text-3xl">{name(value.account)}</PageHeading>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <AccountProfile account={value.account} className={quietLink} />
              {opening && selection && value.operator ? (
                <ResourceIdentifier value={value.account.id} peers={[value.operator.id]} />
              ) : null}
              {value.self ? (
                <a href={`/${getLocale()}/settings#profile`} className={quietLink}>
                  <Pencil aria-hidden="true" className="size-4 shrink-0" />
                  {m.managed_edit_profile()}
                </a>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              {value.relation ? m.managed_automated_identity() : m.managed_human_identity()}
            </p>
            {value.role ? (
              <p className="flex flex-wrap items-center gap-2">
                {m.managed_your_role()}{' '}
                <Badge variant="secondary" className={badgeClass}>
                  {value.role === 'owner' ? m.managed_owner() : m.managed_member()}
                </Badge>
              </p>
            ) : null}
            {value.relation ? (
              <div className="min-w-0 space-y-2 border-t border-border pt-3">
                <ContentItemHeading level={2} className="font-medium">
                  {m.managed_operator_title()}
                </ContentItemHeading>
                <div className="flex flex-wrap items-start gap-x-4">
                  <Operator account={value.operator} />
                  {opening && selection && value.operator ? (
                    <ResourceIdentifier value={value.operator.id} peers={[value.account.id]} />
                  ) : null}
                </div>
                {opening && selection ? (
                  <a className={actionClass} href={opening + selection} referrerPolicy="no-referrer">
                    {m.managed_actions_switch({
                      account: value.account.handle ? '@' + value.account.handle : name(value.account),
                    })}
                  </a>
                ) : null}
              </div>
            ) : null}
            <AccountStaffLinks accountId={value.account.id} />
          </div>
        </div>
      </header>
      {value.responsibilities ? (
        <Responsibilities page={value.responsibilities} cursors={cursors} navigation={navigation} />
      ) : null}
      <ContentSection>
        <ContentSectionHeader>
          <ContentSectionTitle>
            <ContentItemHeading level={2}>{m.managed_actions_title()}</ContentItemHeading>
          </ContentSectionTitle>
        </ContentSectionHeader>
        <ContentSectionBody className="space-y-3 text-sm">
          <nav aria-label={m.managed_actions_title()} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <a className={actionClass} href={managedAccountHref(`/${getLocale()}/settings`, value.account.id)}>
              <Settings aria-hidden="true" className="size-4 shrink-0" />
              {m.managed_options()}
            </a>
            {links}
            <AccountChangeHelp />
          </nav>
          {value.relation && actions?.transfer.state !== 'available' ? <p>{m.managed_transfer_unavailable()}</p> : null}
          {deletion ? (
            <div className="border-t pt-3">
              <a className={cn(quietLink, 'text-destructive')} href={deletion}>
                <Trash2 aria-hidden="true" className="size-4 shrink-0" />
                {m.managed_delete_self()}
              </a>
            </div>
          ) : null}
        </ContentSectionBody>
      </ContentSection>
    </article>
  );
}

function AccountProfile({ account, className }: { account: Identity; className: string }) {
  if (!account.handle) return <p>{m.managed_handleless()}</p>;
  if (!account.displayName) return <ProfileLink handle={account.handle} />;
  return (
    <a className={className} href={publicProfileHref(account.handle)}>
      @{account.handle}
    </a>
  );
}

function AccountChangeHelp() {
  return (
    <Menu
      title={m.managed_changes_title()}
      trigger={
        <Button type="button" variant="ghost" className="ui-control min-h-11 text-start text-muted-foreground">
          <CircleHelp aria-hidden />
          {m.managed_changes_title()}
        </Button>
      }
      content={<p className="max-w-prose text-sm wrap-anywhere">{m.managed_operation_status()}</p>}
    />
  );
}

function OrganizationManagement({
  page,
  viewerId,
  cursors,
  navigation,
  retry,
}: {
  page: Extract<Page<Detail>, { state: 'ready' }>;
  viewerId: string | undefined;
  cursors: ManagementSearch;
  navigation: WindowNavigation | undefined;
  retry: () => void;
}) {
  const { account, role, members, responsibilities } = page.value;
  const projected = page.authNavigation?.accountId === account.id ? page.authNavigation : null;
  const membership = projected?.actions.members;
  const create = responsibilities && viewerId ? issuerPage(page.issuer, '/automated/new') : null;
  const selector = operatorCreationFragment(account.id);
  const apps = role === 'owner' && viewerId && projected?.viewerId === viewerId ? projected.actions.apps : null;
  return (
    <article className="@container mx-auto min-w-0 max-w-6xl space-y-5 pb-8 wrap-anywhere">
      <header className="space-y-3">
        <ManagementNavigation cursors={cursors} navigation={navigation} retry={retry} />
        <div data-slot="account-management-identity" className="flex min-w-0 items-start gap-3 @lg:gap-4">
          <IdentityAvatar account={account} />
          <div className="min-w-0 flex-1">
            <PageHeading className="text-2xl sm:text-3xl">{name(account)}</PageHeading>
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
              {account.handle && <AccountProfile account={account} className={quietLink} />}
              {role && (
                <p className="flex min-h-11 flex-wrap items-center gap-2">
                  {m.acctdirectory_role()}
                  <Badge variant="secondary" className={badgeClass}>
                    {role === 'owner' ? m.managed_owner() : m.managed_member()}
                  </Badge>
                </p>
              )}
              {!account.handle && <ResourceIdentifier value={account.id} label={m.acctdirectory_organization_id()} />}
            </div>
            <p className="max-w-prose text-sm text-muted-foreground">{m.managed_organization_identity()}</p>
            <AccountStaffLinks accountId={account.id} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <a className={quietLink} href={verificationHref(account.id)}>
            {m.av_status_title()}
          </a>
          <a className={quietLink} href={managedAccountHref(`/${getLocale()}/settings`, account.id)}>
            <Settings aria-hidden="true" className="size-4 shrink-0" />
            {m.managed_options()}
          </a>
          {role === 'owner' && (
            <a href={pathManagerHref(getLocale(), { ownerId: account.id })} className={quietLink}>
              <Link2 aria-hidden="true" className="size-4 shrink-0" />
              {m.paths_heading()}
            </a>
          )}
          {apps?.state === 'available' ? (
            <a href={apps.href} referrerPolicy="no-referrer" className={quietLink}>
              <CodeXml aria-hidden="true" className="size-4 shrink-0" />
              {m.managed_actions_apps()}
            </a>
          ) : null}
          <AccountChangeHelp />
        </div>
      </header>
      <div
        className={cn(
          'grid min-w-0 items-start gap-6',
          responsibilities && '@4xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @4xl:gap-9',
        )}
      >
        <ContentSection
          role="region"
          aria-label={m.acctdirectory_members()}
          tabIndex={-1}
          data-management-feed="membersCursor"
          className={regionClass}
        >
          <ContentSectionHeader className="flex flex-wrap items-center justify-between gap-x-3">
            <ContentSectionTitle>
              <ContentItemHeading level={2} className="flex items-center gap-2 text-lg font-semibold">
                <Users className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {m.acctdirectory_members()}
              </ContentItemHeading>
            </ContentSectionTitle>
            {membership?.state === 'available' && (
              <a
                className={cn(
                  actionClass,
                  'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground',
                )}
                href={membership.href}
                referrerPolicy="no-referrer"
              >
                {m.acctdirectory_manage_members()}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              </a>
            )}
          </ContentSectionHeader>
          <ContentSectionBody className="space-y-3">
            {members.state === 'denied' && <p>{m.managed_holders_denied()}</p>}
            {membership?.state === 'unavailable' && (
              <p className="text-sm text-muted-foreground">{m.rw_access_members_unavailable()}</p>
            )}
            {members.state !== 'denied' && (
              <>
                <WindowControls navigation={navigation} cursor={members.next} field="membersCursor" cursors={cursors} />
                <OrganizationRoster
                  key={JSON.stringify([account.id, cursors.membersCursor])}
                  items={members.items}
                  viewerId={viewerId}
                />
                {members.items.length > 4 && (
                  <WindowControls
                    footer
                    navigation={navigation}
                    cursor={members.next}
                    field="membersCursor"
                    cursors={cursors}
                  />
                )}
              </>
            )}
          </ContentSectionBody>
        </ContentSection>
        {responsibilities && (
          <Responsibilities
            organization
            createHref={create && selector ? create + selector : undefined}
            page={responsibilities}
            cursors={cursors}
            navigation={navigation}
          />
        )}
      </div>
    </article>
  );
}

function OrganizationRoster({ items, viewerId }: { items: Detail['members']['items']; viewerId: string | undefined }) {
  const [filter, setFilter] = useState('');
  if (!items.length) return <p className="text-muted-foreground">{m.managed_no_holders()}</p>;
  const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase(getLocale());
  const query = fold(filter.trim());
  const visible = items.filter(({ account, role }) => {
    if (account && fold(account.id) === query) return true;
    const identity = account ? name(account) : m.managed_missing_title();
    const label = role === 'owner' ? m.managed_owner() : m.managed_member();
    return [identity, account?.handle && `@${account.handle}`, label].some(
      (field) => field && fold(field).includes(query),
    );
  });
  return (
    <>
      {(items.length > 1 || filter) && (
        <Input
          type="search"
          aria-label={m.rw_access_filter_members()}
          placeholder={m.rw_access_filter_members()}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      {visible.length ? (
        <ul className="divide-y px-1">
          {visible.map((item) => (
            <ManagementIdentityRow
              key={item.accountId}
              viewer={!!viewerId && item.accountId === viewerId && item.account?.id === viewerId}
              account={item.account}
              href={item.account?.handle ? publicProfileHref(item.account.handle) : undefined}
              state={item.role === 'owner' ? m.managed_owner() : m.managed_member()}
            />
          ))}
        </ul>
      ) : (
        <p role="status" className="py-4 text-muted-foreground">
          {m.rw_access_no_matches()}
        </p>
      )}
    </>
  );
}

function AutomationEntries({ issuer }: { issuer: string | null }) {
  const create = issuerPage(issuer, '/automated/new');
  const open = issuerPage(issuer, '/automated/open');
  if (!create && !open) return null;
  return (
    <ContentSection>
      <ContentSectionHeader>
        <ContentSectionTitle>
          <ContentItemHeading level={2} className="text-base">
            {m.managed_automation_title()}
          </ContentItemHeading>
        </ContentSectionTitle>
      </ContentSectionHeader>
      <ContentSectionBody className="space-y-3">
        <nav aria-label={m.managed_automation_title()} className={actionGroupClass}>
          {create ? (
            <a className={actionClass} href={create}>
              {m.managed_create_automation()}
            </a>
          ) : null}
          {open ? (
            <a className={actionClass} href={open}>
              {m.managed_open_automation()}
            </a>
          ) : null}
        </nav>
      </ContentSectionBody>
    </ContentSection>
  );
}
