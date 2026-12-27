import * as v from 'valibot';
import { fits, line } from './format';

export const authorLimit = 8;
const name = v.pipe(
  v.string(),
  v.check((value) => !!value && value.isWellFormed() && value === line(value)),
);
const author = v.union([v.strictObject({ family: name, given: name }), v.strictObject({ literal: name })]);
export const authorsSchema = v.pipe(
  v.array(author),
  v.minLength(1),
  v.maxLength(authorLimit),
  v.check((value) => fits(JSON.stringify(value), 1024)),
);
export type Author = v.InferOutput<typeof author>;

export function prepareAuthors(entries: Author[]) {
  // The extra character distinguishes an oversized paste from a valid list.
  if (entries.some((entry) => Object.values(entry).some((value) => value.length > 1024))) return;
  const authors = entries.map((a) =>
    'literal' in a ? { literal: line(a.literal) } : { family: line(a.family), given: line(a.given) },
  );
  return !authors.length || v.is(authorsSchema, authors) ? authors : undefined;
}
