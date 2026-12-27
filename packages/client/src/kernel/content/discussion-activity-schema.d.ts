export type DiscussionActivity = { replyStatus: 'answered' | 'no-replies' | 'unaccepted' | 'unknown'; latestReply?: { postId: string; at: string; }; };
