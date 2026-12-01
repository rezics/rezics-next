import type { RelayProjectionObservation, RelayScheduleObservation } from '../events/relays.ts';
type Environment = Readonly<Record<string, string | undefined>>;
export declare function isImportCatalogueWalk(env?: Environment): boolean;
export declare function importCatalogueLinkTraceEnabled(env?: Environment): boolean;
export declare function writeImportCatalogueLinkTrace(entry: object): void;
/** Keep only complete records from the private stack log's bounded tail. */
export declare function importCatalogueLinkTraceLines(tail: string, truncated: boolean): string;
export declare function importCatalogueLinkRelayObservers(consumer: string, env?: Environment, write?: (entry: object) => void): {
    observeSchedule?: never;
    observeProjection?: never;
} | {
    observeSchedule(observation: RelayScheduleObservation): void;
    observeProjection(observation: RelayProjectionObservation): void;
};
export {};
