import { childIntent } from './child-create';

export function createSubjectSearch(search: Record<string, unknown>) {
  return {
    ...(search.type === 'rezics:VideoWork' && !search.parent && !search.property ? { type: search.type } : {}),
    ...childIntent(search),
    relatedWorkHandoff:
      typeof search.relatedWorkHandoff === 'string' && /^[0-9a-f-]{36}$/i.test(search.relatedWorkHandoff)
        ? search.relatedWorkHandoff
        : undefined,
  };
}
