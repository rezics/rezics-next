import { Type as t } from 'typebox';
import type { SubjectRead } from '../index.ts';
import { closed, id } from './runtime.ts';

export const curie = t.String({ pattern: '^[a-z][a-z0-9_]*:[A-Za-z0-9_.-]+$', maxLength: 256 });
export type Statement = SubjectRead['subject']['statements'][string][number];

export const detail = t.Optional(
  t.Object(
    {
      statementId: id,
      reference: t.Optional(t.Integer({ minimum: 0, maximum: 15 })),
    },
    closed,
  ),
);

// Re-read only an already disclosed statement on this page. Keep each reference group intact.
export function statementDetail(
  rows: Statement[],
  { statementId, reference = 0 }: { statementId: string; reference?: number },
) {
  const matches = rows.filter((row) => row.id === statementId);
  const row = matches[0];
  if (
    matches.length !== 1 ||
    !row ||
    row.qualifiers.length > 16 ||
    row.references.length > 16 ||
    (reference && !row.references[reference])
  )
    return { state: 'unavailable' };
  const group = row.references[reference];
  if (group && group.parts.length > 16) return { state: 'unavailable' };
  return {
    state: 'observed',
    statementId,
    rezics: row.rezics,
    qualifiers: row.qualifiers,
    reference: group ? { index: reference, parts: group.parts } : null,
    next: reference + 1 < row.references.length ? { statementId, reference: reference + 1 } : null,
  };
}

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
