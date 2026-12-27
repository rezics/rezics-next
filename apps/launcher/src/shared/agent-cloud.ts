import type { LocalGameSettings, LocalGameSettingsPatch } from '@rezics/launcher-contract';
import type { LocationReview } from './desktop';

export type AgentAction = 'link' | 'favorite' | 'library' | 'backup' | 'repair';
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
  available: (AgentAction | 'overlay')[];
};

export type OfferRepair = (patch: LocalGameSettingsPatch, revision: string, reviewed: string) => Promise<void>;

export type RepairReview = {
  original: Pick<
    LocalGameSettings,
    'name' | 'installSource' | 'executable' | 'workingDirectory' | 'saveDirectory' | 'defaultSaveDirectory'
  >;
  patch: LocalGameSettingsPatch;
  locations: LocationReview;
};

export function isLocationRepair(patch: LocalGameSettingsPatch) {
  return (
    !!patch.executable &&
    Object.keys(patch).every((key) => key === 'executable' || key === 'workingDirectory' || key === 'saveDirectory')
  );
}

// Only the desktop gets local identifiers, locations, the previous association and session history.
export type AgentReview = {
  offer?: AgentOffer & {
    instanceId: string;
    previous: string | null;
    repair?: RepairReview;
    plan?: AgentReceipt & { subjectId?: string; reviewId: string };
  };
  history: AgentEvent[];
};

export const cloudCommands = [
  'offerAgentGame',
  'offerAgentRepair',
  'offerAgentOverlay',
  'readAgentReview',
  'approveAgentPlan',
  'withdrawAgentGame',
] as const;

export interface CloudApi {
  offerAgentGame(instanceId: string, query: string, allowLibrary: boolean): Promise<AgentReview>;
  offerAgentRepair(
    instanceId: string,
    patch: LocalGameSettingsPatch,
    revision: string,
    reviewed: string,
  ): Promise<AgentReview>;
  offerAgentOverlay(instanceId: string, sessionId: string): Promise<AgentReview>;
  readAgentReview(): Promise<AgentReview>;
  approveAgentPlan(reviewId: string): Promise<AgentReview>;
  withdrawAgentGame(offerId: string): Promise<AgentReview>;
}
