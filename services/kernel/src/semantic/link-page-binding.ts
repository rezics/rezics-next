import type { CursorBinding } from '../tokens/cursor.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';

type LinkSelection = {
  subject: string;
  property: string | null;
  context?: string;
  filter?: string;
  type?: string;
  collection?: { type: string; revision: number };
  descending?: boolean;
  qualifier?: { property: string; value: string };
};

/** A graph continuation is a normal forward or inverse page with the same release and language. */
export function linkPageBinding(
  direction: 'in' | 'out',
  selection: LinkSelection,
  languages: readonly string[],
  release: string | null,
): CursorBinding {
  const common = {
    subject: selection.subject,
    ...(selection.collection
      ? { collectionType: selection.collection.type, collectionRevision: selection.collection.revision }
      : {}),
    ...(selection.descending ? { descending: true } : {}),
    property: selection.property,
    filter: selection.filter ?? null,
    type: selection.type ?? null,
    language: languages.join(',') || null,
    release,
  };
  if (direction === 'out')
    return {
      operation: 'subject.relations',
      parameters: { ...common, context: selection.context ?? GLOBAL_SUBJECT_CONTEXT },
    };
  const context = selection.context ?? GLOBAL_SUBJECT_CONTEXT;
  return {
    operation: 'subject.links',
    parameters: {
      ...common,
      ...(context === GLOBAL_SUBJECT_CONTEXT ? {} : { context }),
      qualifierProperty: selection.qualifier?.property ?? null,
      qualifierValue: selection.qualifier?.value ?? null,
    },
  };
}
