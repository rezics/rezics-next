import { developerOrganizationTarget, isDeveloperOrganizationId } from '@rezics/auth-contract';
import { authFocusClass } from './auth-task-view';
import { developerMessages } from './developer-messages';
import { OrganizationIdentity } from './organization-identity';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { AccountIdentifier } from './private-account';
import { useLayoutEffect, useRef } from 'react';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import type { MembershipPage, MembershipIdentity } from './organization-membership';
import type { RosterNavigationState, RosterDirection } from './organization-membership-roster';

type ReadyMembershipPage = Extract<MembershipPage, { kind: 'ready' }>;

export function memberNamePeers(members: ReadyMembershipPage['members']) {
  return identityPeers(
    members.state === 'ready' ? members.holders : [],
    (holder) => holder.accountId,
    (holder) => [
      holder.account?.displayName?.trim() || m.auth_members_identity_unavailable(),
      holder.account?.handle ?? '',
    ],
  );
}

export function MemberName({ account }: { account?: MembershipIdentity | null }) {
  const name = account?.displayName?.trim();
  const handle = account?.handle?.trim();
  return (
    <span className="wrap-anywhere">
      <bdi className="font-semibold">{name || (handle ? `@${handle}` : m.auth_members_identity_unavailable())}</bdi>
      {name && handle ? <bdi className="block text-sm text-muted-foreground">@{handle}</bdi> : null}
    </span>
  );
}
export function OrganizationMembershipRoster({
  page,
  busy,
  pending,
  onSelect,
  onReload,
  navigation,
  onNavigate,
  focusHeading = false,
}: {
  page: ReadyMembershipPage;
  busy: boolean;
  pending: boolean;
  onSelect: (accountId: string, role: 'owner' | 'member' | null, trigger: HTMLButtonElement) => void;
  onReload: (cursor?: string) => void;
  navigation?: RosterNavigationState | undefined;
  onNavigate?: (direction: RosterDirection, cursor?: string) => void;
  focusHeading?: boolean;
}) {
  const members = page.members;
  const namesakes = memberNamePeers(members);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [page, focusHeading]);
  const navigate =
    onNavigate ??
    ((direction: RosterDirection, cursor?: string) => onReload(direction === 'next' ? cursor : undefined));
  return (
    <section aria-labelledby="organization-members-heading" className="mt-5 grid min-w-0 gap-5">
      <div>
        <h2
          ref={heading}
          tabIndex={-1}
          id="organization-members-heading"
          className={focusHeading ? 'mb-2 text-lg font-semibold' : 'sr-only'}
        >
          {m.auth_members_holders()}
        </h2>
        <OrganizationIdentity
          handle={page.viewer.handle}
          organization={page.organization}
          accountId={page.viewer.accountId}
          organizationId={page.organizationId}
          label={
            m.auth_members_your_role() +
            ' · ' +
            (page.viewer.role === 'owner' ? m.auth_members_owner() : m.auth_members_member())
          }
        />
        {page.viewer.role === 'owner' && !busy && !pending && isDeveloperOrganizationId(page.organizationId) ? (
          <a
            href={developerOrganizationTarget(page.organizationId)}
            className={
              authFocusClass +
              ' inline-flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4'
            }
          >
            {developerMessages().organization}
            {page.organization?.handle ? <span className="sr-only"> · @{page.organization.handle}</span> : null}
          </a>
        ) : null}
      </div>
      {page.viewer.role === 'member' ? (
        page.viewer.leave === 'allowed' ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy || pending}
            onClick={(event) => onSelect(page.viewer.accountId, null, event.currentTarget)}
          >
            {m.auth_members_leave_organization()}
          </Button>
        ) : (
          <p role="status">{m.auth_members_leave_unavailable()}</p>
        )
      ) : null}
      {members.state === 'unavailable' ? (
        <div className="space-y-3">
          <p role="status">{m.auth_members_inventory_unavailable()}</p>
          <RosterPageControls navigation={navigation} busy={busy} onNavigate={navigate} />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-3 text-sm">
            <p className="font-semibold">{m.auth_members_page_count({ count: members.holders.length })}</p>
            <p className="text-muted-foreground">
              {members.next ? m.auth_members_more_offered() : m.auth_members_no_more_offered()}
            </p>
          </div>
          <ul className="-mt-5 divide-y" aria-label={m.auth_members_holders()}>
            {members.holders.map((holder) => {
              const handle = holder.account?.handle?.trim();
              const { changeRole, remove } = holder.actions;
              const name = holder.account?.displayName?.trim();
              const peers = namesakes.get(holder.accountId);
              const ambiguous = !handle && (!name || peers !== undefined);
              const subject = handle
                ? `@${handle}`
                : ambiguous
                  ? [name, shortenIdentifier(holder.accountId, peers)].filter(Boolean).join(' · ')
                  : name;
              const restricted = changeRole !== 'allowed' && remove !== 'allowed';
              return (
                <li
                  key={holder.accountId}
                  className="grid min-w-0 items-start gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4"
                >
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1 sm:block">
                    <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                      <MemberName account={holder.account} />
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold">
                        {holder.role === 'owner' ? m.auth_members_owner() : m.auth_members_member()}
                      </span>
                    </div>
                    {ambiguous && <AccountIdentifier accountId={holder.accountId} peers={peers} />}
                  </div>
                  {page.viewer.role === 'owner' ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {!restricted &&
                        (
                          [
                            ['changeRole', m.auth_members_change_role()],
                            ['remove', m.auth_members_remove()],
                          ] as const
                        ).map(([action, label]) =>
                          holder.actions[action] === 'unavailable' ? (
                            <p key={action} className="text-muted-foreground">
                              {label} · {m.auth_members_action_unavailable()}
                            </p>
                          ) : (
                            <Button
                              key={action}
                              size="sm"
                              variant={action === 'remove' ? 'ghost' : 'outline'}
                              aria-label={`${label} ${subject}`}
                              disabled={busy || pending || holder.actions[action] !== 'allowed'}
                              onClick={(event) =>
                                onSelect(
                                  holder.accountId,
                                  action === 'remove' ? null : holder.role === 'owner' ? 'member' : 'owner',
                                  event.currentTarget,
                                )
                              }
                            >
                              {label}
                            </Button>
                          ),
                        )}
                      {changeRole === 'last-owner' || remove === 'last-owner' ? (
                        <p>{m.auth_members_last_owner()}</p>
                      ) : null}
                      {restricted && changeRole === 'unavailable' && remove === 'unavailable' ? (
                        <p>{m.auth_members_actions_unavailable()}</p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {!members.holders.length ? <p>{m.auth_members_empty_page()}</p> : null}
          <RosterPageControls navigation={navigation} busy={busy} next={members.next} onNavigate={navigate} />
        </>
      )}
    </section>
  );
}

export function rosterDirectionLabel(direction: Exclude<RosterDirection, 'retry'>) {
  switch (direction) {
    case 'previous':
      return m.auth_members_previous_page();
    case 'first':
      return m.auth_members_first_page();
    case 'next':
      return m.auth_inventory_next();
    case 'reload':
      return m.auth_members_reload_current();
  }
}
export function RosterPageControls({
  navigation,
  busy,
  next,
  failed = false,
  onNavigate,
}: {
  navigation?: RosterNavigationState | undefined;
  busy: boolean;
  next?: string | null;
  failed?: boolean;
  onNavigate: (direction: RosterDirection, cursor?: string) => void;
}) {
  return (
    <nav className="space-y-2" aria-label={m.auth_members_holders()}>
      <div className="flex flex-wrap items-center gap-2">
        {failed ? (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onNavigate('retry')}>
            {m.auth_members_recovery_retry()}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !navigation?.previous.length}
              onClick={() => onNavigate('previous')}
            >
              {m.auth_members_previous_page()}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              aria-description={m.auth_members_reload_current()}
              onClick={() => onNavigate('reload')}
            >
              {m.auth_inventory_reload()}
            </Button>
            {next ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => onNavigate('next', next)}
              >
                {m.auth_inventory_next()}
              </Button>
            ) : null}
          </>
        )}
        {!failed && !navigation?.previous.length && !navigation?.truncated ? (
          <span aria-current="page" className="text-sm text-muted-foreground">
            {m.auth_members_first_page()}
          </span>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onNavigate('first')}>
            {m.auth_members_first_page()}
          </Button>
        )}
      </div>
      {navigation && !navigation.previous.length && navigation.truncated ? (
        <p role="status">{m.auth_members_previous_boundary()}</p>
      ) : null}
    </nav>
  );
}
