export type ReleaseItemReference = Readonly<{ packageId: string; releaseId: string }>;

export type ReleaseItemRegistration = Readonly<{
  itemId: string;
  definitionId?: string;
  marketable?: boolean;
  holderId: string;
  release: ReleaseItemReference;
}>;

type ReleaseProvenance = Readonly<{ repository: string; commit: string; license: string }>;
type ReleaseEligibility = Readonly<{ decisionId: string; policyVersion: string }>;

export type ReleaseItemEvidence = ReleaseItemReference & ReleaseProvenance & ReleaseEligibility;

export interface ReleaseItemAuthority {
  findPublishedRelease(release: ReleaseItemReference): Promise<(ReleaseItemReference & ReleaseProvenance) | null>;
  findEligibility(
    input: ReleaseItemRegistration & {
      homeId: string;
      provenance: ReleaseProvenance;
    },
  ): Promise<ReleaseEligibility | null>;
}

const sourceKey = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

function validEvidenceText(value: string, limit: number): boolean {
  return typeof value === 'string' && value.length <= limit && value.trim().length > 0 && !value.includes('\0');
}

export function validReleaseItemReference(release: ReleaseItemReference): boolean {
  return (
    typeof release?.packageId === 'string' &&
    release.packageId.length <= 160 &&
    sourceKey.test(release.packageId) &&
    typeof release.releaseId === 'string' &&
    release.releaseId.length <= 128 &&
    sourceKey.test(release.releaseId)
  );
}

export async function resolveReleaseItemEvidence(
  authority: ReleaseItemAuthority,
  homeId: string,
  registration: ReleaseItemRegistration,
): Promise<ReleaseItemEvidence | null> {
  const { packageId, releaseId } = registration.release;
  const release = await authority.findPublishedRelease({ packageId, releaseId });
  if (!release || release.packageId !== packageId || release.releaseId !== releaseId) return null;
  const { repository, commit, license } = release;
  if (!validEvidenceText(repository, 2048) || !validEvidenceText(commit, 128) || !validEvidenceText(license, 128))
    return null;
  const provenance = { repository, commit, license };
  const eligibility = await authority.findEligibility({ ...registration, homeId, provenance });
  if (!eligibility) return null;
  const { decisionId, policyVersion } = eligibility;
  if (!validEvidenceText(decisionId, 128) || !validEvidenceText(policyVersion, 128)) return null;
  return { packageId, releaseId, ...provenance, decisionId, policyVersion };
}
