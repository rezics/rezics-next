import { PageButton, PageNavigation, numberedPageClass } from '@rezics/ui/page-navigation';
import { RetainedPageNumbers } from '../search/visited-page-navigation';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useLocation, useRouter } from '@tanstack/react-router';
import { Bot, Building2, ChevronRight, RefreshCw } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { ContentItem, ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useAccounts } from './managed-account-capabilities';
import { readManagedAccountsInventory } from './actions';
import { useManagedReaderLifetime, useManagedSessionReader, type ManagedSessionReader } from './managed-session-reader';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { usePreferenceRetry } from './preference-failure-retry';
import {
  managedAccountHref,
  ManagedAccountsInventory,
  type ManagedAccountsFailure,
  type ManagedAccountsIO,
  type ManagedAccountsSnapshot,
  type ManagedFeed,
  type ManagedIdentity,
} from './managed-accounts-read';

const nativeIO: ManagedAccountsIO = (data, signal) =>
  readManagedAccountsInventory({ data, ...(signal ? { signal } : {}) });
// Grow with translated labels while retaining native button and focus behavior.
const recoveryButtonClassName = 'ui-control shrink text-center';
const stateClassName = 'h-auto min-h-5 max-w-full shrink whitespace-normal wrap-anywhere';
const identityRowClassName =
  'min-h-14 max-w-full wrap-anywhere [&_[data-content-item-slot=title]]:line-clamp-none [&_[data-content-item-slot=state]]:pointer-events-none';
const headingClassName =
  'flex min-h-11 items-center gap-2 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

type RowFeed = 'self' | ManagedFeed;
function IdentityRow({
  account,
  children,
  href,
  notice,
  feed,
  rowKey,
  initials,
}: {
  account: ManagedIdentity;
  children?: ReactNode;
  href?: string | undefined;
  notice?: string;
  feed: RowFeed;
  rowKey: string;
  initials: (name: string, fallback?: string) => string;
}) {
  const name = account.displayName || (account.handle ? `@${account.handle}` : m.managed_unnamed());
  const handle = account.displayName && account.handle ? `@${account.handle}` : null;
  const action = href && (handle ? m.acctdirectory_details({ handle }) : m.rw_account_details());
  const personal = feed === 'self';
  return (
    <ContentItem
      className={identityRowClassName}
      {...(href && action ? { href, primaryLinkLabel: `${name} · ${action}`, primaryLinkDataSlot: 'management' } : {})}
      data-managed-feed={feed}
      data-managed-key={rowKey}
      title={name}
      headingLevel={4}
      visual={
        <AccountAvatar
          accountId={account.id}
          organization={account.kind === 'organization'}
          size={personal ? 'xl' : 'lg'}
        >
          {initials(account.displayName || account.handle || '')}
        </AccountAvatar>
      }
      metadata={
        action ? (
          <span className="inline-flex max-w-full items-center gap-1 text-sm font-medium text-primary wrap-anywhere">
            {action}
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          </span>
        ) : (
          <>
            {handle && <span>{handle}</span>}
            <span>{m.rwidentitypattern_unavailable()}</span>
          </>
        )
      }
      preview={notice && <p className="max-w-prose text-muted-foreground">{notice}</p>}
      state={children}
    />
  );
}

type Activation = (event: Pick<MouseEvent<HTMLButtonElement>, 'detail' | 'currentTarget'>, page?: number) => void;

