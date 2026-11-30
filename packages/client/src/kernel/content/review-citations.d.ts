import type { ReviewVoteCitation } from './model.ts';
export declare const MAX_REVIEW_CITATIONS = 5;
export type StoredReviewCitations = ReviewVoteCitation | ReviewVoteCitation[] | null;
export declare function revisionCitations(post: {
    voteCitation?: ReviewVoteCitation | null;
    voteCitations?: readonly ReviewVoteCitation[];
}): readonly ReviewVoteCitation[];
export declare function citationFields(citations: readonly ReviewVoteCitation[]): {
    voteCitation: Readonly<{
        questionId: string;
        units: number;
        revision: number;
    }> | null;
    voteCitations?: Readonly<{
        questionId: string;
        units: number;
        revision: number;
    }>[];
};
