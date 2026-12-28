import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { loadAccess } from '../../accounts/resource-access/read';
import { routedId } from '../../accounts/reference';

/** A local manager's resource grant cannot admit the platform staff roster. */
export async function readPermissionsDuty(client: KernelClient, authorization: string, signal: AbortSignal) {
  const validUntil = Date.now() + 30_000;
  const result = await loadAccess(client, authorization, PAGE_GLOBAL_CONTEXT, undefined, undefined, signal);
  if (result.status === 'denied') return { state: 'denied' } as const;
  if (
    result.status !== 'ready' ||
    result.page.resource.type !== 'semantic.context' ||
    result.page.resource.route !== 0 ||
    !routedId(result.page.authority?.accountId) ||
    !Array.isArray(result.page.grants) ||
    result.page.grants.length > 20
  )
    return { state: 'unavailable' } as const;
  return { state: 'permitted', validUntil, destination: 'permissions' } as const;
}
