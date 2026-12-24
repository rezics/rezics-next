import { type ReviewTheme, type SubjectReviewQuery, type SubjectThreadSort } from '@rezics/composition';
import type { Actor } from '../request/access.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { type SubjectThreadContext } from './subject-threads-context.ts';
import { type SubjectThreadCardDependencies, type SubjectThreadCardEntry } from './subject-threads-cards.ts';
import type { ReactionCountFreshness } from './reads.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { type SubjectThreadEntry } from './subject-entry.ts';
export type SubjectThreadKind = 'discussion' | 'review';
export type SubjectThreadPageInput = {
    place: string;
    kind: SubjectThreadKind;
    sort?: SubjectThreadSort;
    reviewQuery?: SubjectReviewQuery | undefined;
    includeReviewTotal?: true;
    following?: true;
    cursor?: string;
    limit?: number;
};
export type SubjectThreadPage = {
    context: SubjectThreadContext;
    sort?: SubjectThreadSort;
    reviewQuery?: SubjectReviewQuery;
    following?: true;
    reviewTotal?: SubjectReviewTotal;
    reviewTags?: ReviewTheme[];
    selectedReviewTagName?: string;
    entry: SubjectThreadEntry;
    entries: readonly SubjectThreadCardEntry[];
    reactionsAsOf: ReactionCountFreshness | null;
    nextCursor: string | null;
    anchor: AnchoredPosition;
    anchors: readonly AnchoredPosition[];
};
export type SubjectReviewTotal = Readonly<{
    state: 'exact';
    value: number;
} | {
    state: 'incomplete';
}>;
export type SubjectThreadDependencies = SubjectThreadCardDependencies & Pick<ContentCommandDependencies, 'realmParticipation'> & {
    readFollowedAccounts?: (pool: SubjectThreadCardDependencies['pool'], actor: Actor, accounts: readonly {
        id: string;
        subject: string;
        original?: string;
        kind: 'actor' | 'organization';
    }[], deadline: number) => Promise<ReadonlySet<string>>;
    /** Trusted service configuration, independent of authentication's wall clock. */
    cursorNow: () => number;
};
/** Pages a bounded subject/place/kind index range and discloses every candidate before returning it. */
export declare function listSubjectThreads(dependencies: SubjectThreadDependencies, subjectId: string, context: ReadContext, input: SubjectThreadPageInput): Promise<SubjectThreadPage>;
