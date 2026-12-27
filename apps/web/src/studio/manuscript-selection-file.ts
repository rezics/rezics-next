import * as v from 'valibot';
import { hostedDocumentTarget, hostedId } from './hosted-contract';
import { readUtf8 } from './hosted-import-archive';
import type { ManuscriptReview } from './manuscript-export-job';

const maxBytes = 4 * 1024 * 1024;
const maxChapters = 8192;
const pin = {
  revision: hostedId,
  sha256: hostedDocumentTarget.entries.sha256,
};
const chapter = v.strictObject({
  ...pin,
  occurrenceId: hostedId,
  documentId: hostedId,
  language: v.nullable(v.pipe(v.string(), v.maxLength(128))),
  number: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  title: v.pipe(
    v.string(),
    v.minLength(1),
    v.maxLength(512),
    v.check((s) => s.isWellFormed()),
  ),
});
const schema = v.strictObject({
  format: v.literal('rezics.studio.selection.1'),
  book: hostedId,
  outline: hostedId,
  opening: v.strictObject(pin),
  flat: v.boolean(),
  chapters: v.array(chapter),
});
type Saved = v.InferOutput<typeof schema>;
type Section = Extract<ManuscriptReview['rows'][number], { text: string }>;

export function selectionIndex(review: ManuscriptReview) {
  const opening = review.rows[0];
  if (!opening || !('text' in opening) || opening.number) throw new Error('Missing opening');
  const byId = new Map<string, Section>();
  const byNumber = new Map<number, Section>();
  for (const row of review.rows) {
    if ('text' in row && row.occurrenceId) {
      byId.set(row.occurrenceId, row);
      byNumber.set(row.number, row);
    }
  }
  return { opening, outline: review.outline, byId, byNumber };
}

type Index = ReturnType<typeof selectionIndex>;

// Project only selected metadata. No document bodies, account, byline or unselected names.
export function selectionFile(index: Index, numbers: number[], flat: boolean) {
  const { opening, outline } = index;
  const data: Saved = {
    format: 'rezics.studio.selection.1',
    book: opening.documentId,
    opening: { revision: opening.revision, sha256: opening.sha256 },
    outline,
    flat,
    chapters: numbers.map((position) => {
      const { occurrenceId, documentId, number, revision, language, sha256, title } = index.byNumber.get(position)!;
      return { occurrenceId: occurrenceId!, documentId, number, revision, language, sha256, title };
    }),
  };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  return blob.size <= maxBytes ? blob : null;
}

// File entries can only point into the already prepared scope. Never fetch an ID from the file.
export async function compareSelection(file: File, index: Index) {
  if (file.size > maxBytes || !/\.json$/iu.test(file.name)) return 'invalid';
  try {
    const input = JSON.parse(readUtf8(new Uint8Array(await file.arrayBuffer())));
    if (!Array.isArray(input?.chapters) || !input.chapters.length || input.chapters.length > maxChapters)
      return 'invalid';
    const saved = v.parse(schema, input, { abortEarly: true });
    if (saved.book !== index.opening.documentId) return 'wrong';
    const positions = new Set<number>();
    const ids = new Set<string>();
    for (const item of saved.chapters) {
      if (ids.has(item.occurrenceId) || positions.has(item.number)) return 'invalid';
      ids.add(item.occurrenceId);
      positions.add(item.number);
    }
    const matches = saved.chapters.map((prior) => {
      const candidate = index.byId.get(prior.occurrenceId);
      const row =
        candidate?.documentId === prior.documentId && candidate.language === prior.language ? candidate : null;
      const revised = row && (row.revision !== prior.revision || row.sha256 !== prior.sha256);
      const changed = !row || revised || row.title !== prior.title || row.number !== prior.number;
      return { prior, row, revised, changed };
    });
    return {
      flat: saved.flat,
      opening: saved.opening.revision !== index.opening.revision || saved.opening.sha256 !== index.opening.sha256,
      outline: saved.outline !== index.outline,
      matches,
    };
  } catch {
    return 'invalid';
  }
}

export type SelectionComparison = Exclude<Awaited<ReturnType<typeof compareSelection>>, string>;
