import { prepareReleasedIdentityScopePoint } from './identity-adapters/identity-epoch-read.ts';
import { observedOriginalCount, scopeBasis } from './identity-subject-observation.ts';

type DirectScope = { state: 'singleton'; basis: string } | { state: 'multiple' | 'missing' | 'unavailable' };

/**
 * Embed one identity point on the caller's snapshot. Only a direct, visible
 * singleton supplies a basis. A verified group of several originals rules
 * out singleton pruning without a directory retry.
 */
export function prepareDirectIdentitySubjectScope(requested: string) {
  const point = prepareReleasedIdentityScopePoint(requested);
  return {
    text: point.text,
    values: point.values,
    decode(row: Parameters<typeof point.decode>[0]): DirectScope {
      const selected = point.decode(row);
      const original = selected.mappings[0];
      const direct = selected.directScope;
      if (original?.state !== 'mapped' || original.terminal !== requested || !direct) return { state: 'unavailable' };
      if (direct.subjects.length !== 1 || direct.subjects[0]?.visibility !== 'visible') return { state: 'missing' };
      if (!direct.group) return { state: 'unavailable' };
      const count = observedOriginalCount(selected, direct.group);
      if (count === undefined) return { state: 'unavailable' };
      if (count !== 1) return { state: 'multiple' };
      const basis = scopeBasis(requested, original.terminal, selected, direct.subjects, direct.group);
      return { state: 'singleton', basis };
    },
  };
}
