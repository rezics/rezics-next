import { AccountAvatar } from '@rezics/ui/account-avatar';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Bot, ChevronDown } from 'lucide-react';
import { OperatedIdentity } from './operated-identity';
import type { RefObject } from 'react';
import type { SessionProof } from '@rezics/auth-contract';
import { AuthIdentifier } from './auth-identifier';
import { AuthButton as Button, authLinkClass } from './button';
import { m } from './paraglide/messages.js';
import type { OpeningReturnEntry } from './operator-opening-return';
import { permissionDescription } from './permission-description';

function entryText(entry: OpeningReturnEntry): string {
  switch (entry) {
    case 'review':
      return m.auth_opening_return_review();
    case 'approval':
      return m.auth_opening_return_approval();
    case 'possibly-sent':
      return m.auth_opening_return_possible();
    case 'acknowledged':
      return m.auth_opening_return_acknowledged();
    case 'unconfirmed':
      return m.auth_opening_return_unknown();
    case 'refused':
      return m.auth_opening_return_refused();
  }
}

export function OpeningReturnHistoryView({
  entries,
  retired,
  focusRef,
  dismiss,
}: {
  entries: readonly OpeningReturnEntry[];
  focusRef: RefObject<HTMLDetailsElement | null>;
  retired: boolean;
  dismiss: () => void;
}) {
  if (!entries.length) return null;
  return (
    <details
      id="opening-return-history"
      ref={focusRef}
      open={retired}
      className="group space-y-3 border-t pt-3 outline-offset-4"
      tabIndex={-1}
    >
      <NativeDisclosureSummary
        id="opening-return-heading"
        className="auth-disclosure flex items-center justify-between gap-3 text-sm"
      >
        {m.auth_opening_return_history_heading()}
        <ChevronDown aria-hidden="true" className="shrink-0 group-open:rotate-180" size={16} />
      </NativeDisclosureSummary>
      <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
        {entries.map((entry) => (
          <li key={entry}>{entryText(entry)}</li>
        ))}
      </ul>
      <Button variant="outline" onClick={dismiss}>
        {m.auth_opening_return_dismiss()}
      </Button>
    </details>
  );
}

function SessionPermissions({ scopes }: { scopes: readonly string[] }) {
  if (!scopes.length) return m.auth_opening_no_scopes();
  const actions: { label: string; scope: string }[] = [];
  const unknown: string[] = [];
  for (const scope of scopes) {
    const description = permissionDescription(scope);
    if (description.unknown) unknown.push(scope);
    else {
      // The general management description includes human-only operations.
      const label = scope === 'account:manage' ? m.auth_opening_manage_request() : description.label;
      actions.push({ label, scope });
    }
  }
  return (
    <ul className="grid gap-2">
      {actions.map(({ label, scope }, index) => (
        <li key={index} className="grid gap-0.5">
          {label}
          <code dir="ltr" className="text-muted-foreground">
            {scope}
          </code>
        </li>
      ))}
      {unknown.length ? (
        <li className="grid gap-1">
          <p>{m.auth_opening_unknown_scopes()}</p>
          {unknown.map((scope, index) => (
            <code dir="ltr" key={index} className="whitespace-pre-wrap">
              {scope}
            </code>
          ))}
        </li>
      ) : null}
    </ul>
  );
}

export function OpeningCurrentSessionView({
  session,
  source,
  continueHref,
}: {
  session: SessionProof;
  source: 'opening-response' | 'session-readback';
  continueHref: string;
}) {
  const readback = source === 'session-readback';
  return (
    <section role="status" className="space-y-3">
      <div>
        <h2 id="opening-current-state-heading" tabIndex={-1} className="text-lg font-semibold outline-offset-4">
          {readback ? m.auth_opening_current() : m.auth_opening_response_note()}
        </h2>
        {readback ? <p className="mt-2 text-sm text-muted-foreground">{m.auth_opening_readback_note()}</p> : null}
        <dl className="mt-3">
          <div className="grid gap-1 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <dt className="flex items-center gap-2 font-semibold">
              <AccountAvatar accountId={session.account_id} size="default">
                <Bot className="size-5" />
              </AccountAvatar>
              {m.auth_opening_subject()}
            </dt>
            <dd>
              <AuthIdentifier full value={session.account_id} label={m.auth_opening_account_id()} />
            </dd>
          </div>
        </dl>
        <p className="mt-1 text-sm text-muted-foreground">{m.auth_opening_limits()}</p>
        <dl className="mt-3 divide-y border-t">
          <OperatedIdentity label={m.auth_opening_method()}>
            {session.amr.map((method) =>
              method === 'operator' ? (
                m.auth_opening_operator_auth()
              ) : (
                <code dir="ltr" key={method}>
                  {method}
                </code>
              ),
            )}
          </OperatedIdentity>
          <OperatedIdentity label={m.auth_opening_scopes()}>
            <SessionPermissions scopes={session.scope} />
          </OperatedIdentity>
        </dl>
      </div>
      <a id="opening-safe-exit" className={authLinkClass('default', 'w-full sm:w-auto')} href={continueHref}>
        {m.auth_opening_continue()}
      </a>
    </section>
  );
}
