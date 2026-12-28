import type { PathTarget } from '@rezics/operations/paths';
import { pathResource } from './policy.ts';
import { GrantDeniedError, LifecycleDeniedError } from '../access/contract/index.ts';
import { normalizeLookupHandle } from '../access/lifecycle.ts';
import { readPublicAccountDestination } from '../access/public-identity.ts';
import { resolveRealmAddress } from '../community/index.ts';
import type { RealmDependencies } from '../community/realm.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { getLauncherPackage } from '../launcher/catalogue.ts';
import type { Actor } from '../request/access.ts';
import { readResourceZone } from '../resource/native.ts';
import type { ResourceReader } from '../resource/reader.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { requireZoneResourceRuntime } from '../zones/resource-application.ts';
export { isCurrentZoneOwner } from '../zones/resource-store.ts';

export type DestinationConfig = RealmDependencies & Readonly<{ tokens: KeyRing; readResources: ResourceReader }>;

function concealed(error: unknown): boolean {
  return (
    error instanceof GrantDeniedError ||
    (error instanceof ProblemError && (error.code === 'not_found' || error.code === 'forbidden'))
  );
}

async function accountDestination(
  config: DestinationConfig,
  selector: { handle: string } | { id: string },
  deadline: number,
): Promise<PathTarget | null> {
  const account = await withBoundedReadOnlyTransaction(config.pool, deadline, (client) =>
    readPublicAccountDestination(client, selector, config.clock()),
  );
  return account ? { family: 'account', id: account.id, handle: account.handle, title: account.displayName } : null;
}

/** The first component selects exactly one native allocator. A missing claim never probes another family. */
export async function resolveHandle(
  config: DestinationConfig,
  actor: Actor,
  kind: 'u' | 'r',
  name: string,
  deadline: number,
): Promise<PathTarget | null> {
  try {
    if (kind === 'u') return await accountDestination(config, { handle: normalizeLookupHandle(name) }, deadline);
    const realm = await resolveRealmAddress(config, actor, name, deadline);
    return realm ? { family: 'realm', id: realm.realmId, title: realm.title } : null;
  } catch (error) {
    if (error instanceof LifecycleDeniedError || concealed(error)) return null;
    throw error;
  }
}

/** Bindings carry identity only. Each read obtains the current title and routing fields from the target owner. */
export async function readPathTarget(
  config: DestinationConfig,
  actor: Actor,
  target: PathTarget,
  deadline: number,
): Promise<PathTarget | null> {
  const { family, id } = target;
  try {
    if (family === 'account') return await accountDestination(config, { id }, deadline);
    if (family === 'launcher-package') {
      const pkg = await getLauncherPackage(config, id, deadline);
      return { family, id: pkg.id, title: pkg.title };
    }
    const resource = pathResource(target);
    if (!resource) return null;
    if (family === 'zone') {
      const zone = await readResourceZone(config, actor, id, deadline);
      return zone?.id === id ? { family, id, title: zone.label || null } : null;
    }
    const [summary] = await config.readResources(actor, [resource], deadline);
    if (!summary) return null;
    return { family, id, title: summary.title, ...(summary.threadId ? { threadId: summary.threadId } : {}) };
  } catch (error) {
    if (concealed(error)) return null;
    throw error;
  }
}

export async function canNameZone(
  config: DestinationConfig,
  actor: Actor,
  zoneId: string,
  deadline: number,
): Promise<boolean> {
  return requireZoneResourceRuntime(config).reads.canName(actor, zoneId, deadline);
}
