import { ResourceIdentifier } from '../resource-identifier';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceDetails } from '../resource-details';
import { useEffect, useMemo, useSyncExternalStore, type MouseEventHandler, type ReactNode } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { ContentItem } from '@rezics/ui/content-item';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { AccountStaffLinks } from '../accounts/staff-navigation/links';
import { m } from '../paraglide/messages.js';
import type { SettingsContentFailureReader } from './ports/content';
import { useAccounts } from './managed-account-capabilities';
import { useManagedReaderLifetime, useManagedSessionReader } from './managed-session-reader';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { usePreferenceRetry } from './preference-failure-retry';
import { ManagedAccountActions } from './managed-account-actions';
import { SettingsViewer } from './settings-viewer';
import type { AccountRenameContext } from './account-rename-data';
import {
  ManagedAccountReader,
  type DetailFailure,
  type DetailSection,
  type DetailSnapshot,
  type ManagementIdentity,
} from './managed-account-detail-read';

// These controls grow with localized labels instead of clipping at the shared button height.
const recoveryButtonClassName = 'ui-control shrink text-center';
const statusClassName = 'min-w-0 max-w-full py-3 text-sm text-muted-foreground wrap-anywhere';

function identityName(account: ManagementIdentity | null) {
  return account
    ? account.displayName || (account.handle ? `@${account.handle}` : m.managed_unnamed())
    : m.settings_managed_detail_identity_unavailable();
}

function IdentityAvatar({
  account,
  initials,
}: {
  account: ManagementIdentity | null;
  initials: (name: string, fallback?: string) => string;
}) {
  return (
    <AccountAvatar accountId={account?.id ?? null} organization={account?.kind === 'organization'} size="default">
      {initials(account?.displayName || account?.handle || '')}
    </AccountAvatar>
  );
}

function AccountDetails({ accountId, account }: { accountId: string; account: ManagementIdentity | null }) {
  return (
    <ResourceDetails label={m.lifecycle_identity_details()}>
      <p className="font-medium">
        <bdi>{identityName(account)}</bdi>
        {account?.displayName && account.handle ? (
          <bdi className="ms-2 text-muted-foreground">@{account.handle}</bdi>
        ) : null}
      </p>
      {account?.kind === 'organization' && (
        <p className="text-sm text-muted-foreground">{m.managed_organization_identity()}</p>
      )}
      <ResourceIdentifier value={accountId} full label={m.lifecycle_account_id()} />
    </ResourceDetails>
  );
}

