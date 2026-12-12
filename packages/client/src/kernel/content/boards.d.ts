import type { AccessCheck, Actor } from '../request/access.ts';
import { type BoardCursorSort } from './board-cursor.ts';
import type { Anchored, AnchoredPosition, BoardView, Page, ReadContext } from './model.ts';
import { type ContentReadDependencies, type ThreadView } from './reads.ts';
import { type BoardQuestionStatus } from './board-question-status.ts';
import { type PublicReplyObservation } from './board-public-replies.ts';
import type { ContentRuntime } from './runtime.ts';
export declare class InvalidPublicationCursorError extends TypeError {
    constructor();
}
export type ContentBoardDependencies = ContentReadDependencies & Pick<ContentRuntime, 'acceptedAnswerPlaceId'> & {
    /** Trusted service configuration, independent of authentication's wall clock. */
    cursorNow: () => number;
};
export type BoardPageInput = {
    cursor?: string;
    limit?: number;
    sort?: BoardCursorSort;
    query?: string;
    questionsOnly?: 'yes';
    questionStatus?: BoardQuestionStatus;
};
export type BoardOpeningPageInput = Omit<BoardPageInput, 'limit'>;
type PublicationPageInput = BoardPageInput & {
    includePublicReplies?: '1';
};
export type BoardQuestion = Readonly<{
    threadId: string;
    status: BoardQuestionStatus;
}>;
export type BoardThreadPage = Page<ThreadView> & {
    pinnedThreads: readonly ThreadView[];
    questions?: readonly BoardQuestion[];
    publicReplies?: readonly PublicReplyObservation[];
    /** The native generation observed with this page's candidates and confirmed after disclosure. */
    pinRevision: string;
    anchors: readonly AnchoredPosition[];
    /** The oldest returned active-rank row's materialization time, or null when no active row was returned. */
    rankRefreshedAt: string | null;
};
export declare function prepareRealmRead(dependencies: ContentBoardDependencies, actor: Actor, realmId: string, deadline: number): Promise<AccessCheck | null>;
/** A Realm is the read container for every Realm-owned board. Legacy boards
 * have no Realm and retain their existing board-only disclosure behavior. */
export declare function readRealmBoard(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext): Promise<Anchored<BoardView | null>>;
/** Keyset page of one Realm's boards. Candidate ids carry no authority; each
 * returned item goes through the current board and Realm disclosure checks. */
export declare function listBoardThreads(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext, input?: PublicationPageInput): Promise<BoardThreadPage>;
/** One native opening cohort: at most twenty ordinary candidates are disclosed,
 * while one raw lookahead only determines whether the same source can continue. */
export declare function listBoardOpeningThreads(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext, input?: BoardOpeningPageInput): Promise<BoardThreadPage>;
export declare const BOARD_RECENT_THREAD_LIMIT = 3;
/** A bounded Home preview takes ordered pins first, then distinct newest candidates. */
export declare function observeBoardRecentThreads(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext): Promise<{
    threads: ThreadView[];
    complete: boolean;
    pinRevision: string;
    pinned: Set<string>;
    current(): Promise<boolean>;
}>;
export {};
