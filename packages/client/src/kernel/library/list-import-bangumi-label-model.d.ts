export type BangumiTag = { index: number; value: unknown; status: 'supported' | 'invalid' | 'unknown'; proposedName: string | null; };
export type BangumiTagPage = { ordinal: number; rowRevision: string | null; evidence: BangumiTagEvidence; tags: BangumiTag[]; next: number | null; labels: BangumiLabelState | null; };
export type BangumiLabelOutcome = { index: number; status: 'assigned' | 'unchanged' | 'duplicate' | 'invalid' | 'stale' | 'capacity' | 'conflict' | 'limit' | 'failed'; label: { id: string; revision: number; } | null; assignment: { id: string; revision: number; } | null; created: boolean; };
export type BangumiLabelState = { review: BangumiLabelReview; confirmed: boolean; outcomes: BangumiLabelOutcome[]; };
export type BangumiTagEvidence = 'empty' | 'invalid' | 'known' | 'missing' | 'unknown';
export type BangumiLabelReview = { token: string; rowRevision: string; subject: BangumiLabelSubject | null; evidence: BangumiTagEvidence; items: BangumiLabelItem[]; };
export type BangumiLabelSubject = { subjectId: string; identityEpoch: string; acceptingType: string; releaseDigest: string | null; };
export type BangumiLabelItem = { index: number; source: unknown; status: 'ready' | 'invalid' | 'duplicate'; duplicateOf: number | null; target: { labelId: string; revision: number; } | { name: string; }; };
