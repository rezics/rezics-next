import { Type as t } from 'typebox';
import type { SubjectRead } from '../index.ts';

export const curie = t.String({ pattern: '^[a-z][a-z0-9_]*:[A-Za-z0-9_.-]+$', maxLength: 256 });
type Statement = SubjectRead['subject']['statements'][string][number];

export function statementPreview({ id, property, rank, rezics, value, qualifiers, references }: Statement) {
  return {
    id,
    property,
    rank,
    rezics,
    ...(property.data_type === 'document' ? { documentOmitted: true } : { value }),
    qualifiers: qualifiers.slice(0, 8),
    qualifierCount: qualifiers.length,
    references: references.slice(0, 4).map(({ parts }) => ({ parts: parts.slice(0, 8), partCount: parts.length })),
    referenceCount: references.length,
  };
}

// A consistency check on the reviewed fields, independent of transport sessions. Kernel owns authorization and replay.
export async function reviewDigest(body: object) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
