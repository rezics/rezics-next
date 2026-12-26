import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { StaffDestination } from '../destination';
import { SessionAccessPage } from '../../accounts/resource-access/session-page';
import { m } from '../../paraglide/messages.js';

export function StaffPermissionsPage({ initialQuery = '' }: { initialQuery?: string | undefined }) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="max-w-prose">
        <p className="text-sm text-muted-foreground">{m.staff_permissions_scope()}</p>
        <details>
          <NativeDisclosureSummary className="ui-control cursor-pointer content-center text-sm font-medium text-primary">
            {m.staff_permissions_local()}
          </NativeDisclosureSummary>
          <StaffDestination tool="permissions" />
        </details>
      </div>
      <SessionAccessPage
        key={initialQuery}
        resourceId={PAGE_GLOBAL_CONTEXT}
        staff={{
          recipient: initialQuery,
          templates: [
            { label: m.staff_permissions_lifecycle(), actions: ['account:suspend', 'account:reinstate'] },
            { label: m.av_review_title(), actions: ['account:verify_agent', 'gate:agent_verification'] },
            {
              label: m.access_permission_account_read_erasure(),
              actions: ['account:read_erasure', 'gate:account_erasure'],
            },
            { label: m.access_permission_moderation_read_reports(), actions: ['moderation:read_reports'] },
            { label: m.realm_review_heading(), actions: ['realm:approve_claim'] },
            { label: m.prq_title(), actions: ['context:accept'] },
            {
              label: m.definition_publication_title(),
              actions: ['definitions:publish', 'gate:definition_publication'],
            },
            { label: m.staff_permissions_exposure(), actions: ['exposure:manage_read'] },
            { label: m.staff_accounts_view_audit(), actions: ['staff:read_audit'] },
          ],
        }}
      />
    </div>
  );
}
