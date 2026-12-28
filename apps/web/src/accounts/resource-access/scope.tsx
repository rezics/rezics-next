import { useRouter } from '@tanstack/react-router';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import type { AccessSnapshot } from './model';
import { PermissionExpansion } from './grant-review';
import { identityName, IdentityDetails, ResourceIdentity } from './identity';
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
  const actor = page
    ? m.access_acting_as({
        name: identityName(page.identities.find((item) => item.id === page.authority.accountId)),
      })
    : null;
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
              <ResourceIdentity page={page} heading />
            </div>
            <p className="text-sm">{actor}</p>
            {page.authority.principalId && (
              <p className="text-sm text-muted-foreground">
                {m.access_delegated_by({
                  name: identityName(page.identities.find((item) => item.id === page.authority.principalId)),
                })}
              </p>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3">
            <Menu
              title={m.rw_access_authority()}
              sheetDescription={actor}
              trigger={
                <Button type="button" variant="link" className="ui-control px-0 text-start">
                  <KeyRound aria-hidden />
                  {m.rw_access_authority()}
                </Button>
              }
              content={
                <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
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
              }
            />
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