function Identity({
  account,
  target,
  initials,
}: {
  account: ManagementIdentity;
  target?: boolean;
  initials: (name: string, fallback?: string) => string;
}) {
  return (
    <div className="flex min-w-0 gap-3">
      <IdentityAvatar account={account} initials={initials} />
      <div className="min-w-0 flex-1 wrap-anywhere">
        <div className="flex min-w-0 items-start gap-1">
          {target ? (
            <h2 id="settings-account-heading" className="min-w-0 text-xl font-semibold">
              <span className="block text-sm font-medium text-muted-foreground">{m.managed_target_title()}</span>
              <bdi>{identityName(account)}</bdi>
            </h2>
          ) : (
            <p className="min-w-0 text-lg font-semibold">
              <bdi>{identityName(account)}</bdi>
            </p>
          )}
          <AccountDetails accountId={account.id} account={account} />
        </div>
        {account.displayName && account.handle ? (
          <p className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
            <bdi>@{account.handle}</bdi>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function IdentityRow({
  account,
  accountId,
  state,
  initials,
}: {
  account: ManagementIdentity | null;
  accountId: string;
  state: ReactNode;
  initials: (name: string, fallback?: string) => string;
}) {
  return (
    <ContentItem
      className="min-w-0 max-w-full wrap-anywhere"
      headingLevel={4}
      title={identityName(account)}
      visual={<IdentityAvatar account={account} initials={initials} />}
      metadata={
        account?.displayName && account.handle ? <p className="min-w-0 wrap-anywhere">@{account.handle}</p> : null
      }
      preview={<AccountDetails accountId={accountId} account={account} />}
      state={state}
    />
  );
}

function Failure({
  failure,
  retry,
  restart,
  section,
  pending,
  waiting,
}: {
  failure: DetailFailure;
  retry?: (() => void) | undefined;
  restart?: (() => void) | undefined;
  section?: DetailSection;
  pending: boolean;
  waiting: boolean;
}) {
  const label = section === 'members' ? m.managed_holders_title() : m.managed_operated_title();
  return (
    <Alert
      variant="destructive"
      className="min-w-0 max-w-full wrap-anywhere"
      data-response-status={failure.status ?? ''}
      data-response-code={failure.code ?? ''}
      data-retry-after={failure.retryAfter}
    >
      <AlertTitle className="min-w-0">{m.managed_unavailable_title()}</AlertTitle>
      <AlertDescription className="min-w-0 space-y-3">
        <p>{m.settings_managed_unavailable()}</p>
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          {retry ? (
            <Button
              type="button"
              variant="outline"
              className={recoveryButtonClassName}
              disabled={pending || waiting}
              aria-label={section ? `${m.settings_retry()} · ${label}` : undefined}
              onClick={retry}
            >
              {m.settings_retry()}
            </Button>
          ) : null}
          {restart ? (
            <Button
              type="button"
              variant="outline"
              className={recoveryButtonClassName}
              disabled={pending || waiting}
              aria-label={`${m.settings_managed_start_first_page()} · ${label}`}
              onClick={restart}
            >
              {m.settings_managed_start_first_page()}
            </Button>
          ) : null}
        </div>
      </AlertDescription>
    </Alert>
  );
}

function Paging({
  reader,
  section,
  next,
  cursor,
  pending,
}: {
  reader: ManagedAccountReader;
  section: DetailSection;
  next: string | null;
  cursor?: string | undefined;
  pending: boolean;
}) {
  const label = section === 'members' ? m.managed_holders_title() : m.managed_operated_title();
  return (
    <div className="flex min-w-0 max-w-full flex-wrap gap-2">
      {cursor ? (
        <Button
          type="button"
          variant="outline"
          className={recoveryButtonClassName}
          disabled={pending}
          aria-label={`${m.settings_managed_first_page()} · ${label}`}
          onClick={() => void reader.load(section)}
        >
          {m.settings_managed_first_page()}
        </Button>
      ) : null}
      {next ? (
        <Button
          type="button"
          variant="outline"
          className={recoveryButtonClassName}
          disabled={pending}
          aria-label={`${m.managed_next()} · ${label}`}
          onClick={() => void reader.load(section, next)}
        >
          {m.managed_next()}
        </Button>
      ) : null}
    </div>
  );
}

type DetailProps = {
  viewer?: Pick<AccountRenameContext, 'accountId' | 'handle'> | undefined;
  backHref: string;
  onBack?: MouseEventHandler<HTMLAnchorElement> | undefined;
  initials: (name: string, fallback?: string) => string;
  mediaFailure: SettingsContentFailureReader;
};

/** Read-only presentation shared by the connected settings region and focused component stories. */
export function ManagedAccountDetailCard({
  reader,
  viewer,
  backHref,
  onBack,
  initials,
  mediaFailure,
}: DetailProps & { reader: ManagedAccountReader | null }) {
  const state = useSyncExternalStore(
    reader?.subscribe ?? noSubscribe,
    reader?.snapshot ?? unavailable,
    reader?.snapshot ?? unavailable,
  );
  const detail = state.detail;
  const members = state.members;
  // A disclosed member can name the signed-in person only on this page and only by exact ID.
  const member =
    reader && members.page?.state === 'ready'
      ? members.page.items.find(
          ({ accountId, account }) => accountId === reader.viewerId && account?.id === reader.viewerId,
        )?.account
      : null;
  const viewerHandle = viewer && viewer.accountId === reader?.viewerId ? viewer.handle?.trim() : member?.handle?.trim();
  const responsibilities = state.responsibilities;
  const busy = state.pending || members.pending || responsibilities.pending;
  const waiting = usePreferenceRetry(undefined, state.retryAt ?? 0);
  return (
    <ContentSection className="min-w-0 max-w-full wrap-anywhere">
      <ContentSectionHeader>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <a
            className="inline-flex ui-control min-h-11 items-center gap-2 text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            href={backHref}
            onClick={onBack}
          >
            <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
            {m.managed_back()}
          </a>
          {reader && (
            <SettingsViewer
              accountId={reader.viewerId}
              handle={viewerHandle}
              displayName={member?.displayName}
              managing={reader.accountId}
            />
          )}
        </div>
        {!detail && (
          <ContentSectionTitle>
            <h2 id="settings-account-heading">{m.managed_detail_title()}</h2>
          </ContentSectionTitle>
        )}
      </ContentSectionHeader>
      <ContentSectionBody className="min-w-0 space-y-4 sm:space-y-6">
        {waiting ? (
          <p className={statusClassName} role="status">
            {m.settings_retry_wait()}
          </p>
        ) : null}
        {state.pending || (reader && !detail && !state.failure) ? (
          <p className={statusClassName} role="status">
            {m.settings_managed_detail_loading()}
          </p>
        ) : null}
        {state.failure ? (
          <Failure
            failure={state.failure}
            pending={busy}
            waiting={waiting}
            retry={reader ? () => void reader.load() : () => window.location.reload()}
          />
        ) : null}
        {detail && reader ? (
          <>
            <div className={`grid min-w-0 gap-4 ${detail.operator ? 'md:grid-cols-2' : ''}`}>
              <section className="min-w-0 space-y-2" aria-label={m.managed_target_title()}>
                <Identity target account={detail.account} initials={initials} />
                {detail.role ? (
                  <p className="text-sm">
                    {detail.account.kind === 'organization' ? m.managed_organization_role() : m.acctdirectory_role()} ·{' '}
                    <strong>{detail.role === 'owner' ? m.managed_owner() : m.managed_member()}</strong>
                  </p>
                ) : null}
                {detail.account.kind === 'actor' && (
                  <p className="text-sm text-muted-foreground">
                    {detail.self ? m.managed_human_identity() : m.managed_automated_identity()}
                  </p>
                )}
                {!detail.account.handle ? (
                  <p className="text-sm text-muted-foreground">{m.managed_handleless()}</p>
                ) : null}
                {detail.operated && !detail.self && detail.operator && detail.account.kind === 'actor' ? (
                  <a
                    className="inline-flex min-h-11 items-center underline underline-offset-4"
                    href={`/${getLocale()}/accounts/${encodeURIComponent(detail.account.id)}`}
                  >
                    {m.managed_actions_switch({
                      account: detail.account.handle ? '@' + detail.account.handle : identityName(detail.account),
                    })}
                  </a>
                ) : null}
                <AccountStaffLinks accountId={detail.account.id} />
              </section>
              {detail.operator ? (
                <section className="min-w-0 space-y-3" aria-label={m.managed_operator_title()}>
                  <h3 className="text-base font-semibold">{m.managed_operator_title()}</h3>
                  <Identity account={detail.operator} initials={initials} />
                </section>
              ) : null}
            </div>
            <ManagedAccountActions
              accountId={detail.account.id}
              account={detail.account}
              viewerHandle={viewerHandle}
              nativeAccountKind={detail.account.kind}
              operated={detail.operated}
              self={detail.self}
              authNavigation={state.authNavigation}
              authCsrfToken={reader.csrfToken}
              managementPending={busy}
              mediaFailure={mediaFailure}
              managementRefresh={
                !state.failure && (
                  <Button
                    type="button"
                    variant="ghost"
                    className={recoveryButtonClassName}
                    disabled={busy || waiting}
                    onClick={() => void reader.load()}
                  >
                    <RefreshCw aria-hidden="true" />
                    {detail.account.kind === 'organization'
                      ? m.managed_actions_refresh_organization()
                      : m.managed_actions_refresh_access()}
                  </Button>
                )
              }
            />
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              <section
                className="min-w-0 space-y-4 border-t border-border pt-4"
                aria-label={m.managed_holders_title()}
                aria-busy={members.pending}
              >
                <h3 className="text-base font-semibold">{m.managed_holders_title()}</h3>
                {members.pending ? (
                  <p className={statusClassName} role="status">
                    {m.settings_managed_detail_loading()}
                  </p>
                ) : null}
                {members.failure ? (
                  <Failure
                    failure={members.failure}
                    pending={state.pending || members.pending}
                    waiting={waiting}
                    section="members"
                    retry={() => void reader.load('members', members.cursor)}
                    restart={members.cursor ? () => void reader.load('members') : undefined}
                  />
                ) : null}
                {members.page?.state === 'denied' ? (
                  <p className={statusClassName} role="status">
                    {m.managed_holders_denied()}
                  </p>
                ) : members.page ? (
                  <>
                    {members.page.items.length ? (
                      <ul>
                        {members.page.items.map((item) => (
                          <IdentityRow
                            key={item.accountId}
                            account={item.account}
                            accountId={item.accountId}
                            state={
                              <span className="text-sm">
                                {item.role === 'owner' ? m.managed_owner() : m.managed_member()}
                              </span>
                            }
                            initials={initials}
                          />
                        ))}
                      </ul>
                    ) : (
                      <p className={statusClassName}>{m.managed_no_holders()}</p>
                    )}
                    {!members.failure ? (
                      <Paging
                        reader={reader}
                        section="members"
                        next={members.page.next}
                        cursor={members.cursor}
                        pending={state.pending || members.pending || waiting}
                      />
                    ) : null}
                  </>
                ) : null}
              </section>
              <section
                className="min-w-0 space-y-4 border-t border-border pt-4"
                aria-label={m.managed_operated_title()}
                aria-busy={responsibilities.pending}
              >
                <div className="space-y-1">
                  <h3 className="text-base font-semibold">{m.managed_operated_title()}</h3>
                  {responsibilities.page?.items.length ? (
                    <p className="text-sm text-muted-foreground">{m.managed_responsibility_text()}</p>
                  ) : null}
                </div>
                {responsibilities.pending ? (
                  <p className={statusClassName} role="status">
                    {m.settings_managed_detail_loading()}
                  </p>
                ) : null}
                {responsibilities.failure ? (
                  <Failure
                    failure={responsibilities.failure}
                    pending={state.pending || responsibilities.pending}
                    waiting={waiting}
                    section="responsibilities"
                    retry={() => void reader.load('responsibilities', responsibilities.cursor)}
                    restart={responsibilities.cursor ? () => void reader.load('responsibilities') : undefined}
                  />
                ) : null}
                {responsibilities.page === null ? (
                  <p className={statusClassName} role="status">
                    {m.settings_managed_responsibilities_unavailable()}
                  </p>
                ) : responsibilities.page ? (
                  <>
                    {responsibilities.page.items.length ? (
                      <ul>
                        {responsibilities.page.items.map((item) => (
                          <IdentityRow
                            key={item.reservationId}
                            account={item.account}
                            accountId={item.accountId}
                            state={
                              <p className="text-sm">
                                {item.state === 'current' ? m.managed_current() : m.managed_reconciling()}
                              </p>
                            }
                            initials={initials}
                          />
                        ))}
                      </ul>
                    ) : (
                      <p className={statusClassName}>
                        {responsibilities.page.next
                          ? m.settings_managed_no_responsibilities_page()
                          : m.managed_no_responsibilities()}
                      </p>
                    )}
                    {!responsibilities.failure ? (
                      <Paging
                        reader={reader}
                        section="responsibilities"
                        next={responsibilities.page.next}
                        cursor={responsibilities.cursor}
                        pending={state.pending || responsibilities.pending || waiting}
                      />
                    ) : null}
                  </>
                ) : null}
              </section>
            </div>
          </>
        ) : null}
      </ContentSectionBody>
    </ContentSection>
  );
}

const noSubscribe = () => () => {};
const invalidState: DetailSnapshot = {
  pending: false,
  failure: { status: null, transient: false },
  members: { page: undefined, pending: false },
  responsibilities: { page: undefined, pending: false },
};
const unavailable = () => invalidState;

export function ManagedAccountDetail({ accountId, ...props }: DetailProps & { accountId: string | null }) {
  const ambient = useSettingsAmbient();
  const { session, readDetail } = useAccounts();
  const viewerId = session.state === 'signed-in' ? session.subject : null;
  const owner = useManagedSessionReader(viewerId, accountId, session.csrfToken);
  const reader = useMemo(
    () =>
      viewerId && accountId
        ? new ManagedAccountReader(viewerId, accountId, readDetail, ambient, session.csrfToken, owner.isCurrent)
        : null,
    [ambient, viewerId, accountId, session.csrfToken, owner, readDetail],
  );
  useManagedReaderLifetime(reader?.clear ?? noDispose, owner);
  useEffect(() => {
    if (reader) void reader.load();
  }, [reader]);
  return <ManagedAccountDetailCard reader={owner.isCurrent() ? reader : null} {...props} />;
}

const noDispose = () => {};
