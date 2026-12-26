import { useLayoutEffect, useRef } from 'react';
import type { AccessSnapshot, Change, Grant, Identity } from './data';
import { GrantIdentity } from './identity';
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

export function grantDetails({ role, actions, valid }: Pick<Grant, 'role' | 'actions' | 'valid'>, label?: string) {
  const prefix = label ? label + ' · ' : '';
  return [
    ...(role ? [[prefix + m.access_named_role(), role] as const] : []),
    ...(actions.length ? [[prefix + m.access_action(), actions.join(', ')] as const] : []),
    [prefix + m.access_identity_valid(), valid] as const,
  ];
}

export function PermissionExpansion({ actions, exact = true }: { actions: readonly string[]; exact?: boolean }) {
  return actions.length ? (
    <ul className="grid min-w-0 gap-3">
      {actions.map((identifier, index) => {
        const permission = permissionPresentation(identifier);
        return (
          <li key={`${identifier}:${index}`} className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{permission.label}</span>
              {(exact || permission.label === m.access_permission_unknown()) && (
                <code className="break-all text-xs text-muted-foreground">{permission.identifier}</code>
              )}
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
  exact = true,
}: {
  exact?: boolean;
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
          {(exact || presentedRole.label === m.access_role_installed()) && (
            <code className="break-all text-xs text-muted-foreground">{presentedRole.identifier}</code>
          )}
        </div>
      ) : null}
      {kind === 'role' && actions.length > 0 && (
        <p className="text-sm text-muted-foreground">{m.access_review_expansion()}</p>
      )}
      <PermissionExpansion actions={actions} exact={exact} />
    </div>
  );
}

function GrantValue({
  label,
  kind,
  role,
  actions,
  startsAt,
  endsAt,
  state,
}: {
  label: string;
  kind: Grant['kind'];
  role: string | null;
  actions: readonly string[];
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
      <GrantContents exact={false} kind={kind} role={role} actions={actions} />
      <p className="mt-2 text-sm text-muted-foreground">{grantInterval({ startsAt, endsAt })}</p>
    </section>
  );
}

export function GrantReview({
  page,
  grant,
  change,
  recipient,
  startsAt,
  endsAt,
  onBack,
  onConfirm,
}: {
  page: AccessSnapshot;
  grant: Grant | null;
  change: Omit<Change, 'key'>;
  recipient: Identity | null | undefined;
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
  const role = page.roles.find((item) => item.id === change.role);
  const proposedActions = change.kind === 'role' ? (role?.actions ?? []) : change.actions;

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
      <GrantIdentity
        page={page}
        subject={change.subject}
        selected={recipient}
        details={[
          ...(grant ? grantDetails(grant, m.access_review_current()) : []),
          ...grantDetails({ ...change, actions: proposedActions }, grant ? m.access_review_proposed() : undefined),
        ]}
      />
      <div className={grant ? 'grid min-w-0 gap-5 @2xl:grid-cols-2' : 'min-w-0'}>
        {grant && (
          <GrantValue
            label={m.access_review_current()}
            kind={grant.kind}
            role={grant.role}
            actions={grant.actions}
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
