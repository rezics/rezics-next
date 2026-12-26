export type VndbLabelMapping = { source: string; target: { labelId: string; revision: number; } | { name: string; }; } & { label: LabelIdentity | null; creator?: VndbLabelOperand; admission: 'ready' | 'unsupported' | 'refused'; reason: 'state-label' | 'name-occupied' | 'label-unavailable' | null; };
export type LabelIdentity = { id: string; revision: number; };
export type VndbLabelStatus = 'already_present' | 'applied' | 'ready' | 'refused' | 'stale' | 'unsupported';
export type VndbLabelResult = { reason: string | null; retryable: boolean; label: LabelIdentity | null; assignment: LabelIdentity | null; };
export type VndbLabelOperand = { ordinal: number; reviewId: string; sourceDigest: string; matchDigest?: string; subjectId: string | null; source: string | null; mapping: number; assignment: (LabelIdentity & { effective: boolean; }) | null; };
