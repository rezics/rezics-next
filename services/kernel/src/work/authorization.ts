import type { Pool } from 'pg';
import { createAuthConsentReader, readAuthConsentConfig, type CurrentConsentReader } from '../access/auth-consent.ts';
import { createAccess } from '../access/factory.ts';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import type { KernelClock } from '../clock.ts';
import { readReceiptKeyRing } from '../command/receipt-key.ts';
import { systemCommunityAmbient } from '../community/ambient.ts';
import { createNativeKernelAccess } from '../composition/kernel-access.ts';
import { realmAwareContentAccess } from '../resource/content-access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkerAuthorization } from './registry.ts';

/** Each WorkContext owns its credentials, Realm and current-consent readers. */
export function createWorkerAuthorization(
  deps: Readonly<{
    pool: Pool;
    env: Readonly<Record<string, string | undefined>>;
    clock: KernelClock;
    receiptKeys?: KeyRing;
  }>,
): WorkerAuthorization {
  const config = readMembershipWorkConfig(deps.env);
  const consent = readAuthConsentConfig(deps.env);
  const readConsent: CurrentConsentReader =
    consent === null
      ? async () => {
          throw new AccessUnavailableError('overloaded');
        }
      : createAuthConsentReader(consent);
  const root = createNativeKernelAccess({
    pool: deps.pool,
    tokens: config.referenceKeys,
    receiptKeys: readReceiptKeyRing(deps.env, deps.receiptKeys),
    clock: deps.clock,
    deadlineNow: systemCommunityAmbient.deadlineNow,
    access: (declarations) => createAccess({ ...declarations, auth: config.auth }),
  });
  return Object.freeze({ access: realmAwareContentAccess(root), readConsent });
}
