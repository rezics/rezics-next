import type { EditionSourceIdentity } from './edition-create';

export type CandidateQuery = { accountId: string; kind: 'discussion' | 'review' | 'reply'; cursor: string | null };
export type EditionCandidate = EditionSourceIdentity & { title: string | null; excerpt: string; date: string };
export type CandidatePage = { entries: EditionCandidate[]; next: string | null };
export type ReadCandidates = (query: CandidateQuery) => Promise<CandidatePage | null>;
