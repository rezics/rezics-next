import type { ReviewVoteCitation } from './model.ts';

export const MAX_REVIEW_CITATIONS = 5;
export type StoredReviewCitations = ReviewVoteCitation | ReviewVoteCitation[] | null;

export function revisionCitations(post: {
  voteCitation?: ReviewVoteCitation | null;
  voteCitations?: readonly ReviewVoteCitation[];
}): readonly ReviewVoteCitation[] {
  return post.voteCitations ?? (post.voteCitation ? [post.voteCitation] : []);
}

export function citationFields(citations: readonly ReviewVoteCitation[]) {
  return { voteCitation: citations[0] ?? null, ...(citations.length > 1 ? { voteCitations: [...citations] } : {}) };
}
