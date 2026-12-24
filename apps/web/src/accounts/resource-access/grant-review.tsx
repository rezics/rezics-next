import { useLayoutEffect, useRef } from 'react';
import { ResourceDetails } from '../../resource-details';
import type { AccessSnapshot, Change, Grant } from './data';
import { resourceName } from './owner-transfer.tsx';
import { permissionPresentation, rolePresentation } from './permission-presentation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { Button } from '@rezics/ui/shadcn/button';

export function grantInterval({ startsAt, endsAt }: Pick<Grant, 'startsAt' | 'endsAt'>) {
  const format = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  if (!startsAt) return endsAt ? m.access_no_start({ end: format.format(new Date(endsAt)) }) : m.access_no_time_limit();
  const start = format.format(new Date(startsAt));
  return endsAt ? m.access_valid_interval({ start, end: format.format(new Date(endsAt)) }) : m.access_no_end({ start });
}

function nativeDate(value: string) {
  return value ? new Date(value).toISOString() : null;
}

export function PermissionExpansion({ actions }: { actions: readonly string[] }) {
  return actions.length ? (
    <ul className="grid min-w-0 gap-3">
      {actions.map((identifier, index) => {
        const permission = permissionPresentation(identifier);
        return (
          <li key={`${identifier}:${index}`} className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{permission.label}</span>
              <code className="break-all text-xs text-muted-foreground">{permission.identifier}</code>
            </div>
            {permission.label === m.access_permission_unknown() && (
              <p className="text-sm text-muted-foreground">{permission.effect}</p>
            )}
          </li>
        );
      })}
    </ul>
  ) : null;
}

export function GrantContents({
  kind,
  role,
  actions,
}: {
  kind: Grant['kind'];
  role: string | null;
  actions: readonly string[];
}) {
  const presentedRole = role ? rolePresentation(role) : null;
  return (
    <div className="grid gap-2">
      <p className="font-medium">{kind === 'role' ? m.access_named_role() : m.access_direct_action()}</p>
      {presentedRole ? (
        <div>
          <p>{presentedRole.label}</p>
          <code className="break-all text-xs text-muted-foreground">{presentedRole.identifier}</code>
        </div>
      ) : null}
      {kind === 'role' && actions.length > 0 && (
        <p className="text-sm text-muted-foreground">{m.access_review_expansion()}</p>
      )}
      <PermissionExpansion actions={actions} />
    </div>
  );
}

function GrantValue({
  label,
  kind,
  role,
  actions,
  valid,
  startsAt,
  endsAt,
  state,
}: {
  label: string;
  kind: Grant['kind'];
  role: string | null;
  actions: readonly string[];
  valid: string;
  startsAt: string | null;
  endsAt: string | null;
  state?: string;
}) {
  return (
    <section aria-label={label} className="min-w-0 border-t border-border pt-3">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h4 className="font-semibold">{label}</h4>
        {state && (
          <span className="text-sm text-muted-foreground">
            {state === 'active'
              ? m.access_active()
              : state === 'scheduled'
                ? m.access_scheduled()
                : state === 'expired'
                  ? m.access_expired()
                  : null}
          </span>
        )}
      </div>
      <GrantContents kind={kind} role={role} actions={actions} />
      <p className="mt-2 text-sm text-muted-foreground">{grantInterval({ startsAt, endsAt })}</p>
      <ResourceDetails label={m.access_identity_valid()}>
        <code className="break-all">{valid}</code>
      </ResourceDetails>
    </section>
  );
}

