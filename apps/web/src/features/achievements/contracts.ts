export type AchievementSource = 'approved-post' | 'adopted-catalogue-correction';
export type AchievementActiveWindow = Readonly<{ startsOn: string; endsOn: string }>;

export const achievementSourceLabel: Record<AchievementSource, string> = {
  'approved-post': 'Approved post',
  'adopted-catalogue-correction': 'Adopted catalogue correction',
};

export type AchievementRequirement = Readonly<{
  source: AchievementSource;
  count: number;
  required: number;
}>;

export type AchievementBadge = Readonly<{
  key: string;
  title: string;
  description: string;
  earnedAt: string;
}>;

export type AchievementUnlockNotice = AchievementBadge & Readonly<{ id: string }>;

export type AchievementVisibility = Readonly<{ key: string; profile: boolean; inbox: boolean }>;

type AchievementEvidence = Readonly<{
  source: AchievementSource;
  reference: string;
  occurredAt: string;
}>;

export type AchievementCorrection = Readonly<{
  status: 'revoked' | 'restored';
  reason: string;
  occurredAt: string;
}>;

export type AchievementMemberRow = AchievementVisibility &
  Readonly<{
    version: number;
    title: string;
    description: string;
    requirements: readonly AchievementRequirement[];
    hidden: boolean;
    activeWindow?: AchievementActiveWindow;
    canShowProfile: boolean;
    canShowInbox: boolean;
  }> &
  (
    | Readonly<{ state: 'in-progress' }>
    | Readonly<{
        state: 'earned' | 'revoked';
        earnedAt: string;
        evidence: readonly AchievementEvidence[];
        corrections: readonly AchievementCorrection[];
      }>
  );

export type AchievementDefinitionPin = Readonly<{ key: string; version: number }>;

export type AchievementOperatorDefinition = AchievementDefinitionPin &
  Readonly<{
    title: string;
    description: string;
    state: 'draft' | 'published' | 'retired';
    hidden: boolean;
    activeWindow?: AchievementActiveWindow;
  }>;

export const achievementDefinitionStateLabel: Record<AchievementOperatorDefinition['state'], string> = {
  draft: 'Draft',
  published: 'Published',
  retired: 'Retired',
};

type AchievementComparisonDefinition = AchievementOperatorDefinition &
  Readonly<{
    profileEligible: boolean;
    inboxEligible: boolean;
    approvedPosts: number;
    adoptedCorrections: number;
  }>;

export type AchievementVersionComparison = Readonly<{
  from: AchievementComparisonDefinition;
  to: AchievementComparisonDefinition;
}>;

export type AchievementVersionComparisonInput = Readonly<{
  key: string;
  fromVersion: string;
  toVersion: string;
}>;

const comparisonKey = /^[a-z][a-z0-9-]{0,47}(?![\s\S])/;
const comparisonVersion = /^[1-9][0-9]{0,9}(?![\s\S])/;

export function isAchievementVersionComparisonInput(value: unknown): value is AchievementVersionComparisonInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).sort().join(',') !== 'fromVersion,key,toVersion') return false;
  const { key, fromVersion, toVersion } = value as Record<string, unknown>;
  return (
    typeof key === 'string' &&
    comparisonKey.test(key) &&
    typeof fromVersion === 'string' &&
    comparisonVersion.test(fromVersion) &&
    Number(fromVersion) <= 2_147_483_647 &&
    typeof toVersion === 'string' &&
    comparisonVersion.test(toVersion) &&
    Number(toVersion) <= 2_147_483_647 &&
    fromVersion !== toVersion
  );
}

export function matchesAchievementVersionComparison(
  input: AchievementVersionComparisonInput,
  result: AchievementVersionComparison | undefined,
): boolean {
  return (
    result?.from?.key === input.key &&
    result.from.version === Number(input.fromVersion) &&
    result.to?.key === input.key &&
    result.to.version === Number(input.toVersion)
  );
}

export type AchievementPreviewInput = AchievementDefinitionPin & Readonly<{ accountId: string }>;

export type AchievementCorrectionInput = Readonly<{
  idempotencyKey: string;
  key: string;
  accountId: string;
  status: AchievementCorrection['status'];
  reason: string;
}>;

export type AchievementDraftInput = AchievementDefinitionPin &
  Readonly<{
    title: string;
    description: string;
    hidden: boolean;
    allowProfile: boolean;
    allowInbox: boolean;
    activeWindow?: AchievementActiveWindow;
    requirements: readonly Pick<AchievementRequirement, 'source' | 'required'>[];
  }>;
