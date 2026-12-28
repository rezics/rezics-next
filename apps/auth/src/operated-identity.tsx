import { cn } from '@rezics/ui/utils';
import { ArrowRightLeft, Bot, Building2, UserRound, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from './paraglide/messages.js';
import { AccountIdentifier } from './private-account';

export function OperatedIdentity({
  label,
  id,
  children,
  peers,
  role,
}: {
  label: ReactNode;
  id?: string | undefined;
  children?: ReactNode;
  peers?: readonly string[];
  role?: 'human' | 'target' | 'subject' | 'operator' | 'organization';
}) {
  const Icon = {
    target: ArrowRightLeft,
    subject: Bot,
    human: UserRound,
    organization: Building2,
    operator: UsersRound,
  }[role ?? 'operator'];
  if (!id && !role)
    return (
      <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr] sm:gap-4">
        <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
        <dd className="min-w-0 text-sm wrap-anywhere">{children}</dd>
      </div>
    );
  return (
    <div
      className={cn(
        'relative grid min-h-14 items-center gap-x-3 py-2 ps-12',
        children ? 'sm:grid-cols-[min(9rem,35%)_minmax(0,1fr)]' : 'sm:grid-cols-[minmax(0,1fr)_auto]',
      )}
    >
      <dt className="min-w-0 text-sm font-semibold wrap-anywhere">
        <span className="absolute start-0 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-muted">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        {label}
      </dt>
      <dd
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-x-3 text-sm wrap-anywhere',
          Boolean(children) && 'sm:grid sm:grid-cols-[minmax(0,1fr)_auto]',
        )}
      >
        {children}
        {id && (
          <>
            <code className="sr-only" dir="ltr">
              {id}
            </code>
            <AccountIdentifier accountId={id} peers={peers} />
          </>
        )}
      </dd>
    </div>
  );
}

export function OpeningIdentities({
  human,
  subject,
  operator,
  kind,
}: {
  human: string;
  subject: string;
  operator: string;
  kind?: 'organization' | 'actor';
}) {
  const peers = [human, subject, operator];
  const responsible = kind ? m.auth_opening_operator() : m.auth_opening_responsible();
  const same = human === operator;
  return (
    <dl className="divide-y">
      <OperatedIdentity
        role="human"
        label={
          <>
            {m.auth_account_identity_heading()}
            {same && <span className="block font-normal text-muted-foreground">{responsible}</span>}
          </>
        }
        id={human}
        peers={peers}
      />
      <OperatedIdentity role={kind ? 'subject' : 'target'} label={m.auth_opening_target()} id={subject} peers={peers} />
      {!same && (
        <OperatedIdentity
          role={kind === 'organization' ? 'organization' : 'operator'}
          label={
            <>
              {responsible}
              {kind && (
                <span className="block font-normal text-muted-foreground">
                  {kind === 'organization' ? m.auth_opening_operator_organization() : m.auth_opening_operator_actor()}
                </span>
              )}
            </>
          }
          id={operator}
          peers={peers}
        />
      )}
    </dl>
  );
}
