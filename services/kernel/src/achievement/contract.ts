import type { PoolClient } from 'pg';

export type AchievementAuthorization = (client: PoolClient) => Promise<void>;
export const ACHIEVEMENT_SOURCES = ['approved-post', 'adopted-catalogue-correction'] as const;
export type AchievementSource = (typeof ACHIEVEMENT_SOURCES)[number];
export const MAX_ACTIVE_ACHIEVEMENTS = 32;
export const MAX_ACHIEVEMENT_REQUIREMENT = 100;
export const ACHIEVEMENT_PAGE_SIZE = 25;

export type AchievementEvidence = {
  source: AchievementSource;
  sourceId: string;
  accountId: string;
  eventId: string;
  occurredAt: string;
  profileSafe: boolean;
  contentPublication?: Readonly<{ epoch: number; position: string }>;
};

export type AchievementUnlock = { key: string; version: number };
export type AchievementActiveWindow = Readonly<{ startsOn: string; endsOn: string }>;
export type AchievementEvidenceResult = {
  receipt: Pick<AchievementEvidence, 'accountId' | 'source' | 'sourceId' | 'eventId'> | null;
  unlocks: readonly AchievementUnlock[];
};

export type AchievementDefinition = AchievementUnlock & {
  title: string;
  description: string;
  hidden: boolean;
  profileEligible: boolean;
  inboxEligible: boolean;
  approvedPosts: number;
  adoptedCorrections: number;
  activeWindow?: AchievementActiveWindow;
};

export type AchievementDefinitionState = 'draft' | 'published' | 'retired';
export type AchievementRequirement = { source: AchievementSource; count: number; required: number };

export function requiredContributions(definition: AchievementDefinition, source: AchievementSource): number {
  return source === 'approved-post' ? definition.approvedPosts : definition.adoptedCorrections;
}

function isCalendarDate(value: string): boolean {
  if (!/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validAchievementActiveWindow({ startsOn, endsOn }: AchievementActiveWindow): boolean {
  return isCalendarDate(startsOn) && isCalendarDate(endsOn) && startsOn <= endsOn;
}

export class AchievementConflict extends Error {}
export class InvalidAchievementActiveWindow extends Error {}
export class AchievementNotFound extends Error {}
