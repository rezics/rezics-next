import { checkDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import { hostedByline, hostedId } from './native-api';

export const openingTitle = v.pipe(
  v.string(),
  v.maxLength(512),
  v.check((text) => !!text.trim() && !text.includes('\0') && text.isWellFormed() && [...text].length <= 256),
);

const openingSchema = v.strictObject({
  catalogueId: hostedId,
  documentId: hostedId,
  revisionId: hostedId,
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  title: openingTitle,
  byline: v.exactOptional(hostedByline),
  body: v.custom<DocumentSnapshot>(checkDocument),
  licence: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  subjectIds: v.pipe(
    v.array(hostedId),
    v.maxLength(128),
    v.check((ids) => new Set(ids).size === ids.length),
  ),
});

export type PublicBookOpening = v.InferOutput<typeof openingSchema>;
export async function checkedPublicOpening(input: unknown, catalogueId: string): Promise<PublicBookOpening | null> {
  const parsed = v.safeParse(openingSchema, input);
  if (!parsed.success) return null;
  const opening = parsed.output;
  if (
    opening.catalogueId !== catalogueId ||
    opening.documentId !== catalogueId ||
    opening.revisionId.slice(24, 28) !== catalogueId.slice(24, 28)
  )
    return null;
  const bytes = new TextEncoder().encode(serializeDocument(opening.body));
  if (bytes.byteLength > 2_097_152) return null;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('') === opening.sha256
    ? opening
    : null;
}
