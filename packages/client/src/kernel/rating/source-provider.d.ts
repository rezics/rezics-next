export { SOURCE_OBSERVATION_PAYLOAD_VERSION, sourceObservation, type SourceObservation, } from '@rezics/definitions/source-statistic-observation';
/** Admission is provider policy; a configured fence alias never selects a profile. */
export declare const SOURCE_PROVIDERS: {
    readonly vndb: {
        readonly record: (id: string) => boolean;
        readonly scale: (min: number, max: number) => boolean;
    };
    readonly bangumi: {
        readonly record: (id: string) => boolean;
        readonly scale: (min: number, max: number) => boolean;
    };
};
export type SourceProvider = keyof typeof SOURCE_PROVIDERS;
export declare const SOURCE_PROVIDER_IDS: readonly ("bangumi" | "vndb")[];
export declare function sourceProvider(value: string): {
    readonly record: (id: string) => boolean;
    readonly scale: (min: number, max: number) => boolean;
} | null;
