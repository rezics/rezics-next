import { prepareReleasedIdentityScopePoint } from './identity-adapters/identity-epoch-read.ts';
import { observedScope, type ScopeResult } from './identity-subject-observation.ts';

/** Decode only a direct, visible terminal on the embedding query's snapshot. */
export function prepareDirectIdentitySubjectScope(requested: string) {
  const point = prepareReleasedIdentityScopePoint(requested);
  return {
    text: point.text,
    values: point.values,
    decode(row: Parameters<typeof point.decode>[0]): ScopeResult {
      const selected = point.decode(row);
      const original = selected.mappings[0];
      const direct = selected.directScope;
      if (original?.state !== 'mapped' || original.terminal !== requested || !direct) return { state: 'unavailable' };
      if (direct.subjects.length !== 1 || direct.subjects[0]?.visibility !== 'visible') return { state: 'missing' };
      return observedScope(requested, selected, direct.subjects, direct.group);
    },
  };
}
