import type { Consent } from './consent';
import { m } from './paraglide/messages.js';
import { ConnectedPermissions } from './connected-permissions';
import { PermissionLimits } from './permission-view';

export function ConsentPermissions({ heading, scopes }: { heading: string; scopes: string[] }) {
  if (!scopes.length) return null;
  return (
    <section className="grid gap-2 border-t pt-3">
      <h3 className="font-semibold">{heading}</h3>
      <ConnectedPermissions scopes={scopes} label={heading} />
    </section>
  );
}

export function ConsentReviewGroups({ consent }: { consent: Consent }) {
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
      <ConsentPermissions heading={m.auth_consent_new()} scopes={added} />
      <ConsentPermissions
        heading={m.auth_consent_already_granted()}
        scopes={consent.requested.filter((id) => granted.has(id))}
      />
      <ConsentPermissions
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
          <p className="font-semibold">
            <bdi>{consent.display_name?.trim() || consent.client_id}</bdi>
          </p>
          <p>
            {m.auth_consent_new()} ({added.length})
          </p>
          {added.length && added.length <= 5 ? <code dir="ltr">{added.join(' ')}</code> : null}
        </div>
      ) : null}
    </>
  );
}
