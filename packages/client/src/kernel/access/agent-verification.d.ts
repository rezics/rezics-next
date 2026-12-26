export type AgentVerificationRequest = { id: string; accountId: string; accountKind: 'actor' | 'organization'; requestedBy: string | null; catalogueSubjectId: string; statement: string; links: AccountVerificationLink[]; state: AgentVerificationState; reason: string | null; problem: { type: string; detail: string; } | null; decisionReceiptId: string | null; decidedBy: string | null; createdAt: string; updatedAt: string; };
export type PendingVerificationPage = { verificationRequests: AgentVerificationRequest[]; next: string | null; };
export type AccountVerificationLink = { label: string; url: string; };
export type AgentVerificationState = 'approved' | 'approving' | 'failed' | 'pending' | 'rejected' | 'withdrawn';
