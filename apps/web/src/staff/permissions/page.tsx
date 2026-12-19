import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { routedId } from '../../accounts/resource-access/data';
import { SessionAccessPage } from '../../accounts/resource-access/session-page';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

function ResourceSelection() {
  const router = useRouter();
  const [input, setInput] = useState('');
  const id = input.trim().toLowerCase();
  const valid = routedId(id) && id !== PAGE_GLOBAL_CONTEXT;
  return (
    <details>
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center text-sm font-medium text-primary">
        {m.staff_permissions_local()}
      </NativeDisclosureSummary>
      <form
        className="max-w-xl py-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          void router.navigate({
            to: '/access/$resourceId',
            params: { resourceId: id },
            search: { from: `/${getLocale()}/platform/staff?view=permissions` },
          });
        }}
      >
        <Field>
          <FieldLabel htmlFor="staff-resource-id">{m.access_identity_resource_id()}</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input
              id="staff-resource-id"
              className="min-w-36 flex-1"
              autoComplete="off"
              maxLength={36}
              aria-invalid={!!id && !valid}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            <Button type="submit" className="ui-control" disabled={!valid}>
              {m.access_heading()}
            </Button>
          </div>
        </Field>
      </form>
    </details>
  );
}

export function StaffPermissionsPage({ initialQuery = '' }: { initialQuery?: string | undefined }) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="max-w-prose">
        <p className="text-sm text-muted-foreground">{m.staff_permissions_scope()}</p>
        <ResourceSelection />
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
