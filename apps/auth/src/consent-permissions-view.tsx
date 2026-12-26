import { useId } from 'react';
import { ClientIdentifier, PermissionAccount } from './permission-identity';
import { permissionDescription } from './permission-description';
import type { Consent } from './consent';
import { m } from './paraglide/messages.js';
import { ConnectedPermissions } from './connected-permissions';
import { PermissionLimits } from './permission-view';

export function ConsentPermissions({
  heading,
  scopes,
  id,
  granted = false,
}: {
  heading: string;
  scopes: string[];
  id?: string;
  granted?: boolean;
}) {
  if (!scopes.length) return null;
  return (
    <section className="grid gap-2 border-t pt-3">
      <h3 id={id} tabIndex={id ? -1 : undefined} className="font-semibold">
        {heading}
      </h3>
      <ConnectedPermissions granted={granted} scopes={scopes} label={heading} />
    </section>
  );
}

export function ConsentReviewGroups({ consent }: { consent: Consent }) {
  const newAccess = useId();
  const requested = new Set(consent.requested);
  const granted = new Set(consent.granted);
  const registered = new Set(consent.scopes);
  const added = consent.requested.filter((id) => registered.has(id) && !granted.has(id));
  return (
    <>
      {consent.pending_reduction ? (
        <p role="status" className="font-semibold">
          {m.auth_inventory_consent_pending()}
        </p>
      ) : null}
      {!requested.size ? <p>{m.auth_consent_empty()}</p> : null}
      <ConsentPermissions id={newAccess} heading={m.auth_consent_new()} scopes={added} />
      <ConsentPermissions
        granted
        heading={m.auth_consent_already_granted()}
        scopes={consent.requested.filter((id) => granted.has(id))}
      />
      <ConsentPermissions
        granted
        heading={m.auth_consent_retained()}
        scopes={consent.granted.filter((id) => !requested.has(id))}
      />
      <ConsentPermissions
        heading={m.auth_consent_not_available()}
        scopes={consent.requested.filter((id) => !registered.has(id))}
      />
      {requested.size ? <PermissionLimits /> : null}
      {consent.decisions.allow && (requested.size > 1 || granted.size > 0) ? (
        <div className="grid gap-1 rounded-lg bg-muted p-3 text-sm wrap-anywhere">
          <PermissionAccount
            account={{ email: consent.acting_account.email, accountId: consent.acting_account.account_id }}
          />
          <div className="flex flex-wrap items-center gap-x-2">
            <bdi className="font-semibold">{consent.display_name?.trim() || m.auth_inventory_unnamed()}</bdi>
            <ClientIdentifier id={consent.client_id} />
          </div>
          {added.length > 0 ? (
            <a
              className="w-fit py-2 font-semibold underline underline-offset-4"
              href={`#${newAccess}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(newAccess)?.focus();
              }}
            >
              {m.auth_consent_new()} ({added.length})
            </a>
          ) : (
            <p>{m.auth_consent_new()} (0)</p>
          )}
          {added.length <= 5
            ? [...new Set(added.map((scope) => permissionDescription(scope).label))].map((label) => (
                <p key={label}>{label}</p>
              ))
            : null}
        </div>
      ) : null}
    </>
  );
}
