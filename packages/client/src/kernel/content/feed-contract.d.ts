export type FeedConversationActivity = Readonly<{ state: 'current'; cohort: 'public'; count: Readonly<{ kind: 'exact'; value: number; }> | Readonly<{ kind: 'lower-bound'; value: number; }>; lastActivityAt: string | null; }> | Readonly<{ state: 'withheld'; }>;
export type FeedReactionCounts = { downvote?: number; insightful?: number; laugh?: number; like?: number; love?: number; sad?: number; upvote?: number; };
export type FeedAuthor = { handle: string | null; displayName: string | null; avatar: import('../access/contract/index.ts').AvatarSummary | null; };
