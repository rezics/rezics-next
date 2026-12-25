import type { PathTarget } from '@rezics/operations/paths';
import type { RealmDependencies } from '../community/realm.ts';
import type { Actor } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import type { KeyRing } from '../tokens/seal.ts';
export { isCurrentZoneOwner } from '../zones/resource-store.ts';
export type DestinationConfig = RealmDependencies & Readonly<{
    tokens: KeyRing;
    readResources: ResourceReader;
}>;
/** The first component selects exactly one native allocator. A missing claim never probes another family. */
export declare function resolveHandle(config: DestinationConfig, actor: Actor, kind: 'u' | 'r', name: string, deadline: number): Promise<PathTarget | null>;
/** Bindings carry identity only. Each read obtains the current title and routing fields from the target owner. */
export declare function readPathTarget(config: DestinationConfig, actor: Actor, target: PathTarget, deadline: number): Promise<PathTarget | null>;
export declare function canNameZone(config: DestinationConfig, actor: Actor, zoneId: string, deadline: number): Promise<boolean>;