export function GrantReview({
  page,
  grant,
  change,
  recipientLabel,
  recipientHandle,
  recipientKind,
  recipientId,
  startsAt,
  endsAt,
  onBack,
  onConfirm,
}: {
  page: AccessSnapshot;
  grant: Grant | null;
  change: Omit<Change, 'key'>;
  recipientLabel: string;
  recipientHandle: string | null | undefined;
  recipientKind: string;
  recipientId: string | null;
  startsAt: string;
  endsAt: string;
  onBack(): void;
  onConfirm(): void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  const actor = page.identities.find((identity) => identity.id === page.authority.accountId);
  const principal = page.authority.principalId
    ? page.identities.find((identity) => identity.id === page.authority.principalId)
    : undefined;
  const actorName =
    actor?.state === 'active'
      ? actor.displayName || (actor.handle ? `@${actor.handle}` : m.access_unknown_account())
      : actor?.state === 'deleted'
        ? m.access_deleted_account()
        : m.access_unknown_account();
  const principalName =
    principal?.state === 'active'
      ? principal.displayName || (principal.handle ? `@${principal.handle}` : m.access_unknown_account())
      : principal?.state === 'deleted'
        ? m.access_deleted_account()
        : m.access_unknown_account();
  const role = page.roles.find((item) => item.id === change.role);
  const proposedActions = change.kind === 'role' ? (role?.actions ?? []) : change.actions;
  const proposedValid = change.valid;

  return (
    <section aria-labelledby="access-review-heading" className="min-w-0 space-y-5 wrap-anywhere">
      <header className="space-y-1">
        <h3
          ref={heading}
          tabIndex={-1}
          id="access-review-heading"
          className="scroll-mt-24 text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.access_review_title()}
        </h3>
        <p className="text-sm text-muted-foreground">{m.access_review_description()}</p>
      </header>
      <dl className="grid min-w-0 gap-x-5 gap-y-3 text-sm [overflow-wrap:anywhere] @2xl:grid-cols-2 @4xl:grid-cols-3 [&_code]:select-all [&_code]:break-all [&_code]:text-xs [&_code]:text-muted-foreground">
        <div>
          <dt className="text-muted-foreground">
            {m.access_recipient()} · {recipientKind}
          </dt>
          {change.subject.kind === 'active_accounts' ? (
            <dd>{m.access_active_accounts_description()}</dd>
          ) : (
            <dd className="flex flex-wrap items-baseline gap-x-2">
              <bdi className="text-base font-semibold">{recipientLabel}</bdi>
              {recipientHandle && <bdi className="text-muted-foreground">@{recipientHandle}</bdi>}
            </dd>
          )}
          {recipientId ? (
            <dd>
              <code>{recipientId}</code>
            </dd>
          ) : null}
        </div>
        <div>
          <dt className="text-muted-foreground">{m.access_resource()}</dt>
          <dd className="text-base font-semibold">
            <bdi>{resourceName(page)}</bdi>
          </dd>
          <dd>
            <code>{page.resource.id}</code>
          </dd>
        </div>
        <div className="@2xl:@max-4xl:col-span-full @2xl:@max-4xl:flex @2xl:@max-4xl:flex-wrap @2xl:@max-4xl:items-baseline @2xl:@max-4xl:gap-x-2">
          <dt className="font-medium">{m.access_acting_as({ name: actorName })}</dt>
          {actor?.state === 'active' && actor.displayName && actor.handle && (
            <dd>
              <bdi>@{actor.handle}</bdi>
            </dd>
          )}
          <dd>
            <code>{page.authority.accountId}</code>
          </dd>
          {page.authority.principalId && (
            <>
              <dd>{m.access_delegated_by({ name: principalName })}</dd>
              <dd>
                <code>{page.authority.principalId}</code>
              </dd>
            </>
          )}
        </div>
      </dl>
      <div className={grant ? 'grid min-w-0 gap-5 @2xl:grid-cols-2' : 'min-w-0'}>
        {grant && (
          <GrantValue
            label={m.access_review_current()}
            kind={grant.kind}
            role={grant.role}
            actions={grant.actions}
            valid={grant.valid}
            startsAt={grant.startsAt}
            endsAt={grant.endsAt}
            state={grant.state}
          />
        )}
        <GrantValue
          label={grant ? m.access_review_proposed() : m.access_add_grant()}
          kind={change.kind}
          role={change.role}
          actions={proposedActions}
          valid={proposedValid}
          startsAt={nativeDate(startsAt)}
          endsAt={nativeDate(endsAt)}
        />
      </div>
      <div className="grid gap-2 border-t border-border pt-4 @lg:flex @lg:justify-end">
        <Button className="ui-control h-auto whitespace-normal" type="button" variant="outline" onClick={onBack}>
          {m.access_review_edit()}
        </Button>
        <Button className="ui-control h-auto whitespace-normal" type="button" onClick={onConfirm}>
          {m.access_review_confirm()}
        </Button>
      </div>
    </section>
  );
}
