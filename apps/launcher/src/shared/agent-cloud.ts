export type AgentAction = 'link' | 'favorite' | 'library' | 'backup';
export type AgentState = 'review' | 'approved' | 'running' | 'blocked' | 'stale' | 'done' | 'withdrawn' | 'expired';

export type AgentReceipt = {
  planId: string;
  state: AgentState;
  actions: AgentAction[];
  completed: AgentAction[];
  stoppedAt?: AgentAction;
};

export type AgentEvent = AgentReceipt & { at: number };

export type AgentOffer = {
  offerId: string;
  expiresAt: number;
  matches: { id: string; title: string }[];
  available: AgentAction[];
};

// Only the desktop gets local identifiers, the previous association and session history.
export type AgentReview = {
  offer?: AgentOffer & {
    instanceId: string;
    previous: string | null;
    plan?: AgentReceipt & { subjectId: string; reviewId: string };
  };
  history: AgentEvent[];
};

export const cloudCommands = ['offerAgentGame', 'readAgentReview', 'approveAgentPlan', 'withdrawAgentGame'] as const;

export interface CloudApi {
  offerAgentGame(instanceId: string, query: string, allowLibrary: boolean): Promise<AgentReview>;
  readAgentReview(): Promise<AgentReview>;
  approveAgentPlan(reviewId: string): Promise<AgentReview>;
  withdrawAgentGame(offerId: string): Promise<AgentReview>;
}
