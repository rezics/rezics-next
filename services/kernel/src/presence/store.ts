export type PresenceLease = { channel: string; ttlMs: number };
export type PresenceRequest = { channel: string; mode: 'count' | 'sample' | 'exists' };
export type PresenceResult = { count: number; accountIds: readonly string[] };
export type PresenceWrite = {
  accountId: string;
  clientId: string;
  sequence: number;
  version: number;
  leases: readonly PresenceLease[];
};

export type InvitationStore = (
  conversationId: string,
  change?: { expected: string; kind: 'offer' | 'end'; next: string },
) => Promise<[string, number]>;
export type PresenceStore = {
  invitation?: InvitationStore;
  shutdown?: AbortSignal;
  spend(accountId: string, maximum: number, seconds: number): Promise<number>;
  replace(input: PresenceWrite): Promise<void>;
  revoke(accountId: string, version: number): Promise<void>;
  snapshot(requests: readonly PresenceRequest[]): Promise<readonly PresenceResult[]>;
  subscribe(onChange: (channel: string) => void): () => void;
  publish(channels: readonly string[]): Promise<void>;
  close(): void;
};
