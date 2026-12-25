import type { Resource } from '@rezics/operations/resource';

export const REACTION_TARGET_FAMILIES = ['thread', 'post', 'subject'] as const;
export type ReactionFamily = (typeof REACTION_TARGET_FAMILIES)[number];

/** Reactions keep their own family set. Native routing and authorization follow at the owner. */
export function reactionResource(family: string, id: string): Resource<ReactionFamily> | null {
  const admitted = REACTION_TARGET_FAMILIES.find((candidate) => candidate === family);
  return admitted ? { family: admitted, id } : null;
}

export type ReactionTarget = Readonly<{ targetKind: ReactionFamily; targetId: string }>;
