import type { Pool } from 'pg';
import type { GeoSubjectDisplay } from '@rezics/geo-contract';
import { type GeoProjection, type SelectedLocation } from '../geo/reader.ts';
import type { Access, Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
export type KernelGeoDependencies = {
    projection: GeoProjection;
    /** Reads the native current public selection and its source fence for the exact version. */
    readSelection(actor: Actor, locations: readonly SelectedLocation[], deadline: number): Promise<ReadonlySet<string>>;
};
type GeoAccess = {
    pool: Pool;
    access: () => Access;
    clock: () => Date;
};
export declare function admitGeoRead(deps: GeoAccess, actor: Actor, deadline: number): Promise<void>;
export declare function composeGeoReader(deps: GeoAccess & KernelGeoDependencies & {
    routeKey: Uint8Array;
    cursorKeys: KeyRing;
}): import("../geo/reader.ts").GeoReader;
export declare function readCurrentGeoDisclosure(deps: GeoAccess & Pick<KernelGeoDependencies, 'readSelection'> & {
    routeKey: Uint8Array;
}, actor: Actor, locations: readonly SelectedLocation[], deadline: number): Promise<{
    admitted: Map<string, GeoSubjectDisplay>;
    verify: () => Promise<void>;
}>;
export {};
