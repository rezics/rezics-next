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

export function observedScope(
  requested: string,
  selected: MappingObservation,
  states: IdentityScopeSubject[],
  group: IdentityScopeGroup | null | undefined,
  canonical?: MappingObservation,
): ScopeResult {
  const original = selected.mappings[0];
  const home = selected.evidence.sourceRows[0]?.control_partition;
  if (original?.state !== 'mapped' || home == null) return { state: 'unavailable' };
  const { terminal, epoch } = original;
  const count = Number(group?.observed_count);
  if (!group || !Number.isSafeInteger(count) || count < 1 || count > IDENTITY_SUBJECT_SCOPE_MAX_ORIGINALS)
    return { state: 'unavailable' };
  const basis = fingerprint([
    requested,
    terminal,
    group,
    states,
    comparableIdentityEvidence(selected.evidence),
    canonical ? comparableIdentityEvidence(canonical.evidence) : null,
  ]);
  return { state: 'ready', terminal, basis, home, generation: group.generation, epoch, count };
}