function Failure({
  failure,
  retry,
  firstPage,
  previous,
  busy,
  scope,
  headingId,
  waiting,
}: {
  failure: ManagedAccountsFailure;
  retry: Activation;
  firstPage?: Activation | undefined;
  previous?: Activation | undefined;
  busy: boolean;
  scope: 'inventory' | ManagedFeed;
  headingId: string;
  waiting: boolean;
}) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const waitId = `${id}-wait`;
  return (
    <Alert
      variant="destructive"
      className="min-w-0 max-w-full wrap-anywhere"
      aria-labelledby={headingId}
      data-response-status={failure.status ?? ''}
      data-response-code={failure.code ?? ''}
      data-retry-after={failure.retryAfter}
    >
      <AlertTitle className="min-w-0">
        {scope === 'organizations'
          ? m.managed_organizations_title()
          : scope === 'responsibilities'
            ? m.managed_operated_title()
            : failure.kind === 'denied'
              ? m.managed_denied_title()
              : m.managed_unavailable_title()}
      </AlertTitle>
      <AlertDescription className="min-w-0 space-y-3">
        <p id={descriptionId}>
          {failure.kind === 'denied'
            ? m.managed_denied_text()
            : scope === 'inventory'
              ? m.managed_unavailable_text()
              : m.settings_managed_page_failed()}
        </p>
        {waiting ? (
          <p id={waitId} role="status" aria-labelledby={headingId}>
            {scope === 'inventory'
              ? m.settings_managed_inventory_retry_wait()
              : scope === 'organizations'
                ? m.settings_managed_organizations_retry_wait()
                : m.settings_managed_responsibilities_retry_wait()}
          </p>
        ) : null}
        <div role="group" aria-labelledby={headingId} className="flex min-w-0 max-w-full flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className={recoveryButtonClassName}
            aria-describedby={`${headingId} ${descriptionId}${waiting ? ` ${waitId}` : ''}`}
            disabled={busy || waiting}
            onClick={retry}
          >
            {m.settings_retry()}
          </Button>
          {previous ? (
            <Button
              type="button"
              variant="outline"
              className={recoveryButtonClassName}
              aria-describedby={`${headingId} ${descriptionId}${waiting ? ` ${waitId}` : ''}`}
              disabled={busy || waiting}
              onClick={previous}
            >
              {m.prq_previous()}
            </Button>
          ) : null}
          {firstPage ? (
            <Button
              type="button"
              variant="outline"
              className={recoveryButtonClassName}
              aria-describedby={`${headingId} ${descriptionId}${waiting ? ` ${waitId}` : ''}`}
              disabled={busy || waiting}
              onClick={firstPage}
            >
              {m.settings_managed_restart_list()}
            </Button>
          ) : null}
        </div>
      </AlertDescription>
    </Alert>
  );
}

