import { OperatedIdentity } from './operated-identity';
import type { RefObject } from 'react';
import type { SessionProof } from '@rezics/auth-contract';
import { AuthButton as Button, authLinkClass } from './button';
import { m } from './paraglide/messages.js';
import type { OpeningReturnEntry } from './operator-opening-return';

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
  focusRef,
  dismiss,
}: {
  entries: readonly OpeningReturnEntry[];
  focusRef: RefObject<HTMLElement | null>;
  dismiss: () => void;
}) {
  if (!entries.length) return null;
  return (
    <section
      id="opening-return-history"
      ref={focusRef}
      aria-labelledby="opening-return-heading"
      className="space-y-3 outline-offset-4"
      role="status"
      tabIndex={-1}
    >
      <h2 id="opening-return-heading" className="font-semibold outline-offset-4">
        {m.auth_opening_return_history_heading()}
      </h2>
      <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
        {entries.map((entry) => (
          <li key={entry}>{entryText(entry)}</li>
        ))}
      </ul>
      <Button variant="outline" onClick={dismiss}>
        {m.auth_opening_return_dismiss()}
      </Button>
    </section>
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
  return (
    <section role="status" className="space-y-3">
      <div>
        <h2 id="opening-current-state-heading" tabIndex={-1} className="font-semibold outline-offset-4">
          {m.auth_opening_current()}
        </h2>
        <p className="text-sm text-muted-foreground">
          {source === 'session-readback' ? m.auth_opening_readback_note() : m.auth_opening_response_note()}
        </p>
        <dl className="mt-3 divide-y">
          <OperatedIdentity label={m.auth_opening_subject()} id={session.account_id} />
          <OperatedIdentity label={m.auth_opening_method()}>{session.amr.join(', ')}</OperatedIdentity>
          <OperatedIdentity label={m.auth_opening_scopes()}>
            {session.scope.join(', ') || m.auth_opening_no_scopes()}
          </OperatedIdentity>
        </dl>
      </div>
      <a id="opening-safe-exit" className={authLinkClass('default')} href={continueHref}>
        {m.auth_opening_continue()}
      </a>
    </section>
  );
}
