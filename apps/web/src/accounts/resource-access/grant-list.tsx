import { ContentItem } from '@rezics/ui/content-item';
import { Menu } from '@rezics/ui/menu';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Tombstone } from '@rezics/ui/tombstone';
import { EllipsisIcon, Pencil, UserRoundMinus, ArrowRightLeft } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { AccessSnapshot, Grant, Identity, Subject } from './data';
import { grantReference } from './draft';
import { PermissionExpansion } from './grant-review';
import { transferableOwner } from './owner-transfer.ts';
import { IdentityDetails } from './owner-transfer.tsx';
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

export function grantInterval(grant: Grant) {
  const format = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  return m.access_valid_interval({
    start: grant.startsAt ? format.format(new Date(grant.startsAt)) : m.access_no_start(),
    end: grant.endsAt ? format.format(new Date(grant.endsAt)) : m.access_no_end(),
  });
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
      <details className="min-w-0">
        <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center font-medium text-primary">
          {m.access_review_expansion()} ({grant.actions.length})
        </NativeDisclosureSummary>
        <code className="mb-3 block break-all text-xs text-muted-foreground">{grant.role}</code>
        {grant.actions.length ? <PermissionExpansion actions={grant.actions} /> : <p>{m.access_role_unavailable()}</p>}
      </details>
    );
  }
  return grant.actions.map((action) => {
    const permission = permissionPresentation(action);
    return (
      <div key={action} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{permission.label}</span>
        <code className="break-all text-xs text-muted-foreground">{action}</code>
      </div>
    );
  });
}

export function GrantList({
  page,
  locked,
  transfers,
  onAction,
}: {
  page: AccessSnapshot;
  locked: boolean;
  transfers: boolean;
  onAction(grant: Grant, action: 'edit' | 'transfer' | 'revoke', opener: HTMLButtonElement | null): void;
}) {
  const prefix = useId();
  const triggers = useRef(new Map<Grant, HTMLButtonElement>());
  const [filter, setFilter] = useState('');
  const query = filter.trim().toLocaleLowerCase();
  const rows = page.grants.map((grant) => {
    const identity = subjectIdentity(page, grant.subject);
    const title = subjectTitle(grant.subject, identity);
    const handle = identity?.state === 'active' && identity.displayName && identity.handle ? `@${identity.handle}` : '';
    const label = grant.role ? rolePresentation(grant.role).label : m.access_direct_action();
    const status = grantState(grant);
    return { grant, identity, title, handle, label, status };
  });
  const visible = query
    ? rows.filter(({ grant, title, handle, label, status }) =>
        [
          title,
          handle,
          label,
          status,
          grant.role,
          ...grant.actions.flatMap((id) => [id, permissionPresentation(id).label]),
        ].some((part) => part?.toLocaleLowerCase().includes(query)),
      )
    : rows;
  if (!rows.length)
    return (
      <p role="status" className="py-6 text-muted-foreground">
        {m.access_empty()}
      </p>
    );
  return (
    <div className="min-w-0">
      {(rows.length > 1 || filter) && (
        <Input
          className="mb-2 min-h-11 max-w-lg"
          type="search"
          aria-label={m.rw_access_filter_grants()}
          placeholder={m.rw_access_filter_grants()}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      {!visible.length && (
        <p role="status" className="py-4 text-muted-foreground">
          {m.rw_access_no_matches()}
        </p>
      )}
      <ul className="divide-y divide-border">
        {visible.map(({ grant, identity, title, handle, label, status }, index) => {
          const { subject } = grant;
          const description = `${prefix}-recipient-${index}`;
          const opener = () => triggers.current.get(grant) ?? null;
          return (
            <ContentItem
              key={grantReference(grant)}
              className="min-w-0 [overflow-wrap:anywhere] [&_[data-content-item-slot=title]]:line-clamp-none [&_[data-content-item-slot=title]]:[overflow-wrap:anywhere]"
              title={title}
              headingLevel={3}
              railPlacement="beside"
              metadata={
                <>
                  <span id={description} className="sr-only">
                    {title} · {label}
                  </span>
                  {handle && <span>{handle}</span>}
                  <span className="font-medium text-foreground">{label}</span>
                  <span>{status}</span>
                  {!mayChangeGrant(page, grant) && <span>{m.rw_access_view_only()}</span>}
                </>
              }
              preview={
                <>
                  {identity?.state === 'deleted' && (
                    <Tombstone shape="row" reason="deleted" labels={{ deleted: m.access_deleted_account() }} />
                  )}
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4">
                    {grant.kind === 'direct' && <GrantPermissions grant={grant} />}
                    <p className="text-muted-foreground">{grantInterval(grant)}</p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 [&>details[open]]:basis-full">
                    {grant.kind === 'role' && <GrantPermissions grant={grant} />}
                    <IdentityDetails
                      entries={[
                        ...(subject.kind !== 'active_accounts'
                          ? [[m.access_identity_subject_id(), subject.id] as const]
                          : []),
                        [m.access_identity_valid(), grant.valid],
                      ]}
                    />
                  </div>
                </>
              }
              actions={
                mayChangeGrant(page, grant) ? (
                  <Menu
                    title={m.access_grant_actions()}
                    trigger={
                      <Button
                        type="button"
                        size="icon"
                        className="size-11"
                        variant="ghost"
                        ref={(node) => {
                          if (node) triggers.current.set(grant, node);
                          else triggers.current.delete(grant);
                        }}
                        aria-label={m.access_grant_actions()}
                        aria-describedby={description}
                        disabled={locked}
                      >
                        <EllipsisIcon aria-hidden="true" />
                      </Button>
                    }
                    entries={[
                      {
                        type: 'item',
                        icon: <Pencil aria-hidden="true" />,
                        label: m.access_edit_grant(),
                        onSelect: () => onAction(grant, 'edit', opener()),
                      },
                      ...(transfers && transferableOwner(page, grant)
                        ? [
                            {
                              type: 'item' as const,
                              icon: <ArrowRightLeft aria-hidden="true" />,
                              label: m.access_transfer_owner(),
                              onSelect: () => onAction(grant, 'transfer', opener()),
                            },
                          ]
                        : []),
                      {
                        type: 'destructive',
                        icon: <UserRoundMinus aria-hidden="true" />,
                        label: m.access_revoke(),
                        onSelect: () => onAction(grant, 'revoke', opener()),
                      },
                    ]}
                  />
                ) : null
              }
            />
          );
        })}
      </ul>
    </div>
  );
}
