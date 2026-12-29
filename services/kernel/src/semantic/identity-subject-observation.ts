import { createHash } from 'node:crypto';
import type { readReleasedIdentityMappingPointInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { comparableIdentityEvidence } from './identity-core/index.ts';
import type { IdentityScopeGroup, IdentityScopeSubject } from './identity-subject-scope-queries.ts';

export const IDENTITY_SUBJECT_SCOPE_MAX_ORIGINALS = 4096;

export type IdentitySubjectScope = Readonly<{
  state: 'ready';
  terminal: string;
  basis: string;
  home: number;
  generation: string;
  epoch: bigint;
  count: number;
}>;
export type ScopeResult = IdentitySubjectScope | { state: 'missing' | 'unavailable' };
type MappingObservation = Awaited<ReturnType<typeof readReleasedIdentityMappingPointInSnapshot>>;

export function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function observedOriginalCount(selected: MappingObservation, group: IdentityScopeGroup) {
  if (selected.mappings[0]?.state !== 'mapped' || selected.evidence.sourceRows[0]?.control_partition == null) return;
  const count = Number(group.observed_count);
  if (Number.isSafeInteger(count) && count >= 1 && count <= IDENTITY_SUBJECT_SCOPE_MAX_ORIGINALS) return count;
}

export function scopeBasis(
  requested: string,
  terminal: string,
  selected: MappingObservation,
  states: IdentityScopeSubject[],
  group: IdentityScopeGroup,
  canonical?: MappingObservation,
): string {
  return fingerprint([
    requested,
    terminal,
    group,
    states,
    comparableIdentityEvidence(selected.evidence),
    canonical ? comparableIdentityEvidence(canonical.evidence) : null,
  ]);
}
