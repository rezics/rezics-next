import type { PresenceActivity, PresencePreferences, PresenceTopic, PresenceUser } from '@rezics/operations/presence';
import type { AccountActor } from '../request/access.ts';

export type PresenceReader = { actor: AccountActor; deadline: number; signal: AbortSignal };
export type PreferenceState = { version: number; value: PresencePreferences };
export type TopicAccess = {
  /** Reply cursor is omitted if the current reader cannot establish the latest visible reply. */
  latestPostId?: string | null;
  latestPostAt?: string;
  realmId?: string;
  members?: readonly { accountId: string; membershipId: string }[];
};
export type CandidateSet = {
  topic: PresenceTopic;
  accountIds: readonly string[];
  members?: readonly { accountId: string; membershipId: string }[];
};

export type PresenceAuthority = {
  preferences(reader: PresenceReader): Promise<PreferenceState>;
  save(reader: PresenceReader, expectedVersion: number, value: PresencePreferences): Promise<PreferenceState>;
  /** Aligned with the request. A denied scope never becomes a channel. */
  publish(reader: PresenceReader, activities: readonly PresenceActivity[]): Promise<readonly (TopicAccess | null)[]>;
  read(reader: PresenceReader, topics: readonly PresenceTopic[]): Promise<readonly (TopicAccess | null)[]>;
  /** Revalidate current identities, both parties' privacy, mutual follows for account status, and audience. */
  disclose(reader: PresenceReader, sets: readonly CandidateSet[]): Promise<readonly (readonly PresenceUser[])[]>;
};
