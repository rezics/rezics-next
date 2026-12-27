import * as v from 'valibot';
import { referenceId } from '../../../subject/pasted-reference';
import { authorsSchema, type Author } from './authors';
import { line, needsAuthors, validLocation } from './format';
import type { Source } from './source';

export const maxCitations = 12;
const id = v.pipe(v.string(), v.regex(referenceId), v.toLowerCase());
const entry = v.strictObject({
  id,
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  review: v.exactOptional(v.boolean()),
  location: v.pipe(
    v.string(),
    v.check((value) => validLocation(value) && value === line(value)),
  ),
});
const schema = v.strictObject({
  format: v.literal('rezics-cite'),
  version: v.literal(1),
  numbered: v.boolean(),
  authors: v.exactOptional(v.pipe(v.array(v.strictObject({ id, names: authorsSchema })), v.maxLength(maxCitations))),
  citations: v.pipe(v.array(entry), v.minLength(1), v.maxLength(maxCitations)),
});
export type Coordinate = v.InferOutput<typeof entry>;
export type Row = Coordinate & { source?: Source; authors?: Author[] };
export type ReadSource = (id: string, signal: AbortSignal) => Promise<Source | null>;

export function projectFile(rows: Row[], numbered: boolean) {
  const byId = new Map(rows.flatMap(({ id, authors }) => (authors ? [[id, authors] as const] : [])));
  return (
    JSON.stringify({
      format: 'rezics-cite',
      version: 1,
      numbered,
      ...(byId.size && { authors: Array.from(byId, ([id, names]) => ({ id, names })) }),
      citations: rows.map(({ id, revision, location, review }) => ({
        id,
        revision,
        location,
        ...(review ? { review: true } : {}),
      })),
    }) + '\n'
  );
}

export async function openProject(file: File) {
  if (file.size > 32768) throw new Error('Oversized citation file');
  const parsed = v.parse(
    schema,
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())),
  );
  const distinct = new Set(parsed.citations.map((row) => JSON.stringify([row.id, row.location])));
  if (distinct.size !== parsed.citations.length) throw new Error('Duplicate citation');
  const authors = new Map(parsed.authors?.map(({ id, names }) => [id, names]));
  if (
    authors.size !== (parsed.authors?.length ?? 0) ||
    [...authors.keys()].some((id) => !parsed.citations.some((row) => row.id === id))
  )
    throw new Error('Invalid author source');
  return {
    ...parsed,
    citations: parsed.citations.map((row) => {
      const names = authors.get(row.id);
      return names ? { ...row, authors: names } : row;
    }),
  };
}

export function refreshRow(row: Row, source: Source | null): Row {
  const { source: previous, ...coordinate } = row;
  if (!source || source.id !== row.id) return { ...coordinate, review: true };
  const review =
    !!row.review ||
    source.revision !== row.revision ||
    (!!row.authors && !needsAuthors(source)) ||
    (!!previous && JSON.stringify(previous) !== JSON.stringify(source));
  return { ...coordinate, source, review };
}

/** One pass per export or opened file. Different locations on a single record share a fresh read. */
export async function checkRows(rows: Row[], read: ReadSource, signal: AbortSignal) {
  if (rows.length > maxCitations) throw new Error('Oversized bibliography');
  const pending = Array.from(new Set(rows.map((row) => row.id)));
  const fresh = new Map<string, Source | null>();
  async function next() {
    while (pending.length) {
      signal.throwIfAborted();
      const id = pending.shift()!;
      const source = await read(id, signal).catch(() => null);
      signal.throwIfAborted();
      fresh.set(id, source);
    }
  }
  await Promise.all([next(), next()]);
  return rows.map((row) => refreshRow(row, fresh.get(row.id) ?? null));
}