function FeedActions({
  feed,
  scope,
  preparing = false,
  retry,
  firstPage,
  previous,
  headingId,
  waiting,
}: {
  feed: Pick<
    ManagedAccountsSnapshot['responsibilities'],
    'next' | 'busy' | 'failure' | 'restartable' | 'previous' | 'position'
  >;
  scope: ManagedFeed;
  preparing?: boolean;
  retry: Activation;
  firstPage: Activation;
  previous: Activation;
  headingId: string;
  waiting: boolean;
}) {
  const waitId = `${headingId}-wait`;
  const { page, from } = feed.position ?? { page: 1, from: 1 };
  const describedBy = `${headingId}${waiting ? ` ${waitId}` : ''}`;
  const go = (number: number, event: Parameters<Activation>[0]) => {
    if (number === 1) firstPage(event);
    else if (number < page) previous(event, number);
    else if (number === page + 1) retry(event);
  };
  return (
    <>
      {feed.failure ? (
        <Failure
          failure={feed.failure}
          retry={retry}
          firstPage={feed.restartable ? firstPage : undefined}
          previous={feed.previous ? previous : undefined}
          busy={feed.busy}
          scope={scope}
          headingId={headingId}
          waiting={waiting}
        />
      ) : null}
      {!feed.failure && (feed.next !== null || preparing || feed.previous || feed.restartable) ? (
        <div role="group" aria-labelledby={headingId} className="flex min-w-0 flex-wrap items-start gap-2">
          {waiting ? (
            <p id={waitId} role="status" aria-labelledby={headingId}>
              {scope === 'organizations'
                ? m.settings_managed_organizations_retry_wait()
                : m.settings_managed_responsibilities_retry_wait()}
            </p>
          ) : null}
          {feed.busy && !preparing ? (
            <p role="status" aria-labelledby={headingId}>
              {m.settings_managed_loading()}
            </p>
          ) : null}
          {preparing ? (
            <Button
              variant="outline"
              className={recoveryButtonClassName}
              aria-describedby={describedBy}
              disabled={feed.busy || waiting}
              onClick={retry}
            >
              {feed.busy ? m.settings_managed_loading() : m.settings_retry()}
            </Button>
          ) : (
            <PageNavigation aria-labelledby={headingId} aria-busy={feed.busy} className="w-auto max-w-full gap-0">
              {from > 2 && (
                <PageButton disabled={feed.busy || waiting} aria-describedby={describedBy} onClick={firstPage}>
                  {m.settings_managed_restart_list()}
                </PageButton>
              )}
              <RetainedPageNumbers
                page={page}
                from={from <= 2 ? 1 : from}
                to={page + Number(feed.next !== null)}
                position={m.library_window_number({ page })}
                busy={feed.busy || waiting}
                onJump={(number, currentTarget) => go(number, { currentTarget, detail: 0 })}
              >
                {(number) => (
                  <PageButton
                    className={numberedPageClass}
                    aria-label={m.library_window_number({ page: number })}
                    aria-describedby={describedBy}
                    disabled={feed.busy || waiting}
                    onClick={(event) => go(number, event)}
                  >
                    {number}
                  </PageButton>
                )}
              </RetainedPageNumbers>
            </PageNavigation>
          )}
          {preparing && feed.previous ? (
            <Button
              variant="outline"
              className={recoveryButtonClassName}
              aria-describedby={describedBy}
              disabled={feed.busy || waiting}
              onClick={previous}
            >
              {m.prq_previous()}
            </Button>
          ) : null}
          {preparing && feed.restartable ? (
            <Button
              variant="outline"
              className={recoveryButtonClassName}
              aria-describedby={describedBy}
              disabled={feed.busy || waiting}
              onClick={firstPage}
            >
              {m.settings_managed_restart_list()}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function ManagedAccountsView({
  snapshot,
  settingsHref,
  active = true,
  onVisit,
  navigation = () => snapshot.navigation,
  reader,
  more,
  previousPage,
  firstPage,
  retry,
  current = () => true,
  initials,
}: {
  current?: () => boolean;
  active?: boolean | undefined;
  onVisit?: ((href: string) => void) | undefined;
  navigation?: (() => ManagedAccountsSnapshot['navigation']) | undefined;
  reader?: ManagedAccountsInventory | undefined;
  snapshot: ManagedAccountsSnapshot;
  settingsHref: string;
  more: (feed: ManagedFeed) => void;
  previousPage: (feed: ManagedFeed, page?: number) => void;
  firstPage: (feed: ManagedFeed) => void;
  retry: () => void;
  initials: (name: string, fallback?: string) => string;
}) {
  const id = useId();
  const viewerHeadingId = `${id}-viewer`;
  const inventoryHeadingId = `${id}-inventory`;
  const organizationsHeadingId = `${id}-organizations`;
  const responsibilitiesHeadingId = `${id}-responsibilities`;
  const { account, organizations, responsibilities } = snapshot;
  // One presentation timer only re-enables deliberate directory controls; it never dispatches a read.
  const waiting = usePreferenceRetry(undefined, snapshot.retryAt ?? 0);
  const inventoryWaitId = `${id}-inventory-wait`;
  const container = useRef<HTMLDivElement>(null);
  const source = useRef<{ feed: RowFeed; key: string; keyboard: boolean } | null>(null);
  const wasActive = useRef(active);
  useLayoutEffect(() => {
    source.current = null;
  }, [reader]);
  const admitted = (feed: RowFeed, key: string) => {
    const latest = navigation();
    return current() && (feed === 'self' ? latest?.self === key : latest?.[feed].includes(key) === true);
  };
  const destination = (feed: RowFeed, key: string, account: ManagedIdentity) =>
    admitted(feed, key) ? managedAccountHref(settingsHref, account.id) : undefined;
  const visit = (event: MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as Element).closest('a');
    if (!anchor) return;
    const row = anchor.closest<HTMLElement>('[data-managed-key]')!;
    const feed = row.dataset.managedFeed as RowFeed;
    const key = row.dataset.managedKey!;
    if (!admitted(feed, key)) {
      event.preventDefault();
      return;
    }
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    source.current = { feed, key, keyboard: event.detail === 0 && document.activeElement === anchor };
    if (onVisit) {
      event.preventDefault();
      onVisit(anchor.getAttribute('href')!);
    }
  };
  useLayoutEffect(() => {
    const returning = active && !wasActive.current;
    wasActive.current = active;
    if (!returning) return;
    const origin = source.current;
    source.current = null;
    if (
      !origin?.keyboard ||
      !current() ||
      (document.activeElement !== document.body && !container.current?.contains(document.activeElement))
    )
      return;
    const row = [...(container.current?.querySelectorAll<HTMLElement>('[data-managed-key]') ?? [])].find(
      (node) => node.dataset.managedFeed === origin.feed && node.dataset.managedKey === origin.key,
    );
    const link = admitted(origin.feed, origin.key) ? row?.querySelector<HTMLAnchorElement>('a') : null;
    const heading =
      origin.feed === 'self'
        ? viewerHeadingId
        : origin.feed === 'organizations'
          ? organizationsHeadingId
          : responsibilitiesHeadingId;
    (link ?? document.getElementById(heading))?.focus();
  }, [active, current, navigation, viewerHeadingId, organizationsHeadingId, responsibilitiesHeadingId]);
  const previous = useRef(snapshot);
  const handoff = useRef<{ feed: ManagedFeed; activator: HTMLButtonElement } | null>(null);
  const activate =
    (feed: ManagedFeed, action: (feed: ManagedFeed, page?: number) => void): Activation =>
    (event, page) => {
      if (!current() || snapshot.loading || snapshot[feed].busy || waiting) return;
      if (reader && reader.snapshot()[feed] !== snapshot[feed]) return;
      handoff.current =
        event.detail === 0 && document.activeElement === event.currentTarget
          ? { feed, activator: event.currentTarget }
          : null;
      action(feed, page);
    };
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = snapshot;
    const pending = handoff.current;
    if (!current() || snapshot.loading || !snapshot.account) {
      handoff.current = null;
      return;
    }
    if (!pending || !before[pending.feed].busy || snapshot[pending.feed].busy) return;
    handoff.current = null;
    if (snapshot[pending.feed].failure) return;
    if (
      document.activeElement !== pending.activator &&
      (pending.activator.isConnected || document.activeElement !== document.body)
    )
      return;
    const heading = pending.feed === 'organizations' ? organizationsHeadingId : responsibilitiesHeadingId;
    document.getElementById(heading)?.focus();
  }, [snapshot, current, organizationsHeadingId, responsibilitiesHeadingId]);
  const sections = (
    <>
      <ContentSection
        className="min-w-0 max-w-full space-y-1 border-t-0 pt-0"
        role="region"
        aria-labelledby={viewerHeadingId}
        aria-busy={snapshot.loading}
      >
        <ContentSectionHeader className="min-w-0">
          <ContentSectionTitle className="min-w-0 wrap-anywhere">
            <ContentItemHeading level={3} id={viewerHeadingId} tabIndex={-1} className={headingClassName}>
              {m.managed_your_account()}
            </ContentItemHeading>
          </ContentSectionTitle>
        </ContentSectionHeader>
        <ContentSectionBody className="min-w-0 space-y-4">
          {snapshot.loading || (!account && !snapshot.failure) ? (
            <p role="status" aria-labelledby={viewerHeadingId}>
              {m.settings_managed_loading()}
            </p>
          ) : null}
          {snapshot.failure ? (
            <Failure
              failure={snapshot.failure}
              retry={retry}
              busy={snapshot.loading}
              scope="inventory"
              headingId={viewerHeadingId}
              waiting={waiting}
            />
          ) : null}
          {account ? (
            <ul className="min-w-0 max-w-full" aria-label={m.managed_your_account()}>
              <IdentityRow
                account={account}
                feed="self"
                rowKey={account.id}
                href={destination('self', account.id, account)}
                initials={initials}
              />
            </ul>
          ) : null}
        </ContentSectionBody>
      </ContentSection>
      {account ? (
        <div className="min-w-0 space-y-6 @4xl:border-s @4xl:border-border @4xl:ps-9">
          <ContentSection
            className="space-y-2 @4xl:border-t-0 @4xl:pt-0"
            role="region"
            aria-labelledby={organizationsHeadingId}
            aria-busy={organizations.busy || snapshot.loading}
          >
            <ContentSectionHeader className="min-w-0">
              <ContentSectionTitle className="min-w-0 wrap-anywhere">
                <ContentItemHeading level={3} id={organizationsHeadingId} tabIndex={-1} className={headingClassName}>
                  <Building2 aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                  {m.managed_organizations_title()}
                </ContentItemHeading>
              </ContentSectionTitle>
              <ContentSectionDescription className="max-w-prose wrap-anywhere">
                {m.managed_membership_text()}
              </ContentSectionDescription>
            </ContentSectionHeader>
            <ContentSectionBody className="min-w-0 space-y-4">
              {organizations.state === 'preparing' ? (
                <p role="status" aria-labelledby={organizationsHeadingId}>
                  {m.managed_preparing_text()}
                </p>
              ) : organizations.items.length ? (
                <ul className="min-w-0 space-y-2 px-1" aria-label={m.managed_organizations_title()}>
                  {organizations.items.map(({ account, role }) => (
                    <IdentityRow
                      key={account.id}
                      account={account}
                      feed="organizations"
                      rowKey={account.id}
                      href={destination('organizations', account.id, account)}
                      initials={initials}
                    >
                      <Badge variant="secondary" className={stateClassName}>
                        {role === 'owner' ? m.managed_owner() : m.managed_member()}
                      </Badge>
                    </IdentityRow>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {organizations.next !== null ? m.managed_no_current_page() : m.managed_no_organizations()}
                </p>
              )}
              <FeedActions
                feed={{ ...organizations, busy: organizations.busy || snapshot.loading }}
                scope="organizations"
                preparing={organizations.state === 'preparing'}
                retry={activate('organizations', more)}
                previous={activate('organizations', previousPage)}
                firstPage={activate('organizations', firstPage)}
                headingId={organizationsHeadingId}
                waiting={waiting}
              />
            </ContentSectionBody>
          </ContentSection>
          <ContentSection
            className="space-y-2"
            role="region"
            aria-labelledby={responsibilitiesHeadingId}
            aria-busy={responsibilities.busy || snapshot.loading}
          >
            <ContentSectionHeader className="min-w-0">
              <ContentSectionTitle className="min-w-0 wrap-anywhere">
                <ContentItemHeading level={3} id={responsibilitiesHeadingId} tabIndex={-1} className={headingClassName}>
                  <Bot aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                  {m.managed_operated_title()}
                </ContentItemHeading>
              </ContentSectionTitle>
            </ContentSectionHeader>
            <ContentSectionBody className="min-w-0 space-y-4">
              {responsibilities.items.length ? (
                <ul className="min-w-0 space-y-2 px-1" aria-label={m.managed_operated_title()}>
                  {responsibilities.items.map((item) =>
                    item.account ? (
                      <IdentityRow
                        key={item.reservationId}
                        account={item.account}
                        feed="responsibilities"
                        rowKey={item.reservationId}
                        notice={item.state === 'current' ? m.rw_account_hold() : m.rw_account_pending()}
                        href={destination('responsibilities', item.reservationId, item.account)}
                        initials={initials}
                      >
                        <Badge variant="secondary" className={stateClassName}>
                          {item.state === 'current' ? m.managed_current() : m.managed_reconciling()}
                        </Badge>
                      </IdentityRow>
                    ) : (
                      <ContentItem
                        key={item.reservationId}
                        className={identityRowClassName}
                        title={m.settings_managed_identity_unavailable()}
                        headingLevel={4}
                        preview={
                          <p className="max-w-prose text-muted-foreground">
                            {item.state === 'current' ? m.rw_account_hold() : m.rw_account_pending()}
                          </p>
                        }
                        state={
                          <Badge variant="secondary" className={stateClassName}>
                            {item.state === 'current' ? m.managed_current() : m.managed_reconciling()}
                          </Badge>
                        }
                      />
                    ),
                  )}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {responsibilities.next !== null
                    ? m.settings_managed_no_responsibilities_page()
                    : m.managed_no_responsibilities()}
                </p>
              )}
              <FeedActions
                feed={{ ...responsibilities, busy: responsibilities.busy || snapshot.loading }}
                scope="responsibilities"
                retry={activate('responsibilities', more)}
                previous={activate('responsibilities', previousPage)}
                firstPage={activate('responsibilities', firstPage)}
                headingId={responsibilitiesHeadingId}
                waiting={waiting}
              />
            </ContentSectionBody>
          </ContentSection>
        </div>
      ) : null}
    </>
  );
  return (
    <div
      className="@container min-w-0 max-w-full space-y-4 wrap-anywhere"
      ref={container}
      data-slot="managed-accounts"
      onClickCapture={(event) => {
        handoff.current = null;
        visit(event);
      }}
      onBlurCapture={(event) => {
        if ((event.target as EventTarget) === handoff.current?.activator) handoff.current = null;
      }}
      onAuxClickCapture={visit}
    >
      <ContentSectionHeader className="flex flex-wrap items-center justify-between gap-2">
        <ContentItemHeading level={2} id={inventoryHeadingId} className="min-w-0 text-2xl font-semibold">
          {m.managed_title()}
        </ContentItemHeading>
        {account && !snapshot.failure ? (
          <Button
            type="button"
            variant="ghost"
            className={recoveryButtonClassName}
            aria-describedby={`${inventoryHeadingId}${waiting ? ` ${inventoryWaitId}` : ''}`}
            disabled={snapshot.loading || waiting}
            onClick={retry}
          >
            <RefreshCw aria-hidden="true" />
            {m.managed_refresh()}
          </Button>
        ) : null}
      </ContentSectionHeader>
      {account && !snapshot.failure && waiting ? (
        <p id={inventoryWaitId} role="status" aria-labelledby={inventoryHeadingId} className="text-sm">
          {m.settings_managed_inventory_retry_wait()}
        </p>
      ) : null}
      <div
        className={cn(
          'grid min-w-0 items-start gap-5 border-t border-border pt-4',
          'max-md:[&_:is(a,button,h3)]:scroll-mb-[calc(5rem+env(safe-area-inset-bottom))]',
          account && '@4xl:grid-cols-[16rem_minmax(0,1fr)] @4xl:gap-9',
        )}
      >
        {sections}
      </div>
    </div>
  );
}

function ViewerInventory({
  viewerId,
  settingsHref,
  io = nativeIO,
  owner,
  active,
  onVisit,
  initials,
}: {
  viewerId: string;
  settingsHref: string;
  active?: boolean | undefined;
  onVisit?: ((href: string) => void) | undefined;
  io?: ManagedAccountsIO | undefined;
  owner?: ManagedSessionReader | undefined;
  initials: (name: string, fallback?: string) => string;
}) {
  const locale = getLocale();
  const ambient = useSettingsAmbient();
  const inventory = useMemo(
    () =>
      new ManagedAccountsInventory(
        viewerId,
        io,
        ambient,
        () => (!owner || owner.isCurrent()) && getLocale() === locale,
      ),
    [ambient, viewerId, io, owner, locale],
  );
  const snapshot = useSyncExternalStore(inventory.subscribe, inventory.snapshot, inventory.snapshot);
  useManagedReaderLifetime(inventory.dispose, owner);
  useEffect(() => {
    void inventory.load();
  }, [inventory]);
  return (
    <ManagedAccountsView
      snapshot={snapshot}
      active={active}
      onVisit={onVisit}
      navigation={() => inventory.snapshot().navigation}
      reader={inventory}
      current={() => (!owner || owner.isCurrent()) && inventory.snapshot().account !== null}
      settingsHref={settingsHref}
      initials={initials}
      more={(feed) => void inventory.more(feed)}
      previousPage={(feed, page) => void inventory.previous(feed, page)}
      firstPage={(feed) => void inventory.firstPage(feed)}
      retry={() => void inventory.load()}
    />
  );
}

/** Viewer changes synchronously remove old pages, even before effect cleanup discards their pending reads. */
export function ManagedAccounts(props: {
  viewerId: string;
  settingsHref: string;
  active?: boolean | undefined;
  onVisit?: ((href: string) => void) | undefined;
  io?: ManagedAccountsIO | undefined;
  owner?: ManagedSessionReader | undefined;
  initials: (name: string, fallback?: string) => string;
}) {
  return <ViewerInventory key={props.viewerId} {...props} />;
}

/** The public/SSR page never starts a private read. A session transition removes the entire prior inventory. */
export function ManagedAccountsSection({
  io,
  initials,
}: {
  io?: ManagedAccountsIO | undefined;
  initials: (name: string, fallback?: string) => string;
}) {
  const { session } = useAccounts();
  const location = useLocation();
  const router = useRouter();
  const selected = !new URL(location.publicHref, 'https://rezics.local').searchParams.has('managedAccount');
  const owner = useManagedSessionReader(session.subject, session.subject, session.csrfToken);
  const [visited, setVisited] = useState<ManagedSessionReader | null>(() => (selected ? owner : null));
  if (!owner.isCurrent()) return null;
  if (session.state !== 'signed-in' || !session.subject) return null;
  if (selected && visited !== owner) setVisited(owner);
  // A direct detail URL does not fetch the directory to guess admission. Once visited, keep its bounded reader.
  if (visited !== owner) return null;
  return (
    <div hidden={!selected} inert={!selected}>
      <ViewerInventory
        key={session.subject}
        viewerId={session.subject}
        settingsHref={location.publicHref}
        io={io}
        initials={initials}
        owner={owner}
        active={selected}
        onVisit={(href) => void router.navigate({ href, hashScrollIntoView: false })}
      />
    </div>
  );
}
