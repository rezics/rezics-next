import { CommunityIdentifier } from './community-identifier';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { normalizeRealmBanTargetHandle } from './realm-ban-target';
import { realmBanEpisodeForUnban } from './realm-ban-current';
import type { InstalledRealmBanPage, RealmBanRow } from './realm-bans';
import { ManagementField, ManagementReference } from './members/management-ui';

export const realmBanActionClass = 'ui-control';

type Identity = InstalledRealmBanPage['items'][number]['account'];

/** Only the disclosed canonical account overview is a supported destination. */
export function RealmBanIdentity({
  accountId,
  identity,
  fallbackLabel = true,
  peers = [],
  exact = false,
}: {
  accountId: string;
  identity?: Identity | null | undefined;
  fallbackLabel?: boolean;
  peers?: readonly string[];
  exact?: boolean;
}) {
  const reference = exact ? (
    <ManagementReference>{accountId}</ManagementReference>
  ) : (
    <CommunityIdentifier value={accountId} peers={peers} />
  );
  if (!identity || identity.accountId !== accountId || identity.state !== 'available')
    return (
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {fallbackLabel ? <>{m.realm_bans_details_account()} </> : null}
        {reference}
      </span>
    );
  const destination =
    identity.handle && normalizeRealmBanTargetHandle(identity.handle) && identity.destination === `/@${identity.handle}`
      ? identity.destination
      : null;
  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 [overflow-wrap:anywhere]">
      {destination ? (
        <a
          className="max-w-full rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          href={localizeHref(destination)}
        >
          <bdi>{identity.label}</bdi>
        </a>
      ) : (
        <bdi className="font-medium">{identity.label}</bdi>
      )}
      {identity.handle && identity.label !== `@${identity.handle}` ? (
        <bdi className="text-sm text-muted-foreground">@{identity.handle}</bdi>
      ) : null}
      {reference}
    </span>
  );
}

/** The same disclosed account heading anchors both list rows and exact inspection. */
export function RealmBanEpisodeIdentity({ ban, peers }: { ban: Readonly<RealmBanRow>; peers: readonly string[] }) {
  return <RealmBanIdentity accountId={ban.accountId} identity={ban.account} peers={peers} />;
}

export function RealmBanExpiryTime({ expiresAt }: { expiresAt: string | null | undefined }) {
  return expiresAt ? (
    <time dateTime={expiresAt} dir="ltr" className="[overflow-wrap:anywhere]">
      {expiresAt
        .replace('T', ' ')
        .replace(/\.000Z$/, '')
        .replace(/Z$/, '')}{' '}
      UTC
    </time>
  ) : (
    m.realm_bans_no_expiry()
  );
}

export function RealmBanEpisodeView({
  ban,
  review = false,
  peers = [],
}: {
  ban: Readonly<RealmBanRow>;
  review?: boolean;
  peers?: readonly string[];
}) {
  return (
    <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
      {review ? (
        <ManagementField label={m.realm_bans_details_account()} className="basis-full">
          <RealmBanIdentity accountId={ban.accountId} identity={ban.account} fallbackLabel={false} exact />
        </ManagementField>
      ) : null}
      <ManagementField label={m.realm_bans_details_reason()} className="basis-full">
        <p dir="auto" className="max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">
          {ban.reason || m.realm_bans_no_reason()}
        </p>
      </ManagementField>
      <ManagementField label={m.realm_bans_details_at()}>
        <time dateTime={ban.at} dir="ltr" className="[overflow-wrap:anywhere]">
          {ban.at.replace('T', ' ').replace(/Z$/, '')} UTC
        </time>
      </ManagementField>
      <ManagementField label={m.realm_bans_details_expiry()}>
        <RealmBanExpiryTime expiresAt={ban.expiresAt} />
      </ManagementField>
      <ManagementField label={m.realm_bans_details_moderator()}>
        {ban.actor ? (
          <RealmBanIdentity
            accountId={ban.actor}
            identity={ban.moderator}
            fallbackLabel={false}
            exact={review}
            peers={peers}
          />
        ) : (
          m.realm_bans_moderator_erased()
        )}
      </ManagementField>
    </dl>
  );
}

export function RealmBanNativeAdvice({ ban, realmId }: { ban: Readonly<RealmBanRow>; realmId: string }) {
  return realmBanEpisodeForUnban(ban, realmId) ? (
    <p className="text-sm text-muted-foreground">{m.realm_bans_native_advice()}</p>
  ) : null;
}
