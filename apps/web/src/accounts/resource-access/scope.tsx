import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useRouter } from '@tanstack/react-router';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import type { AccessSnapshot } from './data';
import { identityName } from './grant-list';
import { PermissionExpansion } from './grant-review';
import { IdentityDetails, resourceName } from './owner-transfer.tsx';
import { accessDestination } from './return';

export function AccessScope({
  page,
  from,
  embedded,
}: {
  page: AccessSnapshot | null;
  from?: string | undefined;
  embedded?: boolean;
}) {
  const router = useRouter({ warn: false });
  const { kind, href } = accessDestination(page?.resource, from, getLocale());
  const label =
    kind === 'staff'
      ? m.staff_permissions_manage()
      : kind === 'management'
        ? `${m.rw_realm_manage()} · ${m.rw_realm_community()}`
        : kind === 'realm'
          ? m.rw_realm_view()
          : kind === 'collection'
            ? m.rw_access_back_collection()
            : kind === 'exposure'
              ? m.exposure_title()
              : m.managed_back();
  return (
    <header className="min-w-0 space-y-2">
      {!embedded && (
        <>
          <a
            className="inline-flex ui-control items-center gap-2 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            href={href}
            onClick={(event) => {
              if (!router || event.button !== 0 || event.altKey || event.metaKey || event.shiftKey || event.ctrlKey)
                return;
              event.preventDefault();
              void router.navigate({ href });
            }}
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            {label}
          </a>
          <PageHeading>{m.access_heading()}</PageHeading>
        </>
      )}
      {page && (
        <section aria-label={m.access_resource()} className="min-w-0 space-y-1 wrap-anywhere">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3">
              <h2 className="text-lg font-semibold">{resourceName(page)}</h2>
              {page.resource.id !== PAGE_GLOBAL_CONTEXT && (
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  {m.access_identity_resource_id()} <ResourceIdentifier value={page.resource.id} />
                </div>
              )}
            </div>
            <p className="text-sm">
              {m.access_acting_as({
                name: identityName(page.identities.find((item) => item.id === page.authority.accountId)),
              })}
            </p>
            {page.authority.principalId && (
              <p className="text-sm text-muted-foreground">
                {m.access_delegated_by({
                  name: identityName(page.identities.find((item) => item.id === page.authority.principalId)),
                })}
              </p>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 [&>details[open]]:basis-full">
            <details className="min-w-0 text-sm">
              <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium text-primary">
                <KeyRound className="me-2 inline size-4" aria-hidden="true" />
                {m.rw_access_authority()}
              </NativeDisclosureSummary>
              <div className="min-w-0 space-y-3 pb-3">
                <p className="max-w-prose text-muted-foreground">{m.access_authority_help()}</p>
                <p>
                  {m.rw_access_client()} <code className="break-all text-xs">{page.authority.clientId}</code>
                </p>
                {page.mutationState === 'ready' && page.actions.length ? (
                  <PermissionExpansion actions={page.actions} />
                ) : (
                  <p>{m.rw_access_view_only()}</p>
                )}
              </div>
            </details>
            <IdentityDetails
              entries={[
                [m.access_identity_resource_id(), page.resource.id],
                [m.access_identity_type(), page.resource.type],
                [m.access_identity_route(), page.resource.route],
                [m.access_identity_acting_id(), page.authority.accountId],
                ...(page.authority.principalId
                  ? [[m.access_identity_principal_id(), page.authority.principalId] as const]
                  : []),
              ]}
            />
          </div>
          {page.mutationState === 'realm_guard_unavailable' && (
            <p role="status" className="text-sm">
              {m.access_realm_guard()}
            </p>
          )}
        </section>
      )}
    </header>
  );
}
