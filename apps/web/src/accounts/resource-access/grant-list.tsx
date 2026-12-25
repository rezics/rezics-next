import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { Menu } from '@rezics/ui/menu';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ContentActionTrigger } from '@rezics/ui/content-actions';
import { Tombstone } from '@rezics/ui/tombstone';
import { Input } from '@rezics/ui/shadcn/input';

import { Users, Clock, Pencil, UserRoundMinus, ArrowRightLeft } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceDetails } from '../../resource-details';
import { usePageFind } from '../../search/header-search/page-find';
import { routedId, type AccessSnapshot, type Grant, type Identity, type Subject } from './data';
import { grantReference } from './draft';
import { PermissionExpansion, grantInterval } from './grant-review';
import { transferableOwner } from './owner-transfer.ts';
import { IdentityFacts } from './owner-transfer.tsx';
import { permissionPresentation, rolePresentation } from './permission-presentation';

export function identityName(identity: Identity | undefined) {
  if (identity?.state === 'deleted') return m.access_deleted_account();
  if (identity?.state !== 'active') return m.access_unknown_account();
  return identity.displayName || (identity.handle ? `@${identity.handle}` : m.access_unknown_account());
}

export function subjectTitle(subject: Subject, identity: Identity | undefined) {
  if (subject.kind === 'active_accounts') return m.access_active_accounts();
  if (subject.kind === 'realm') return subject.role === 'owner' ? m.access_realm_owners() : m.access_realm_members();
  const name = identityName(identity);
  return subject.kind === 'organization'
    ? `${name} · ${subject.role === 'owner' ? m.access_org_owners() : m.access_org_members()}`
    : name;
}

export function subjectIdentity(page: AccessSnapshot, subject: Subject) {
  return subject.kind === 'account' || subject.kind === 'organization'
    ? page.identities.find((item) => item.id === subject.id)
    : undefined;
}

export function mayChangeGrant(page: AccessSnapshot, grant: Grant) {
  return page.mutationState === 'ready' && grant.manageable && grant.subject.kind !== 'realm';
}

function grantState(grant: Grant) {
  if (grant.state === 'scheduled') return m.access_scheduled();
  if (String(grant.state) === 'expired') return m.access_expired();
  return m.access_active();
}

function GrantPermissions({ grant }: { grant: Grant }) {
  if (grant.kind === 'role') {
    return (
      <details className="min-w-0 open:basis-full">
        <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium text-primary">
          {m.access_review_expansion()} ({grant.actions.length})
        </NativeDisclosureSummary>
        {grant.actions.length ? <PermissionExpansion actions={grant.actions} /> : <p>{m.access_role_unavailable()}</p>}
      </details>
    );
  }
  return grant.actions.map((action) => {
    const permission = permissionPresentation(action);
    return (
      <div key={action} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{permission.label}</span>
        {permission.label === m.access_permission_unknown() && (
          <code className="break-all text-xs text-muted-foreground">{action}</code>
        )}
      </div>
    );
  });
}

