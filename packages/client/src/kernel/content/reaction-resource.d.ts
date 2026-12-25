import type { Resource } from '@rezics/operations/resource';
export declare const REACTION_TARGET_FAMILIES: readonly ['thread', 'post', 'subject'];
export type ReactionFamily = (typeof REACTION_TARGET_FAMILIES)[number];
/** Reactions keep their own family set. Native routing and authorization follow at the owner. */
export declare function reactionResource(family: string, id: string): Resource<ReactionFamily> | null;
export type ReactionTarget = Readonly<{
    targetKind: ReactionFamily;
    targetId: string;
}>;
