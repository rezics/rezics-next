import type { AdmissionYield, JobContext } from '../http/request.ts';
import type { DiscoveryMetadataKind } from './discovery-api.ts';
export type BookOwnerAdmission = Readonly<{
    job: JobContext;
    wait: AdmissionYield;
    admit: AdmissionYield;
    hasQueuedNativeWork?: () => boolean;
}>;
/** Group only waiters present before a fresh owner read. An idle request reads immediately. */
export declare function createBookOwnerReadiness<T>(read: (kinds: readonly DiscoveryMetadataKind[]) => Promise<T>): {
    observe: (scope: string, kinds: readonly DiscoveryMetadataKind[], admission: BookOwnerAdmission) => Promise<T>;
    drain(): Promise<void>;
};
