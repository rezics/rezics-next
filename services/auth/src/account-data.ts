import { developerPublication, securityResponseByteBudgets, securityResponseLimits } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { developerInventory } from './developer-apps.ts';
import { securityActivity } from './security-activity.ts';
import { SecurityInventoryDenied, type SecurityCursorBinding } from './security-cursor.ts';
import type { securityInventory } from './security-inventory.ts';

const maxBytes = 4 * 1024 * 1024;

// Preserve the installed inventory's scope ceiling. A large catalogue reduces
// rows per file, never the number of grants represented for an application.
function connectionsPerFile(scopeLimit: number) {
  for (let limit: number = securityResponseLimits.selectedPage; limit > 0; limit--) {
    if (securityResponseByteBudgets(scopeLimit, limit).consents + 8192 <= maxBytes) return limit;
  }
  throw new SecurityInventoryDenied(503);
}

export async function accountData(
  database: Pool,
  inventory: ReturnType<typeof securityInventory>,
  scopeLimit: number,
  binding: SecurityCursorBinding,
  body: Record<string, unknown>,
  now: () => number,
) {
  const { category, cursor } = body;
  if (binding.accountId !== body.account_id) throw new SecurityInventoryDenied(409);
  if (cursor !== undefined && (typeof cursor !== 'string' || category !== 'connections'))
    throw new SecurityInventoryDenied();
  let items: unknown[];
  let next: string | null = null;
  if (category === 'activity') {
    items = (await securityActivity(database, binding.accountId)).events;
  } else if (category === 'connections') {
    const page = await inventory.consents(binding, {
      limit: connectionsPerFile(scopeLimit),
      ...(cursor === undefined ? {} : { cursor }),
    });
    items = page.consents;
    next = page.next;
  } else if (category === 'apps') {
    const apps = await developerInventory(database, binding.accountId);
    items = apps.map(({ app_id, client_id, name, platform, redirect_uri, publication, status, feedback, claims }) => {
      const links = publication === null ? null : developerPublication(publication, redirect_uri);
      if (publication !== null && !links) throw new SecurityInventoryDenied(503);
      return { app_id, client_id, name, platform, redirect_uri, publication: links, status, feedback, claims };
    });
  } else {
    throw new SecurityInventoryDenied();
  }
  // The signed continuation is transport state only. It never enters the file.
  return {
    file: {
      format: 'rezics-auth',
      version: 1,
      account_id: binding.accountId,
      exported_at: new Date(now() * 1000).toISOString(),
      category,
      has_more: next !== null,
      items,
    },
    next,
  };
}
