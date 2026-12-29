import { isDefinitionKey, isDefinitionVersion } from './definition-identity';

export type AchievementNoticeProofTarget = Readonly<{ key: string; version: string; proofId: string }>;

const noticeProofId = /^[0-9a-f]{64}(?![\s\S])/;

function proofTarget(key: unknown, version: unknown, proofId: unknown): AchievementNoticeProofTarget | null {
  if (
    !isDefinitionKey(key) ||
    !isDefinitionVersion(version) ||
    typeof proofId !== 'string' ||
    !noticeProofId.test(proofId)
  )
    return null;
  return { key, version, proofId };
}

/** Router search can include inherited fields. Only the three proof selectors belong to this read. */
export function achievementNoticeProofTarget(value: unknown): AchievementNoticeProofTarget | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { key, version, proofId } = value as Record<string, unknown>;
  return proofTarget(key, version, proofId);
}

export function achievementNoticeProofSearch(search: Record<string, unknown>): Partial<AchievementNoticeProofTarget> {
  const { key, version, proofId } = search;
  if (key === undefined && version === undefined && proofId === undefined) return {};
  return proofTarget(key, typeof version === 'number' ? String(version) : version, proofId) ?? { proofId: '' };
}
