import type { FilterDocument } from '@rezics/filter';

export type ConditionConceptScheme = Readonly<{ id: string; label?: string | undefined }>;

export type ConditionConceptReference =
  | Readonly<{
      status: 'ready';
      id: string;
      label?: string | undefined;
      schemes: readonly ConditionConceptScheme[];
    }>
  | Readonly<{ status: 'preparing' | 'unavailable'; id: string; retryAfter?: string | undefined; accepted?: true }>
  | Readonly<{ status: 'restart' | 'unsupported' | 'refused'; id: string }>;

export type ConditionConceptLookup = Readonly<{
  enabled: boolean;
  filter?: string | undefined;
  releaseDigest?: string | undefined;
  key: string;
  lifetimeKey?: string | undefined;
  blocked?: 'scope' | 'private' | 'metadata' | undefined;
}>;

export type ConditionConceptChoice = Readonly<{ id: string; label: string }>;
export type ConditionConceptReferenceState = Readonly<{
  owner: string;
  value: ConditionConceptReference;
}>;

/** Keep the producer’s bounded Retry-After hint across the reference read. */
export function conditionConceptRetryAdvice(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') return;
  const advice = value.trim();
  if (!advice || advice.length > 128 || /[\u0000-\u001f\u007f]/u.test(advice)) return;
  return advice;
}

/** A Concept choice replaces the value list only after the visitor has selected its scheme and match mode. */
export function conditionConceptSelection(
  value: FilterDocument,
  concept: string,
  scheme: string,
  includeChildren: boolean,
): FilterDocument | undefined {
  if (!('statement' in value) || !('in' in value.statement) || !concept || !scheme) return;
  return {
    statement: {
      ...value.statement,
      in: [concept],
      concept: { scheme, includeChildren },
    },
  };
}

/** Never relabel a retained value from a response for a different identity. */
export function conditionConceptReferenceFor(
  requested: string,
  reference: ConditionConceptReference | undefined,
): ConditionConceptReference | undefined {
  return reference?.id === requested ? reference : undefined;
}

/** A matching Concept ID from a retired request still cannot supply this request's labels. */
export function conditionConceptReferenceForRequest(
  owner: string,
  requested: string,
  state: ConditionConceptReferenceState | undefined,
): ConditionConceptReference | undefined {
  if (!state || state.owner !== owner) return undefined;
  return conditionConceptReferenceFor(requested, state.value);
}

export function parseConditionConceptReference(input: unknown, requested: string): ConditionConceptReference {
  const unavailable: ConditionConceptReference = { status: 'unavailable', id: requested };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return unavailable;
  const value = input as Record<string, unknown>;
  if (value.id !== requested) return unavailable;
  if (value.status === 'preparing' || value.status === 'unavailable') {
    const retryAfter = conditionConceptRetryAdvice(typeof value.retryAfter === 'string' ? value.retryAfter : undefined);
    return {
      status: value.status,
      id: requested,
      ...(value.status === 'preparing' && value.accepted === true ? { accepted: true } : {}),
      ...(retryAfter ? { retryAfter } : {}),
    };
  }
  if (value.status === 'restart' || value.status === 'unsupported' || value.status === 'refused')
    return { status: value.status, id: requested };
  if (value.status !== 'ready' || !Array.isArray(value.schemes)) return unavailable;
  const schemes: ConditionConceptScheme[] = [];
  const seen = new Set<string>();
  for (const entry of value.schemes) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const scheme = entry as Record<string, unknown>;
    if (typeof scheme.id !== 'string' || !scheme.id || seen.has(scheme.id)) continue;
    if (scheme.label !== undefined && typeof scheme.label !== 'string') continue;
    seen.add(scheme.id);
    schemes.push({
      id: scheme.id,
      ...(typeof scheme.label === 'string' && scheme.label ? { label: scheme.label } : {}),
    });
  }
  if (value.label !== undefined && typeof value.label !== 'string') return unavailable;
  if (!schemes.length) return { status: 'unsupported', id: requested };
  return {
    status: 'ready',
    id: requested,
    ...(typeof value.label === 'string' && value.label ? { label: value.label } : {}),
    schemes,
  };
}