export function GrantList({
  page,
  locked,
  transfers,
  onAction,
  pagination,
  initialFilter = '',
}: {
  pagination: (footer: boolean) => ReactNode;
  initialFilter?: string | undefined;
  page: AccessSnapshot;
  locked: boolean;
  transfers: boolean;
  onAction(grant: Grant, action: 'edit' | 'transfer' | 'revoke', opener: HTMLButtonElement | null): void;
}) {
  const prefix = useId();
  const [filter, setFilter] = useState(initialFilter);
  const query = filter.trim().toLocaleLowerCase();
  // Keep an account handoff bound to its exact ID even when a second handle shares the same prefix.
  const exact = routedId(query);
  const recipient = exact ? page.identities.find((identity) => identity.id === query) : null;
  const display = recipient?.state === 'active' && recipient.handle ? `@${recipient.handle}` : filter;
  const searchable = page.grants.length > 1 || Boolean(filter);
  const inHeader = usePageFind({
    label: m.rw_access_filter_grants(),
    query: display,
    onSubmit: (text) => setFilter(text === display ? filter : text),
  });
  const rows = page.grants.map((grant) => {
    const identity = subjectIdentity(page, grant.subject);
    const title = subjectTitle(grant.subject, identity);
    const handle = identity?.state === 'active' && identity.displayName && identity.handle ? `@${identity.handle}` : '';
    const label = grant.role ? rolePresentation(grant.role).label : m.access_direct_action();
    const status = grantState(grant);
    return { grant, identity, title, handle, label, status };
  });
  const visible = exact
    ? rows.filter(({ grant }) => grant.subject.kind !== 'active_accounts' && grant.subject.id === query)
    : query
      ? rows.filter(({ grant, title, handle, label, status }) =>
          [
            title,
            handle,
            label,
            status,
            grant.subject.kind === 'active_accounts' ? null : grant.subject.id,
            grant.role,
            ...grant.actions.flatMap((id) => [id, permissionPresentation(id).label]),
          ].some((part) => part?.toLocaleLowerCase().includes(query)),
        )
      : rows;
  return (
    <div className="min-w-0">
      {pagination(false)}
      {searchable && !inHeader && (
        <Input
          className="mb-2 max-w-lg"
          type="search"
          aria-label={m.rw_access_filter_grants()}
          placeholder={m.rw_access_filter_grants()}
          value={display}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      {!visible.length && (
        <p role="status" className="py-4 text-muted-foreground">
          {rows.length ? m.rw_access_no_matches() : m.access_empty()}
        </p>
      )}
      <ul className="@container divide-y divide-border">
        {visible.map(({ grant, identity, title, handle, label, status }, index) => {
          const { subject } = grant;
          const unnamed =
            (subject.kind === 'account' || subject.kind === 'organization') &&
            (identity?.state !== 'active' || (!identity.displayName && !identity.handle));
          const description = `${prefix}-recipient-${index}`;
          const editable = mayChangeGrant(page, grant);
          const menuLabel = editable ? m.access_grant_actions() : m.report_more();
          const recipient = Array.from(handle || title);
          const context = recipient.length <= 48 ? recipient.join('') : recipient.slice(0, 47).join('') + '…';
          const group =
            subject.kind === 'organization' && handle
              ? subject.role === 'owner'
                ? m.access_org_owners()
                : m.access_org_members()
              : null;
          const permission =
            grant.role || !grant.actions.length
              ? label
              : grant.actions.length === 1
                ? permissionPresentation(grant.actions[0]!).label
                : `${label} (${grant.actions.length})`;
          const menuTitle = [menuLabel, context, group, permission, status].filter(Boolean).join(' · ');
          return (
            <li
              key={grantReference(grant)}
              className="grid scroll-my-24 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 py-3 text-sm wrap-anywhere @3xl:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,1fr)_auto] @3xl:gap-x-6"
            >
              <div className="flex min-w-0 items-start gap-3">
                {identity?.state === 'active' && (identity.displayName || identity.handle) ? (
                  <AccountAvatar accountId={identity.id} organization={subject.kind === 'organization'}>
                    {initials(identity.displayName || identity.handle || '')}
                  </AccountAvatar>
                ) : subject.kind === 'realm' || subject.kind === 'active_accounts' ? (
                  <Users
                    className="size-10 shrink-0 rounded-full bg-muted p-2 text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : null}
                <div className="flex min-h-10 min-w-0 flex-wrap content-center items-baseline gap-x-2 @3xl:block">
                  <ContentItemHeading
                    level={3}
                    className={identity?.state === 'deleted' ? 'sr-only' : 'text-base font-semibold'}
                  >
                    <bdi>{title}</bdi>
                  </ContentItemHeading>
                  {identity?.state === 'deleted' && (
                    <Tombstone shape="row" reason="deleted" labels={{ deleted: title }} />
                  )}
                  {unnamed && (
                    <code className="block select-all break-all text-xs text-muted-foreground">{subject.id}</code>
                  )}
                  {handle && <bdi className="text-muted-foreground">{handle}</bdi>}
                  {!editable && <p className="basis-full text-muted-foreground">{m.rw_access_view_only()}</p>}
                </div>
              </div>
              <div className="col-span-full flex min-w-0 flex-wrap items-baseline gap-x-3 @3xl:col-span-1 @3xl:flex-col">
                <p className={grant.role ? 'font-semibold' : 'order-last text-muted-foreground'}>{label}</p>
                {grant.role && label === m.access_role_installed() && <code className="text-xs">{grant.role}</code>}
                <GrantPermissions grant={grant} />
              </div>
              <div className="col-span-full flex min-w-0 flex-wrap items-baseline gap-x-3 @3xl:col-span-1 @3xl:block">
                <p className="inline-flex items-center gap-2 font-medium">
                  {grant.state === 'scheduled' ? (
                    <Clock aria-hidden="true" className="size-4" />
                  ) : (
                    grant.state === 'active' && (
                      <span aria-hidden="true" className="size-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                    )
                  )}
                  {status}
                </p>
                <p className="text-pretty text-muted-foreground">{grantInterval(grant)}</p>
              </div>
              <div className="col-start-2 row-start-1 @3xl:col-start-4">
                <span id={description} className="sr-only">
                  {title} {unnamed ? subject.id : handle} · {grant.role ?? grant.actions.join(', ')} ·{' '}
                  {grantInterval(grant)}
                </span>
                <ResourceDetails
                  label={m.access_identity_details()}
                  renderMenu={(details, triggerRef) => (
                    <Menu
                      title={menuTitle}
                      trigger={
                        <ContentActionTrigger
                          size="icon"
                          className="min-h-11 min-w-11"
                          ref={triggerRef}
                          aria-label={menuLabel}
                          aria-describedby={description}
                          disabled={editable && locked}
                        />
                      }
                      entries={
                        editable
                          ? [
                              {
                                type: 'item',
                                icon: <Pencil aria-hidden="true" />,
                                label: m.access_edit_grant(),
                                onSelect: () => onAction(grant, 'edit', triggerRef.current),
                              },
                              ...(transfers && transferableOwner(page, grant)
                                ? [
                                    {
                                      type: 'item' as const,
                                      icon: <ArrowRightLeft aria-hidden="true" />,
                                      label: m.access_transfer_owner(),
                                      onSelect: () => onAction(grant, 'transfer', triggerRef.current),
                                    },
                                  ]
                                : []),
                              ...details,
                              {
                                type: 'destructive',
                                icon: <UserRoundMinus aria-hidden="true" />,
                                label: m.access_revoke(),
                                onSelect: () => onAction(grant, 'revoke', triggerRef.current),
                              },
                            ]
                          : details
                      }
                    />
                  )}
                >
                  <IdentityFacts
                    entries={[
                      ...(subject.kind !== 'active_accounts'
                        ? [[m.access_identity_subject_id(), subject.id] as const]
                        : []),
                      ...(grant.role ? [[m.access_named_role(), grant.role] as const] : []),
                      ...(grant.kind === 'direct' ? [[m.access_action(), grant.actions.join(', ')] as const] : []),
                      [m.access_identity_valid(), grant.valid],
                    ]}
                  />
                </ResourceDetails>
              </div>
            </li>
          );
        })}
      </ul>
      {visible.length > 4 && pagination(true)}
    </div>
  );
}
