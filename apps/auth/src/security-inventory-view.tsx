import type { PermissionActor } from './permission-identity';
import { ChevronRight } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { authFocusClass } from './auth-task-view';
import { m } from './paraglide/messages.js';
import { loadInventory, type ConsentOperationBoundary } from './security-inventory';
import { ConnectedApplicationReview } from './connected-application-review-view';
import { OwnedApplicationReview } from './owned-application-review-view';

export type InventorySource = typeof loadInventory;

/** One bounded page per independent native inventory; ownership never follows consent. */
export function SecurityInventory({
  account,
  source = loadInventory,
  preflight = false,
  operation,
  onSessionEnded,
  lifetime,
}: {
  account?: PermissionActor;
  source?: InventorySource;
  preflight?: boolean;
  operation?: ConsentOperationBoundary;
  onSessionEnded?: () => void;
  lifetime?: AbortSignal;
}) {
  const permissions = (
    <ConnectedApplicationReview
      account={account}
      source={source}
      preflight={preflight}
      {...(operation ? { operation } : {})}
      {...(onSessionEnded ? { onSessionEnded } : {})}
      {...(lifetime ? { lifetime } : {})}
    />
  );
  const owned = <OwnedApplicationReview source={source} preflight={preflight} {...(lifetime ? { lifetime } : {})} />;
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {preflight ? (
        <>
          {owned}
          <details className="group/grants">
            <NativeDisclosureSummary className="auth-disclosure flex items-center gap-2 font-medium">
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 group-open/grants:rotate-90" />
              {m.auth_security_connections()}
            </NativeDisclosureSummary>
            <a
              href="/security#connections"
              className={authFocusClass + ' mb-3 inline-flex min-h-11 w-fit items-center underline underline-offset-4'}
            >
              {m.auth_account_delete_connections()}
            </a>
            {permissions}
          </details>
        </>
      ) : (
        <>
          {permissions}
          {owned}
        </>
      )}
    </div>
  );
}
