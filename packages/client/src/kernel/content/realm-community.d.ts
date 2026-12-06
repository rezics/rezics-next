import { type ContentBoardDependencies } from './boards.ts';
import type { BoardOpeningCard } from './board-page.ts';
import type { BoardRecord, ReadContext } from './model.ts';
export type RealmCommunityThread = Pick<BoardOpeningCard, 'thread' | 'target' | 'comments' | 'interaction' | 'actions'> & Readonly<{
    pinned: boolean;
}>;
export type RealmCommunityRecent = Readonly<{
    state: 'current';
    pinRevision: string;
    threads: readonly RealmCommunityThread[];
    complete: boolean;
}>;
export declare function RealmCommunityRecentSchema(): import("typebox").TObject<{
    state: import("typebox").TLiteral<"current">;
    pinRevision: import("typebox").TString;
    threads: import("typebox").TArray<import("typebox").TObject<{
        pinned: import("typebox").TBoolean;
        actions: import("typebox").TObject<{
            reply: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"sign-in">, import("typebox").TLiteral<"unavailable">]>;
            react: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"sign-in">, import("typebox").TLiteral<"unavailable">]>;
            share: import("typebox").TLiteral<"available">;
        }>;
        comments: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            cohort: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"viewer">]>;
            count: import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"exact">, import("typebox").TLiteral<"lower-bound">]>;
                value: import("typebox").TInteger;
            }>;
            lastActivityAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            source: import("typebox").TObject<{
                epoch: import("typebox").TInteger;
                position: import("typebox").TString;
            }>;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
        }>]>;
        interaction: import("typebox").TObject<{
            target: import("typebox").TObject<{
                kind: import("typebox").TLiteral<"thread">;
                id: import("typebox").TString;
            }>;
            counts: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"as-of">;
                values: import("typebox").TObject<{
                    upvote: import("typebox").TOptional<import("typebox").TInteger>;
                    downvote: import("typebox").TOptional<import("typebox").TInteger>;
                    like: import("typebox").TOptional<import("typebox").TInteger>;
                    love: import("typebox").TOptional<import("typebox").TInteger>;
                    laugh: import("typebox").TOptional<import("typebox").TInteger>;
                    insightful: import("typebox").TOptional<import("typebox").TInteger>;
                    sad: import("typebox").TOptional<import("typebox").TInteger>;
                }>;
                source: import("typebox").TObject<{
                    epoch: import("typebox").TInteger;
                    position: import("typebox").TString;
                }>;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unavailable">;
            }>]>;
            viewer: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"current">;
                reaction: import("typebox").TUnion<[import("typebox").TUnsafe<"downvote" | "insightful" | "laugh" | "like" | "love" | "sad" | "upvote">, import("typebox").TNull]>;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"not-applicable">;
            }>]>;
        }>;
        target: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"thread">;
            id: import("typebox").TString;
            boardId: import("typebox").TString;
        }>;
        thread: import("typebox").TUnsafe<Omit<Readonly<{
            id: import("./model.ts").ThreadId;
            route: import("./model.ts").Route;
            authorId: import("./model.ts").ContentId;
            kind: 'discussion' | 'review';
            title: string | null;
            licence: string;
            subjectIds: readonly import("./model.ts").ContentId[];
            boardId: import("./model.ts").BoardId;
            placeId: import("./model.ts").ContentId;
            audienceId: import("./model.ts").ContentId | null;
            visibility: import("./model.ts").Visibility;
            securityRevision: import("./model.ts").SecurityRevision;
            availability: import("./model.ts").Availability;
            createdAt: string;
            firstPost: import("./model.ts").PostEntry;
        }>, "firstPost"> & Readonly<{
            firstPost: import("./reads.ts").PostEntry;
        }> & {
            readonly viewerReaction?: ("downvote" | "insightful" | "laugh" | "like" | "love" | "sad" | "upvote") | null;
        } & {
            readonly reactions?: {
                readonly downvote?: number;
                readonly insightful?: number;
                readonly laugh?: number;
                readonly like?: number;
                readonly love?: number;
                readonly sad?: number;
                readonly upvote?: number;
            };
        } & Readonly<{
            reviewContext?: import("./model.ts").FeedReviewContext;
        }>>;
    }>>;
    complete: import("typebox").TBoolean;
}>;
/** Native compatibility entry; the installed application owns orchestration. */
export declare function observeRealmCommunity(deps: ContentBoardDependencies, boards: readonly BoardRecord[], context: ReadContext): Promise<{
    recent: Map<string, Readonly<{
        state: 'current';
        complete: boolean;
        pinRevision: string;
        threads: readonly Readonly<{
            thread: import("./reads.ts").ThreadView;
            target: Readonly<{
                kind: 'thread';
                id: string;
                boardId: string;
            }>;
            comments: {
                state: 'unavailable';
            } | import("./community-projection/index.ts").CommunityComments;
            pinned: boolean;
        }>[];
    }>>;
    current(): Promise<boolean>;
}>;
