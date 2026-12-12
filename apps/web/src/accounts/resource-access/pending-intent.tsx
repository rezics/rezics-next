import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { Change } from './data';
import type { OwnerTransfer } from './owner-transfer';
import { GrantContents } from './grant-review';
import { IdentityFacts } from './owner-transfer.tsx';
import { m } from '../../paraglide/messages.js';

/** Inspection reads the retained command itself. Current grants cannot rewrite an unresolved intent. */
export function PendingAccessIntent({ intent }: { intent: Change | OwnerTransfer }) {
  return (
    <section className="min-w-0 space-y-3">
      {intent.kind !== 'realm-owner-transfer' && (
        <GrantContents kind={intent.kind} role={intent.role} actions={intent.actions} />
      )}
      <IdentityFacts
        entries={
          intent.kind === 'realm-owner-transfer'
            ? [
                [m.access_identity_resource_id(), intent.resource.id],
                [m.access_identity_from_id(), intent.fromAccountId],
                [m.access_identity_to_id(), intent.toAccountId],
                [m.access_identity_valid(), intent.previousValid],
              ]
            : [
                [m.access_identity_resource_id(), intent.resourceId],
                intent.subject.kind === 'active_accounts'
                  ? [m.access_recipient(), m.access_active_accounts()]
                  : [m.access_identity_subject_id(), intent.subject.id],
                ...(intent.subject.kind === 'organization'
                  ? [
                      [
                        m.access_group_membership(),
                        intent.subject.role === 'owner' ? m.access_org_owners() : m.access_org_members(),
                      ] as const,
                    ]
                  : []),
                [m.access_identity_valid(), intent.valid],
              ]
        }
      />
      <details className="min-w-0">
        <NativeDisclosureSummary className="ui-control cursor-pointer content-center py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
          {m.access_identity_details()}
        </NativeDisclosureSummary>
        <pre
          tabIndex={0}
          className="min-w-0 select-all whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs focus-visible:outline-2 focus-visible:outline-ring"
        >
          {JSON.stringify(intent, null, 2)}
        </pre>
      </details>
    </section>
  );
}
