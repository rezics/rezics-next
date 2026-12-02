import { type CommunityActivityRead, type CommunityComments } from './community-projection/index.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { type ContentBoardDependencies, type BoardQuestion } from './boards.ts';
import type { BoardQuestionStatus } from './board-question-status.ts';
import type { DocumentImagePresentation } from './media-presentation.ts';
import { type ContentReadDependencies, type ReactionCountFreshness, type ThreadView, type ViewerReactionKind } from './reads.ts';
import type { AnchoredPosition, BoardView, ReadContext } from './model.ts';
import type { Actor } from '../request/access.ts';
export type BoardOpeningSort = 'new' | 'active' | 'hot';
export type BoardOpeningInput = Readonly<{
    cursor?: string;
    sort?: BoardOpeningSort;
    questionStatus?: BoardQuestionStatus;
}>;
export type BoardAdvice = 'allowed' | 'denied' | 'sign-in' | 'unavailable';
export type BoardOpeningAuthor = Readonly<{
    state: 'available';
    id: string;
    kind: 'actor' | 'organization';
    handle: string | null;
    displayName: string | null;
    automated: boolean;
}> | Readonly<{
    state: 'unavailable';
}>;
export type BoardOpeningMedia = Readonly<{
    state: 'none';
    images: readonly [];
} | {
    state: 'available';
    images: readonly DocumentImagePresentation[];
} | {
    state: 'unavailable';
    images: readonly [];
}>;
type BoardOpeningActivityReader = (threadIds: readonly string[], context: Readonly<{
    actor: Actor;
    deadline: number;
}>) => Promise<CommunityActivityRead<AnchoredPosition>>;
export type BoardOpeningCard = Readonly<{
    thread: ThreadView;
    target: Readonly<{
        kind: 'thread';
        id: string;
        boardId: string;
    }>;
    authors: Readonly<{
        thread: BoardOpeningAuthor;
        openingPost: BoardOpeningAuthor;
    }>;
    media: BoardOpeningMedia;
    interaction: Readonly<{
        target: Readonly<{
            kind: 'thread';
            id: string;
        }>;
        counts: Readonly<{
            state: 'as-of';
            values: Readonly<Partial<Record<string, number>>>;
            source: ReactionCountFreshness;
        }> | Readonly<{
            state: 'unavailable';
        }>;
        viewer: Readonly<{
            state: 'current';
            reaction: ViewerReactionKind | null;
        }> | Readonly<{
            state: 'not-applicable';
        }>;
    }>;
    comments: CommunityComments;
    actions: Readonly<{
        reply: BoardAdvice;
        react: BoardAdvice;
        share: 'available';
    }>;
}>;
export type BoardOpeningPage = Readonly<{
    board: BoardView;
    pinRevision: string;
    pinnedThreads: readonly BoardOpeningCard[];
    threads: readonly BoardOpeningCard[];
    questions?: readonly BoardQuestion[];
    next: string | null;
    rankRefreshedAt: string | null;
    reactionsAsOf: ReactionCountFreshness | null;
    viewer: Readonly<{
        participation: BoardAdvice;
    }>;
    actions: Readonly<{
        createThread: BoardAdvice;
    }>;
    anchors: readonly AnchoredPosition[];
}>;
export type BoardOpeningDependencies = ContentBoardDependencies & Pick<ContentCommandDependencies, 'realmParticipation' | 'routeKey'> & {
    /** Installed by the conversation-activity producer when its current witness reader is delivered. */
    readConversationActivityBatch?: BoardOpeningActivityReader;
};
export declare class BoardOpeningChangedError extends Error {
    constructor();
}
export declare function boardParticipationAdvice(dependencies: Pick<BoardOpeningDependencies, 'pool' | 'realmParticipation'>, actor: Actor, realmId: string | null, deadline: number): Promise<Readonly<{
    status: BoardAdvice;
    allowed: boolean;
}>>;
export declare function boardThreadActions(actor: Actor, participation: BoardAdvice, evidence: Readonly<{
    reply: boolean;
    react: boolean;
}> | undefined): BoardOpeningCard['actions'];
export declare function projectBoardOpeningReactionCounts(interactionReady: boolean, values: Readonly<Partial<Record<ViewerReactionKind, number>>> | undefined, source: ReactionCountFreshness | undefined): BoardOpeningCard['interaction']['counts'];
/** One aggregate batch and one account slot batch over the selected thread ids. */
export declare function readBoardInteractionProjection(dependencies: ContentReadDependencies, actor: Actor, ids: readonly string[], deadline: number): Promise<{
    interactions: Map<string, Readonly<{
        target: Readonly<{
            kind: 'thread';
            id: string;
        }>;
        counts: Readonly<{
            state: 'as-of';
            values: Readonly<Partial<Record<string, number>>>;
            source: ReactionCountFreshness;
        }> | Readonly<{
            state: 'unavailable';
        }>;
        viewer: Readonly<{
            state: 'current';
            reaction: ViewerReactionKind | null;
        }> | Readonly<{
            state: 'not-applicable';
        }>;
    }>>;
    reactionsAsOf: Readonly<{
        epoch: number;
        position: string;
    }> | null;
}>;
/** Native one-call opening envelope for the existing Web Board reader. */
export declare function createBoardPageReader(dependencies: BoardOpeningDependencies): (boardId: string, context: ReadContext, input?: BoardOpeningInput) => Promise<BoardOpeningPage>;
export {};
