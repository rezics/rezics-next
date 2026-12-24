import type { SubjectThreadSort } from '@rezics/composition';
import type { AccessClient } from '../request/access.ts';
import type { AnchoredPosition } from './model.ts';
export declare const PAGE_LIMIT = 20;
export declare const SCAN_FACTOR = 4;
export type EmptyDiscussionRange = Readonly<{
    subjectId: string;
    anchor: AnchoredPosition;
    rawLimit: number;
}>;
export type SubjectThreadKey = {
    sortAt: string;
    threadId: string;
};
/** Share the native keyset reader. Empty confirmation uses exactly the original first range and limit. */
export declare function readCandidateRange(client: AccessClient, route: number, subjectId: string, input: Readonly<{
    place: string;
    kind: 'discussion' | 'review';
    sort?: SubjectThreadSort;
}>, after: SubjectThreadKey | null, limit: number): Promise<SubjectThreadKey[]>;
