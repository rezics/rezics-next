import { ResourceDetails } from '../../resource-details';
import type { Change } from './model';
import type { OwnerTransfer } from './owner-transfer';
import { GrantContents } from './grant-review';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';

/** Inspection reads the retained command itself. Current grants cannot rewrite an unresolved intent. */
export function PendingAccessIntent({ intent }: { intent: Change | OwnerTransfer }) {
  const transfer = intent.kind === 'realm-owner-transfer';
  const resource = transfer ? intent.resource.id : intent.resourceId;
  const peers = transfer
    ? [resource, intent.fromAccountId, intent.toAccountId]
    : intent.subject.kind === 'active_accounts'
      ? [resource]
      : [resource, intent.subject.id];
  return (
    <section className="min-w-0 space-y-3">
      <p>
        {m.access_resource()} <ResourceIdentifier label={m.access_resource()} peers={peers} value={resource} />
      </p>
      {transfer ? (
        <p dir="ltr">
          <ResourceIdentifier label={m.access_identity_from_id()} peers={peers} value={intent.fromAccountId} />
          {' → '}
          <ResourceIdentifier label={m.access_identity_to_id()} peers={peers} value={intent.toAccountId} />
        </p>
      ) : (
        <>
          <p>
            {intent.subject.kind === 'active_accounts' ? (
              m.access_active_accounts()
            ) : (
              <>
                {intent.subject.kind === 'organization'
                  ? intent.subject.role === 'owner'
                    ? m.access_org_owners()
                    : m.access_org_members()
                  : m.access_recipient()}{' '}
                <ResourceIdentifier label={m.access_recipient()} peers={peers} value={intent.subject.id} />
              </>
            )}
          </p>
          <GrantContents exact={false} kind={intent.kind} role={intent.role} actions={intent.actions} />
        </>
      )}
      <ResourceDetails label={m.access_identity_details()}>
        <pre
          tabIndex={0}
          className="min-w-0 select-all whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs focus-visible:outline-2 focus-visible:outline-ring"
        >
          {JSON.stringify(intent, null, 2)}
        </pre>
      </ResourceDetails>
    </section>
  );
}
