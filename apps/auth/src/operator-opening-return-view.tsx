import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronDown } from 'lucide-react';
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
        <p className="mt-2 text-sm text-muted-foreground">
          {source === 'session-readback' ? m.auth_opening_readback_note() : m.auth_opening_response_note()}
        </p>
        <dl className="mt-3 divide-y">
          <OperatedIdentity role="subject" label={m.auth_opening_subject()} id={session.account_id} />
          <OperatedIdentity label={m.auth_opening_method()}>{session.amr.join(', ')}</OperatedIdentity>
          <OperatedIdentity label={m.auth_opening_scopes()}>
            {session.scope.join(', ') || m.auth_opening_no_scopes()}
          </OperatedIdentity>
        </dl>
      </div>
      <a id="opening-safe-exit" className={authLinkClass('default', 'w-full sm:w-auto')} href={continueHref}>
        {m.auth_opening_continue()}
      </a>
    </section>
  );
}
