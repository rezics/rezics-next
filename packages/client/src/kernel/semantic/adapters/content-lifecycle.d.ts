import type { ContentLifecyclePort, ContentQueryClient } from '../contract/domain-ports.ts';
/** Close cover references on the published Book card's co-located snapshot. */
export declare function checkBookCardCoversInSnapshot(client: ContentQueryClient, ids: readonly string[]): Promise<Map<string, Readonly<{
    id: string;
    digest: string;
    containerId: string;
    source: import("../contract/domain-ports.ts").ContentCoverSource;
    width?: number;
    height?: number;
    placeholder?: Readonly<{
        thumbhash: string;
        color: string;
    }>;
    variants?: readonly Readonly<{
        format: 'avif' | 'webp';
        width: number;
    }>[];
    focalPoint?: Readonly<{
        x: number;
        y: number;
    }> | null;
    credit?: import("../contract/domain-ports.ts").ContentCoverCredit;
}> | null>>;
/** Native cover availability and imported-tuple home selection. Composition binds this port. */
export declare function nativeContentLifecycle(): ContentLifecyclePort;
