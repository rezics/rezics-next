import type { AnchoredPosition } from './model.ts';
import { type ContentReadDependencies } from './reads.ts';
export type BoardQuestionStatus = 'no-public-replies' | 'unaccepted' | 'answered';
/** Read one configured Board candidate using current anonymous disclosure. */
export declare function readBoardQuestionStatus(dependencies: ContentReadDependencies, boardId: string, threadId: string, deadline: number): Promise<{
    status: BoardQuestionStatus | undefined;
    anchor?: AnchoredPosition;
}>;
