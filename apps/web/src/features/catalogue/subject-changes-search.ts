import { getLocale } from '../../paraglide/runtime.js';
import { subjectVisitReturn } from '../pages/subject-visit-navigation';
import { subjectRevisionNumber } from './subject-changes-navigation';

export function subjectChangesSearch(input: Record<string, unknown>) {
  return {
    via: input.revision === undefined ? subjectVisitReturn(input.via, getLocale()) : undefined,
    // The Web router serializes search values as strings. Keep invalid links separate from full history.
    ...(input.revision !== undefined ? { revision: String(subjectRevisionNumber(input.revision) ?? '') } : {}),
  };
}
