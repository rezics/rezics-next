import type { Consent } from './consent';
import { m } from './paraglide/messages.js';
import { permissionDescription } from './permission-description';

/** Plain list content; the native token remains separate, visible secondary text. */
export function Permission({ scope, compact = false }: { scope: string; compact?: boolean }) {
  const { label, detail, alwaysShowDetail } = permissionDescription(scope);
  return (
    <>
      <span className={alwaysShowDetail ? 'font-semibold wrap-anywhere' : 'wrap-anywhere'}>{label}</span>
      {alwaysShowDetail ? <span className="text-sm wrap-anywhere">{detail}</span> : null}
      <code className="font-mono text-sm text-muted-foreground wrap-anywhere">{scope}</code>
      {compact || alwaysShowDetail ? null : (
        <span className="text-sm text-muted-foreground wrap-anywhere">{detail}</span>
      )}
    </>
  );
}

export function RequestedPermission({ scope, consent }: { scope: string; consent: Consent }) {
  return (
    <>
      <Permission scope={scope} />
      <span className="text-sm text-muted-foreground">
        {!consent.scopes.includes(scope)
          ? m.auth_consent_not_available()
          : consent.granted.includes(scope)
            ? m.auth_consent_already_granted()
            : m.auth_consent_new()}
      </span>
    </>
  );
}

export function PermissionLimits() {
  return <p className="text-sm text-muted-foreground wrap-anywhere">{m.auth_permission_description_limits()}</p>;
}
