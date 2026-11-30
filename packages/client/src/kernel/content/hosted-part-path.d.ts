import type { OrderedHostedPlacement } from './hosted-chapters-model.ts';
export type HostedPart = Readonly<{
    occurrenceId: string;
    parentId: string | null;
    title: string;
}>;
type HostedPartPath = Readonly<{
    state: 'available';
    parts: readonly HostedPart[];
}> | Readonly<{
    state: 'not-found';
}> | Readonly<{
    state: 'unavailable';
}>;
/** Follow the product parent edges using exact point membership in one chosen revision. */
export declare function collectHostedPartPath(firstPartId: string, readPlacement: (occurrenceId: string) => Promise<OrderedHostedPlacement | null>): Promise<HostedPartPath>;
export {};
