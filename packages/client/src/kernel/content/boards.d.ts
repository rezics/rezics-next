import type { AccessCheck, Actor } from '../request/access.ts';
import { type BoardCursorSort } from './board-cursor.ts';
import type { Anchored, AnchoredPosition, BoardView, Page, ReadContext } from './model.ts';
import { type ContentReadDependencies, type ThreadView } from './reads.ts';
import { type BoardQuestionStatus } from './board-question-status.ts';
import type { ContentRuntime } from './runtime.ts';
export type ContentBoardDependencies = ContentReadDependencies & Pick<ContentRuntime, 'acceptedAnswerBoardId'> & {
    /** Trusted service configuration, independent of authentication's wall clock. */
    cursorNow: () => number;
};
export type BoardPageInput = {
    cursor?: string;
    limit?: number;
    sort?: BoardCursorSort;
    query?: string;
    questionStatus?: BoardQuestionStatus;
};
export type BoardOpeningPageInput = Omit<BoardPageInput, 'limit'>;
export type BoardQuestion = Readonly<{
    threadId: string;
    status: BoardQuestionStatus;
}>;
export type BoardThreadPage = Page<ThreadView> & {
    pinnedThreads: readonly ThreadView[];
    questions?: readonly BoardQuestion[];
    /** The native generation observed with this page's candidates and confirmed after disclosure. */
    pinRevision: string;
    anchors: readonly AnchoredPosition[];
    /** The oldest returned active-rank row's materialization time, or null when no active row was returned. */
    rankRefreshedAt: string | null;
};
export type RealmBoardPageInput = {
    cursor?: string;
    limit?: number;
};
export type RealmBoardPage = {
    items: readonly BoardView[];
    next: string | null;
    anchors: readonly AnchoredPosition[];
};
export declare function prepareRealmRead(dependencies: ContentBoardDependencies, actor: Actor, realmId: string, deadline: number): Promise<AccessCheck | null>;
/** A Realm is the read container for every Realm-owned board. Legacy boards
 * have no Realm and retain their existing board-only disclosure behavior. */
export declare function readRealmBoard(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext): Promise<Anchored<BoardView | null>>;
/** Keyset page of one Realm's boards. Candidate ids carry no authority; each
 * returned item goes through the current board and Realm disclosure checks. */
export declare function selectRealmBoardPage(dependencies: ContentBoardDependencies, realmId: string, context: ReadContext, input?: RealmBoardPageInput & {
    includeDefaultDiscussion?: boolean;
}): Promise<Readonly<{
    ids: readonly string[];
    defaultDiscussionId?: string;
    next: string | null;
    anchor: AnchoredPosition;
}>>;
export declare function listRealmBoards(dependencies: ContentBoardDependencies, realmId: string, context: ReadContext, input?: RealmBoardPageInput): Promise<RealmBoardPage>;
/** Candidate references carry no authority. Only the shared final reader can
 * supply view fields, the public floor, or the grant/scope/denial decision. */
export declare function listBoardThreads(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext, input?: BoardPageInput): Promise<BoardThreadPage>;
/** One native opening cohort: at most twenty ordinary candidates are disclosed,
 * while one raw lookahead only determines whether the same source can continue. */
export declare function listBoardOpeningThreads(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext, input?: BoardOpeningPageInput): Promise<BoardThreadPage>;
export declare const BOARD_RECENT_THREAD_LIMIT = 3;
/** A small original newest prefix, using the Board opening's native ordered
 * candidate source and exact disclosure. No pins, refills, rank or history reads.
 * Retain private source witnesses through the containing page's foreign work.
 */
export declare function observeBoardRecentThreads(dependencies: ContentBoardDependencies, boardId: string, context: ReadContext): Promise<{
    threads: ThreadView[];
    complete: boolean;
    current(): Promise<boolean>;
}>;
