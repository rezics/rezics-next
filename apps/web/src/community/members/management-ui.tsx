import { SelectedRealmMemberContext } from './selected-account';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { useContext, type ComponentProps, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';

/** Presentation only: callers retain disclosure, selection, focus and command ownership. */
export function ManagementReference({
  children,
  label,
  full = false,
}: {
  children: string;
  label?: string;
  full?: boolean;
}) {
  return <ResourceIdentifier value={children} label={label} full={full} />;
}

export function MemberReferences({ accountId, realmId }: { accountId: string; realmId: string }) {
  return (
    <ManagementReferences>
      <IdentifierDetail label={m.realm_bans_details_account()} value={accountId} />
      <IdentifierDetail label={m.realm_resource_label()} value={realmId} />
    </ManagementReferences>
  );
}

export function MemberReviewTarget({
  account,
  realmId,
  realmLabel,
}: {
  account: { label: string; reference: string; accountId: string; accountKind?: string };
  realmId: string;
  realmLabel: string;
}) {
  const preview = useContext(SelectedRealmMemberContext)?.preview;
  const handle = account.reference === account.accountId ? null : (account.accountKind ? '@' : '') + account.reference;
  return (
    <div className="flex items-start gap-2">
      <dl className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
        <ManagementField label={m.realm_bans_details_account()}>
          <bdi>{account.label}</bdi>{' '}
          {handle ? (
            handle !== account.label && <bdi className="text-muted-foreground">{handle}</bdi>
          ) : (
            <ResourceIdentifier label={m.realm_bans_details_account()} value={account.accountId} preview={preview} />
          )}
        </ManagementField>
        <ManagementField label={m.realm_resource_label()}>
          <bdi>{realmLabel}</bdi>
        </ManagementField>
      </dl>
      <MemberReferences accountId={account.accountId} realmId={realmId} />
    </div>
  );
}

export function ManagementField({
  label,
  children,
  className = '',
}: {
  label: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 space-y-1 ${className}`}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function ManagementReferences({
  children,
  label = m.realm_review_details_heading(),
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <ResourceDetails label={label} className="text-sm">
      <dl className="grid min-w-0 gap-3 py-3 sm:grid-cols-2">{children}</dl>
    </ResourceDetails>
  );
}

/** A supplied label leads; references stay selectable and never imply a profile destination. */
export function ManagementIdentity({ label, reference }: { label: ReactNode; reference?: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      <div className="font-semibold leading-6">{label}</div>
      {reference ? (
        <p className="text-muted-foreground">
          <bdi>{reference}</bdi>
        </p>
      ) : null}
    </div>
  );
}

export function ManagementRow({
  title,
  metadata,
  state,
  actions,
  children,
  preview,
  headingLevel = 3,
}: {
  title: ReactNode;
  metadata?: ReactNode;
  state?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  preview?: ReactNode;
  headingLevel?: 2 | 3 | 4;
}) {
  const Heading = headingLevel === 2 ? 'h2' : headingLevel === 4 ? 'h4' : 'h3';
  return (
    <li className="min-w-0 border-b px-1 py-4 last:border-b-0 sm:px-3 [overflow-wrap:anywhere]">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1 basis-48 space-y-2">
          <Heading className="min-w-0 font-semibold leading-6">{title}</Heading>
          {metadata}
        </div>
        {state || actions ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {state}
            {actions}
          </div>
        ) : null}
      </div>
      {children || preview ? <div className="mt-4 min-w-0">{children ?? preview}</div> : null}
    </li>
  );
}

export function ManagementNotice({ children, role = 'status', ...props }: ComponentProps<'div'>) {
  return (
    <div
      role={role}
      {...props}
      className={`min-w-0 space-y-3 rounded-lg bg-muted/40 p-4 text-sm leading-6 ${props.className ?? ''}`}
    >
      {children}
    </div>
  );
}

/** An inline action review, using the existing nonmodal review and focus contract. */
export function ManagementReview({
  title,
  children,
  actions,
  destructive = false,
  ...props
}: Omit<ComponentProps<'div'>, 'title'> & {
  title: string;
  actions?: ReactNode;
  destructive?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={title}
      {...props}
      className={`min-w-0 space-y-4 rounded-xl bg-muted/40 p-4 sm:p-5 ${destructive ? 'border border-destructive/40' : ''} ${props.className ?? ''}`}
    >
      {!props['aria-labelledby'] ? <p className="font-semibold leading-6">{title}</p> : null}
      <div className="min-w-0 space-y-3 text-sm leading-6">{children}</div>
      {actions ? <div className="flex min-w-0 flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
