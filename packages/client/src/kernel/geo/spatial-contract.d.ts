import type { Actor } from '../request/access.ts';
import type { SpatialFrameDefinition, SpatialSelector } from './spatial-geometry.ts';
export declare const SPATIAL_BINDING_LIMIT = 64;
export declare const SPATIAL_PAGE_LIMIT = 20;
export type SpatialReference = Readonly<{
    id: string;
    versionId: string;
}>;
export type SpatialScopeInput = {
    kind: 'public' | 'private';
} | {
    kind: 'realm';
    realmId: string;
};
export type SpatialScope = {
    kind: 'public' | 'private';
    accountId: string;
} | {
    kind: 'realm';
    realmId: string;
};
export type SpatialFrame = SpatialReference & {
    scope: SpatialScope;
    definition: SpatialFrameDefinition;
};
export type SpatialAnchor = SpatialReference & {
    frame: SpatialReference;
    selector: SpatialSelector;
};
export type SpatialSource = Readonly<{
    kind: 'post' | 'discussion';
    threadId: string;
    postId: string;
    revisionId: string;
}>;
export type SpatialBinding = SpatialReference & {
    anchor: SpatialReference;
    source: SpatialSource;
};
export type SpatialBindingFilter = {
    frameId: string;
} | {
    source: Pick<SpatialSource, 'kind' | 'postId'>;
};
export type SpatialReadContext = {
    actor: Actor;
    deadline: number;
};
export type SpatialCommandContext = SpatialReadContext & {
    key: string;
};
export type SpatialSourceReader = (source: SpatialSource, context: SpatialReadContext, options: {
    write?: boolean | 'retained';
    requirePublic?: boolean;
    realmId?: string;
}) => Promise<{
    href: string;
    discussionHref: string;
    label: string | null;
} | null>;
export type SpatialAnnotation = {
    binding: SpatialReference;
    frame: SpatialReference & {
        scope: SpatialScope['kind'];
        definition: SpatialFrameDefinition;
    };
    anchor: SpatialReference & {
        selector: SpatialSelector;
        description: string;
    };
    source: SpatialSource & {
        href: string;
        discussionHref: string;
        label: string | null;
    };
};
