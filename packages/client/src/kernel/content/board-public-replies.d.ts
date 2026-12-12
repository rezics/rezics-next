import type { ReadDecisions } from '../request/access.ts';
import type { AnchoredPosition, BoardRecord, ReadContext } from './model.ts';
import { type ContentReadDependencies, type ThreadView } from './reads.ts';
export type PublicReplyObservation = Readonly<{
    threadId: string;
    status: 'none' | 'present' | 'unavailable';
}>;
/** One selection over the returned window. Candidate keys and the lookahead have no reply observation. */
export declare function selectBoardPublicReplies(dependencies: ContentReadDependencies, board: BoardRecord, threads: readonly ThreadView[], context: ReadContext, anchors: AnchoredPosition[]): Promise<{
    confirm(): Promise<{
        observations: PublicReplyObservation[];
        decisions: ReadDecisions;
    }>;
}>;
