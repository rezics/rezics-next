import type { Pool } from 'pg';
import type { Access } from '../request/access.ts';
import { type KeyRing } from '../tokens/seal.ts';
import { type SpatialAnnotation, type SpatialBindingFilter, type SpatialCommandContext, type SpatialReadContext, type SpatialReference, type SpatialScopeInput, type SpatialSource, type SpatialSourceReader } from './spatial-contract.ts';
type Dependencies = {
    pool: Pool;
    access: Access;
    clock?: () => Date;
    cursorKeys: KeyRing;
    readSource: SpatialSourceReader;
};
type FrameInput = {
    scope?: SpatialScopeInput;
    definition: unknown;
    revise?: SpatialReference;
};
type AnchorInput = {
    frame: SpatialReference;
    selector: unknown;
    revise?: SpatialReference;
};
type BindingInput = {
    anchor: SpatialReference;
    source: SpatialSource;
    revise?: SpatialReference;
};
type RemoveInput = SpatialReference & {
    kind: 'frame' | 'anchor' | 'binding';
};
type ListInput = {
    filter: SpatialBindingFilter;
    limit?: number;
    cursor?: string;
};
export declare function createSpatialAnnotations(dependencies: Dependencies): {
    list: (input: ListInput, context: SpatialReadContext) => Promise<{
        items: SpatialAnnotation[];
        next: string | null;
    }>;
    read: (id: string, versionId: string | undefined, context: SpatialReadContext) => Promise<{
        binding: Readonly<{
            id: string;
            versionId: string;
        }>;
        frame: {
            id: string;
            versionId: string;
            scope: "private" | "public" | "realm";
            definition: import("./spatial-geometry.ts").SpatialFrameDefinition;
        };
        anchor: {
            id: string;
            versionId: string;
            selector: Readonly<{
                geometry: import("./spatial-geometry.ts").SpatialGeometry;
                uncertainty: number | null;
                validity?: import("./spatial-geometry.ts").SpatialValidity;
            }>;
            description: string;
        };
        source: {
            kind: 'post' | 'discussion';
            threadId: string;
            postId: string;
            revisionId: string;
            href: string;
            discussionHref: string;
            label: string | null;
        };
    }>;
    putFrame: (input: FrameInput, context: SpatialCommandContext) => Promise<Readonly<{
        id: string;
        versionId: string;
    }>>;
    putAnchor: (input: AnchorInput, context: SpatialCommandContext) => Promise<Readonly<{
        id: string;
        versionId: string;
    }>>;
    putBinding: (input: BindingInput, context: SpatialCommandContext) => Promise<Readonly<{
        id: string;
        versionId: string;
    }>>;
    remove: (input: RemoveInput, context: SpatialCommandContext) => Promise<Readonly<{
        id: string;
        versionId: string;
    }>>;
};
export type SpatialAnnotations = ReturnType<typeof createSpatialAnnotations>;
export {};
