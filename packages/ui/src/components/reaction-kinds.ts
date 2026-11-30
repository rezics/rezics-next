/** Each reader has one reaction slot per target. The tuple also defines picker order. */
export const reactionKinds = ['upvote', 'downvote', 'like', 'love', 'laugh', 'insightful', 'sad'] as const;
export type ReactionKind = (typeof reactionKinds)[number];
