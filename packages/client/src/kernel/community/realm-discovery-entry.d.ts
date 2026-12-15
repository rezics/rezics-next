import type { ViewerActionBindings, ViewerActionResources } from '../access/viewer-actions.ts';
import type { Actor } from '../request/access.ts';
import type { RealmDiscoveryDependencies } from './realm-discovery.ts';
import type { RealmEntryCard } from './realm-discovery-entry-contract.ts';
export type RealmEntryActionRuntime = Readonly<{
    resources: ViewerActionResources;
    bindings: ViewerActionBindings;
}>;
/** Fixed full-key owner batches; all Community snapshots end before Access/media preparation. */
export declare function readRealmDiscoveryEntryBatch(deps: RealmDiscoveryDependencies, actor: Actor, ids: readonly string[], deadline: number, runtime?: RealmEntryActionRuntime): Promise<ReadonlyMap<string, RealmEntryCard>>;
